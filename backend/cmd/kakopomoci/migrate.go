package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/signal"
	"syscall"

	"github.com/dusansimic/kako-pomoci/backend/internal/db"
)

// migrate runs `kakopomoci migrate up|down|status` against DATABASE_URL.
func migrate(args []string) error {
	if len(args) != 1 {
		return errors.New("usage: kakopomoci migrate up|down|status")
	}
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		return errors.New("DATABASE_URL is not set")
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	sqlDB, err := db.OpenSQL(url)
	if err != nil {
		return err
	}
	defer func() { _ = sqlDB.Close() }()

	switch args[0] {
	case "up":
		return db.MigrateUp(ctx, sqlDB)
	case "down":
		return db.MigrateDown(ctx, sqlDB)
	case "status":
		return db.MigrateStatus(ctx, sqlDB, os.Stdout)
	default:
		return fmt.Errorf("unknown migrate command %q (want up, down or status)", args[0])
	}
}
