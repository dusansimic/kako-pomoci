// Package migrations embeds the goose SQL migrations.
package migrations

import "embed"

// FS holds all migration files (00001_init.sql, ...).
//
//go:embed *.sql
var FS embed.FS
