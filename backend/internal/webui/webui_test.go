package webui

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func testFS() fstest.MapFS {
	return fstest.MapFS{
		"index.html":             {Data: []byte("<html>app</html>")},
		"assets/app-abc123.js":   {Data: []byte("console.log(1)")},
		"assets/app-abc123.css":  {Data: []byte("body{}")},
		"maplibre-gl-worker.mjs": {Data: []byte("export {}")},
		"vite.svg":               {Data: []byte("<svg/>")},
	}
}

func get(h http.Handler, method, target string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(method, target, http.NoBody))
	return rec
}

func TestHandler(t *testing.T) {
	t.Parallel()
	h := Handler(testFS(), "csp-value")

	immutable := "public, max-age=31536000, immutable"
	tests := []struct {
		name, path  string
		status      int
		body        string
		cache       string
		contentType string
	}{
		{"root", "/", 200, "app", "no-cache", "text/html"},
		{"index direct", "/index.html", 200, "app", "no-cache", "text/html"},
		{"spa route fallback", "/v/poplave-demo", 200, "app", "no-cache", "text/html"},
		{"panel fallback", "/panel/lokacije", 200, "app", "no-cache", "text/html"},
		{"hashed js", "/assets/app-abc123.js", 200, "console", immutable, "text/javascript"},
		{"hashed css", "/assets/app-abc123.css", 200, "body", immutable, "text/css"},
		{"mjs worker", "/maplibre-gl-worker.mjs", 200, "export", "no-cache", "text/javascript"},
		{"svg", "/vite.svg", 200, "svg", "no-cache", "image/svg+xml"},
		{"missing asset is 404", "/assets/missing-1.js", 404, "", "", ""},
		{"missing file with ext", "/nope.png", 404, "", "", ""},
		{"api never falls back", "/api/unknown.v1.Svc/Method", 404, "", "", ""},
		{"api root", "/api/", 404, "", "", ""},
		{"auth never falls back", "/auth/other", 404, "", "", ""},
		{"healthz never falls back", "/healthz/x", 404, "", "", ""},
		{"readyz never falls back", "/readyz", 404, "", "", ""},
		{"dot dot is cleaned", "/a/../../index.html", 200, "app", "no-cache", "text/html"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			rec := get(h, http.MethodGet, tc.path)
			if rec.Code != tc.status {
				t.Fatalf("status = %d, want %d", rec.Code, tc.status)
			}
			if tc.status != http.StatusOK {
				if rec.Header().Get("Content-Security-Policy") != "" {
					t.Error("error response must not carry the SPA headers")
				}
				return
			}
			if !strings.Contains(rec.Body.String(), tc.body) {
				t.Errorf("body = %q, want it to contain %q", rec.Body.String(), tc.body)
			}
			if got := rec.Header().Get("Cache-Control"); got != tc.cache {
				t.Errorf("Cache-Control = %q, want %q", got, tc.cache)
			}
			if got := rec.Header().Get("Content-Type"); !strings.HasPrefix(got, tc.contentType) {
				t.Errorf("Content-Type = %q, want prefix %q", got, tc.contentType)
			}
			if got := rec.Header().Get("Content-Security-Policy"); got != "csp-value" {
				t.Errorf("CSP = %q", got)
			}
			if rec.Header().Get("X-Content-Type-Options") != "nosniff" {
				t.Error("missing nosniff")
			}
		})
	}
}

func TestHandlerMethodsAndETag(t *testing.T) {
	t.Parallel()
	h := Handler(testFS(), "csp")

	if rec := get(h, http.MethodPost, "/"); rec.Code != http.StatusMethodNotAllowed {
		t.Errorf("POST status = %d, want 405", rec.Code)
	}
	if rec := get(h, http.MethodHead, "/"); rec.Code != http.StatusOK || rec.Body.Len() != 0 {
		t.Errorf("HEAD status = %d, body %d bytes", rec.Code, rec.Body.Len())
	}

	etag := get(h, http.MethodGet, "/").Header().Get("ETag")
	if etag == "" {
		t.Fatal("index.html has no ETag")
	}
	req := httptest.NewRequest(http.MethodGet, "/", http.NoBody)
	req.Header.Set("If-None-Match", etag)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotModified {
		t.Errorf("conditional status = %d, want 304", rec.Code)
	}
}

func TestHandlerWithoutIndex(t *testing.T) {
	t.Parallel()
	h := Handler(fstest.MapFS{"a.txt": {Data: []byte("a")}}, "csp")
	if rec := get(h, http.MethodGet, "/route"); rec.Code != http.StatusNotFound {
		t.Errorf("status = %d, want 404", rec.Code)
	}
}

func TestIsReal(t *testing.T) {
	t.Parallel()
	if IsReal(fstest.MapFS{}) {
		t.Error("empty FS is not real")
	}
	if IsReal(fstest.MapFS{"index.html": {Data: []byte("<!-- " + placeholderMarker + " -->")}}) {
		t.Error("placeholder is not real")
	}
	if !IsReal(testFS()) {
		t.Error("real index is real")
	}
}

func TestEmbedded(t *testing.T) {
	t.Parallel()
	fsys, _ := Embedded() // real is false for the committed placeholder
	if fsys == nil {
		t.Fatal("no embedded FS")
	}
}

func TestBuildCSP(t *testing.T) {
	t.Parallel()
	csp := BuildCSP(DefaultCSPOptions())
	for _, want := range []string{
		"default-src 'self'",
		"script-src 'self';",
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' blob: data: https://tiles.openfreemap.org",
		"font-src 'self' data:",
		"connect-src 'self' https://tiles.openfreemap.org",
		"worker-src 'self' blob:",
		"object-src 'none'",
		"frame-ancestors 'none'",
		"base-uri 'self'",
		"form-action 'self' https://accounts.google.com",
	} {
		if !strings.Contains(csp, want) {
			t.Errorf("CSP lacks %q\n%s", want, csp)
		}
	}

	custom := BuildCSP(CSPOptions{})
	if !strings.Contains(custom, "connect-src 'self';") || !strings.HasSuffix(custom, "form-action 'self'") {
		t.Errorf("empty options: %s", custom)
	}
}
