package auth

import (
	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
)

// Allows reports whether a user with role may call a method that needs
// required. The hierarchy is admin ⊇ coordinator ⊇ any_user. PUBLIC allows
// everyone (also when role is empty). An unspecified or unknown requirement
// is denied (fail closed).
func Allows(role sqlc.UserRole, required kakopomociv1.RequiredRole) bool {
	switch required {
	case kakopomociv1.RequiredRole_REQUIRED_ROLE_PUBLIC:
		return true
	case kakopomociv1.RequiredRole_REQUIRED_ROLE_ANY_USER, kakopomociv1.RequiredRole_REQUIRED_ROLE_COORDINATOR:
		// Every user role is at least a coordinator today.
		return role == sqlc.UserRoleAdmin || role == sqlc.UserRoleCoordinator
	case kakopomociv1.RequiredRole_REQUIRED_ROLE_ADMIN:
		return role == sqlc.UserRoleAdmin
	case kakopomociv1.RequiredRole_REQUIRED_ROLE_UNSPECIFIED:
		return false
	default:
		return false
	}
}
