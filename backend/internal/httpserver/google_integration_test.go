//go:build integration

package httpserver_test

import (
	"context"
	"errors"
	"net/http"
	"testing"

	connect "connectrpc.com/connect/v2"
	"github.com/markbates/goth"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/httpserver"
	"github.com/dusansimic/kako-pomoci/backend/internal/testutil"
)

// TestGoogleCallback runs the real callback handler with a fake goth.
func TestGoogleCallback(t *testing.T) {
	t.Parallel()
	ctx := context.Background()

	var next goth.User
	var nextErr error
	s := testutil.NewServer(t, func(o *httpserver.Options) {
		o.Google = &httpserver.GoogleHooks{
			Begin: func(w http.ResponseWriter, r *http.Request) {
				http.Redirect(w, r, "https://accounts.google.example/auth", http.StatusTemporaryRedirect)
			},
			Complete: func(http.ResponseWriter, *http.Request) (goth.User, error) { return next, nextErr },
		}
	})
	user := s.CreateUser(t, "gwen", sqlc.UserRoleCoordinator) // email gwen@example.org

	// callback returns the status and the Location header of the callback.
	callback := func(t *testing.T, c *testutil.Client) (int, string) {
		t.Helper()
		resp, err := c.HTTP.Get(s.URL + "/auth/google/callback?code=x&state=y")
		if err != nil {
			t.Fatal(err)
		}
		_ = resp.Body.Close()
		return resp.StatusCode, resp.Header.Get("Location")
	}

	t.Run("start redirects to the provider", func(t *testing.T) {
		resp, err := s.NewClient(t).HTTP.Get(s.URL + "/auth/google")
		if err != nil {
			t.Fatal(err)
		}
		_ = resp.Body.Close()
		if resp.StatusCode != http.StatusTemporaryRedirect {
			t.Fatalf("status = %d", resp.StatusCode)
		}
	})

	t.Run("verified email links the identity and signs in", func(t *testing.T) {
		next = goth.User{UserID: "g-123", Email: "Gwen@Example.org", RawData: map[string]any{"verified_email": true}}
		nextErr = nil
		c := s.NewClient(t)
		status, location := callback(t, c)
		if status != http.StatusSeeOther || location != "/panel" {
			t.Fatalf("status=%d location=%q", status, location)
		}
		me, err := c.Auth.Me(ctx, &kakopomociv1.MeRequest{})
		if err != nil || me.GetUser().GetUsername() != "gwen" || !me.GetUser().GetGoogleLinked() {
			t.Fatalf("me = %v err=%v", me, err)
		}
	})

	t.Run("known identity signs in without email", func(t *testing.T) {
		next = goth.User{UserID: "g-123"}
		c := s.NewClient(t)
		if _, location := callback(t, c); location != "/panel" {
			t.Fatalf("location = %q", location)
		}
		if _, err := c.Auth.Me(ctx, &kakopomociv1.MeRequest{}); err != nil {
			t.Fatal(err)
		}
	})

	t.Run("unknown account is rejected", func(t *testing.T) {
		next = goth.User{UserID: "g-999", Email: "stranger@example.org", RawData: map[string]any{"verified_email": true}}
		c := s.NewClient(t)
		if _, location := callback(t, c); location != "/prijava?greska=nalog" {
			t.Fatalf("location = %q", location)
		}
		_, err := c.Auth.Me(ctx, &kakopomociv1.MeRequest{})
		wantCode(t, err, connect.CodeUnauthenticated)
	})

	t.Run("provider error is rejected", func(t *testing.T) {
		nextErr = errors.New("state mismatch")
		defer func() { nextErr = nil }()
		if _, location := callback(t, s.NewClient(t)); location != "/prijava?greska=nalog" {
			t.Fatalf("location = %q", location)
		}
	})

	t.Run("disabled user is rejected", func(t *testing.T) {
		exec(t, s, `UPDATE users SET disabled_at = now() WHERE id = $1`, user.ID)
		next = goth.User{UserID: "g-123"}
		c := s.NewClient(t)
		if _, location := callback(t, c); location != "/prijava?greska=nalog" {
			t.Fatalf("location = %q", location)
		}
		_, err := c.Auth.Me(ctx, &kakopomociv1.MeRequest{})
		wantCode(t, err, connect.CodeUnauthenticated)
	})
}

func TestGoogleDisabledRedirects(t *testing.T) {
	t.Parallel()
	s := testutil.NewServer(t) // no Google settings
	resp, err := s.NewClient(t).HTTP.Get(s.URL + "/auth/google")
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusSeeOther || resp.Header.Get("Location") != "/prijava?greska=nalog" {
		t.Fatalf("status=%d location=%q", resp.StatusCode, resp.Header.Get("Location"))
	}
}
