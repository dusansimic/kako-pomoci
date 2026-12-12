//go:build integration

package testutil

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/netip"
	"net/url"
	"testing"

	connect "connectrpc.com/connect/v2"
	"connectrpc.com/connect/v2/connecthttp"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1/kakopomociv1connect"
	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
	"github.com/dusansimic/kako-pomoci/backend/internal/config"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/httpserver"
)

// TestPassword is the password of users made with [Server.CreateUser].
const TestPassword = "test-password-123"

// Server is a full application (real handler stack, real database) behind an
// httptest server.
type Server struct {
	URL      string
	Pool     *pgxpool.Pool
	Config   config.Config
	Sessions *auth.Sessions
}

// NewServer starts the application on a fresh database. Each option may
// change the handler options before the handler is built.
func NewServer(t testing.TB, opts ...func(*httpserver.Options)) *Server {
	t.Helper()
	pool := NewDB(t)

	cfg := config.Config{
		PublicBaseURL: "http://localhost",
		CookieName:    config.DefaultCookieName,
		SessionIdle:   config.DefaultSessionIdle,
		SessionMax:    config.DefaultSessionMax,
	}
	o := httpserver.Options{
		Config: cfg,
		Pool:   pool,
		Log:    slog.New(slog.NewTextHandler(io.Discard, nil)),
	}
	for _, fn := range opts {
		fn(&o)
	}

	ts := httptest.NewServer(httpserver.NewHandler(o))
	t.Cleanup(ts.Close)
	return &Server{
		URL:      ts.URL,
		Pool:     pool,
		Config:   o.Config,
		Sessions: auth.NewSessions(pool, o.Config.SessionIdle, o.Config.SessionMax),
	}
}

// CreateUser inserts an enabled user with [TestPassword].
func (s *Server) CreateUser(t testing.TB, username string, role sqlc.UserRole) sqlc.User {
	t.Helper()
	hash, err := auth.HashPassword(TestPassword)
	if err != nil {
		t.Fatal(err)
	}
	u, err := sqlc.New(s.Pool).CreateUser(context.Background(), sqlc.CreateUserParams{
		Username:     username,
		Email:        username + "@example.org",
		DisplayName:  username,
		Role:         role,
		PasswordHash: &hash,
	})
	if err != nil {
		t.Fatalf("create user %s: %v", username, err)
	}
	return u
}

// SessionCookie creates a session directly in the database and returns the
// value for a Cookie request header. It skips Login and its rate limit.
func (s *Server) SessionCookie(t testing.TB, userID uuid.UUID) string {
	t.Helper()
	token, _, err := s.Sessions.Create(context.Background(), sqlc.New(s.Pool), userID, netip.MustParseAddr("127.0.0.1"), "test")
	if err != nil {
		t.Fatalf("create session: %v", err)
	}
	return s.Config.CookieName + "=" + token
}

// Client is a Connect client with a cookie jar.
type Client struct {
	HTTP      *http.Client
	Conn      *connect.Client
	Meta      kakopomociv1connect.MetaServiceClient
	Auth      kakopomociv1connect.AuthServiceClient
	Admin     kakopomociv1connect.AdminServiceClient
	Public    kakopomociv1connect.PublicServiceClient
	Emergency kakopomociv1connect.EmergencyServiceClient
	Location  kakopomociv1connect.LocationServiceClient
	Supply    kakopomociv1connect.SupplyServiceClient
	Volunteer kakopomociv1connect.VolunteerServiceClient
	serverURL string
}

// NewClient returns an anonymous client.
func (s *Server) NewClient(t testing.TB) *Client {
	t.Helper()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	httpClient := &http.Client{
		Jar: jar,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	conn := connect.NewClient(connecthttp.NewTransport(httpClient, s.URL+"/api"))
	return &Client{
		HTTP:      httpClient,
		Conn:      conn,
		Meta:      kakopomociv1connect.NewMetaServiceClient(conn),
		Auth:      kakopomociv1connect.NewAuthServiceClient(conn),
		Admin:     kakopomociv1connect.NewAdminServiceClient(conn),
		Public:    kakopomociv1connect.NewPublicServiceClient(conn),
		Emergency: kakopomociv1connect.NewEmergencyServiceClient(conn),
		Location:  kakopomociv1connect.NewLocationServiceClient(conn),
		Supply:    kakopomociv1connect.NewSupplyServiceClient(conn),
		Volunteer: kakopomociv1connect.NewVolunteerServiceClient(conn),
		serverURL: s.URL,
	}
}

// LoginAs signs in with [TestPassword] and returns the client.
func (s *Server) LoginAs(t testing.TB, username string) *Client {
	t.Helper()
	c := s.NewClient(t)
	if _, err := c.Auth.Login(context.Background(), &kakopomociv1.LoginRequest{Login: username, Password: TestPassword}); err != nil {
		t.Fatalf("login as %s: %v", username, err)
	}
	return c
}

// Cookie returns the named cookie that the client holds, or nil.
func (c *Client) Cookie(name string) *http.Cookie {
	u, err := url.Parse(c.serverURL)
	if err != nil {
		return nil
	}
	for _, ck := range c.HTTP.Jar.Cookies(u) {
		if ck.Name == name {
			return ck
		}
	}
	return nil
}
