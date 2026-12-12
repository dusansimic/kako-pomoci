//go:build integration

package auth_test

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/testutil"
)

func TestMain(m *testing.M) { os.Exit(testutil.Run(m)) }

func TestResolveIdentity(t *testing.T) {
	t.Parallel()
	ctx := context.Background()
	pool := testutil.NewDB(t)
	q := sqlc.New(pool)

	mk := func(username string) sqlc.User {
		u, err := q.CreateUser(ctx, sqlc.CreateUserParams{
			Username: username, Email: username + "@example.org", DisplayName: username, Role: sqlc.UserRoleCoordinator,
		})
		if err != nil {
			t.Fatal(err)
		}
		return u
	}
	google := func(subject, email string, verified bool) auth.Identity {
		return auth.Identity{Provider: auth.ProviderGoogle, Subject: subject, Email: email, EmailVerified: verified}
	}
	identityCount := func(subject string) int {
		var n int
		if err := pool.QueryRow(ctx, `SELECT count(*) FROM user_identities WHERE provider='google' AND subject=$1`, subject).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}

	anna := mk("anna")
	boris := mk("boris")
	carl := mk("carl")

	t.Run("verified email links the identity", func(t *testing.T) {
		got, err := auth.ResolveIdentity(ctx, q, google("s-anna", "ANNA@example.org", true))
		if err != nil || got.ID != anna.ID {
			t.Fatalf("got %v err=%v", got.ID, err)
		}
		if identityCount("s-anna") != 1 {
			t.Fatal("identity must be inserted")
		}
	})

	t.Run("identity hit needs no email", func(t *testing.T) {
		got, err := auth.ResolveIdentity(ctx, q, google("s-anna", "", false))
		if err != nil || got.ID != anna.ID {
			t.Fatalf("got %v err=%v", got.ID, err)
		}
	})

	t.Run("identity hit wins over a different email", func(t *testing.T) {
		got, err := auth.ResolveIdentity(ctx, q, google("s-anna", "boris@example.org", true))
		if err != nil || got.ID != anna.ID {
			t.Fatalf("got %v err=%v", got.ID, err)
		}
	})

	t.Run("unverified email is rejected", func(t *testing.T) {
		_, err := auth.ResolveIdentity(ctx, q, google("s-boris", "boris@example.org", false))
		if !errors.Is(err, auth.ErrNoAccount) {
			t.Fatalf("err = %v", err)
		}
		if identityCount("s-boris") != 0 {
			t.Fatal("no identity may be inserted")
		}
	})

	t.Run("no match is rejected", func(t *testing.T) {
		_, err := auth.ResolveIdentity(ctx, q, google("s-x", "nobody@example.org", true))
		if !errors.Is(err, auth.ErrNoAccount) {
			t.Fatalf("err = %v", err)
		}
		_, err = auth.ResolveIdentity(ctx, q, google("s-y", "", true))
		if !errors.Is(err, auth.ErrNoAccount) {
			t.Fatalf("empty email: err = %v", err)
		}
		_, err = auth.ResolveIdentity(ctx, q, auth.Identity{Provider: auth.ProviderGoogle, Email: "boris@example.org", EmailVerified: true})
		if !errors.Is(err, auth.ErrNoAccount) {
			t.Fatalf("empty subject: err = %v", err)
		}
	})

	t.Run("a second subject for a linked user is rejected", func(t *testing.T) {
		_, err := auth.ResolveIdentity(ctx, q, google("s-anna-2", "anna@example.org", true))
		if !errors.Is(err, auth.ErrNoAccount) {
			t.Fatalf("err = %v", err)
		}
		if identityCount("s-anna-2") != 0 {
			t.Fatal("no identity may be inserted")
		}
	})

	t.Run("disabled user is rejected", func(t *testing.T) {
		if _, err := auth.ResolveIdentity(ctx, q, google("s-carl", "carl@example.org", true)); err != nil {
			t.Fatal(err)
		}
		if _, err := q.SetUserDisabled(ctx, sqlc.SetUserDisabledParams{ID: carl.ID, Disabled: true}); err != nil {
			t.Fatal(err)
		}
		// Linked identity of a disabled user.
		if _, err := auth.ResolveIdentity(ctx, q, google("s-carl", "carl@example.org", true)); !errors.Is(err, auth.ErrNoAccount) {
			t.Fatalf("linked: err = %v", err)
		}
		// Never linked, disabled user, verified email.
		if _, err := q.SetUserDisabled(ctx, sqlc.SetUserDisabledParams{ID: boris.ID, Disabled: true}); err != nil {
			t.Fatal(err)
		}
		if _, err := auth.ResolveIdentity(ctx, q, google("s-boris", "boris@example.org", true)); !errors.Is(err, auth.ErrNoAccount) {
			t.Fatalf("unlinked: err = %v", err)
		}
		if identityCount("s-boris") != 0 {
			t.Fatal("no identity may be inserted for a disabled user")
		}
	})
}
