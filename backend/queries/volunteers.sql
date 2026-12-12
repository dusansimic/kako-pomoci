-- name: CreateVolunteerNeed :one
INSERT INTO volunteer_needs (
    emergency_id, location_id, title, description, people_needed,
    skills, starts_at, ends_at, contact, created_by
) VALUES (
    @emergency_id, sqlc.narg('location_id'), @title, @description, sqlc.narg('people_needed'),
    @skills::text[], @starts_at, sqlc.narg('ends_at'), @contact, sqlc.narg('created_by')
)
RETURNING *;

-- name: GetVolunteerNeed :one
SELECT v.*, l.name AS location_name
FROM volunteer_needs v
LEFT JOIN locations l ON l.id = v.location_id
WHERE v.id = @id;

-- One query for the panel screen: need + location name. Keyset on id.
-- name: ListVolunteerNeeds :many
SELECT v.*, l.name AS location_name
FROM volunteer_needs v
LEFT JOIN locations l ON l.id = v.location_id
WHERE v.emergency_id = @emergency_id
  AND (sqlc.narg('location_id')::uuid IS NULL OR v.location_id = sqlc.narg('location_id')::uuid)
  AND (cardinality(@statuses::volunteer_need_status[]) = 0 OR v.status = ANY(@statuses::volunteer_need_status[]))
  AND (sqlc.narg('after_id')::uuid IS NULL OR v.id < sqlc.narg('after_id')::uuid)
ORDER BY v.id DESC
LIMIT @lim;

-- name: UpdateVolunteerNeed :one
UPDATE volunteer_needs SET
    location_id   = sqlc.narg('location_id'),
    title         = @title,
    description   = @description,
    people_needed = sqlc.narg('people_needed'),
    skills        = @skills::text[],
    starts_at     = @starts_at,
    ends_at       = sqlc.narg('ends_at'),
    contact       = @contact,
    updated_at    = now()
WHERE id = @id
RETURNING *;

-- name: SetVolunteerNeedStatus :one
UPDATE volunteer_needs SET status = @status, updated_at = now()
WHERE id = @id
RETURNING *;
