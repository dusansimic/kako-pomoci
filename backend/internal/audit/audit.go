// Package audit writes audit log rows.
package audit

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/google/uuid"

	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
)

// Write adds one audit row. Call it inside the transaction of the write it
// describes (q is the transaction's *sqlc.Queries). The actor is the user in
// ctx; the row has no actor for system calls. A zero entityID is stored as
// NULL. data is encoded as JSON (nil becomes {}); never put secrets in it.
func Write(ctx context.Context, q *sqlc.Queries, action, entityType string, entityID uuid.UUID, data any) error {
	if data == nil {
		data = struct{}{}
	}
	raw, err := json.Marshal(data)
	if err != nil {
		return fmt.Errorf("encode audit data: %w", err)
	}

	var actor *uuid.UUID
	if p := auth.PrincipalFromContext(ctx); p != nil {
		id := p.UserID
		actor = &id
	}
	var entity *uuid.UUID
	if entityID != uuid.Nil {
		entity = &entityID
	}

	if err := q.InsertAuditLog(ctx, sqlc.InsertAuditLogParams{
		UserID:     actor,
		Action:     action,
		EntityType: entityType,
		EntityID:   entity,
		Data:       raw,
	}); err != nil {
		return fmt.Errorf("insert audit log: %w", err)
	}
	return nil
}
