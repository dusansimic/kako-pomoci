package config_test

import (
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/dusansimic/kako-pomoci/backend/internal/config"
)

func env(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func base() map[string]string {
	return map[string]string{
		"DATABASE_URL":    "postgres://kp:kp@localhost/kp",
		"PUBLIC_BASE_URL": "https://pomoc.example.org/",
	}
}

func TestLoadDefaults(t *testing.T) {
	t.Parallel()
	cfg, err := config.Load(env(base()))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.HTTPAddr != ":8080" {
		t.Errorf("HTTPAddr = %q", cfg.HTTPAddr)
	}
	if cfg.CookieName != "kp_session" || cfg.CookieSecure {
		t.Errorf("cookie = %q secure=%v", cfg.CookieName, cfg.CookieSecure)
	}
	if cfg.SessionIdle != 12*time.Hour || cfg.SessionMax != 168*time.Hour {
		t.Errorf("session = %v %v", cfg.SessionIdle, cfg.SessionMax)
	}
	if cfg.PublicBaseURL != "https://pomoc.example.org" {
		t.Errorf("PublicBaseURL = %q", cfg.PublicBaseURL)
	}
	if cfg.GoogleEnabled() {
		t.Error("google must be off")
	}
	if cfg.LoginRate != 5 {
		t.Errorf("LoginRate = %d, want 5", cfg.LoginRate)
	}
	if cfg.LogLevel != slog.LevelInfo {
		t.Errorf("level = %v", cfg.LogLevel)
	}
	if got := cfg.CallbackURL(); got != "https://pomoc.example.org/auth/google/callback" {
		t.Errorf("callback = %q", got)
	}
}

func TestLoadSecureCookieName(t *testing.T) {
	t.Parallel()
	e := base()
	e["COOKIE_SECURE"] = "true"
	cfg, err := config.Load(env(e))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.CookieName != "__Host-kp_session" || !cfg.CookieSecure {
		t.Errorf("cookie = %q secure=%v", cfg.CookieName, cfg.CookieSecure)
	}

	e["COOKIE_NAME"] = "custom"
	if _, err := config.Load(env(e)); err == nil {
		t.Error("secure cookie without __Host- prefix must fail")
	}
}

func TestLoadValues(t *testing.T) {
	t.Parallel()
	e := base()
	e["API_PORT"] = "9000"
	e["SESSION_IDLE"] = "1h"
	e["SESSION_MAX"] = "2h"
	e["TRUSTED_PROXY_CIDRS"] = "10.0.0.0/8, 192.168.1.5"
	e["LOG_LEVEL"] = "debug"
	e["LOGIN_RATE_PER_MINUTE"] = "600"
	e["GOOGLE_CLIENT_ID"] = "id"
	e["GOOGLE_CLIENT_SECRET"] = "secret"
	e["OAUTH_STATE_SECRET"] = strings.Repeat("x", 32)
	cfg, err := config.Load(env(e))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.HTTPAddr != ":9000" || cfg.SessionIdle != time.Hour || cfg.SessionMax != 2*time.Hour {
		t.Errorf("cfg = %+v", cfg)
	}
	if cfg.LoginRate != 600 {
		t.Errorf("LoginRate = %d, want 600", cfg.LoginRate)
	}
	if len(cfg.TrustedProxies) != 2 || cfg.TrustedProxies[1].String() != "192.168.1.5/32" {
		t.Errorf("proxies = %v", cfg.TrustedProxies)
	}
	if cfg.LogLevel != slog.LevelDebug || !cfg.GoogleEnabled() {
		t.Errorf("level=%v google=%v", cfg.LogLevel, cfg.GoogleEnabled())
	}

	e["HTTP_ADDR"] = "127.0.0.1:7000"
	cfg, _ = config.Load(env(e))
	if cfg.HTTPAddr != "127.0.0.1:7000" {
		t.Errorf("HTTP_ADDR must win, got %q", cfg.HTTPAddr)
	}
}

func TestLoadErrors(t *testing.T) {
	t.Parallel()
	tests := []struct {
		name string
		mod  func(map[string]string)
		want string
	}{
		{"no database", func(m map[string]string) { delete(m, "DATABASE_URL") }, "DATABASE_URL"},
		{"no base url", func(m map[string]string) { delete(m, "PUBLIC_BASE_URL") }, "PUBLIC_BASE_URL"},
		{"bad base url", func(m map[string]string) { m["PUBLIC_BASE_URL"] = "ftp://x" }, "PUBLIC_BASE_URL"},
		{"bad port", func(m map[string]string) { m["API_PORT"] = "99999" }, "API_PORT"},
		{"bad bool", func(m map[string]string) { m["COOKIE_SECURE"] = "maybe" }, "COOKIE_SECURE"},
		{"bad duration", func(m map[string]string) { m["SESSION_IDLE"] = "soon" }, "SESSION_IDLE"},
		{"idle longer than max", func(m map[string]string) { m["SESSION_IDLE"] = "10h"; m["SESSION_MAX"] = "1h" }, "SESSION_IDLE"},
		{"bad login rate", func(m map[string]string) { m["LOGIN_RATE_PER_MINUTE"] = "0" }, "LOGIN_RATE_PER_MINUTE"},
		{"bad cidr", func(m map[string]string) { m["TRUSTED_PROXY_CIDRS"] = "nope" }, "TRUSTED_PROXY_CIDRS"},
		{"half google", func(m map[string]string) { m["GOOGLE_CLIENT_ID"] = "id" }, "GOOGLE_CLIENT_ID"},
		{"short state secret", func(m map[string]string) {
			m["GOOGLE_CLIENT_ID"] = "id"
			m["GOOGLE_CLIENT_SECRET"] = "s"
			m["OAUTH_STATE_SECRET"] = "short"
		}, "OAUTH_STATE_SECRET"},
		{"bad level", func(m map[string]string) { m["LOG_LEVEL"] = "loud" }, "LOG_LEVEL"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			t.Parallel()
			e := base()
			tt.mod(e)
			_, err := config.Load(env(e))
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("err = %v, want mention of %s", err, tt.want)
			}
		})
	}
}

func TestLoadReportsAllProblems(t *testing.T) {
	t.Parallel()
	_, err := config.Load(env(map[string]string{}))
	if err == nil || !strings.Contains(err.Error(), "DATABASE_URL") || !strings.Contains(err.Error(), "PUBLIC_BASE_URL") {
		t.Fatalf("err = %v", err)
	}
}
