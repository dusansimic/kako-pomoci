package main

import (
	"io"
	"log/slog"
	"testing"

	"github.com/dusansimic/kako-pomoci/backend/internal/webui"
)

func TestSPAHandlerMode(t *testing.T) {
	t.Parallel()
	log := slog.New(slog.NewTextHandler(io.Discard, nil))

	// Auto mode serves only a real web build, not the committed placeholder.
	_, isReal := webui.Embedded()
	if h, err := spaHandler("", log); err != nil || (h != nil) != isReal {
		t.Errorf("auto: handler=%v err=%v, real build=%v", h, err, isReal)
	}
	if h, err := spaHandler("false", log); err != nil || h != nil {
		t.Errorf("false: handler=%v err=%v, want nil, nil", h, err)
	}
	if h, err := spaHandler("true", log); err != nil || h == nil {
		t.Errorf("true: handler=%v err=%v, want a handler", h, err)
	}
	if _, err := spaHandler("maybe", log); err == nil {
		t.Error("invalid mode must fail")
	}
}

func TestAPIPort(t *testing.T) {
	t.Setenv("API_PORT", "")
	if got := apiPort(); got != defaultAPIPort {
		t.Fatalf("default port = %q, want %q", got, defaultAPIPort)
	}

	t.Setenv("API_PORT", "9090")
	if got := apiPort(); got != "9090" {
		t.Fatalf("port = %q, want 9090", got)
	}
}

func TestRunUnknownSubcommand(t *testing.T) {
	if err := run([]string{"nope"}); err == nil {
		t.Fatal("expected error for unknown subcommand")
	}
	if err := run(nil); err == nil {
		t.Fatal("expected error for missing subcommand")
	}
}
