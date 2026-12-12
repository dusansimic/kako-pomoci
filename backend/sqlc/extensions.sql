-- Stubs so sqlc can type-check queries that use extension objects.
-- Not a migration; the real objects come from CREATE EXTENSION in 00001_init.sql.
CREATE DOMAIN cube AS text;
CREATE DOMAIN earth AS cube;
CREATE FUNCTION ll_to_earth(float8, float8) RETURNS earth AS '' LANGUAGE sql;
CREATE FUNCTION earth_box(earth, float8) RETURNS cube AS '' LANGUAGE sql;
CREATE FUNCTION earth_distance(earth, earth) RETURNS float8 AS '' LANGUAGE sql;
CREATE FUNCTION similarity(text, text) RETURNS float4 AS '' LANGUAGE sql;
