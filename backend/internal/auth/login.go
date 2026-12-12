package auth

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
)

// ErrInvalidCredentials is returned for an unknown user, a wrong password, a
// disabled user and a user without a password. The caller must not tell them
// apart.
var ErrInvalidCredentials = errors.New("auth: invalid credentials")

// Authenticate checks login (username or email) and password. When the user
// does not exist it still hashes a dummy password, so timing does not show
// whether the user exists.
func Authenticate(ctx context.Context, q *sqlc.Queries, login, password string) (sqlc.User, error) {
	user, err := q.GetUserByLogin(ctx, login)
	if errors.Is(err, pgx.ErrNoRows) {
		DummyVerify(password)
		return sqlc.User{}, ErrInvalidCredentials
	}
	if err != nil {
		return sqlc.User{}, fmt.Errorf("get user by login: %w", err)
	}

	if user.PasswordHash == nil {
		DummyVerify(password)
		return sqlc.User{}, ErrInvalidCredentials
	}
	ok, err := VerifyPassword(password, *user.PasswordHash)
	if err != nil {
		return sqlc.User{}, fmt.Errorf("verify password of user %s: %w", user.ID, err)
	}
	if !ok || user.DisabledAt != nil {
		return sqlc.User{}, ErrInvalidCredentials
	}
	return user, nil
}
