package service

import (
	"context"
	"errors"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/audit"
	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
	"github.com/dusansimic/kako-pomoci/backend/internal/db"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/interceptor"
	"github.com/dusansimic/kako-pomoci/backend/internal/netutil"
	"github.com/dusansimic/kako-pomoci/backend/internal/rpcerr"
)

// AuthService implements kakopomoci.v1.AuthService.
type AuthService struct {
	Deps
}

// NewAuthService returns the auth service.
func NewAuthService(d Deps) *AuthService { return &AuthService{Deps: d} }

func setCookie(ctx context.Context, value string) {
	if info, ok := connect.CallInfoForServerContext(ctx); ok {
		info.ResponseHeader().Add("Set-Cookie", value)
	}
}

// Login checks the credentials, creates a session and sets the cookie.
func (s *AuthService) Login(ctx context.Context, req *kakopomociv1.LoginRequest) (*kakopomociv1.LoginResponse, error) {
	ip := netutil.IPFromContext(ctx)
	if !s.Limiter.Allow(ip.String(), req.GetLogin()) {
		return nil, connect.NewError(connect.CodeResourceExhausted, "too many sign-in attempts, try again in a minute")
	}

	user, err := auth.Authenticate(ctx, sqlc.New(s.Pool), req.GetLogin(), req.GetPassword())
	if errors.Is(err, auth.ErrInvalidCredentials) {
		return nil, connect.NewError(connect.CodeUnauthenticated, "invalid login or password")
	}
	if err != nil {
		return nil, rpcerr.Map(err)
	}

	var token string
	var session sqlc.Session
	var googleLinked bool
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		var err error
		token, session, err = s.Sessions.Create(ctx, q, user.ID, ip, interceptor.UserAgent(ctx))
		if err != nil {
			return err
		}
		if err := q.TouchUserLogin(ctx, user.ID); err != nil {
			return err
		}
		googleLinked, err = hasGoogle(ctx, q, user.ID)
		return err
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}

	setCookie(ctx, s.Cookies.New(token, session.ExpiresAt).String())
	return &kakopomociv1.LoginResponse{User: userToProto(user, googleLinked)}, nil
}

func hasGoogle(ctx context.Context, q *sqlc.Queries, userID uuid.UUID) (bool, error) {
	ids, err := q.ListUserIdentities(ctx, userID)
	if err != nil {
		return false, err
	}
	for _, i := range ids {
		if i.Provider == auth.ProviderGoogle {
			return true, nil
		}
	}
	return false, nil
}

// Logout revokes the current session and clears the cookie.
func (s *AuthService) Logout(ctx context.Context, _ *kakopomociv1.LogoutRequest) (*kakopomociv1.LogoutResponse, error) {
	p, err := principal(ctx)
	if err != nil {
		return nil, err
	}
	if _, err := sqlc.New(s.Pool).RevokeUserSession(ctx, sqlc.RevokeUserSessionParams{ID: p.SessionID, UserID: p.UserID}); err != nil {
		return nil, rpcerr.Map(err)
	}
	setCookie(ctx, s.Cookies.Clear().String())
	return &kakopomociv1.LogoutResponse{}, nil
}

// Me returns the signed-in user.
func (s *AuthService) Me(ctx context.Context, _ *kakopomociv1.MeRequest) (*kakopomociv1.MeResponse, error) {
	p, err := principal(ctx)
	if err != nil {
		return nil, err
	}
	q := sqlc.New(s.Pool)
	user, err := q.GetUserByID(ctx, p.UserID)
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	linked, err := hasGoogle(ctx, q, user.ID)
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.MeResponse{User: userToProto(user, linked)}, nil
}

// ChangePassword changes the password of the signed-in user. With
// revoke_other_sessions all other sessions of the user end.
func (s *AuthService) ChangePassword(ctx context.Context, req *kakopomociv1.ChangePasswordRequest) (*kakopomociv1.ChangePasswordResponse, error) {
	p, err := principal(ctx)
	if err != nil {
		return nil, err
	}
	if !s.Limiter.Allow("pw:"+netutil.IPFromContext(ctx).String(), "pw:"+p.UserID.String()) {
		return nil, connect.NewError(connect.CodeResourceExhausted, "too many attempts, try again in a minute")
	}

	user, err := sqlc.New(s.Pool).GetUserByID(ctx, p.UserID)
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	if user.PasswordHash == nil {
		return nil, connect.NewError(connect.CodeFailedPrecondition, "this account has no password")
	}
	ok, err := auth.VerifyPassword(req.GetCurrentPassword(), *user.PasswordHash)
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	if !ok {
		return nil, connect.NewError(connect.CodeInvalidArgument, "current password is wrong")
	}

	hash, err := auth.HashPassword(req.GetNewPassword())
	if err != nil {
		return nil, rpcerr.Map(err)
	}

	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		if _, err := q.SetUserPassword(ctx, sqlc.SetUserPasswordParams{ID: user.ID, PasswordHash: &hash}); err != nil {
			return err
		}
		var revoked int64
		if req.GetRevokeOtherSessions() {
			revoked, err = q.RevokeOtherUserSessions(ctx, sqlc.RevokeOtherUserSessionsParams{UserID: user.ID, KeepID: p.SessionID})
			if err != nil {
				return err
			}
		}
		return audit.Write(ctx, q, "auth.change_password", "user", user.ID, map[string]any{"revoked_sessions": revoked})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.ChangePasswordResponse{}, nil
}

// ListMySessions returns the active sessions of the signed-in user. It is not
// paginated: one user has few sessions.
func (s *AuthService) ListMySessions(ctx context.Context, _ *kakopomociv1.ListMySessionsRequest) (*kakopomociv1.ListMySessionsResponse, error) {
	p, err := principal(ctx)
	if err != nil {
		return nil, err
	}
	rows, err := sqlc.New(s.Pool).ListUserSessions(ctx, p.UserID)
	if err != nil {
		return nil, rpcerr.Map(err)
	}

	out := make([]*kakopomociv1.Session, 0, len(rows))
	for _, r := range rows {
		out = append(out, &kakopomociv1.Session{
			Id:         r.ID.String(),
			UserId:     r.UserID.String(),
			Username:   p.Username,
			CreatedAt:  ts(r.CreatedAt),
			LastSeenAt: ts(r.LastSeenAt),
			ExpiresAt:  ts(r.ExpiresAt),
			RevokedAt:  tsPtr(r.RevokedAt),
			Ip:         ipString(r.Ip),
			UserAgent:  r.UserAgent,
			Current:    r.ID == p.SessionID,
		})
	}
	return &kakopomociv1.ListMySessionsResponse{Sessions: out}, nil
}

// RevokeMySession revokes one session of the signed-in user.
func (s *AuthService) RevokeMySession(ctx context.Context, req *kakopomociv1.RevokeMySessionRequest) (*kakopomociv1.RevokeMySessionResponse, error) {
	p, err := principal(ctx)
	if err != nil {
		return nil, err
	}
	id, err := parseUUID(req.GetSessionId(), "session_id")
	if err != nil {
		return nil, err
	}

	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		n, err := q.RevokeUserSession(ctx, sqlc.RevokeUserSessionParams{ID: id, UserID: p.UserID})
		if err != nil {
			return err
		}
		if n == 0 {
			return connect.NewError(connect.CodeNotFound, "session not found")
		}
		return audit.Write(ctx, q, "session.revoke_own", "session", id, nil)
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	if id == p.SessionID {
		setCookie(ctx, s.Cookies.Clear().String())
	}
	return &kakopomociv1.RevokeMySessionResponse{}, nil
}
