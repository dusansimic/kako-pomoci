package service

import (
	"context"
	"errors"
	"strings"
	"time"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/audit"
	"github.com/dusansimic/kako-pomoci/backend/internal/db"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/rpcerr"
	"github.com/dusansimic/kako-pomoci/backend/internal/textutil"
)

const defaultItemLimit = 200

// SupplyService implements kakopomoci.v1.SupplyService.
type SupplyService struct {
	Deps
}

// NewSupplyService returns the supply service.
func NewSupplyService(d Deps) *SupplyService { return &SupplyService{Deps: d} }

func categoryToProto(c sqlc.SupplyCategory) *kakopomociv1.SupplyCategory {
	return &kakopomociv1.SupplyCategory{Id: c.ID.String(), Slug: c.Slug, Name: c.Name, SortOrder: c.SortOrder}
}

func itemToProto(i sqlc.SupplyItem) *kakopomociv1.SupplyItem {
	return &kakopomociv1.SupplyItem{
		Id: i.ID.String(), CategoryId: i.CategoryID.String(), Name: i.Name, Unit: i.Unit, ArchivedAt: tsPtr(i.ArchivedAt),
	}
}

func requestToProto(r sqlc.GetSupplyRequestRow) *kakopomociv1.SupplyRequest {
	return &kakopomociv1.SupplyRequest{
		Id:               r.ID.String(),
		EmergencyId:      r.EmergencyID.String(),
		LocationId:       r.LocationID.String(),
		LocationName:     r.LocationName,
		ItemId:           r.ItemID.String(),
		ItemName:         r.ItemName,
		Unit:             r.ItemUnit,
		CategoryId:       r.CategoryID.String(),
		QuantityNeeded:   optDecString(r.QuantityNeeded),
		QuantityReceived: decString(r.Received),
		Progress:         progress(r.Received, r.QuantityNeeded),
		Priority:         priorityToProto(r.Priority),
		Status:           requestStatusToProto(r.Status),
		PublicNote:       r.PublicNote,
		CreatedBy:        uuidString(r.CreatedBy),
		CreatedAt:        ts(r.CreatedAt),
		UpdatedAt:        ts(r.UpdatedAt),
	}
}

func movementToProto(m sqlc.GetStockMovementRow) *kakopomociv1.StockMovement {
	out := &kakopomociv1.StockMovement{
		Id:              m.ID.String(),
		EmergencyId:     m.EmergencyID.String(),
		LocationId:      m.LocationID.String(),
		LocationName:    m.LocationName,
		ItemId:          m.ItemID.String(),
		ItemName:        m.ItemName,
		Unit:            m.ItemUnit,
		Kind:            movementKindToProto(m.Kind),
		Quantity:        decString(m.Quantity),
		OccurredAt:      ts(m.OccurredAt),
		Note:            m.Note,
		TransferGroupId: optUUIDString(m.TransferGroupID),
		RecordedBy:      uuidString(m.RecordedBy),
		CreatedAt:       ts(m.CreatedAt),
	}
	if m.DonorName != nil {
		out.DonorName = *m.DonorName
	}
	if m.Recipient != nil {
		out.Recipient = *m.Recipient
	}
	if m.RecordedByUsername != nil {
		out.RecordedByName = *m.RecordedByUsername
	}
	return out
}

// requireSite checks that the emergency exists (NotFound) and that the
// location is attached to it (FailedPrecondition).
func requireSite(ctx context.Context, q *sqlc.Queries, emergencyID, locationID uuid.UUID) error {
	if _, err := requireEmergency(ctx, q, emergencyID); err != nil {
		return err
	}
	if _, err := q.GetSite(ctx, sqlc.GetSiteParams{EmergencyID: emergencyID, LocationID: locationID}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return connect.NewError(connect.CodeFailedPrecondition, "the location is not attached to the emergency")
		}
		return err
	}
	return nil
}

// requireItem returns an item that exists and is not archived.
func requireItem(ctx context.Context, q *sqlc.Queries, id uuid.UUID) (sqlc.SupplyItem, error) {
	item, err := q.GetSupplyItem(ctx, id)
	if err != nil {
		return sqlc.SupplyItem{}, err
	}
	if item.ArchivedAt != nil {
		return sqlc.SupplyItem{}, connect.NewError(connect.CodeFailedPrecondition, "the item is archived")
	}
	return item, nil
}

// ListCategories returns all categories.
func (s *SupplyService) ListCategories(ctx context.Context, _ *kakopomociv1.ListCategoriesRequest) (*kakopomociv1.ListCategoriesResponse, error) {
	rows, err := sqlc.New(s.Pool).ListSupplyCategories(ctx)
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	out := make([]*kakopomociv1.SupplyCategory, len(rows))
	for i, r := range rows {
		out[i] = categoryToProto(r)
	}
	return &kakopomociv1.ListCategoriesResponse{Categories: out}, nil
}

// ListItems returns catalog items A to Z. The query matches Cyrillic and
// Latin input, with and without accents.
func (s *SupplyService) ListItems(ctx context.Context, req *kakopomociv1.ListItemsRequest) (*kakopomociv1.ListItemsResponse, error) {
	categoryID, err := optUUID(req.CategoryId, "category_id")
	if err != nil {
		return nil, err
	}
	var query *string
	if _, like := textutil.SearchTerms(req.GetQuery()); like != "" {
		query = &like
	}
	limit := int32(defaultItemLimit)
	if req.Limit != nil {
		limit = req.GetLimit()
	}
	rows, err := sqlc.New(s.Pool).ListSupplyItems(ctx, sqlc.ListSupplyItemsParams{
		IncludeArchived: req.GetIncludeArchived(),
		CategoryID:      categoryID,
		Query:           query,
		Lim:             limit,
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	out := make([]*kakopomociv1.SupplyItem, len(rows))
	for i, r := range rows {
		out[i] = itemToProto(sqlc.SupplyItem{
			ID: r.ID, CategoryID: r.CategoryID, Name: r.Name, Unit: r.Unit,
			ArchivedAt: r.ArchivedAt, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt,
		})
	}
	return &kakopomociv1.ListItemsResponse{Items: out}, nil
}

// CreateItem adds a catalog item. A name that exists (any case) gives AlreadyExists.
func (s *SupplyService) CreateItem(ctx context.Context, req *kakopomociv1.CreateItemRequest) (*kakopomociv1.CreateItemResponse, error) {
	categoryID, err := parseUUID(req.GetCategoryId(), "category_id")
	if err != nil {
		return nil, err
	}
	var item sqlc.SupplyItem
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		var err error
		item, err = q.CreateSupplyItem(ctx, sqlc.CreateSupplyItemParams{
			CategoryID: categoryID, Name: strings.TrimSpace(req.GetName()), Unit: strings.TrimSpace(req.GetUnit()),
		})
		if err != nil {
			return err
		}
		return audit.Write(ctx, q, "supply_item.create", "supply_item", item.ID, map[string]any{
			"name": item.Name, "unit": item.Unit, "category_id": item.CategoryID.String(),
		})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.CreateItemResponse{Item: itemToProto(item)}, nil
}

// UpdateItem renames an item or changes its category and unit.
func (s *SupplyService) UpdateItem(ctx context.Context, req *kakopomociv1.UpdateItemRequest) (*kakopomociv1.UpdateItemResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	categoryID, err := parseUUID(req.GetCategoryId(), "category_id")
	if err != nil {
		return nil, err
	}
	var item sqlc.SupplyItem
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		var err error
		item, err = q.UpdateSupplyItem(ctx, sqlc.UpdateSupplyItemParams{
			ID: id, CategoryID: categoryID, Name: strings.TrimSpace(req.GetName()), Unit: strings.TrimSpace(req.GetUnit()),
		})
		if err != nil {
			return err
		}
		return audit.Write(ctx, q, "supply_item.update", "supply_item", id, map[string]any{
			"name": item.Name, "unit": item.Unit, "category_id": item.CategoryID.String(),
		})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.UpdateItemResponse{Item: itemToProto(item)}, nil
}

// MergeItems (admin) moves everything of the source item to the target item
// and archives the source, all in one transaction.
//
// Requests: when the source and the target both have an open request at the
// same site (the partial unique index allows one), the quantities add up
// ("any amount" wins over a number), the more urgent priority wins, and the
// source's request is cancelled. All other requests and all movements are
// re-pointed to the target.
func (s *SupplyService) MergeItems(ctx context.Context, req *kakopomociv1.MergeItemsRequest) (*kakopomociv1.MergeItemsResponse, error) {
	sourceID, err := parseUUID(req.GetSourceItemId(), "source_item_id")
	if err != nil {
		return nil, err
	}
	targetID, err := parseUUID(req.GetTargetItemId(), "target_item_id")
	if err != nil {
		return nil, err
	}

	var target sqlc.SupplyItem
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		source, err := q.GetSupplyItem(ctx, sourceID)
		if err != nil {
			return err
		}
		if target, err = q.GetSupplyItem(ctx, targetID); err != nil {
			return err
		}
		if target.ArchivedAt != nil {
			return connect.NewError(connect.CodeFailedPrecondition, "the target item is archived")
		}

		folded, err := q.MergeFoldConflictingRequests(ctx, sqlc.MergeFoldConflictingRequestsParams{SourceID: sourceID, TargetID: targetID})
		if err != nil {
			return err
		}
		if _, err := q.MergeCancelConflictingRequests(ctx, sqlc.MergeCancelConflictingRequestsParams{SourceID: sourceID, TargetID: targetID}); err != nil {
			return err
		}
		requests, err := q.MergeMoveRequests(ctx, sqlc.MergeMoveRequestsParams{SourceID: sourceID, TargetID: targetID})
		if err != nil {
			return err
		}
		movements, err := q.MergeMoveMovements(ctx, sqlc.MergeMoveMovementsParams{SourceID: sourceID, TargetID: targetID})
		if err != nil {
			return err
		}
		if _, err := q.ArchiveSupplyItem(ctx, sourceID); err != nil {
			return err
		}
		return audit.Write(ctx, q, "supply_item.merge", "supply_item", targetID, map[string]any{
			"source_id": sourceID.String(), "source_name": source.Name, "source_unit": source.Unit,
			"target_name": target.Name, "target_unit": target.Unit,
			"folded_requests": folded, "moved_requests": requests, "moved_movements": movements,
		})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.MergeItemsResponse{Target: itemToProto(target)}, nil
}

// ArchiveItem (admin) hides an item from pickers. Its history stays.
func (s *SupplyService) ArchiveItem(ctx context.Context, req *kakopomociv1.ArchiveItemRequest) (*kakopomociv1.ArchiveItemResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	var item sqlc.SupplyItem
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		var err error
		if item, err = q.ArchiveSupplyItem(ctx, id); err != nil {
			return err
		}
		return audit.Write(ctx, q, "supply_item.archive", "supply_item", id, map[string]any{"name": item.Name})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.ArchiveItemResponse{Item: itemToProto(item)}, nil
}

// ListRequests returns requests of an emergency, newest first, with keyset paging.
func (s *SupplyService) ListRequests(ctx context.Context, req *kakopomociv1.ListRequestsRequest) (*kakopomociv1.ListRequestsResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	locationID, err := optUUID(req.LocationId, "location_id")
	if err != nil {
		return nil, err
	}
	itemID, err := optUUID(req.ItemId, "item_id")
	if err != nil {
		return nil, err
	}
	priorities, err := prioritiesFromProto(req.GetPriorities())
	if err != nil {
		return nil, err
	}
	statuses, err := requestStatusesFromProto(req.GetStatuses())
	if err != nil {
		return nil, err
	}
	after, err := uuidPageToken(req.GetPageToken())
	if err != nil {
		return nil, err
	}
	size := pageSize(req.GetPageSize())

	rows, err := sqlc.New(s.Pool).ListSupplyRequests(ctx, sqlc.ListSupplyRequestsParams{
		EmergencyID: emergencyID, LocationID: locationID, ItemID: itemID,
		Statuses: statuses, Priorities: priorities, AfterID: after, Lim: size + 1,
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	next := ""
	if len(rows) > int(size) {
		rows = rows[:size]
		next = encodePageToken(rows[len(rows)-1].ID.String())
	}
	out := make([]*kakopomociv1.SupplyRequest, len(rows))
	for i, r := range rows {
		out[i] = requestToProto(sqlc.GetSupplyRequestRow(r))
	}
	return &kakopomociv1.ListRequestsResponse{Requests: out, NextPageToken: next}, nil
}

// CreateRequest adds an open request. The location must be attached to the
// emergency. A second open request for the same site and item gives AlreadyExists.
func (s *SupplyService) CreateRequest(ctx context.Context, req *kakopomociv1.CreateRequestRequest) (*kakopomociv1.CreateRequestResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	locationID, err := parseUUID(req.GetLocationId(), "location_id")
	if err != nil {
		return nil, err
	}
	itemID, err := parseUUID(req.GetItemId(), "item_id")
	if err != nil {
		return nil, err
	}
	qty, err := optQuantity(req.QuantityNeeded, "quantity_needed")
	if err != nil {
		return nil, err
	}
	priority, err := priorityFromProto(req.GetPriority())
	if err != nil {
		return nil, err
	}

	var out sqlc.GetSupplyRequestRow
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		if err := requireSite(ctx, q, emergencyID, locationID); err != nil {
			return err
		}
		if _, err := requireItem(ctx, q, itemID); err != nil {
			return err
		}
		created, err := q.CreateSupplyRequest(ctx, sqlc.CreateSupplyRequestParams{
			EmergencyID: emergencyID, LocationID: locationID, ItemID: itemID,
			QuantityNeeded: qty, Priority: priority, PublicNote: req.GetPublicNote(), CreatedBy: actor(ctx),
		})
		if err != nil {
			return err
		}
		if err := audit.Write(ctx, q, "supply_request.create", "supply_request", created.ID, map[string]any{
			"emergency_id": emergencyID.String(), "location_id": locationID.String(), "item_id": itemID.String(),
			"quantity_needed": optDecString(qty), "priority": string(priority),
		}); err != nil {
			return err
		}
		out, err = q.GetSupplyRequest(ctx, created.ID)
		return err
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.CreateRequestResponse{Request: requestToProto(out)}, nil
}

// UpdateRequest changes quantity, priority and public note.
func (s *SupplyService) UpdateRequest(ctx context.Context, req *kakopomociv1.UpdateRequestRequest) (*kakopomociv1.UpdateRequestResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	qty, err := optQuantity(req.QuantityNeeded, "quantity_needed")
	if err != nil {
		return nil, err
	}
	priority, err := priorityFromProto(req.GetPriority())
	if err != nil {
		return nil, err
	}
	var out sqlc.GetSupplyRequestRow
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		if _, err := q.UpdateSupplyRequest(ctx, sqlc.UpdateSupplyRequestParams{
			ID: id, QuantityNeeded: qty, Priority: priority, PublicNote: req.GetPublicNote(),
		}); err != nil {
			return err
		}
		if err := audit.Write(ctx, q, "supply_request.update", "supply_request", id, map[string]any{
			"quantity_needed": optDecString(qty), "priority": string(priority),
		}); err != nil {
			return err
		}
		var err error
		out, err = q.GetSupplyRequest(ctx, id)
		return err
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.UpdateRequestResponse{Request: requestToProto(out)}, nil
}

// SetRequestStatus opens, fulfils or cancels a request.
func (s *SupplyService) SetRequestStatus(ctx context.Context, req *kakopomociv1.SetRequestStatusRequest) (*kakopomociv1.SetRequestStatusResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	status, err := requestStatusFromProto(req.GetStatus())
	if err != nil {
		return nil, err
	}
	var out sqlc.GetSupplyRequestRow
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		if _, err := q.SetSupplyRequestStatus(ctx, sqlc.SetSupplyRequestStatusParams{ID: id, Status: status}); err != nil {
			return err
		}
		if err := audit.Write(ctx, q, "supply_request.set_status", "supply_request", id, map[string]any{"status": string(status)}); err != nil {
			return err
		}
		var err error
		out, err = q.GetSupplyRequest(ctx, id)
		return err
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.SetRequestStatusResponse{Request: requestToProto(out)}, nil
}

// RecordMovement writes one ledger row. The sign follows the kind (see
// [MovementQuantity]). The location must be attached to the emergency.
func (s *SupplyService) RecordMovement(ctx context.Context, req *kakopomociv1.RecordMovementRequest) (*kakopomociv1.RecordMovementResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	locationID, err := parseUUID(req.GetLocationId(), "location_id")
	if err != nil {
		return nil, err
	}
	itemID, err := parseUUID(req.GetItemId(), "item_id")
	if err != nil {
		return nil, err
	}
	kind, err := movementKindFromProto(req.GetKind())
	if err != nil {
		return nil, err
	}
	raw, err := parseQuantity(req.GetQuantity(), "quantity")
	if err != nil {
		return nil, err
	}
	qty, err := MovementQuantity(kind, raw)
	if err != nil {
		return nil, err
	}

	var out sqlc.GetStockMovementRow
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		if err := requireSite(ctx, q, emergencyID, locationID); err != nil {
			return err
		}
		if _, err := requireItem(ctx, q, itemID); err != nil {
			return err
		}
		m, err := q.InsertStockMovement(ctx, sqlc.InsertStockMovementParams{
			EmergencyID: emergencyID, LocationID: locationID, ItemID: itemID, Kind: kind, Quantity: qty,
			OccurredAt: timePtr(req.GetOccurredAt()),
			DonorName:  emptyToNil(req.GetDonorName()), Recipient: emptyToNil(req.GetRecipient()),
			Note: req.GetNote(), RecordedBy: actor(ctx),
		})
		if err != nil {
			return err
		}
		if err := audit.Write(ctx, q, "stock.movement", "stock_movement", m.ID, map[string]any{
			"emergency_id": emergencyID.String(), "location_id": locationID.String(), "item_id": itemID.String(),
			"kind": string(kind), "quantity": decString(qty),
		}); err != nil {
			return err
		}
		out, err = q.GetStockMovement(ctx, m.ID)
		return err
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.RecordMovementResponse{Movement: movementToProto(out)}, nil
}

// Transfer moves stock between two sites: a transfer_out row and a
// transfer_in row with one transfer_group_id, written in one transaction.
func (s *SupplyService) Transfer(ctx context.Context, req *kakopomociv1.TransferRequest) (*kakopomociv1.TransferResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	fromID, err := parseUUID(req.GetFromLocationId(), "from_location_id")
	if err != nil {
		return nil, err
	}
	toID, err := parseUUID(req.GetToLocationId(), "to_location_id")
	if err != nil {
		return nil, err
	}
	itemID, err := parseUUID(req.GetItemId(), "item_id")
	if err != nil {
		return nil, err
	}
	raw, err := parseQuantity(req.GetQuantity(), "quantity")
	if err != nil {
		return nil, err
	}
	outQty, err := MovementQuantity(sqlc.MovementKindTransferOut, raw)
	if err != nil {
		return nil, err
	}
	inQty, err := MovementQuantity(sqlc.MovementKindTransferIn, raw)
	if err != nil {
		return nil, err
	}
	group, err := uuid.NewV7()
	if err != nil {
		return nil, rpcerr.Map(err)
	}

	var outRow, inRow sqlc.GetStockMovementRow
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		if err := requireSite(ctx, q, emergencyID, fromID); err != nil {
			return err
		}
		if err := requireSite(ctx, q, emergencyID, toID); err != nil {
			return err
		}
		if _, err := requireItem(ctx, q, itemID); err != nil {
			return err
		}
		when := timePtr(req.GetOccurredAt())
		if when == nil {
			now := time.Now()
			when = &now // both rows get the same time
		}
		mOut, err := q.InsertStockMovement(ctx, sqlc.InsertStockMovementParams{
			EmergencyID: emergencyID, LocationID: fromID, ItemID: itemID, Kind: sqlc.MovementKindTransferOut,
			Quantity: outQty, OccurredAt: when, Note: req.GetNote(), TransferGroupID: &group, RecordedBy: actor(ctx),
		})
		if err != nil {
			return err
		}
		mIn, err := q.InsertStockMovement(ctx, sqlc.InsertStockMovementParams{
			EmergencyID: emergencyID, LocationID: toID, ItemID: itemID, Kind: sqlc.MovementKindTransferIn,
			Quantity: inQty, OccurredAt: when, Note: req.GetNote(), TransferGroupID: &group, RecordedBy: actor(ctx),
		})
		if err != nil {
			return err
		}
		if err := audit.Write(ctx, q, "stock.transfer", "stock_transfer", group, map[string]any{
			"emergency_id": emergencyID.String(), "from_location_id": fromID.String(), "to_location_id": toID.String(),
			"item_id": itemID.String(), "quantity": decString(raw),
		}); err != nil {
			return err
		}
		if outRow, err = q.GetStockMovement(ctx, mOut.ID); err != nil {
			return err
		}
		inRow, err = q.GetStockMovement(ctx, mIn.ID)
		return err
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.TransferResponse{
		TransferGroupId: group.String(),
		Out:             movementToProto(outRow),
		In:              movementToProto(inRow),
	}, nil
}

// ListMovements returns the ledger, newest first, with keyset paging on (occurred_at, id).
func (s *SupplyService) ListMovements(ctx context.Context, req *kakopomociv1.ListMovementsRequest) (*kakopomociv1.ListMovementsResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	locationID, err := optUUID(req.LocationId, "location_id")
	if err != nil {
		return nil, err
	}
	itemID, err := optUUID(req.ItemId, "item_id")
	if err != nil {
		return nil, err
	}
	kinds, err := movementKindsFromProto(req.GetKinds())
	if err != nil {
		return nil, err
	}
	afterAt, afterID, err := decodeTimeToken(req.GetPageToken())
	if err != nil {
		return nil, err
	}
	size := pageSize(req.GetPageSize())

	rows, err := sqlc.New(s.Pool).ListStockMovements(ctx, sqlc.ListStockMovementsParams{
		EmergencyID: emergencyID, LocationID: locationID, ItemID: itemID, Kinds: kinds,
		AfterOccurredAt: afterAt, AfterID: afterID, Lim: size + 1,
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	next := ""
	if len(rows) > int(size) {
		rows = rows[:size]
		last := rows[len(rows)-1]
		next = encodePageToken(last.OccurredAt.Format(time.RFC3339Nano) + "|" + last.ID.String())
	}
	out := make([]*kakopomociv1.StockMovement, len(rows))
	for i, r := range rows {
		out[i] = movementToProto(sqlc.GetStockMovementRow(r))
	}
	return &kakopomociv1.ListMovementsResponse{Movements: out, NextPageToken: next}, nil
}

func decodeTimeToken(token string) (*time.Time, *uuid.UUID, error) {
	raw, err := decodePageToken(token)
	if err != nil || raw == "" {
		return nil, nil, err
	}
	at, idStr, ok := strings.Cut(raw, "|")
	if !ok {
		return nil, nil, errBadToken()
	}
	t, err := time.Parse(time.RFC3339Nano, at)
	if err != nil {
		return nil, nil, errBadToken()
	}
	id, err := uuid.Parse(idStr)
	if err != nil {
		return nil, nil, errBadToken()
	}
	return &t, &id, nil
}

// GetStock returns the stock (sum of the ledger) of each item at each site.
// Lines with zero stock are left out.
func (s *SupplyService) GetStock(ctx context.Context, req *kakopomociv1.GetStockRequest) (*kakopomociv1.GetStockResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	locationID, err := optUUID(req.LocationId, "location_id")
	if err != nil {
		return nil, err
	}
	rows, err := sqlc.New(s.Pool).GetStock(ctx, sqlc.GetStockParams{EmergencyID: emergencyID, LocationID: locationID})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	lines := make([]*kakopomociv1.StockLine, len(rows))
	for i, r := range rows {
		lines[i] = &kakopomociv1.StockLine{
			LocationId: r.LocationID.String(), LocationName: r.LocationName,
			ItemId: r.ItemID.String(), ItemName: r.ItemName, Unit: r.ItemUnit,
			CategoryId: r.CategoryID.String(), Quantity: decString(r.Quantity),
		}
	}
	return &kakopomociv1.GetStockResponse{Lines: lines}, nil
}
