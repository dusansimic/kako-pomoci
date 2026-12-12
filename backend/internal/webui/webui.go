// Package webui serves the single page app that is embedded in the binary.
//
// The directory dist/ holds a committed placeholder index.html, so that
// "go build" and "go test" work without a web build. The Containerfile copies
// web/dist over it. [Embedded] reports whether a real build is embedded.
package webui

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strings"
	"sync"
	"time"
)

//go:embed all:dist
var distFS embed.FS

const (
	indexName         = "index.html"
	placeholderMarker = "kakopomoci-placeholder"

	cacheImmutable  = "public, max-age=31536000, immutable"
	cacheRevalidate = "no-cache"
)

// reserved path prefixes that never fall back to index.html.
var reserved = []string{"/api/", "/auth/", "/healthz", "/readyz"}

func init() {
	// The MapLibre worker is an .mjs file; some platform tables lack it.
	_ = mime.AddExtensionType(".mjs", "text/javascript; charset=utf-8")
}

// Embedded returns the embedded web app (rooted at dist/) and whether it is
// a real build and not the placeholder.
func Embedded() (fs.FS, bool) {
	sub, err := fs.Sub(distFS, "dist")
	if err != nil {
		return nil, false
	}
	return sub, IsReal(sub)
}

// IsReal reports whether fsys has an index.html that is not the placeholder.
func IsReal(fsys fs.FS) bool {
	data, err := fs.ReadFile(fsys, indexName)
	if err != nil {
		return false
	}
	return !bytes.Contains(data, []byte(placeholderMarker))
}

// CSPOptions are the external origins that the page may use.
type CSPOptions struct {
	// TileOrigins are map tile and style hosts (connect-src, img-src).
	TileOrigins []string
	// FormActions are extra origins that forms may submit to or redirect to.
	FormActions []string
}

// DefaultCSPOptions allows OpenFreeMap tiles and the Google sign-in redirect.
func DefaultCSPOptions() CSPOptions {
	return CSPOptions{
		TileOrigins: []string{"https://tiles.openfreemap.org"},
		FormActions: []string{"https://accounts.google.com"},
	}
}

// BuildCSP returns the Content-Security-Policy header value.
func BuildCSP(o CSPOptions) string {
	join := func(base string, extra ...string) string {
		return strings.Join(append([]string{base}, extra...), " ")
	}
	directives := []string{
		"default-src 'self'",
		"script-src 'self'",
		// MapLibre and Base UI set inline style attributes.
		"style-src 'self' 'unsafe-inline'",
		"img-src " + join("'self' blob: data:", o.TileOrigins...),
		"font-src 'self' data:",
		"connect-src " + join("'self'", o.TileOrigins...),
		"worker-src 'self' blob:",
		"child-src 'self' blob:",
		"object-src 'none'",
		"frame-ancestors 'none'",
		"base-uri 'self'",
		"form-action " + join("'self'", o.FormActions...),
	}
	return strings.Join(directives, "; ")
}

// Handler serves static files from fsys. Unknown paths without a file
// extension get index.html (client side routing). Paths under /api/, /auth/,
// /healthz and /readyz never fall back: they answer 404.
func Handler(fsys fs.FS, csp string) http.Handler {
	return &handler{fsys: fsys, csp: csp}
}

type handler struct {
	fsys fs.FS
	csp  string
	etag sync.Map // name -> string
}

func (h *handler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	p := path.Clean("/" + r.URL.Path)
	for _, prefix := range reserved {
		if p == strings.TrimSuffix(prefix, "/") || strings.HasPrefix(p, prefix) {
			http.NotFound(w, r)
			return
		}
	}

	name := strings.TrimPrefix(p, "/")
	if name == "" {
		name = indexName
	}
	if !h.isFile(name) {
		// A missing file with an extension is a real 404, not a route.
		if path.Ext(name) != "" || !h.isFile(indexName) {
			http.NotFound(w, r)
			return
		}
		name = indexName
	}
	h.serveFile(w, r, name)
}

func (h *handler) isFile(name string) bool {
	info, err := fs.Stat(h.fsys, name)
	return err == nil && !info.IsDir()
}

func (h *handler) serveFile(w http.ResponseWriter, r *http.Request, name string) {
	data, err := fs.ReadFile(h.fsys, name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	hdr := w.Header()
	hdr.Set("Content-Security-Policy", h.csp)
	hdr.Set("X-Content-Type-Options", "nosniff")
	hdr.Set("Referrer-Policy", "strict-origin-when-cross-origin")
	hdr.Set("Permissions-Policy", "geolocation=(self), camera=(), microphone=()")
	if strings.HasPrefix(name, "assets/") {
		hdr.Set("Cache-Control", cacheImmutable)
	} else {
		hdr.Set("Cache-Control", cacheRevalidate)
		hdr.Set("ETag", h.etagFor(name, data))
	}
	if ct := mime.TypeByExtension(path.Ext(name)); ct != "" {
		hdr.Set("Content-Type", ct)
	}
	http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
}

// etagFor returns a strong ETag (content hash), computed once per file.
func (h *handler) etagFor(name string, data []byte) string {
	if v, ok := h.etag.Load(name); ok {
		if s, ok := v.(string); ok {
			return s
		}
	}
	sum := sha256.Sum256(data)
	tag := `"` + hex.EncodeToString(sum[:12]) + `"`
	h.etag.Store(name, tag)
	return tag
}
