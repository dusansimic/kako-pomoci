// Command kakopomoci is the kako-pomoci server and its admin tooling.
package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/dusansimic/kako-pomoci/backend/internal/httpserver"
)

const defaultAPIPort = "8080"

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "error:", err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 0 {
		usage()
		return fmt.Errorf("missing subcommand")
	}

	switch args[0] {
	case "migrate":
		return migrate(args[1:])
	case "serve":
		return serve()
	case "help", "-h", "--help":
		usage()
		return nil
	default:
		usage()
		return fmt.Errorf("unknown subcommand %q", args[0])
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: kakopomoci <command>\n\ncommands:\n  serve                     start the HTTP server\n  migrate up|down|status   manage database migrations (needs DATABASE_URL)")
}

func serve() error {
	log := slog.New(slog.NewJSONHandler(os.Stderr, nil))

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	return httpserver.Run(ctx, ":"+apiPort(), httpserver.NewHandler(), log)
}

func apiPort() string {
	if p := os.Getenv("API_PORT"); p != "" {
		return p
	}
	return defaultAPIPort
}
