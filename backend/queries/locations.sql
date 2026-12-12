-- name: CreateLocation :one
INSERT INTO locations (
    name, kind, address, city, lat, lng, phone, email, website,
    opening_hours, description, is_permanent
) VALUES (
    @name, @kind, @address, @city, @lat, @lng, @phone, @email, @website,
    @opening_hours, @description, @is_permanent
)
RETURNING *;

-- name: GetLocation :one
SELECT * FROM locations WHERE id = @id;

-- Panel list and picker. Keyset on (name, id), A to Z.
-- @query matches accent- and case-insensitively (trigram index on name).
-- When @emergency_id is set, `attached` tells if the location is already linked.
-- name: ListLocations :many
SELECT
    l.*,
    (sqlc.narg('emergency_id')::uuid IS NOT NULL AND EXISTS (
        SELECT 1 FROM emergency_locations el
        WHERE el.location_id = l.id AND el.emergency_id = sqlc.narg('emergency_id')::uuid
    ))::bool AS attached
FROM locations l
WHERE (@include_archived::bool OR l.archived_at IS NULL)
  AND (cardinality(@kinds::location_kind[]) = 0 OR l.kind = ANY(@kinds::location_kind[]))
  AND (sqlc.narg('query')::text IS NULL
       OR f_unaccent(lower(l.name)) LIKE '%' || f_unaccent(lower(sqlc.narg('query')::text)) || '%')
  AND (sqlc.narg('after_name')::text IS NULL
       OR (l.name, l.id) > (sqlc.narg('after_name')::text, sqlc.narg('after_id')::uuid))
ORDER BY l.name, l.id
LIMIT @lim;

-- name: UpdateLocation :one
UPDATE locations SET
    name          = @name,
    kind          = @kind,
    address       = @address,
    city          = @city,
    lat           = @lat,
    lng           = @lng,
    phone         = @phone,
    email         = @email,
    website       = @website,
    opening_hours = @opening_hours,
    description   = @description,
    is_permanent  = @is_permanent,
    updated_at    = now()
WHERE id = @id
RETURNING *;

-- name: ArchiveLocation :one
UPDATE locations SET archived_at = COALESCE(archived_at, now()), updated_at = now()
WHERE id = @id
RETURNING *;

-- name: RestoreLocation :one
UPDATE locations SET archived_at = NULL, updated_at = now()
WHERE id = @id
RETURNING *;
