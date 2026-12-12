-- name: CreateEmergency :one
INSERT INTO emergencies (
    slug, title, summary, description, kind, status,
    center_lat, center_lng, default_zoom, started_at, ended_at, created_by
) VALUES (
    @slug, @title, @summary, @description, @kind, @status,
    @center_lat, @center_lng, @default_zoom, COALESCE(sqlc.narg('started_at')::timestamptz, now()),
    sqlc.narg('ended_at')::timestamptz,
    sqlc.narg('created_by')
)
RETURNING *;

-- name: GetEmergency :one
SELECT * FROM emergencies WHERE id = @id;

-- name: GetEmergencyBySlug :one
SELECT * FROM emergencies WHERE slug = @slug;

-- name: EmergencySlugExists :one
SELECT EXISTS (SELECT 1 FROM emergencies WHERE slug = @slug);

-- Panel list. Keyset on id (newest first). Empty @statuses = all statuses.
-- name: ListEmergencies :many
SELECT * FROM emergencies
WHERE (cardinality(@statuses::emergency_status[]) = 0 OR status = ANY(@statuses::emergency_status[]))
  AND (sqlc.narg('after_id')::uuid IS NULL OR id < sqlc.narg('after_id')::uuid)
ORDER BY id DESC
LIMIT @lim;

-- name: UpdateEmergency :one
UPDATE emergencies SET
    slug         = @slug,
    title        = @title,
    summary      = @summary,
    description  = @description,
    kind         = @kind,
    center_lat   = @center_lat,
    center_lng   = @center_lng,
    default_zoom = @default_zoom,
    started_at   = COALESCE(sqlc.narg('started_at')::timestamptz, started_at),
    ended_at     = sqlc.narg('ended_at')::timestamptz,
    updated_at   = now()
WHERE id = @id
RETURNING *;

-- ended_at follows status: set on resolved/archived, cleared when re-activated.
-- name: SetEmergencyStatus :one
UPDATE emergencies SET
    status     = @status::emergency_status,
    ended_at   = CASE
                     WHEN @status::emergency_status IN ('resolved', 'archived') THEN COALESCE(ended_at, now())
                     WHEN @status::emergency_status = 'active' THEN NULL
                     ELSE ended_at
                 END,
    updated_at = now()
WHERE id = @id
RETURNING *;

-- ------------------------------------------------------------ dashboard

-- Counters for the dashboard header (one round trip).
-- name: GetEmergencyCounters :one
SELECT
    (SELECT count(*) FROM supply_requests r
      WHERE r.emergency_id = @emergency_id AND r.status = 'open')::bigint AS open_requests,
    (SELECT count(*) FROM supply_requests r
      WHERE r.emergency_id = @emergency_id AND r.status = 'open' AND r.priority = 'urgent')::bigint AS urgent_requests,
    (SELECT count(*) FROM volunteer_needs v
      WHERE v.emergency_id = @emergency_id AND v.status = 'open')::bigint AS open_volunteer_needs,
    (SELECT count(*) FROM emergency_locations el
      WHERE el.emergency_id = @emergency_id)::bigint AS sites_total,
    (SELECT count(*) FROM stock_movements m
      WHERE m.emergency_id = @emergency_id AND m.kind = 'donation_in'
        AND m.occurred_at >= now() - interval '24 hours')::bigint AS donations_24h;

-- Open requests grouped by priority (urgent first).
-- name: CountOpenRequestsByPriority :many
SELECT priority, count(*)::bigint AS total
FROM supply_requests
WHERE emergency_id = @emergency_id AND status = 'open'
GROUP BY priority
ORDER BY priority;

-- Sites grouped by status.
-- name: CountSitesByStatus :many
SELECT status, count(*)::bigint AS total
FROM emergency_locations
WHERE emergency_id = @emergency_id
GROUP BY status
ORDER BY status;

-- Donations per day for the last N days (parameter days) (days without donations give 0).
-- Days are cut in the database session time zone (UTC by default).
-- name: CountDonationsPerDay :many
SELECT (current_date - g.n)::date AS day, COALESCE(c.total, 0)::bigint AS donations
FROM generate_series(0, sqlc.arg(days)::int - 1) AS g (n)
LEFT JOIN (
    SELECT occurred_at::date AS day, count(*) AS total
    FROM stock_movements
    WHERE emergency_id = @emergency_id
      AND kind = 'donation_in'
      AND occurred_at >= current_date - (sqlc.arg(days)::int - 1)
    GROUP BY 1
) c ON c.day = current_date - g.n
ORDER BY day;

-- ------------------------------------------------- sites (emergency_locations)

-- name: AttachLocation :one
INSERT INTO emergency_locations (emergency_id, location_id, status, public_note, internal_note, capacity, occupancy, updated_by)
VALUES (@emergency_id, @location_id, @status, @public_note, @internal_note,
        sqlc.narg('capacity'), sqlc.narg('occupancy'), sqlc.narg('updated_by'))
RETURNING *;

-- name: GetSite :one
SELECT * FROM emergency_locations
WHERE emergency_id = @emergency_id AND location_id = @location_id;

-- name: UpdateSite :one
UPDATE emergency_locations SET
    status        = @status,
    public_note   = @public_note,
    internal_note = @internal_note,
    capacity      = sqlc.narg('capacity'),
    occupancy     = sqlc.narg('occupancy'),
    updated_by    = sqlc.narg('updated_by'),
    updated_at    = now()
WHERE emergency_id = @emergency_id AND location_id = @location_id
RETURNING *;

-- name: DetachLocation :execrows
DELETE FROM emergency_locations
WHERE emergency_id = @emergency_id AND location_id = @location_id;

-- Panel screen "sites of an emergency": location + site data + request counts
-- in one query (internal_note included; panel only).
-- name: ListEmergencySites :many
SELECT
    l.*,
    el.status AS site_status,
    el.public_note,
    el.internal_note,
    el.capacity,
    el.occupancy,
    el.updated_at AS site_updated_at,
    el.updated_by AS site_updated_by,
    (SELECT count(*) FROM supply_requests r
      WHERE r.emergency_id = el.emergency_id AND r.location_id = l.id AND r.status = 'open')::bigint AS open_requests,
    (SELECT count(*) FROM supply_requests r
      WHERE r.emergency_id = el.emergency_id AND r.location_id = l.id AND r.status = 'open'
        AND r.priority = 'urgent')::bigint AS urgent_requests
FROM emergency_locations el
JOIN locations l ON l.id = el.location_id
WHERE el.emergency_id = @emergency_id
  AND (sqlc.narg('location_id')::uuid IS NULL OR el.location_id = sqlc.narg('location_id')::uuid)
  AND (cardinality(@kinds::location_kind[]) = 0 OR l.kind = ANY(@kinds::location_kind[]))
ORDER BY l.name, l.id;
