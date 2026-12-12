package service

import (
	"context"
	"strconv"
	"strings"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/audit"
	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
	"github.com/dusansimic/kako-pomoci/backend/internal/db"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/rpcerr"
)

// AdminService implements kakopomoci.v1.AdminService.
type AdminService struct {
	Deps
}

// NewAdminService returns the admin service.
func NewAdminService(d Deps) *AdminService { return &AdminService{Deps: d} }

// googleLinkedSet returns which of the users have a linked Google identity,
// with one query for the whole page.
func (s *AdminService) googleLinkedSet(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]bool, error) {
	out := make(map[uuid.UUID]bool, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := s.Pool.Query(ctx, `SELECT DISTINCT user_id FROM user_identities WHERE provider = $1 AND user_id = ANY($2)`,
		auth.ProviderGoogle, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out[id] = true
	}
	return out, rows.Err()
}

// ListUsers returns users, newest first, with cursor pagination.
func (s *AdminService) ListUsers(ctx context.Context, req *kakopomociv1.ListUsersRequest) (*kakopomociv1.ListUsersResponse, error) {
	after, err := uuidPageToken(req.GetPageToken())
	if err != nil {
		return nil, err
	}
	size := pageSize(req.GetPageSize())
	var query *string
	if q := strings.TrimSpace(req.GetQuery()); q != "" {
		query = &q
	}

	rows, err := sqlc.New(s.Pool).ListUsers(ctx, sqlc.ListUsersParams{
		AfterID:         after,
		IncludeDisabled: true,
		Query:           query,
		Lim:             size + 1,
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}

	next := ""
	if len(rows) > int(size) {
		rows = rows[:size]
		next = encodePageToken(rows[len(rows)-1].ID.String())
	}

	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.ID
	}
	linked, err := s.googleLinkedSet(ctx, ids)
	if err != nil {
		return nil, rpcerr.Map(err)
	}

	users := make([]*kakopomociv1.User, len(rows))
	for i, r := range rows {
		users[i] = userToProto(r, linked[r.ID])
	}
	return &kakopomociv1.ListUsersResponse{Users: users, NextPageToken: next}, nil
}

// CreateUser adds a user. Without a password the user can sign in with Google only.
func (s *AdminService) CreateUser(ctx context.Context, req *kakopomociv1.CreateUserRequest) (*kakopomociv1.CreateUserResponse, error) {
	role, err := roleFromProto(req.GetRole())
	if err != nil {
		return nil, err
	}

	var hash *string
	if req.Password != nil {
		h, err := auth.HashPassword(req.GetPassword())
		if err != nil {
			return nil, rpcerr.Map(err)
		}
		hash = &h
	}

	var user sqlc.User
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		var err error
		user, err = q.CreateUser(ctx, sqlc.CreateUserParams{
			Username:     req.GetUsername(),
			Email:        req.GetEmail(),
			DisplayName:  req.GetDisplayName(),
			Role:         role,
			PasswordHash: hash,
		})
		if err != nil {
			return err
		}
		return audit.Write(ctx, q, "user.create", "user", user.ID, map[string]any{
			"username":     user.Username,
			"email":        user.Email,
			"display_name": user.DisplayName,
			"role":         string(user.Role),
			"has_password": hash != nil,
		})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.CreateUserResponse{User: userToProto(user, false)}, nil
}

// UpdateUser changes role, display name, email or the disabled flag. A role
// change or disabling revokes all sessions of the user. The last active admin
// cannot be disabled or demoted.
func (s *AdminService) UpdateUser(ctx context.Context, req *kakopomociv1.UpdateUserRequest) (*kakopomociv1.UpdateUserResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	var newRole *sqlc.UserRole
	if req.Role != nil {
		r, err := roleFromProto(req.GetRole())
		if err != nil {
			return nil, err
		}
		newRole = &r
	}

	var user sqlc.User
	var linked bool
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		before, err := q.GetUserByID(ctx, id)
		if err != nil {
			return err
		}

		roleChanged := newRole != nil && *newRole != before.Role
		disabling := req.Disabled != nil && req.GetDisabled() && before.DisabledAt == nil

		// Never leave the system without an active admin.
		if before.Role == sqlc.UserRoleAdmin && before.DisabledAt == nil && ((roleChanged && *newRole != sqlc.UserRoleAdmin) || disabling) {
			n, err := q.CountActiveAdmins(ctx)
			if err != nil {
				return err
			}
			if n <= 1 {
				return connect.NewError(connect.CodeFailedPrecondition, "the last active admin cannot be disabled or demoted")
			}
		}

		user, err = q.UpdateUser(ctx, sqlc.UpdateUserParams{
			ID:          id,
			Email:       req.Email,
			DisplayName: req.DisplayName,
			Role:        newRole,
		})
		if err != nil {
			return err
		}
		if req.Disabled != nil {
			if user, err = q.SetUserDisabled(ctx, sqlc.SetUserDisabledParams{ID: id, Disabled: req.GetDisabled()}); err != nil {
				return err
			}
		}

		var revoked int64
		if roleChanged || disabling {
			if revoked, err = q.RevokeUserSessions(ctx, id); err != nil {
				return err
			}
		}

		linked, err = hasGoogle(ctx, q, id)
		if err != nil {
			return err
		}

		changes := map[string]any{"revoked_sessions": revoked}
		if roleChanged {
			changes["role"] = map[string]any{"from": string(before.Role), "to": string(user.Role)}
		}
		if req.Email != nil && before.Email != user.Email {
			changes["email"] = map[string]any{"from": before.Email, "to": user.Email}
		}
		if req.DisplayName != nil && before.DisplayName != user.DisplayName {
			changes["display_name"] = map[string]any{"from": before.DisplayName, "to": user.DisplayName}
		}
		if (before.DisabledAt != nil) != (user.DisabledAt != nil) {
			changes["disabled"] = user.DisabledAt != nil
		}
		return audit.Write(ctx, q, "user.update", "user", id, changes)
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.UpdateUserResponse{User: userToProto(user, linked)}, nil
}

// ResetPassword sets a new password and revokes all sessions of the user.
func (s *AdminService) ResetPassword(ctx context.Context, req *kakopomociv1.ResetPasswordRequest) (*kakopomociv1.ResetPasswordResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	hash, err := auth.HashPassword(req.GetNewPassword())
	if err != nil {
		return nil, rpcerr.Map(err)
	}

	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		n, err := q.SetUserPassword(ctx, sqlc.SetUserPasswordParams{ID: id, PasswordHash: &hash})
		if err != nil {
			return err
		}
		if n == 0 {
			return connect.NewError(connect.CodeNotFound, "user not found")
		}
		revoked, err := q.RevokeUserSessions(ctx, id)
		if err != nil {
			return err
		}
		return audit.Write(ctx, q, "user.reset_password", "user", id, map[string]any{"revoked_sessions": revoked})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.ResetPasswordResponse{}, nil
}

// ListSessions returns the active sessions of all users, or of one user.
// Revoked and expired sessions are listed only with include_revoked.
func (s *AdminService) ListSessions(ctx context.Context, req *kakopomociv1.ListSessionsRequest) (*kakopomociv1.ListSessionsResponse, error) {
	userID, err := optUUID(req.UserId, "user_id")
	if err != nil {
		return nil, err
	}
	after, err := uuidPageToken(req.GetPageToken())
	if err != nil {
		return nil, err
	}
	size := pageSize(req.GetPageSize())

	rows, err := sqlc.New(s.Pool).ListSessions(ctx, sqlc.ListSessionsParams{IncludeRevoked: req.GetIncludeRevoked(), UserID: userID, AfterID: after, Lim: size + 1})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	next := ""
	if len(rows) > int(size) {
		rows = rows[:size]
		next = encodePageToken(rows[len(rows)-1].ID.String())
	}

	current := uuid.Nil
	if p := auth.PrincipalFromContext(ctx); p != nil {
		current = p.SessionID
	}
	out := make([]*kakopomociv1.Session, len(rows))
	for i, r := range rows {
		out[i] = &kakopomociv1.Session{
			Id:         r.ID.String(),
			UserId:     r.UserID.String(),
			Username:   r.Username,
			CreatedAt:  ts(r.CreatedAt),
			LastSeenAt: ts(r.LastSeenAt),
			ExpiresAt:  ts(r.ExpiresAt),
			RevokedAt:  tsPtr(r.RevokedAt),
			Ip:         ipString(r.Ip),
			UserAgent:  r.UserAgent,
			Current:    r.ID == current,
		}
	}
	return &kakopomociv1.ListSessionsResponse{Sessions: out, NextPageToken: next}, nil
}

// RevokeSession revokes one session.
func (s *AdminService) RevokeSession(ctx context.Context, req *kakopomociv1.RevokeSessionRequest) (*kakopomociv1.RevokeSessionResponse, error) {
	id, err := parseUUID(req.GetSessionId(), "session_id")
	if err != nil {
		return nil, err
	}
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		n, err := q.RevokeSession(ctx, id)
		if err != nil {
			return err
		}
		if n == 0 {
			return connect.NewError(connect.CodeNotFound, "session not found")
		}
		return audit.Write(ctx, q, "session.revoke", "session", id, nil)
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.RevokeSessionResponse{}, nil
}

// RevokeUserSessions revokes all sessions of a user.
func (s *AdminService) RevokeUserSessions(ctx context.Context, req *kakopomociv1.RevokeUserSessionsRequest) (*kakopomociv1.RevokeUserSessionsResponse, error) {
	id, err := parseUUID(req.GetUserId(), "user_id")
	if err != nil {
		return nil, err
	}
	var n int64
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		if _, err := q.GetUserByID(ctx, id); err != nil {
			return err
		}
		var err error
		if n, err = q.RevokeUserSessions(ctx, id); err != nil {
			return err
		}
		return audit.Write(ctx, q, "user.revoke_sessions", "user", id, map[string]any{"revoked_sessions": n})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.RevokeUserSessionsResponse{RevokedCount: int32(min(n, 1<<31-1))}, nil //nolint:gosec // clamped
}

// ListAuditLog returns audit entries, newest first, with filters and cursor pagination.
func (s *AdminService) ListAuditLog(ctx context.Context, req *kakopomociv1.ListAuditLogRequest) (*kakopomociv1.ListAuditLogResponse, error) {
	userID, err := optUUID(req.UserId, "user_id")
	if err != nil {
		return nil, err
	}
	entityID, err := optUUID(req.EntityId, "entity_id")
	if err != nil {
		return nil, err
	}
	raw, err := decodePageToken(req.GetPageToken())
	if err != nil {
		return nil, err
	}
	var after *int64
	if raw != "" {
		n, err := strconv.ParseInt(raw, 10, 64)
		if err != nil {
			return nil, connect.NewError(connect.CodeInvalidArgument, "page_token is not valid")
		}
		after = &n
	}
	size := pageSize(req.GetPageSize())

	params := sqlc.ListAuditLogParams{
		AfterID:    after,
		UserID:     userID,
		Action:     req.Action,
		EntityType: req.EntityType,
		EntityID:   entityID,
		Lim:        size + 1,
	}
	if req.GetFrom() != nil {
		t := req.GetFrom().AsTime()
		params.FromTime = &t
	}
	if req.GetTo() != nil {
		t := req.GetTo().AsTime()
		params.ToTime = &t
	}

	rows, err := sqlc.New(s.Pool).ListAuditLog(ctx, params)
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	next := ""
	if len(rows) > int(size) {
		rows = rows[:size]
		next = encodePageToken(strconv.FormatInt(rows[len(rows)-1].ID, 10))
	}

	entries := make([]*kakopomociv1.AuditEntry, len(rows))
	for i, r := range rows {
		e := &kakopomociv1.AuditEntry{
			Id:         r.ID,
			Action:     r.Action,
			EntityType: r.EntityType,
			Data:       jsonToStruct(r.Data),
			CreatedAt:  ts(r.CreatedAt),
		}
		if r.UserID != nil {
			e.UserId = r.UserID.String()
		}
		if r.UserUsername != nil {
			e.Username = *r.UserUsername
		}
		if r.EntityID != nil {
			e.EntityId = r.EntityID.String()
		}
		entries[i] = e
	}
	return &kakopomociv1.ListAuditLogResponse{Entries: entries, NextPageToken: next}, nil
}
