package main

import "testing"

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
