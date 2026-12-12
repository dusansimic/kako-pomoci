// Command kakopomoci is the kako-pomoci server and its admin tooling.
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/dusansimic/kako-pomoci/backend/internal/config"
	"github.com/dusansimic/kako-pomoci/backend/internal/db"
	"github.com/dusansimic/kako-pomoci/backend/internal/httpserver"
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

	handler := httpserver.NewHandler(httpserver.Options{Config: cfg, Pool: pool, Log: log})
	return httpserver.Run(ctx, cfg.HTTPAddr, handler, log)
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
