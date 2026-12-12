-- Called in the same transaction as the write it describes.
-- name: InsertAuditLog :exec
INSERT INTO audit_log (user_id, action, entity_type, entity_id, data)
VALUES (sqlc.narg('user_id'), @action, @entity_type, sqlc.narg('entity_id'), @data::jsonb);

-- Admin audit list. Keyset on id (identity, monotonic), newest first.
-- name: ListAuditLog :many
SELECT a.*, u.username AS user_username
FROM audit_log a
LEFT JOIN users u ON u.id = a.user_id
WHERE (sqlc.narg('after_id')::bigint IS NULL OR a.id < sqlc.narg('after_id')::bigint)
  AND (sqlc.narg('user_id')::uuid IS NULL OR a.user_id = sqlc.narg('user_id')::uuid)
  AND (sqlc.narg('action')::text IS NULL OR a.action = sqlc.narg('action')::text)
  AND (sqlc.narg('entity_type')::text IS NULL OR a.entity_type = sqlc.narg('entity_type')::text)
  AND (sqlc.narg('entity_id')::uuid IS NULL OR a.entity_id = sqlc.narg('entity_id')::uuid)
  AND (sqlc.narg('from_time')::timestamptz IS NULL OR a.created_at >= sqlc.narg('from_time')::timestamptz)
  AND (sqlc.narg('to_time')::timestamptz IS NULL OR a.created_at < sqlc.narg('to_time')::timestamptz)
ORDER BY a.id DESC
LIMIT @lim;
