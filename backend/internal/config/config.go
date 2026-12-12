// Package config reads the application settings from environment variables.
package config

import (
	"errors"
	"fmt"
	"log/slog"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Default values.
const (
	DefaultAPIPort     = "8080"
	DefaultSessionIdle = 12 * time.Hour
	DefaultSessionMax  = 168 * time.Hour
	DefaultLoginRate   = 5 // login attempts per minute for each IP and each username
	DefaultCookieName  = "kp_session"
	SecureCookieName   = "__Host-kp_session"
)

// Google holds the Google OAuth settings.
type Google struct {
	ClientID     string
	ClientSecret string
	StateSecret  string
}

// Config is the full application configuration.
type Config struct {
	HTTPAddr       string
	DatabaseURL    string
	PublicBaseURL  string
	CookieSecure   bool
	CookieName     string
	SessionIdle    time.Duration
	SessionMax     time.Duration
	TrustedProxies []netip.Prefix
	LoginRate      int
	Google         Google
	LogLevel       slog.Level
}

// GoogleEnabled reports whether Google sign-in is configured.
func (c Config) GoogleEnabled() bool {
	return c.Google.ClientID != "" && c.Google.ClientSecret != ""
}

// CallbackURL is the Google OAuth redirect URL.
func (c Config) CallbackURL() string {
	return strings.TrimRight(c.PublicBaseURL, "/") + "/auth/google/callback"
}

// Load reads the configuration. get returns the value of an environment
// variable ("" when unset); use os.Getenv in production.
// All problems are reported together.
func Load(get func(string) string) (Config, error) {
	var errs []error
	fail := func(format string, args ...any) { errs = append(errs, fmt.Errorf(format, args...)) }

	cfg := Config{
		DatabaseURL:   get("DATABASE_URL"),
		PublicBaseURL: strings.TrimRight(get("PUBLIC_BASE_URL"), "/"),
		SessionIdle:   DefaultSessionIdle,
		SessionMax:    DefaultSessionMax,
		LoginRate:     DefaultLoginRate,
		Google: Google{
			ClientID:     get("GOOGLE_CLIENT_ID"),
			ClientSecret: get("GOOGLE_CLIENT_SECRET"),
			StateSecret:  get("OAUTH_STATE_SECRET"),
		},
	}

	// Listen address: HTTP_ADDR wins, else :API_PORT.
	switch {
	case get("HTTP_ADDR") != "":
		cfg.HTTPAddr = get("HTTP_ADDR")
	case get("API_PORT") != "":
		port := get("API_PORT")
		if n, err := strconv.Atoi(port); err != nil || n < 1 || n > 65535 {
			fail("API_PORT: %q is not a valid port", port)
		}
		cfg.HTTPAddr = ":" + port
	default:
		cfg.HTTPAddr = ":" + DefaultAPIPort
	}

	if cfg.DatabaseURL == "" {
		fail("DATABASE_URL is required")
	}
	if cfg.PublicBaseURL == "" {
		fail("PUBLIC_BASE_URL is required")
	} else if u, err := url.Parse(cfg.PublicBaseURL); err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		fail("PUBLIC_BASE_URL: %q is not an http(s) URL", cfg.PublicBaseURL)
	}

	if v := get("COOKIE_SECURE"); v != "" {
		b, err := strconv.ParseBool(v)
		if err != nil {
			fail("COOKIE_SECURE: %q is not a boolean", v)
		}
		cfg.CookieSecure = b
	}
	cfg.CookieName = get("COOKIE_NAME")
	if cfg.CookieName == "" {
		cfg.CookieName = DefaultCookieName
		if cfg.CookieSecure {
			cfg.CookieName = SecureCookieName
		}
	}
	if cfg.CookieSecure && !strings.HasPrefix(cfg.CookieName, "__Host-") {
		fail("COOKIE_NAME: %q must start with __Host- when COOKIE_SECURE is true", cfg.CookieName)
	}

	cfg.SessionIdle = parseDuration(get, "SESSION_IDLE", cfg.SessionIdle, fail)
	cfg.SessionMax = parseDuration(get, "SESSION_MAX", cfg.SessionMax, fail)
	if cfg.SessionIdle > cfg.SessionMax {
		fail("SESSION_IDLE (%s) must not be longer than SESSION_MAX (%s)", cfg.SessionIdle, cfg.SessionMax)
	}

	// Only the e2e stack raises it: all its browsers share one IP.
	if v := get("LOGIN_RATE_PER_MINUTE"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			fail("LOGIN_RATE_PER_MINUTE: %q is not a positive integer", v)
		} else {
			cfg.LoginRate = n
		}
	}

	if v := get("TRUSTED_PROXY_CIDRS"); v != "" {
		prefixes, err := ParseCIDRs(v)
		if err != nil {
			fail("TRUSTED_PROXY_CIDRS: %v", err)
		}
		cfg.TrustedProxies = prefixes
	}

	// Google is optional. A half-configured Google is a mistake.
	switch {
	case cfg.Google.ClientID == "" && cfg.Google.ClientSecret == "":
	case cfg.Google.ClientID == "" || cfg.Google.ClientSecret == "":
		fail("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together")
	case len(cfg.Google.StateSecret) < 32:
		fail("OAUTH_STATE_SECRET must have at least 32 characters when Google sign-in is enabled")
	}

	if v := get("LOG_LEVEL"); v != "" {
		if err := cfg.LogLevel.UnmarshalText([]byte(v)); err != nil {
			fail("LOG_LEVEL: %q is not a log level (debug, info, warn, error)", v)
		}
	}

	if len(errs) > 0 {
		return Config{}, fmt.Errorf("invalid configuration: %w", errors.Join(errs...))
	}
	return cfg, nil
}

// ParseCIDRs parses a comma separated list of CIDRs or single IPs.
func ParseCIDRs(s string) ([]netip.Prefix, error) {
	var out []netip.Prefix
	for part := range strings.SplitSeq(s, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		if p, err := netip.ParsePrefix(part); err == nil {
			out = append(out, p.Masked())
			continue
		}
		addr, err := netip.ParseAddr(part)
		if err != nil {
			return nil, fmt.Errorf("%q is not a CIDR or an IP address", part)
		}
		out = append(out, netip.PrefixFrom(addr, addr.BitLen()))
	}
	return out, nil
}

func parseDuration(get func(string) string, key string, def time.Duration, fail func(string, ...any)) time.Duration {
	v := get(key)
	if v == "" {
		return def
	}
	d, err := time.ParseDuration(v)
	if err != nil || d <= 0 {
		fail("%s: %q is not a positive duration (for example 12h)", key, v)
		return def
	}
	return d
}
