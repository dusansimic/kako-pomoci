// Package db opens the PostgreSQL connection pool and runs transactions.
package db

import (
	"context"
	"errors"
	"fmt"
	"time"

	pgxdecimal "github.com/jackc/pgx-shopspring-decimal"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
)

// ErrTypesMissing means the database has no enum types yet, so the migrations
// did not run.
var ErrTypesMissing = errors.New("database types missing")

// enumTypes are the custom PostgreSQL types the pool registers on every new
// connection. The "_" prefix is the array type of an enum.
var enumTypes = []string{
	"user_role", "_user_role",
	"emergency_status", "_emergency_status",
	"location_kind", "_location_kind",
	"site_status", "_site_status",
	"priority", "_priority",
	"request_status", "_request_status",
	"movement_kind", "_movement_kind",
	"volunteer_need_status", "_volunteer_need_status",
}

// NewPool creates a pgx pool for the given connection string
// (for example DATABASE_URL) and checks that the database answers.
func NewPool(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}
	cfg.MaxConns = 10
	cfg.MinConns = 1
	cfg.MaxConnLifetime = time.Hour
	cfg.MaxConnLifetimeJitter = 5 * time.Minute
	cfg.MaxConnIdleTime = 15 * time.Minute
	cfg.HealthCheckPeriod = time.Minute
	cfg.AfterConnect = AfterConnect

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("create pool: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}
	return pool, nil
}

// AfterConnect prepares a new connection: numeric <-> decimal.Decimal and the
// enum types (with their array types) so enums and enum arrays encode and decode.
func AfterConnect(ctx context.Context, conn *pgx.Conn) error {
	pgxdecimal.Register(conn.TypeMap())

	types, err := conn.LoadTypes(ctx, enumTypes)
	if err != nil {
		return fmt.Errorf("load enum types: %w", err)
	}
	conn.TypeMap().RegisterTypes(types)

	// LoadTypes skips unknown names without an error. That happens when the
	// migrations have not run yet. Fail so the pool discards the connection and
	// opens a new one later, instead of keeping a connection without the types.
	for _, name := range enumTypes {
		if _, ok := conn.TypeMap().TypeForName(name); !ok {
			return fmt.Errorf("%w: type %q (run the migrations)", ErrTypesMissing, name)
		}
	}
	return nil
}

// WithTx runs fn in a transaction. It commits when fn returns nil and rolls
// back on an error or a panic.
func WithTx(ctx context.Context, pool *pgxpool.Pool, fn func(q *sqlc.Queries) error) (err error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer func() {
		if p := recover(); p != nil {
			_ = tx.Rollback(ctx)
			panic(p)
		}
		if err != nil {
			if rbErr := tx.Rollback(ctx); rbErr != nil && !errors.Is(rbErr, pgx.ErrTxClosed) {
				err = errors.Join(err, fmt.Errorf("rollback: %w", rbErr))
			}
		}
	}()

	if err = fn(sqlc.New(tx)); err != nil {
		return err
	}
	if err = tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit tx: %w", err)
	}
	return nil
}
