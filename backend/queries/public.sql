-- Public portal queries. Explicit column lists on purpose: nothing internal
-- (internal_note, created_by, audit data) may reach a public response.
-- Only emergencies with status active or resolved are visible.

-- name: ListPublicEmergencies :many
SELECT id, slug, title, summary, kind, status, center_lat, center_lng, default_zoom, started_at, ended_at
FROM emergencies
WHERE status IN ('active', 'resolved')
ORDER BY (status = 'active') DESC, started_at DESC, id DESC;

-- name: GetPublicEmergencyBySlug :one
SELECT id, slug, title, summary, description, kind, status, center_lat, center_lng, default_zoom, started_at, ended_at
FROM emergencies
WHERE slug = @slug AND status IN ('active', 'resolved');

-- Sites of an emergency for the list + map. Counts included (no N+1).
-- name: ListPublicLocations :many
SELECT
    l.id, l.name, l.kind, l.address, l.city, l.lat, l.lng, l.phone, l.opening_hours, l.is_permanent,
    el.status AS site_status,
    el.public_note,
    el.capacity,
    el.occupancy,
    (SELECT count(*) FROM supply_requests r
      WHERE r.emergency_id = el.emergency_id AND r.location_id = l.id AND r.status = 'open')::bigint AS open_requests,
    (SELECT count(*) FROM supply_requests r
      WHERE r.emergency_id = el.emergency_id AND r.location_id = l.id AND r.status = 'open'
        AND r.priority = 'urgent')::bigint AS urgent_requests
FROM emergency_locations el
JOIN emergencies e ON e.id = el.emergency_id AND e.status IN ('active', 'resolved')
JOIN locations l ON l.id = el.location_id
WHERE el.emergency_id = @emergency_id
  AND l.archived_at IS NULL
  AND (cardinality(@kinds::location_kind[]) = 0 OR l.kind = ANY(@kinds::location_kind[]))
ORDER BY l.name, l.id;

-- Nearest sites of an emergency (KNN through the GiST index on ll_to_earth).
-- earth_box prefilters by radius (metres); ORDER BY <-> gives nearest first.
--
-- EXPLAIN (ANALYZE) on 5060 locations, all attached to one emergency
-- (center 44.8/20.46, radius 5 km, LIMIT 20, 83 rows in the box):
-- Limit (actual rows=20)
--   -> Sort  Sort Key: (ll_to_earth(l.lat, l.lng))::cube <-> '(...)'::cube  (top-N heapsort)
--     -> Nested Loop (actual rows=81)
--       -> Bitmap Heap Scan on locations l (actual rows=81)
--            Recheck Cond: '(box)'::cube @> (ll_to_earth(lat, lng))::cube
--         -> Bitmap Index Scan on locations_earth_idx (actual rows=81)   <- GiST
--       -> Index Scan using emergency_locations_location_idx on el (loops=81)
-- Execution Time: 3.6 ms (planning 5 ms, cold). Radius 100 km (5060 rows in box): 39 ms.
-- The box prefilter shrinks the set, so Postgres sorts it (top-N). Without the
-- join and box, the same ORDER BY alone runs as an ordered GiST KNN scan:
--   Limit -> Index Scan using locations_earth_idx  Order By: ... <-> ...  (0.65 ms)
-- name: ListNearbyLocations :many
SELECT
    l.id, l.name, l.kind, l.address, l.city, l.lat, l.lng, l.phone, l.opening_hours, l.is_permanent,
    el.status AS site_status,
    el.public_note,
    el.capacity,
    el.occupancy,
    earth_distance(ll_to_earth(l.lat, l.lng), ll_to_earth(@lat::float8, @lng::float8))::float8 AS distance_m
FROM locations l
JOIN emergency_locations el ON el.location_id = l.id AND el.emergency_id = @emergency_id
JOIN emergencies e ON e.id = el.emergency_id AND e.status IN ('active', 'resolved')
WHERE l.archived_at IS NULL
  AND (cardinality(@kinds::location_kind[]) = 0 OR l.kind = ANY(@kinds::location_kind[]))
  AND earth_box(ll_to_earth(@lat::float8, @lng::float8), @radius_m::float8) @> ll_to_earth(l.lat, l.lng)
ORDER BY ll_to_earth(l.lat, l.lng) <-> ll_to_earth(@lat::float8, @lng::float8)
LIMIT @lim;

-- Permanent places (hospitals) shown for every emergency. Not tied to a site row.
-- name: ListPermanentLocations :many
SELECT id, name, kind, address, city, lat, lng, phone, opening_hours
FROM locations
WHERE is_permanent AND archived_at IS NULL
ORDER BY name, id;

-- One location with its site data. Permanent locations are visible even without
-- a site row (site_status then defaults to open).
-- name: GetPublicLocation :one
SELECT
    l.id, l.name, l.kind, l.address, l.city, l.lat, l.lng, l.phone, l.email, l.website,
    l.opening_hours, l.description, l.is_permanent,
    COALESCE(el.status, 'open'::site_status) AS site_status,
    COALESCE(el.public_note, '')::text AS public_note,
    el.capacity,
    el.occupancy
FROM locations l
JOIN emergencies e ON e.id = @emergency_id AND e.status IN ('active', 'resolved')
LEFT JOIN emergency_locations el ON el.location_id = l.id AND el.emergency_id = e.id
WHERE l.id = @id
  AND l.archived_at IS NULL
  AND (el.location_id IS NOT NULL OR l.is_permanent);

-- Open requests of one site, urgent first, with progress.
-- name: ListPublicLocationRequests :many
SELECT
    r.id, r.priority, r.quantity_needed, r.public_note,
    i.id AS item_id, i.name AS item_name, i.unit AS item_unit,
    c.slug AS category_slug,
    COALESCE(rec.received, 0)::numeric(12, 2) AS received
FROM supply_requests r
JOIN emergencies e ON e.id = r.emergency_id AND e.status IN ('active', 'resolved')
JOIN supply_items i ON i.id = r.item_id
JOIN supply_categories c ON c.id = i.category_id
LEFT JOIN LATERAL (
    SELECT sum(m.quantity) AS received
    FROM stock_movements m
    WHERE m.emergency_id = r.emergency_id AND m.location_id = r.location_id AND m.item_id = r.item_id
      AND m.kind IN ('donation_in', 'transfer_in') AND m.occurred_at >= r.created_at
) rec ON true
WHERE r.emergency_id = @emergency_id AND r.location_id = @location_id AND r.status = 'open'
ORDER BY r.priority, i.name, r.id;

-- Open volunteer needs of one site.
-- name: ListPublicLocationVolunteerNeeds :many
SELECT v.id, v.title, v.description, v.people_needed, v.skills, v.starts_at, v.ends_at, v.contact
FROM volunteer_needs v
JOIN emergencies e ON e.id = v.emergency_id AND e.status IN ('active', 'resolved')
WHERE v.emergency_id = @emergency_id AND v.location_id = @location_id AND v.status = 'open'
ORDER BY v.starts_at, v.id;

-- All open volunteer needs of an emergency ("Volonteri" tab).
-- name: ListPublicVolunteerNeeds :many
SELECT
    v.id, v.title, v.description, v.people_needed, v.skills, v.starts_at, v.ends_at, v.contact,
    v.location_id,
    l.name AS location_name,
    l.lat AS location_lat,
    l.lng AS location_lng
FROM volunteer_needs v
JOIN emergencies e ON e.id = v.emergency_id AND e.status IN ('active', 'resolved')
LEFT JOIN locations l ON l.id = v.location_id AND l.archived_at IS NULL
WHERE v.emergency_id = @emergency_id AND v.status = 'open'
  AND (v.ends_at IS NULL OR v.ends_at > now())
ORDER BY v.starts_at, v.id;

-- "Where can I bring X": open requests whose item name matches @query
-- (accent and case insensitive; trigram similarity OR substring), at sites that
-- are not closed. Order: priority (urgent first), then name. Public columns only.
-- The item match runs first as a MATERIALIZED CTE so the trigram GIN index
-- (supply_items_name_trgm) answers it on a big catalog; requests are then
-- reached through supply_requests_item_idx (item_id, emergency_id).
-- SearchNeedsNear is the same with a user position: priority, then distance.
-- (Two queries because sqlc cannot type a nullable distance column.)
--
-- EXPLAIN (ANALYZE) on 5060 sites, 91 items, 15180 open requests:
-- Limit (actual rows=50)
--   CTE matched_items
--     -> Seq Scan on supply_items (actual rows=2)   <- 91 rows: seq scan is cheapest
--   -> Incremental Sort  Sort Key: r.priority, i.name, r.id  Presorted Key: r.priority
--     -> Nested Loop ... Index Scan using supply_requests_emergency_idx on r (rows=2528, stops early)
--        -> Index Scan using emergency_locations_location_idx on el
--        -> Index Scan using locations_pkey on l
-- Execution Time: 2.7 ms ('voda', 56 rows found; 'samp' 4.9 ms).
-- The item filter with seqscan off uses the trigram index (BitmapOr of two
-- Bitmap Index Scan on supply_items_name_trgm: one for %, one for LIKE), so on a
-- big catalog the match is an index lookup. With 91 items the planner skips it.
-- name: SearchNeeds :many
WITH matched_items AS MATERIALIZED (
    SELECT id, name, unit
    FROM supply_items
    WHERE archived_at IS NULL
      AND (f_unaccent(lower(name)) % f_unaccent(lower(@query::text))
           OR f_unaccent(lower(name)) LIKE '%' || f_unaccent(lower(@query::text)) || '%')
)
SELECT
    r.id AS request_id,
    r.priority,
    r.quantity_needed,
    r.public_note AS request_note,
    i.id AS item_id,
    i.name AS item_name,
    i.unit AS item_unit,
    l.id AS location_id,
    l.name AS location_name,
    l.kind AS location_kind,
    l.address,
    l.city,
    l.lat,
    l.lng,
    el.status AS site_status
FROM matched_items i
JOIN supply_requests r ON r.item_id = i.id AND r.emergency_id = @emergency_id AND r.status = 'open'
JOIN emergencies e ON e.id = r.emergency_id AND e.status IN ('active', 'resolved')
JOIN emergency_locations el ON el.emergency_id = r.emergency_id AND el.location_id = r.location_id
JOIN locations l ON l.id = r.location_id
WHERE l.archived_at IS NULL
  AND el.status <> 'closed'
ORDER BY r.priority, i.name, r.id
LIMIT @lim;

-- name: SearchNeedsNear :many
WITH matched_items AS MATERIALIZED (
    SELECT id, name, unit
    FROM supply_items
    WHERE archived_at IS NULL
      AND (f_unaccent(lower(name)) % f_unaccent(lower(@query::text))
           OR f_unaccent(lower(name)) LIKE '%' || f_unaccent(lower(@query::text)) || '%')
)
SELECT
    r.id AS request_id,
    r.priority,
    r.quantity_needed,
    r.public_note AS request_note,
    i.id AS item_id,
    i.name AS item_name,
    i.unit AS item_unit,
    l.id AS location_id,
    l.name AS location_name,
    l.kind AS location_kind,
    l.address,
    l.city,
    l.lat,
    l.lng,
    el.status AS site_status,
    earth_distance(ll_to_earth(l.lat, l.lng), ll_to_earth(@lat::float8, @lng::float8))::float8 AS distance_m
FROM matched_items i
JOIN supply_requests r ON r.item_id = i.id AND r.emergency_id = @emergency_id AND r.status = 'open'
JOIN emergencies e ON e.id = r.emergency_id AND e.status IN ('active', 'resolved')
JOIN emergency_locations el ON el.emergency_id = r.emergency_id AND el.location_id = r.location_id
JOIN locations l ON l.id = r.location_id
WHERE l.archived_at IS NULL
  AND el.status <> 'closed'
ORDER BY r.priority, distance_m, i.name, r.id
LIMIT @lim;
