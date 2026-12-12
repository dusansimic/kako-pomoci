-- Ledger only: stock is never updated in place.

-- name: InsertStockMovement :one
INSERT INTO stock_movements (
    emergency_id, location_id, item_id, kind, quantity, occurred_at,
    donor_name, recipient, note, transfer_group_id, recorded_by
) VALUES (
    @emergency_id, @location_id, @item_id, @kind, @quantity,
    COALESCE(sqlc.narg('occurred_at')::timestamptz, now()),
    sqlc.narg('donor_name'), sqlc.narg('recipient'), @note,
    sqlc.narg('transfer_group_id'), sqlc.narg('recorded_by')
)
RETURNING *;

-- Serialise concurrent writers of one (location, item) stock inside a tx
-- (call before reading the balance and writing a negative movement).
-- name: LockStock :exec
SELECT pg_advisory_xact_lock(hashtextextended(@location_id::text || ':' || @item_id::text, 0));

-- name: GetStockBalance :one
SELECT COALESCE(sum(quantity), 0)::numeric(12, 2) AS balance
FROM stock_movements
WHERE emergency_id = @emergency_id AND location_id = @location_id AND item_id = @item_id;

-- Stock per (location, item), with names. Covered by stock_movements_stock_idx.
-- @location_id NULL = all locations of the emergency. Zero rows hidden unless asked.
-- name: GetStock :many
SELECT
    m.location_id,
    l.name AS location_name,
    m.item_id,
    i.name AS item_name,
    i.unit AS item_unit,
    i.category_id,
    sum(m.quantity)::numeric(12, 2) AS quantity
FROM stock_movements m
JOIN locations l ON l.id = m.location_id
JOIN supply_items i ON i.id = m.item_id
WHERE m.emergency_id = @emergency_id
  AND (sqlc.narg('location_id')::uuid IS NULL OR m.location_id = sqlc.narg('location_id')::uuid)
GROUP BY m.location_id, l.name, m.item_id, i.name, i.unit, i.category_id
HAVING @include_zero::bool OR sum(m.quantity) <> 0
ORDER BY l.name, i.name;

-- Movement history. Keyset on (occurred_at, id), newest first
-- (index stock_movements_emergency_idx).
-- name: ListStockMovements :many
SELECT
    m.*,
    l.name AS location_name,
    i.name AS item_name,
    i.unit AS item_unit,
    u.username AS recorded_by_username
FROM stock_movements m
JOIN locations l ON l.id = m.location_id
JOIN supply_items i ON i.id = m.item_id
LEFT JOIN users u ON u.id = m.recorded_by
WHERE m.emergency_id = @emergency_id
  AND (sqlc.narg('location_id')::uuid IS NULL OR m.location_id = sqlc.narg('location_id')::uuid)
  AND (sqlc.narg('item_id')::uuid IS NULL OR m.item_id = sqlc.narg('item_id')::uuid)
  AND (cardinality(@kinds::movement_kind[]) = 0 OR m.kind = ANY(@kinds::movement_kind[]))
  AND (sqlc.narg('after_occurred_at')::timestamptz IS NULL
       OR (m.occurred_at, m.id) < (sqlc.narg('after_occurred_at')::timestamptz, sqlc.narg('after_id')::uuid))
ORDER BY m.occurred_at DESC, m.id DESC
LIMIT @lim;

-- name: ListTransferMovements :many
SELECT * FROM stock_movements WHERE transfer_group_id = @transfer_group_id ORDER BY quantity;

-- One movement with names (response of RecordMovement and Transfer).
-- name: GetStockMovement :one
SELECT
    m.*,
    l.name AS location_name,
    i.name AS item_name,
    i.unit AS item_unit,
    u.username AS recorded_by_username
FROM stock_movements m
JOIN locations l ON l.id = m.location_id
JOIN supply_items i ON i.id = m.item_id
LEFT JOIN users u ON u.id = m.recorded_by
WHERE m.id = @id;
