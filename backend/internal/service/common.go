// Package service has the Connect service implementations.
package service

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"log/slog"
	"net/netip"
	"time"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"google.golang.org/protobuf/types/known/structpb"
	"google.golang.org/protobuf/types/known/timestamppb"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
)

const (
	defaultPageSize = 50
	maxPageSize     = 200
)

// Deps are the shared dependencies of the services.
type Deps struct {
	Pool     *pgxpool.Pool
	Sessions *auth.Sessions
	Cookies  auth.Cookies
	Limiter  *auth.LoginLimiter
	Log      *slog.Logger
}

// principal returns the signed-in user. The auth interceptor guarantees it for
// non-public methods; the check keeps a wiring mistake from becoming a panic.
func principal(ctx context.Context) (*auth.Principal, error) {
	p := auth.PrincipalFromContext(ctx)
	if p == nil {
		return nil, connect.NewError(connect.CodeUnauthenticated, "sign in required")
	}
	return p, nil
}

// pageSize returns a safe page size.
func pageSize(n int32) int32 {
	switch {
	case n <= 0:
		return defaultPageSize
	case n > maxPageSize:
		return maxPageSize
	default:
		return n
	}
}

func encodePageToken(s string) string { return base64.RawURLEncoding.EncodeToString([]byte(s)) }

func decodePageToken(token string) (string, error) {
	if token == "" {
		return "", nil
	}
	b, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil {
		return "", connect.NewError(connect.CodeInvalidArgument, "page_token is not valid")
	}
	return string(b), nil
}

// uuidPageToken decodes a page token that holds a UUID. An empty token gives nil.
func uuidPageToken(token string) (*uuid.UUID, error) {
	raw, err := decodePageToken(token)
	if err != nil || raw == "" {
		return nil, err
	}
	id, err := uuid.Parse(raw)
	if err != nil {
		return nil, connect.NewError(connect.CodeInvalidArgument, "page_token is not valid")
	}
	return &id, nil
}

func parseUUID(s, field string) (uuid.UUID, error) {
	id, err := uuid.Parse(s)
	if err != nil {
		return uuid.Nil, connect.NewError(connect.CodeInvalidArgument, field+" is not a valid UUID")
	}
	return id, nil
}

func optUUID(s *string, field string) (*uuid.UUID, error) {
	if s == nil {
		return nil, nil
	}
	id, err := parseUUID(*s, field)
	if err != nil {
		return nil, err
	}
	return &id, nil
}

func ts(t time.Time) *timestamppb.Timestamp { return timestamppb.New(t) }

func tsPtr(t *time.Time) *timestamppb.Timestamp {
	if t == nil {
		return nil
	}
	return timestamppb.New(*t)
}

func roleToProto(r sqlc.UserRole) kakopomociv1.UserRole {
	switch r {
	case sqlc.UserRoleAdmin:
		return kakopomociv1.UserRole_USER_ROLE_ADMIN
	case sqlc.UserRoleCoordinator:
		return kakopomociv1.UserRole_USER_ROLE_COORDINATOR
	default:
		return kakopomociv1.UserRole_USER_ROLE_UNSPECIFIED
	}
}

func roleFromProto(r kakopomociv1.UserRole) (sqlc.UserRole, error) {
	switch r {
	case kakopomociv1.UserRole_USER_ROLE_ADMIN:
		return sqlc.UserRoleAdmin, nil
	case kakopomociv1.UserRole_USER_ROLE_COORDINATOR:
		return sqlc.UserRoleCoordinator, nil
	case kakopomociv1.UserRole_USER_ROLE_UNSPECIFIED:
		return "", connect.NewError(connect.CodeInvalidArgument, "role is required")
	default:
		return "", connect.NewError(connect.CodeInvalidArgument, "role is not known")
	}
}

func userToProto(u sqlc.User, googleLinked bool) *kakopomociv1.User {
	return &kakopomociv1.User{
		Id:           u.ID.String(),
		Username:     u.Username,
		Email:        u.Email,
		DisplayName:  u.DisplayName,
		Role:         roleToProto(u.Role),
		HasPassword:  u.PasswordHash != nil,
		GoogleLinked: googleLinked,
		DisabledAt:   tsPtr(u.DisabledAt),
		LastLoginAt:  tsPtr(u.LastLoginAt),
		CreatedAt:    ts(u.CreatedAt),
	}
}

func ipString(ip *netip.Addr) string {
	if ip == nil || !ip.IsValid() {
		return ""
	}
	return ip.String()
}

func jsonToStruct(raw []byte) *structpb.Struct {
	if len(raw) == 0 {
		return nil
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil
	}
	s, err := structpb.NewStruct(m)
	if err != nil {
		return nil
	}
	return s
}

func errBadToken() error {
	return connect.NewError(connect.CodeInvalidArgument, "page_token is not valid")
}

// timePtr converts an optional protobuf timestamp.
func timePtr(t *timestamppb.Timestamp) *time.Time {
	if t == nil {
		return nil
	}
	v := t.AsTime()
	return &v
}
