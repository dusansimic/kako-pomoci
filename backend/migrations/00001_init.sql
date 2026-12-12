-- +goose Up
-- +goose StatementBegin

CREATE EXTENSION IF NOT EXISTS cube;
CREATE EXTENSION IF NOT EXISTS earthdistance;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;

-- unaccent() is only STABLE; an IMMUTABLE wrapper lets us index on it.
CREATE FUNCTION f_unaccent(text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
    RETURN public.unaccent('public.unaccent'::regdictionary, $1);

-- ------------------------------------------------------------------ enums
-- Declaration order matters: `ORDER BY priority` sorts urgent first.
CREATE TYPE user_role AS ENUM ('admin', 'coordinator');
CREATE TYPE emergency_status AS ENUM ('draft', 'active', 'resolved', 'archived');
CREATE TYPE location_kind AS ENUM (
    'donation_point', 'shelter', 'hospital', 'medical_point',
    'distribution_point', 'volunteer_hub', 'other'
);
CREATE TYPE site_status AS ENUM ('open', 'full', 'closed');
CREATE TYPE priority AS ENUM ('urgent', 'high', 'normal', 'low');
CREATE TYPE request_status AS ENUM ('open', 'fulfilled', 'cancelled');
CREATE TYPE movement_kind AS ENUM (
    'donation_in', 'transfer_in', 'distribution_out', 'transfer_out', 'adjustment'
);
CREATE TYPE volunteer_need_status AS ENUM ('open', 'filled', 'cancelled');

-- --------------------------------------------------------------- identity
CREATE TABLE users (
    id            uuid PRIMARY KEY DEFAULT uuidv7(),
    username      text NOT NULL CHECK (char_length(username) BETWEEN 3 AND 64),
    email         text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
    display_name  text NOT NULL DEFAULT '' CHECK (char_length(display_name) <= 128),
    role          user_role NOT NULL DEFAULT 'coordinator',
    password_hash text,                 -- NULL => Google sign-in only
    disabled_at   timestamptz,
    last_login_at timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_username_key ON users (lower(username));
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE user_identities (
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider   text NOT NULL CHECK (provider IN ('google')),
    subject    text NOT NULL,
    email      text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (provider, subject)
);
CREATE INDEX user_identities_user_idx ON user_identities (user_id);

CREATE TABLE sessions (
    id            uuid PRIMARY KEY DEFAULT uuidv7(), -- public half of the token
    verifier_hash bytea NOT NULL,                    -- sha256 of the secret half
    user_id       uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at    timestamptz NOT NULL DEFAULT now(),
    last_seen_at  timestamptz NOT NULL DEFAULT now(),
    expires_at    timestamptz NOT NULL,              -- absolute lifetime
    revoked_at    timestamptz,
    ip            inet,
    user_agent    text NOT NULL DEFAULT ''
);
CREATE INDEX sessions_user_active_idx ON sessions (user_id) WHERE revoked_at IS NULL;

CREATE TABLE audit_log (
    id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id     uuid REFERENCES users (id) ON DELETE SET NULL,
    action      text NOT NULL,
    entity_type text NOT NULL,
    entity_id   uuid,
    data        jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_created_idx ON audit_log (created_at DESC);
CREATE INDEX audit_log_entity_idx ON audit_log (entity_type, entity_id);
CREATE INDEX audit_log_user_idx ON audit_log (user_id, id DESC);

-- ------------------------------------------------- emergencies, locations
CREATE TABLE emergencies (
    id           uuid PRIMARY KEY DEFAULT uuidv7(),
    slug         text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    title        text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    summary      text NOT NULL DEFAULT '',
    description  text NOT NULL DEFAULT '',
    kind         text NOT NULL DEFAULT 'other'
                 CHECK (kind IN ('flood', 'fire', 'earthquake', 'storm', 'other')),
    status       emergency_status NOT NULL DEFAULT 'draft',
    center_lat   double precision NOT NULL CHECK (center_lat BETWEEN -90 AND 90),
    center_lng   double precision NOT NULL CHECK (center_lng BETWEEN -180 AND 180),
    default_zoom integer NOT NULL DEFAULT 10 CHECK (default_zoom BETWEEN 0 AND 22),
    started_at   timestamptz NOT NULL DEFAULT now(),
    ended_at     timestamptz,
    created_by   uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE INDEX emergencies_status_idx ON emergencies (status, id DESC);

CREATE TABLE locations (
    id            uuid PRIMARY KEY DEFAULT uuidv7(),
    name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    kind          location_kind NOT NULL,
    address       text NOT NULL DEFAULT '',
    city          text NOT NULL DEFAULT '',
    lat           double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
    lng           double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
    phone         text NOT NULL DEFAULT '',
    email         text NOT NULL DEFAULT '',
    website       text NOT NULL DEFAULT '',
    opening_hours text NOT NULL DEFAULT '',
    description   text NOT NULL DEFAULT '',
    is_permanent  boolean NOT NULL DEFAULT false, -- shown in every emergency (hospitals)
    archived_at   timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX locations_earth_idx ON locations USING gist (ll_to_earth(lat, lng));
CREATE INDEX locations_name_trgm ON locations USING gin (f_unaccent(lower(name)) gin_trgm_ops);
CREATE INDEX locations_name_idx ON locations (name, id);
CREATE INDEX locations_permanent_idx ON locations (kind) WHERE is_permanent AND archived_at IS NULL;

CREATE TABLE emergency_locations (
    emergency_id  uuid NOT NULL REFERENCES emergencies (id) ON DELETE CASCADE,
    location_id   uuid NOT NULL REFERENCES locations (id) ON DELETE RESTRICT,
    status        site_status NOT NULL DEFAULT 'open',
    public_note   text NOT NULL DEFAULT '',
    internal_note text NOT NULL DEFAULT '',
    capacity      integer CHECK (capacity >= 0),
    occupancy     integer CHECK (occupancy >= 0),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    updated_by    uuid REFERENCES users (id) ON DELETE SET NULL,
    PRIMARY KEY (emergency_id, location_id)
);
CREATE INDEX emergency_locations_location_idx ON emergency_locations (location_id);

-- --------------------------------------------------------------- supplies
CREATE TABLE supply_categories (
    id         uuid PRIMARY KEY DEFAULT uuidv7(),
    slug       text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    sort_order integer NOT NULL DEFAULT 0
);

CREATE TABLE supply_items (
    id          uuid PRIMARY KEY DEFAULT uuidv7(),
    category_id uuid NOT NULL REFERENCES supply_categories (id) ON DELETE RESTRICT,
    name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
    unit        text NOT NULL DEFAULT 'kom' CHECK (char_length(unit) BETWEEN 1 AND 20),
    archived_at timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX supply_items_name_key ON supply_items (lower(name));
CREATE INDEX supply_items_name_trgm ON supply_items USING gin (f_unaccent(lower(name)) gin_trgm_ops);
CREATE INDEX supply_items_category_idx ON supply_items (category_id);

CREATE TABLE supply_requests (
    id              uuid PRIMARY KEY DEFAULT uuidv7(),
    emergency_id    uuid NOT NULL REFERENCES emergencies (id) ON DELETE CASCADE,
    location_id     uuid NOT NULL REFERENCES locations (id) ON DELETE RESTRICT,
    item_id         uuid NOT NULL REFERENCES supply_items (id) ON DELETE RESTRICT,
    quantity_needed numeric(12, 2) CHECK (quantity_needed > 0), -- NULL = any amount
    priority        priority NOT NULL DEFAULT 'normal',
    status          request_status NOT NULL DEFAULT 'open',
    public_note     text NOT NULL DEFAULT '',
    created_by      uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX supply_requests_open_key
    ON supply_requests (emergency_id, location_id, item_id) WHERE status = 'open';
CREATE INDEX supply_requests_location_idx ON supply_requests (location_id, emergency_id);
CREATE INDEX supply_requests_item_idx ON supply_requests (item_id, emergency_id);
CREATE INDEX supply_requests_emergency_idx ON supply_requests (emergency_id, status, priority);

CREATE TABLE stock_movements (
    id                uuid PRIMARY KEY DEFAULT uuidv7(),
    emergency_id      uuid NOT NULL REFERENCES emergencies (id) ON DELETE CASCADE,
    location_id       uuid NOT NULL REFERENCES locations (id) ON DELETE RESTRICT,
    item_id           uuid NOT NULL REFERENCES supply_items (id) ON DELETE RESTRICT,
    kind              movement_kind NOT NULL,
    quantity          numeric(12, 2) NOT NULL, -- signed: in > 0, out < 0
    occurred_at       timestamptz NOT NULL DEFAULT now(),
    donor_name        text,
    recipient         text,
    note              text NOT NULL DEFAULT '',
    transfer_group_id uuid,
    recorded_by       uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at        timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT stock_movements_sign_chk CHECK (
        CASE kind
            WHEN 'donation_in' THEN quantity > 0
            WHEN 'transfer_in' THEN quantity > 0
            WHEN 'distribution_out' THEN quantity < 0
            WHEN 'transfer_out' THEN quantity < 0
            WHEN 'adjustment' THEN quantity <> 0
        END
    ),
    CONSTRAINT stock_movements_transfer_chk CHECK (
        (kind IN ('transfer_in', 'transfer_out')) = (transfer_group_id IS NOT NULL)
    )
);
CREATE INDEX stock_movements_stock_idx ON stock_movements (location_id, item_id, occurred_at);
CREATE INDEX stock_movements_emergency_idx ON stock_movements (emergency_id, occurred_at DESC, id DESC);
CREATE INDEX stock_movements_item_idx ON stock_movements (item_id);
CREATE INDEX stock_movements_transfer_idx ON stock_movements (transfer_group_id)
    WHERE transfer_group_id IS NOT NULL;

-- ------------------------------------------------------------- volunteers
CREATE TABLE volunteer_needs (
    id            uuid PRIMARY KEY DEFAULT uuidv7(),
    emergency_id  uuid NOT NULL REFERENCES emergencies (id) ON DELETE CASCADE,
    location_id   uuid REFERENCES locations (id) ON DELETE SET NULL,
    title         text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
    description   text NOT NULL DEFAULT '',
    people_needed integer CHECK (people_needed > 0),
    skills        text[] NOT NULL DEFAULT '{}',
    starts_at     timestamptz NOT NULL,
    ends_at       timestamptz,
    contact       text NOT NULL DEFAULT '',
    status        volunteer_need_status NOT NULL DEFAULT 'open',
    created_by    uuid REFERENCES users (id) ON DELETE SET NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CHECK (ends_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX volunteer_needs_emergency_idx ON volunteer_needs (emergency_id, status, starts_at);
CREATE INDEX volunteer_needs_location_idx ON volunteer_needs (location_id) WHERE location_id IS NOT NULL;

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS volunteer_needs;
DROP TABLE IF EXISTS stock_movements;
DROP TABLE IF EXISTS supply_requests;
DROP TABLE IF EXISTS supply_items;
DROP TABLE IF EXISTS supply_categories;
DROP TABLE IF EXISTS emergency_locations;
DROP TABLE IF EXISTS locations;
DROP TABLE IF EXISTS emergencies;
DROP TABLE IF EXISTS audit_log;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS user_identities;
DROP TABLE IF EXISTS users;
DROP TYPE IF EXISTS volunteer_need_status;
DROP TYPE IF EXISTS movement_kind;
DROP TYPE IF EXISTS request_status;
DROP TYPE IF EXISTS priority;
DROP TYPE IF EXISTS site_status;
DROP TYPE IF EXISTS location_kind;
DROP TYPE IF EXISTS emergency_status;
DROP TYPE IF EXISTS user_role;
DROP FUNCTION IF EXISTS f_unaccent(text);
DROP EXTENSION IF EXISTS unaccent;
DROP EXTENSION IF EXISTS pg_trgm;
DROP EXTENSION IF EXISTS earthdistance;
DROP EXTENSION IF EXISTS cube;
-- +goose StatementEnd
