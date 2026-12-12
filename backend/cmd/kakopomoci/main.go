// Command kakopomoci is the kako-pomoci server and its admin tooling.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"

	"github.com/dusansimic/kako-pomoci/backend/internal/config"
	"github.com/dusansimic/kako-pomoci/backend/internal/db"
	"github.com/dusansimic/kako-pomoci/backend/internal/httpserver"
	"github.com/dusansimic/kako-pomoci/backend/internal/webui"
)

const defaultAPIPort = config.DefaultAPIPort

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 0 {
		usage()
		return errors.New("missing subcommand")
	}

	switch args[0] {
	case "migrate":
		return migrate(args[1:])
	case "serve":
		return serve(args[1:])
	case "user":
		return userCmd(args[1:], os.Stdin, os.Stdout)
	case "seed":
		return seed(args[1:])
	case "healthcheck":
		return healthcheck()
	case "help", "-h", "--help":
		usage()
		return nil
	default:
		usage()
		return fmt.Errorf("unknown subcommand %q", args[0])
	}
}

func usage() {
	fmt.Fprint(os.Stderr, `usage: kakopomoci <command>

commands:
  serve [--migrate]         start the HTTP server (--migrate runs migrations first)
  migrate up|down|status    manage database migrations (needs DATABASE_URL)
  user create               create a panel user; the password comes from stdin
                            --role admin|coordinator --username U --email E [--display-name N]
  seed --demo               insert demo data (development and e2e only)
  healthcheck               GET /healthz on 127.0.0.1:$API_PORT, exit 0 or 1
`)
}

func newLogger(level slog.Level) *slog.Logger {
	return slog.New(slog.NewJSONHandler(os.Stderr, &slog.HandlerOptions{Level: level}))
}

func serve(args []string) error {
	fs := flag.NewFlagSet("serve", flag.ContinueOnError)
	migrateFirst := fs.Bool("migrate", false, "run database migrations before serving")
	if err := fs.Parse(args); err != nil {
		return err
	}

	cfg, err := config.Load(os.Getenv)
	if err != nil {
		return err
	}
	log := newLogger(cfg.LogLevel)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if *migrateFirst {
		if err := migrateUp(ctx, cfg.DatabaseURL); err != nil {
			return err
		}
		log.Info("migrations applied")
	}

	pool, err := db.NewPool(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	spa, err := spaHandler(os.Getenv("SERVE_SPA"), log)
	if err != nil {
		return err
	}
	handler := httpserver.NewHandler(httpserver.Options{Config: cfg, Pool: pool, Log: log, SPA: spa})
	return httpserver.Run(ctx, cfg.HTTPAddr, handler, log)
}

// spaHandler returns the embedded web app handler. mode is the value of
// SERVE_SPA: "" (auto: serve when a real web build is embedded), "true" or
// "false".
func spaHandler(mode string, log *slog.Logger) (http.Handler, error) {
	fsys, isReal := webui.Embedded()
	switch mode {
	case "":
		if !isReal {
			log.Info("no web build embedded, SPA is not served")
			return nil, nil
		}
	case "false", "0":
		return nil, nil
	case "true", "1":
		if fsys == nil {
			return nil, errors.New("SERVE_SPA is set but no web app is embedded")
		}
		if !isReal {
			log.Warn("SERVE_SPA is set but only the placeholder page is embedded")
		}
	default:
		return nil, fmt.Errorf("SERVE_SPA: %q is not true, false or empty", mode)
	}
	return webui.Handler(fsys, webui.BuildCSP(webui.DefaultCSPOptions())), nil
}

func migrateUp(ctx context.Context, url string) error {
	sqlDB, err := db.OpenSQL(url)
	if err != nil {
		return err
	}
	defer func() { _ = sqlDB.Close() }()
	return db.MigrateUp(ctx, sqlDB)
}

func apiPort() string {
	if p := os.Getenv("API_PORT"); p != "" {
		return p
	}
	return defaultAPIPort
}
