-- ------------------------------------------------------------ categories

-- name: ListSupplyCategories :many
SELECT * FROM supply_categories ORDER BY sort_order, name;

-- name: GetSupplyCategory :one
SELECT * FROM supply_categories WHERE id = @id;

-- name: CreateSupplyCategory :one
INSERT INTO supply_categories (slug, name, sort_order)
VALUES (@slug, @name, @sort_order)
RETURNING *;

-- name: UpdateSupplyCategory :one
UPDATE supply_categories SET name = @name, sort_order = @sort_order
WHERE id = @id
RETURNING *;

-- ------------------------------------------------------------------ items

-- name: CreateSupplyItem :one
INSERT INTO supply_items (category_id, name, unit)
VALUES (@category_id, @name, @unit)
RETURNING *;

-- name: GetSupplyItem :one
SELECT * FROM supply_items WHERE id = @id;

-- Catalog list and autocomplete. Keyset on (name, id).
-- @query uses the trigram index on f_unaccent(lower(name)).
-- name: ListSupplyItems :many
SELECT i.*, c.name AS category_name, c.slug AS category_slug
FROM supply_items i
JOIN supply_categories c ON c.id = i.category_id
WHERE (@include_archived::bool OR i.archived_at IS NULL)
  AND (sqlc.narg('category_id')::uuid IS NULL OR i.category_id = sqlc.narg('category_id')::uuid)
  AND (sqlc.narg('query')::text IS NULL
       OR f_unaccent(lower(i.name)) LIKE '%' || f_unaccent(lower(sqlc.narg('query')::text)) || '%')
  AND (sqlc.narg('after_name')::text IS NULL
       OR (i.name, i.id) > (sqlc.narg('after_name')::text, sqlc.narg('after_id')::uuid))
ORDER BY i.name, i.id
LIMIT @lim;

-- name: UpdateSupplyItem :one
UPDATE supply_items SET
    category_id = @category_id,
    name        = @name,
    unit        = @unit,
    updated_at  = now()
WHERE id = @id
RETURNING *;

-- name: ArchiveSupplyItem :one
UPDATE supply_items SET archived_at = COALESCE(archived_at, now()), updated_at = now()
WHERE id = @id
RETURNING *;

-- name: RestoreSupplyItem :one
UPDATE supply_items SET archived_at = NULL, updated_at = now()
WHERE id = @id
RETURNING *;

-- Fails with a foreign key violation while requests or movements still use it.
-- name: DeleteSupplyItem :execrows
DELETE FROM supply_items WHERE id = @id;

-- name: CountSupplyItemUsage :one
SELECT
    (SELECT count(*) FROM supply_requests sr WHERE sr.item_id = @id)::bigint AS requests,
    (SELECT count(*) FROM stock_movements sm WHERE sm.item_id = @id)::bigint AS movements;

-- MergeItems (admin), run in ONE transaction, in this order:
--   0. MergeFoldConflictingRequests
--   1. MergeCancelConflictingRequests  (the partial unique index allows one open
--      request per emergency+location+item; the source's duplicate is cancelled)
--   2. MergeMoveRequests
--   3. MergeMoveMovements
--   4. ArchiveSupplyItem (source)
-- Unit mismatch between items is for the service to reject or accept.

-- Step 0: fold the source's open request into the target's open request at the
-- same site: quantities add up (NULL = any amount wins), the more urgent
-- priority wins.
-- name: MergeFoldConflictingRequests :execrows
UPDATE supply_requests t SET
    quantity_needed = CASE
        WHEN t.quantity_needed IS NULL OR s.quantity_needed IS NULL THEN NULL
        ELSE t.quantity_needed + s.quantity_needed
    END,
    priority   = LEAST(t.priority, s.priority),
    updated_at = now()
FROM supply_requests s
WHERE s.item_id = @source_id AND s.status = 'open'
  AND t.item_id = @target_id AND t.status = 'open'
  AND t.emergency_id = s.emergency_id AND t.location_id = s.location_id;

-- name: MergeCancelConflictingRequests :execrows
UPDATE supply_requests s SET status = 'cancelled', updated_at = now()
WHERE s.item_id = @source_id AND s.status = 'open'
  AND EXISTS (
      SELECT 1 FROM supply_requests t
      WHERE t.item_id = @target_id AND t.status = 'open'
        AND t.emergency_id = s.emergency_id AND t.location_id = s.location_id
  );

-- name: MergeMoveRequests :execrows
UPDATE supply_requests SET item_id = @target_id, updated_at = now()
WHERE item_id = @source_id;

-- name: MergeMoveMovements :execrows
UPDATE stock_movements SET item_id = @target_id WHERE item_id = @source_id;

-- --------------------------------------------------------------- requests

-- name: CreateSupplyRequest :one
INSERT INTO supply_requests (emergency_id, location_id, item_id, quantity_needed, priority, public_note, created_by)
VALUES (@emergency_id, @location_id, @item_id, sqlc.narg('quantity_needed'), @priority, @public_note, sqlc.narg('created_by'))
RETURNING *;

-- Request with item, location and progress (received since the request was created).
-- name: GetSupplyRequest :one
SELECT
    r.*,
    i.category_id,
    i.name AS item_name,
    i.unit AS item_unit,
    l.name AS location_name,
    COALESCE(rec.received, 0)::numeric(12, 2) AS received
FROM supply_requests r
JOIN supply_items i ON i.id = r.item_id
JOIN locations l ON l.id = r.location_id
LEFT JOIN LATERAL (
    SELECT sum(m.quantity) AS received
    FROM stock_movements m
    WHERE m.emergency_id = r.emergency_id AND m.location_id = r.location_id AND m.item_id = r.item_id
      AND m.kind IN ('donation_in', 'transfer_in') AND m.occurred_at >= r.created_at
) rec ON true
WHERE r.id = @id;

-- Panel list, one query per screen (no N+1). Keyset on id, newest first.
-- name: ListSupplyRequests :many
SELECT
    r.*,
    i.category_id,
    i.name AS item_name,
    i.unit AS item_unit,
    l.name AS location_name,
    COALESCE(rec.received, 0)::numeric(12, 2) AS received
FROM supply_requests r
JOIN supply_items i ON i.id = r.item_id
JOIN locations l ON l.id = r.location_id
LEFT JOIN LATERAL (
    SELECT sum(m.quantity) AS received
    FROM stock_movements m
    WHERE m.emergency_id = r.emergency_id AND m.location_id = r.location_id AND m.item_id = r.item_id
      AND m.kind IN ('donation_in', 'transfer_in') AND m.occurred_at >= r.created_at
) rec ON true
WHERE r.emergency_id = @emergency_id
  AND (sqlc.narg('location_id')::uuid IS NULL OR r.location_id = sqlc.narg('location_id')::uuid)
  AND (sqlc.narg('item_id')::uuid IS NULL OR r.item_id = sqlc.narg('item_id')::uuid)
  AND (cardinality(@statuses::request_status[]) = 0 OR r.status = ANY(@statuses::request_status[]))
  AND (cardinality(@priorities::priority[]) = 0 OR r.priority = ANY(@priorities::priority[]))
  AND (sqlc.narg('after_id')::uuid IS NULL OR r.id < sqlc.narg('after_id')::uuid)
ORDER BY r.id DESC
LIMIT @lim;

-- name: UpdateSupplyRequest :one
UPDATE supply_requests SET
    quantity_needed = sqlc.narg('quantity_needed'),
    priority        = @priority,
    public_note     = @public_note,
    updated_at      = now()
WHERE id = @id
RETURNING *;

-- name: SetSupplyRequestStatus :one
UPDATE supply_requests SET status = @status, updated_at = now()
WHERE id = @id
RETURNING *;
