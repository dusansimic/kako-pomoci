//go:build integration

package httpserver_test

import (
	"io"
	"net/http"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/dusansimic/kako-pomoci/backend/internal/httpserver"
	"github.com/dusansimic/kako-pomoci/backend/internal/testutil"
	"github.com/dusansimic/kako-pomoci/backend/internal/webui"
)

func TestSPAFallbackAndReadyz(t *testing.T) {
	t.Parallel()
	spa := webui.Handler(fstest.MapFS{
		"index.html":           {Data: []byte("<html>app</html>")},
		"assets/app-1a2b3c.js": {Data: []byte("1")},
	}, webui.BuildCSP(webui.DefaultCSPOptions()))
	s := testutil.NewServer(t, func(o *httpserver.Options) { o.SPA = spa })

	fetch := func(path string) (int, http.Header, string) {
		resp, err := http.Get(s.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = resp.Body.Close() }()
		body, _ := io.ReadAll(resp.Body)
		return resp.StatusCode, resp.Header, string(body)
	}

	status, hdr, body := fetch("/v/poplave-demo")
	if status != http.StatusOK || !strings.Contains(body, "app") {
		t.Errorf("fallback: status %d body %q", status, body)
	}
	if hdr.Get("Content-Security-Policy") == "" {
		t.Error("fallback has no CSP")
	}

	_, hdr, _ = fetch("/assets/app-1a2b3c.js")
	if got := hdr.Get("Cache-Control"); !strings.Contains(got, "immutable") {
		t.Errorf("asset Cache-Control = %q", got)
	}

	status, _, body = fetch("/readyz")
	if status != http.StatusOK || body != "ok" {
		t.Errorf("readyz: status %d body %q", status, body)
	}
	status, _, _ = fetch("/healthz")
	if status != http.StatusOK {
		t.Errorf("healthz: status %d", status)
	}
	status, _, body = fetch("/auth/unknown")
	if status != http.StatusNotFound || strings.Contains(body, "app") {
		t.Errorf("/auth/unknown: status %d body %q", status, body)
	}
}
