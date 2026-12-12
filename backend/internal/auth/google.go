package auth

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/netip"
	"strings"
	"time"

	"github.com/gorilla/sessions"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/markbates/goth"
	"github.com/markbates/goth/gothic"
	"github.com/markbates/goth/providers/google"

	"github.com/dusansimic/kako-pomoci/backend/internal/db"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
)

// ProviderGoogle is the provider name stored in user_identities.
const ProviderGoogle = "google"

// ErrNoAccount means no active user matches the external identity. There is
// no self sign-up.
var ErrNoAccount = errors.New("auth: no matching account")

// Identity is what an external provider says about a signed-in person.
type Identity struct {
	Provider      string
	Subject       string
	Email         string
	EmailVerified bool
}

// ResolveIdentity finds the active user for id. Order:
//  1. an existing user_identities row (provider, subject);
//  2. a user with the same e-mail, when the provider verified the e-mail. The
//     identity is linked (inserted) then.
//
// A disabled user, an unverified e-mail and no match all give [ErrNoAccount].
// A user who is already linked to another subject of the same provider is
// also rejected. q should run in a transaction.
func ResolveIdentity(ctx context.Context, q *sqlc.Queries, id Identity) (sqlc.User, error) {
	if id.Provider == "" || id.Subject == "" {
		return sqlc.User{}, ErrNoAccount
	}

	// GetUserByIdentity returns active users only. A disabled user with a
	// linked identity therefore falls through; the e-mail step below checks
	// the disabled flag again.
	user, err := q.GetUserByIdentity(ctx, sqlc.GetUserByIdentityParams{Provider: id.Provider, Subject: id.Subject})
	switch {
	case err == nil:
		return user, nil
	case !errors.Is(err, pgx.ErrNoRows):
		return sqlc.User{}, fmt.Errorf("get user by identity: %w", err)
	}

	if !id.EmailVerified || strings.TrimSpace(id.Email) == "" {
		return sqlc.User{}, ErrNoAccount
	}
	user, err = q.GetUserByEmail(ctx, id.Email)
	if errors.Is(err, pgx.ErrNoRows) {
		return sqlc.User{}, ErrNoAccount
	}
	if err != nil {
		return sqlc.User{}, fmt.Errorf("get user by email: %w", err)
	}
	if user.DisabledAt != nil {
		return sqlc.User{}, ErrNoAccount
	}

	existing, err := q.ListUserIdentities(ctx, user.ID)
	if err != nil {
		return sqlc.User{}, fmt.Errorf("list identities: %w", err)
	}
	for _, e := range existing {
		if e.Provider == id.Provider && e.Subject != id.Subject {
			return sqlc.User{}, ErrNoAccount
		}
	}

	if _, err := q.CreateUserIdentity(ctx, sqlc.CreateUserIdentityParams{
		UserID:   user.ID,
		Provider: id.Provider,
		Subject:  id.Subject,
		Email:    id.Email,
	}); err != nil {
		return sqlc.User{}, fmt.Errorf("link identity: %w", err)
	}
	return user, nil
}

// GoogleHandlers serve /auth/google and /auth/google/callback.
type GoogleHandlers struct {
	Pool     *pgxpool.Pool
	Sessions *Sessions
	Cookies  Cookies
	ClientIP func(r *http.Request) netip.Addr // client IP of the request
	Log      *slog.Logger

	// Begin and Complete wrap goth. Tests replace them with fakes.
	Begin    func(w http.ResponseWriter, r *http.Request)
	Complete func(w http.ResponseWriter, r *http.Request) (goth.User, error)
}

// GoogleSettings configures the goth Google provider.
type GoogleSettings struct {
	ClientID     string
	ClientSecret string
	CallbackURL  string
	StateSecret  string
	CookieSecure bool
}

// SetupGoogle registers the Google provider in goth and sets the gothic
// session store (a signed and encrypted cookie store keyed by StateSecret).
// goth and gothic keep global state, so call it once at startup. It returns
// the Begin and Complete functions for [GoogleHandlers].
func SetupGoogle(s GoogleSettings) (begin func(http.ResponseWriter, *http.Request), complete func(http.ResponseWriter, *http.Request) (goth.User, error)) {
	goth.UseProviders(google.New(s.ClientID, s.ClientSecret, s.CallbackURL, "email", "profile"))

	blockKey := sha256.Sum256([]byte("kakopomoci-oauth-state:" + s.StateSecret))
	store := sessions.NewCookieStore([]byte(s.StateSecret), blockKey[:])
	store.MaxAge(600) // the sign-in dance takes minutes at most
	store.Options.Path = "/auth"
	store.Options.HttpOnly = true
	store.Options.Secure = s.CookieSecure
	// Lax: the callback is a top-level GET navigation from Google.
	store.Options.SameSite = http.SameSiteLaxMode
	gothic.Store = store
	gothic.GetProviderName = func(*http.Request) (string, error) { return ProviderGoogle, nil }

	return gothic.BeginAuthHandler, gothic.CompleteUserAuth
}

// Start redirects to Google.
func (h *GoogleHandlers) Start(w http.ResponseWriter, r *http.Request) {
	h.Begin(w, r)
}

// Callback finishes the sign-in: it links the Google identity to an existing
// active user, creates a session, sets the cookie and redirects to /panel.
// Every failure redirects to /prijava?greska=nalog.
func (h *GoogleHandlers) Callback(w http.ResponseWriter, r *http.Request) {
	fail := func(msg string, err error) {
		h.Log.WarnContext(r.Context(), "google sign-in failed", "reason", msg, "err", err)
		http.Redirect(w, r, "/prijava?greska=nalog", http.StatusSeeOther)
	}

	gu, err := h.Complete(w, r)
	if err != nil {
		fail("complete auth", err)
		return
	}

	id := Identity{
		Provider:      ProviderGoogle,
		Subject:       gu.UserID,
		Email:         gu.Email,
		EmailVerified: rawBool(gu.RawData["verified_email"]) || rawBool(gu.RawData["email_verified"]),
	}

	var token string
	var expires time.Time
	err = db.WithTx(r.Context(), h.Pool, func(q *sqlc.Queries) error {
		user, err := ResolveIdentity(r.Context(), q, id)
		if err != nil {
			return err
		}
		tok, row, err := h.Sessions.Create(r.Context(), q, user.ID, h.ClientIP(r), truncate(r.UserAgent(), 512))
		if err != nil {
			return err
		}
		token, expires = tok, row.ExpiresAt
		return q.TouchUserLogin(r.Context(), user.ID)
	})
	if err != nil {
		fail("resolve account", err)
		return
	}

	http.SetCookie(w, h.Cookies.New(token, expires))
	http.Redirect(w, r, "/panel", http.StatusSeeOther)
}

func rawBool(v any) bool {
	switch b := v.(type) {
	case bool:
		return b
	case string:
		return b == "true"
	default:
		return false
	}
}

func truncate(s string, n int) string {
	if len(s) <= n {
		return s
	}
	return s[:n]
}
