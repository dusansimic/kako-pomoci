-- name: CreateSession :one
INSERT INTO sessions (verifier_hash, user_id, expires_at, ip, user_agent)
VALUES (@verifier_hash, @user_id, @expires_at, sqlc.narg('ip'), @user_agent)
RETURNING *;

-- Session lookup and idle-touch in ONE statement (one round trip per request).
-- The data-modifying CTE always runs; it writes only when last_seen_at is older
-- than 1 minute, so most requests do not write. The SELECT sees the snapshot
-- from before the UPDATE, which is fine (it returns the old last_seen_at).
-- A row is returned only for a live session of an enabled user:
-- not revoked, not past expires_at, not idle longer than @idle_seconds.
-- name: GetSessionAndTouch :one
WITH touched AS (
    UPDATE sessions SET last_seen_at = now()
    WHERE id = @id
      AND revoked_at IS NULL
      AND expires_at > now()
      AND last_seen_at > now() - make_interval(secs => @idle_seconds::float8)
      AND last_seen_at < now() - interval '1 minute'
    RETURNING id
)
SELECT
    s.id AS session_id,
    s.verifier_hash,
    s.created_at AS session_created_at,
    s.last_seen_at,
    s.expires_at,
    u.id AS user_id,
    u.username,
    u.email,
    u.display_name,
    u.role
FROM sessions s
JOIN users u ON u.id = s.user_id
WHERE s.id = @id
  AND s.revoked_at IS NULL
  AND s.expires_at > now()
  AND s.last_seen_at > now() - make_interval(secs => @idle_seconds::float8)
  AND u.disabled_at IS NULL;

-- Own sessions (active only).
-- name: ListUserSessions :many
SELECT * FROM sessions
WHERE user_id = @user_id AND revoked_at IS NULL AND expires_at > now()
ORDER BY last_seen_at DESC;

-- Admin: active sessions (or all with include_revoked), optionally of one user. Keyset on id (newest first).
-- name: ListSessions :many
SELECT s.*, u.username, u.display_name
FROM sessions s
JOIN users u ON u.id = s.user_id
WHERE (@include_revoked::bool OR (s.revoked_at IS NULL AND s.expires_at > now()))
  AND (sqlc.narg('user_id')::uuid IS NULL OR s.user_id = sqlc.narg('user_id')::uuid)
  AND (sqlc.narg('after_id')::uuid IS NULL OR s.id < sqlc.narg('after_id')::uuid)
ORDER BY s.id DESC
LIMIT @lim;

-- Revoke by id (admin).
-- name: RevokeSession :execrows
UPDATE sessions SET revoked_at = now() WHERE id = @id AND revoked_at IS NULL;

-- Revoke one session of the given user (own sessions; no leak of other ids).
-- name: RevokeUserSession :execrows
UPDATE sessions SET revoked_at = now()
WHERE id = @id AND user_id = @user_id AND revoked_at IS NULL;

-- Disable user, role change, password reset.
-- name: RevokeUserSessions :execrows
UPDATE sessions SET revoked_at = now() WHERE user_id = @user_id AND revoked_at IS NULL;

-- Same, but keep the current session (own password change).
-- name: RevokeOtherUserSessions :execrows
UPDATE sessions SET revoked_at = now()
WHERE user_id = @user_id AND id <> @keep_id AND revoked_at IS NULL;

-- name: DeleteStaleSessions :execrows
DELETE FROM sessions
WHERE expires_at < now() - interval '30 days'
   OR (revoked_at IS NOT NULL AND revoked_at < now() - interval '30 days');
