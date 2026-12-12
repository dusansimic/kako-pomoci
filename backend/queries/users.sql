-- name: CreateUser :one
INSERT INTO users (username, email, display_name, role, password_hash)
VALUES (@username, @email, @display_name, @role, sqlc.narg('password_hash'))
RETURNING *;

-- name: GetUserByID :one
SELECT * FROM users WHERE id = @id;

-- Login by username or e-mail, case-insensitive. Uses the two lower() indexes.
-- name: GetUserByLogin :one
SELECT * FROM users
WHERE lower(username) = lower(@login::text) OR lower(email) = lower(@login::text)
LIMIT 1;

-- name: GetUserByEmail :one
SELECT * FROM users WHERE lower(email) = lower(@email::text);

-- Admin user list. Keyset on id (uuidv7 is time ordered), newest first.
-- name: ListUsers :many
SELECT * FROM users
WHERE (sqlc.narg('after_id')::uuid IS NULL OR id < sqlc.narg('after_id')::uuid)
  AND (sqlc.narg('role')::user_role IS NULL OR role = sqlc.narg('role')::user_role)
  AND (@include_disabled::bool OR disabled_at IS NULL)
  AND (sqlc.narg('query')::text IS NULL
       OR username ILIKE '%' || sqlc.narg('query')::text || '%'
       OR email ILIKE '%' || sqlc.narg('query')::text || '%'
       OR display_name ILIKE '%' || sqlc.narg('query')::text || '%')
ORDER BY id DESC
LIMIT @lim;

-- Partial update: NULL argument keeps the current value.
-- name: UpdateUser :one
UPDATE users SET
    email        = COALESCE(sqlc.narg('email')::text, email),
    display_name = COALESCE(sqlc.narg('display_name')::text, display_name),
    role         = COALESCE(sqlc.narg('role')::user_role, role),
    updated_at   = now()
WHERE id = @id
RETURNING *;

-- name: SetUserPassword :execrows
UPDATE users SET password_hash = @password_hash, updated_at = now() WHERE id = @id;

-- name: SetUserDisabled :one
UPDATE users SET
    disabled_at = CASE WHEN @disabled::bool THEN COALESCE(disabled_at, now()) ELSE NULL END,
    updated_at  = now()
WHERE id = @id
RETURNING *;

-- name: TouchUserLogin :exec
UPDATE users SET last_login_at = now() WHERE id = @id;

-- Guard: never disable or demote the last active admin.
-- name: CountActiveAdmins :one
SELECT count(*)::bigint FROM users WHERE role = 'admin' AND disabled_at IS NULL;

-- name: CountUsers :one
SELECT count(*)::bigint FROM users;

-- name: CreateUserIdentity :one
INSERT INTO user_identities (user_id, provider, subject, email)
VALUES (@user_id, @provider, @subject, @email)
ON CONFLICT (provider, subject) DO UPDATE SET email = EXCLUDED.email
RETURNING *;

-- Active user linked to an external identity.
-- name: GetUserByIdentity :one
SELECT u.* FROM users u
JOIN user_identities i ON i.user_id = u.id
WHERE i.provider = @provider AND i.subject = @subject AND u.disabled_at IS NULL;

-- name: ListUserIdentities :many
SELECT * FROM user_identities WHERE user_id = @user_id ORDER BY created_at;
