// Package httpserver builds the HTTP handler and runs the server.
package httpserver

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/netip"
	"time"

	connect "connectrpc.com/connect/v2"
	"connectrpc.com/connect/v2/connecthttp"
	"connectrpc.com/validate"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/markbates/goth"

	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
	"github.com/dusansimic/kako-pomoci/backend/internal/config"
	"github.com/dusansimic/kako-pomoci/backend/internal/interceptor"
	"github.com/dusansimic/kako-pomoci/backend/internal/netutil"
	"github.com/dusansimic/kako-pomoci/backend/internal/service"
)

const (
	shutdownTimeout = 15 * time.Second
	readyzTimeout   = 2 * time.Second
	loginFailURL    = "/prijava?greska=nalog"
)

// GoogleHooks replace the goth calls of the Google sign-in handlers. Tests
// use them to fake Google. Production code leaves them nil.
type GoogleHooks struct {
	Begin    func(w http.ResponseWriter, r *http.Request)
	Complete func(w http.ResponseWriter, r *http.Request) (goth.User, error)
}

// Options are the dependencies of the handler.
type Options struct {
	Config config.Config
	Pool   *pgxpool.Pool // nil is allowed in tests that touch no database
	Log    *slog.Logger  // nil discards logs

	// SPA serves the web app for every path that no other route handles.
	// P8 sets it (embedded dist with index.html fallback). Nil in development,
	// where Vite serves the web app and proxies /api and /auth to this server.
	SPA http.Handler

	// Google overrides the goth hooks. Setting it also enables the routes.
	Google *GoogleHooks
}

// NewHandler returns the root HTTP handler of the application.
func NewHandler(opts Options) http.Handler {
	log := opts.Log
	if log == nil {
		log = slog.New(slog.NewTextHandler(io.Discard, nil))
	}
	cfg := opts.Config

	sessions := auth.NewSessions(opts.Pool, nonZero(cfg.SessionIdle, config.DefaultSessionIdle), nonZero(cfg.SessionMax, config.DefaultSessionMax))
	cookies := auth.Cookies{Name: nonEmpty(cfg.CookieName, config.DefaultCookieName), Secure: cfg.CookieSecure}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", healthz)
	mux.HandleFunc("GET /readyz", readyz(opts.Pool))

	// Connect under /api/. Interceptor order: recover, log, auth, validate;
	// the error mapper is innermost so handler errors are mapped before logging.
	server := connect.NewServer(
		interceptor.Recover(log),
		interceptor.Logging(log),
		interceptor.Auth(interceptor.AuthConfig{Sessions: sessions, Cookies: cookies, TrustedProxies: cfg.TrustedProxies}),
		validate.NewServerInterceptor(),
		interceptor.ErrorMapper(),
	)
	service.Register(server, service.Deps{
		Pool:     opts.Pool,
		Sessions: sessions,
		Cookies:  cookies,
		Limiter:  loginLimiter(cfg),
		Log:      log,
	})
	rpcMux := http.NewServeMux()
	connecthttp.Mount(rpcMux, server)
	mux.Handle("/api/", http.StripPrefix("/api", rpcMux))

	registerGoogle(mux, opts, sessions, cookies, log)

	if opts.SPA != nil {
		mux.Handle("/", opts.SPA)
	}

	// CSRF protection: rejects cross-origin state-changing browser requests.
	cop := http.NewCrossOriginProtection()
	if cfg.PublicBaseURL != "" {
		// Behind the Vite dev proxy the Host header differs from the Origin.
		_ = cop.AddTrustedOrigin(cfg.PublicBaseURL)
	}
	return cop.Handler(mux)
}

func registerGoogle(mux *http.ServeMux, opts Options, sessions *auth.Sessions, cookies auth.Cookies, log *slog.Logger) {
	cfg := opts.Config

	var hooks GoogleHooks
	switch {
	case opts.Google != nil:
		hooks = *opts.Google
	case cfg.GoogleEnabled():
		hooks.Begin, hooks.Complete = auth.SetupGoogle(auth.GoogleSettings{
			ClientID:     cfg.Google.ClientID,
			ClientSecret: cfg.Google.ClientSecret,
			CallbackURL:  cfg.CallbackURL(),
			StateSecret:  cfg.Google.StateSecret,
			CookieSecure: cfg.CookieSecure,
		})
	default:
		// Google is off: send the user back to the login page with an error.
		off := func(w http.ResponseWriter, r *http.Request) { http.Redirect(w, r, loginFailURL, http.StatusSeeOther) }
		mux.HandleFunc("GET /auth/google", off)
		mux.HandleFunc("GET /auth/google/callback", off)
		return
	}

	g := &auth.GoogleHandlers{
		Pool:     opts.Pool,
		Sessions: sessions,
		Cookies:  cookies,
		ClientIP: func(r *http.Request) netip.Addr {
			return netutil.ClientIP(r.RemoteAddr, r.Header.Get("X-Forwarded-For"), cfg.TrustedProxies)
		},
		Log:      log,
		Begin:    hooks.Begin,
		Complete: hooks.Complete,
	}
	mux.HandleFunc("GET /auth/google", g.Start)
	mux.HandleFunc("GET /auth/google/callback", g.Callback)
}

func healthz(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	_, _ = fmt.Fprint(w, "ok")
}

// readyz answers 200 when the database answers a ping.
func readyz(pool *pgxpool.Pool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		if pool == nil {
			http.Error(w, "database not configured", http.StatusServiceUnavailable)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), readyzTimeout)
		defer cancel()
		if err := pool.Ping(ctx); err != nil {
			http.Error(w, "database not ready", http.StatusServiceUnavailable)
			return
		}
		_, _ = fmt.Fprint(w, "ok")
	}
}

// Run serves handler on addr until ctx is done, then shuts down gracefully.
// The server speaks HTTP/1.1 and unencrypted HTTP/2 (h2c).
func Run(ctx context.Context, addr string, handler http.Handler, log *slog.Logger) error {
	protocols := new(http.Protocols)
	protocols.SetHTTP1(true)
	protocols.SetUnencryptedHTTP2(true)

	srv := &http.Server{
		Addr:              addr,
		Handler:           handler,
		Protocols:         protocols,
		ReadHeaderTimeout: 10 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		log.Info("server listening", "addr", addr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
	}

	log.Info("shutting down")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		return fmt.Errorf("shutdown: %w", err)
	}
	return nil
}

func nonZero(d, def time.Duration) time.Duration {
	if d == 0 {
		return def
	}
	return d
}

func nonEmpty(s, def string) string {
	if s == "" {
		return def
	}
	return s
}

// loginLimiter builds the login rate limiter from the configuration.
func loginLimiter(cfg config.Config) *auth.LoginLimiter {
	if cfg.LoginRate > 0 {
		return auth.NewLoginLimiterRate(cfg.LoginRate)
	}
	return auth.NewLoginLimiter()
}
