package auth_test

import (
	"testing"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
)

func TestAllows(t *testing.T) {
	t.Parallel()
	const (
		pub   = kakopomociv1.RequiredRole_REQUIRED_ROLE_PUBLIC
		anyU  = kakopomociv1.RequiredRole_REQUIRED_ROLE_ANY_USER
		coord = kakopomociv1.RequiredRole_REQUIRED_ROLE_COORDINATOR
		admin = kakopomociv1.RequiredRole_REQUIRED_ROLE_ADMIN
		unspc = kakopomociv1.RequiredRole_REQUIRED_ROLE_UNSPECIFIED
	)
	tests := []struct {
		role sqlc.UserRole
		req  kakopomociv1.RequiredRole
		want bool
	}{
		{"", pub, true},
		{"", anyU, false},
		{"", coord, false},
		{"", admin, false},
		{sqlc.UserRoleCoordinator, pub, true},
		{sqlc.UserRoleCoordinator, anyU, true},
		{sqlc.UserRoleCoordinator, coord, true},
		{sqlc.UserRoleCoordinator, admin, false},
		{sqlc.UserRoleAdmin, pub, true},
		{sqlc.UserRoleAdmin, anyU, true},
		{sqlc.UserRoleAdmin, coord, true},
		{sqlc.UserRoleAdmin, admin, true},
		{sqlc.UserRoleAdmin, unspc, false},
		{"", unspc, false},
		{sqlc.UserRoleAdmin, kakopomociv1.RequiredRole(99), false},
	}
	for _, tt := range tests {
		if got := auth.Allows(tt.role, tt.req); got != tt.want {
			t.Errorf("Allows(%q, %v) = %v, want %v", tt.role, tt.req, got, tt.want)
		}
	}
}
