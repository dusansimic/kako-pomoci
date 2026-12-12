//go:build integration

// Package testutil holds helpers for integration tests.
//
// A package starts one PostgreSQL 18 container in TestMain (see [Run]). The
// migrations run once into a template database. Each test then gets its own
// copy with [NewDB], so tests are isolated and can run in parallel.
package testutil

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/testcontainers/testcontainers-go"
	tcpostgres "github.com/testcontainers/testcontainers-go/modules/postgres"

	"github.com/dusansimic/kako-pomoci/backend/internal/db"
)

const (
	postgresImage = "postgres:18"
	templateDB    = "kp_template"
)

// adminURL points to the maintenance database "postgres" of the container.
var adminURL string

// Run starts the container, builds the template database, runs the tests and
// stops the container. Use it from TestMain:
//
//	func TestMain(m *testing.M) { os.Exit(testutil.Run(m)) }
func Run(m *testing.M) int {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()

	ctr, err := tcpostgres.Run(ctx, postgresImage,
		tcpostgres.WithDatabase(templateDB),
		tcpostgres.WithUsername("kp"),
		tcpostgres.WithPassword("kp"),
		tcpostgres.BasicWaitStrategies(),
	)
	if err != nil {
		fmt.Fprintln(os.Stderr, "testutil: start postgres container:", err)
		return 1
	}
	defer func() {
		if err := testcontainers.TerminateContainer(ctr); err != nil {
			fmt.Fprintln(os.Stderr, "testutil: stop container:", err)
		}
	}()

	templateURL, err := ctr.ConnectionString(ctx, "sslmode=disable")
	if err != nil {
		fmt.Fprintln(os.Stderr, "testutil: connection string:", err)
		return 1
	}
	if adminURL, err = withDatabase(templateURL, "postgres"); err != nil {
		fmt.Fprintln(os.Stderr, "testutil:", err)
		return 1
	}

	if err := migrateTemplate(ctx, templateURL); err != nil {
		fmt.Fprintln(os.Stderr, "testutil: migrate template:", err)
		return 1
	}

	return m.Run()
}

func migrateTemplate(ctx context.Context, templateURL string) error {
	sqlDB, err := db.OpenSQL(templateURL)
	if err != nil {
		return err
	}
	// Close before tests run: CREATE DATABASE ... TEMPLATE needs zero connections.
	defer func() { _ = sqlDB.Close() }()
	return db.MigrateUp(ctx, sqlDB)
}

// NewDB creates an isolated database from the template and returns a pool for
// it. The database is dropped when the test ends.
func NewDB(t testing.TB) *pgxpool.Pool {
	t.Helper()
	ctx := context.Background()

	name := "t_" + randomHex(6)
	admin, err := pgx.Connect(ctx, adminURL)
	if err != nil {
		t.Fatalf("connect admin: %v", err)
	}
	defer func() { _ = admin.Close(ctx) }()

	if _, err := admin.Exec(ctx, fmt.Sprintf("CREATE DATABASE %s TEMPLATE %s", name, templateDB)); err != nil {
		t.Fatalf("create database %s: %v", name, err)
	}

	testURL, err := withDatabase(adminURL, name)
	if err != nil {
		t.Fatal(err)
	}
	pool, err := db.NewPool(ctx, testURL)
	if err != nil {
		t.Fatalf("open pool: %v", err)
	}

	t.Cleanup(func() {
		pool.Close()
		conn, err := pgx.Connect(ctx, adminURL)
		if err != nil {
			t.Errorf("connect admin for cleanup: %v", err)
			return
		}
		defer func() { _ = conn.Close(ctx) }()
		if _, err := conn.Exec(ctx, fmt.Sprintf("DROP DATABASE IF EXISTS %s WITH (FORCE)", name)); err != nil {
			t.Errorf("drop database %s: %v", name, err)
		}
	})
	return pool
}

// NewEmptyDatabaseURL creates a database without any migration and returns its
// connection string. The database is dropped when the test ends.
func NewEmptyDatabaseURL(t testing.TB) string {
	t.Helper()
	ctx := context.Background()
	name := "t_" + randomHex(6)
	admin, err := pgx.Connect(ctx, adminURL)
	if err != nil {
		t.Fatalf("connect admin: %v", err)
	}
	defer func() { _ = admin.Close(ctx) }()
	if _, err := admin.Exec(ctx, "CREATE DATABASE "+name); err != nil {
		t.Fatalf("create database %s: %v", name, err)
	}
	t.Cleanup(func() {
		conn, err := pgx.Connect(ctx, adminURL)
		if err != nil {
			t.Errorf("connect admin for cleanup: %v", err)
			return
		}
		defer func() { _ = conn.Close(ctx) }()
		if _, err := conn.Exec(ctx, "DROP DATABASE IF EXISTS "+name+" WITH (FORCE)"); err != nil {
			t.Errorf("drop database %s: %v", name, err)
		}
	})
	u, err := withDatabase(adminURL, name)
	if err != nil {
		t.Fatal(err)
	}
	return u
}

func withDatabase(rawURL, name string) (string, error) {
	u, err := url.Parse(rawURL)
	if err != nil {
		return "", fmt.Errorf("parse url: %w", err)
	}
	u.Path = "/" + name
	return u.String(), nil
}

func randomHex(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b)
}
