package auth

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"net/netip"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
)

// ErrNoSession means the token does not match a live session.
var ErrNoSession = errors.New("auth: no valid session")

// Principal is the signed-in user and the session of the current request.
type Principal struct {
	SessionID   uuid.UUID
	UserID      uuid.UUID
	Username    string
	Email       string
	DisplayName string
	Role        sqlc.UserRole
}

type principalKey struct{}

// WithPrincipal stores p in ctx.
func WithPrincipal(ctx context.Context, p *Principal) context.Context {
	return context.WithValue(ctx, principalKey{}, p)
}

// PrincipalFromContext returns the signed-in user, or nil for a public call.
func PrincipalFromContext(ctx context.Context) *Principal {
	p, _ := ctx.Value(principalKey{}).(*Principal)
	return p
}

// Sessions creates, finds and revokes sessions.
type Sessions struct {
	pool *pgxpool.Pool
	idle time.Duration
	max  time.Duration
	now  func() time.Time
}

// NewSessions returns a session manager. idle is the idle timeout, maxLife the
// absolute lifetime.
func NewSessions(pool *pgxpool.Pool, idle, maxLife time.Duration) *Sessions {
	return &Sessions{pool: pool, idle: idle, max: maxLife, now: time.Now}
}

// Idle returns the idle timeout.
func (s *Sessions) Idle() time.Duration { return s.idle }

// Create inserts a session for userID with q (a pool or a transaction) and
// returns the cookie token and the session row.
func (s *Sessions) Create(ctx context.Context, q *sqlc.Queries, userID uuid.UUID, ip netip.Addr, userAgent string) (string, sqlc.Session, error) {
	verifier, hash, err := NewVerifier()
	if err != nil {
		return "", sqlc.Session{}, err
	}

	var ipPtr *netip.Addr
	if ip.IsValid() {
		ipPtr = &ip
	}
	row, err := q.CreateSession(ctx, sqlc.CreateSessionParams{
		VerifierHash: hash,
		UserID:       userID,
		ExpiresAt:    s.now().Add(s.max),
		Ip:           ipPtr,
		UserAgent:    userAgent,
	})
	if err != nil {
		return "", sqlc.Session{}, fmt.Errorf("create session: %w", err)
	}
	return FormatToken(row.ID, verifier), row, nil
}

// Lookup finds the live session for token and its enabled user. It runs one
// query. The query also refreshes last_seen_at when it is older than a
// minute. It returns [ErrNoSession] for a bad, unknown, revoked or expired
// token, an idle session, or a disabled user.
func (s *Sessions) Lookup(ctx context.Context, token string) (*Principal, error) {
	id, verifier, err := ParseToken(token)
	if err != nil {
		return nil, ErrNoSession
	}

	row, err := sqlc.New(s.pool).GetSessionAndTouch(ctx, sqlc.GetSessionAndTouchParams{
		ID:          id,
		IdleSeconds: s.idle.Seconds(),
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNoSession
	}
	if err != nil {
		return nil, fmt.Errorf("lookup session: %w", err)
	}

	if subtle.ConstantTimeCompare(HashVerifier(verifier), row.VerifierHash) != 1 {
		return nil, ErrNoSession
	}
	return &Principal{
		SessionID:   row.SessionID,
		UserID:      row.UserID,
		Username:    row.Username,
		Email:       row.Email,
		DisplayName: row.DisplayName,
		Role:        row.Role,
	}, nil
}
