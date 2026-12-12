//go:build integration

package service_test

import (
	"testing"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
)

const (
	kDonation     = kakopomociv1.MovementKind_MOVEMENT_KIND_DONATION_IN
	kDistribution = kakopomociv1.MovementKind_MOVEMENT_KIND_DISTRIBUTION_OUT
	kAdjustment   = kakopomociv1.MovementKind_MOVEMENT_KIND_ADJUSTMENT
	kTransferIn   = kakopomociv1.MovementKind_MOVEMENT_KIND_TRANSFER_IN
	kTransferOut  = kakopomociv1.MovementKind_MOVEMENT_KIND_TRANSFER_OUT

	prioUrgent = kakopomociv1.Priority_PRIORITY_URGENT
	prioHigh   = kakopomociv1.Priority_PRIORITY_HIGH
	prioNormal = kakopomociv1.Priority_PRIORITY_NORMAL
)

func TestSupplyItems(t *testing.T) {
	t.Parallel()
	e := newEnv(t)

	cats, err := e.coord.Supply.ListCategories(bg, &kakopomociv1.ListCategoriesRequest{})
	if err != nil || len(cats.GetCategories()) < 5 {
		t.Fatalf("categories: %v, %d", err, len(cats.GetCategories()))
	}

	item := e.createItem(t, "Džemper vuneni", "kom")
	if item.GetName() != "Džemper vuneni" || item.GetUnit() != "kom" {
		t.Fatalf("item = %v", item)
	}
	// Same name in another case: AlreadyExists.
	_, err = e.coord.Supply.CreateItem(bg, &kakopomociv1.CreateItemRequest{CategoryId: item.GetCategoryId(), Name: "DŽEMPER VUNENI", Unit: "kom"})
	wantCode(t, err, connect.CodeAlreadyExists)
	// Validation
	_, err = e.coord.Supply.CreateItem(bg, &kakopomociv1.CreateItemRequest{CategoryId: item.GetCategoryId(), Name: "", Unit: "kom"})
	wantCode(t, err, connect.CodeInvalidArgument)

	// Cyrillic search finds the Latin name; wildcard characters are literal.
	for _, q := range []string{"џемпер", "dzemper", "DŽEMPER", "вунен"} {
		resp, err := e.coord.Supply.ListItems(bg, &kakopomociv1.ListItemsRequest{Query: q})
		if err != nil {
			t.Fatal(err)
		}
		found := false
		for _, i := range resp.GetItems() {
			found = found || i.GetId() == item.GetId()
		}
		if !found {
			t.Fatalf("search %q did not find the item (%d results)", q, len(resp.GetItems()))
		}
	}
	for _, q := range []string{"%", "_", `\`} {
		resp, err := e.coord.Supply.ListItems(bg, &kakopomociv1.ListItemsRequest{Query: q})
		if err != nil {
			t.Fatal(err)
		}
		if len(resp.GetItems()) != 0 {
			t.Fatalf("search %q matched %d items, want 0", q, len(resp.GetItems()))
		}
	}

	// Update
	upd, err := e.coord.Supply.UpdateItem(bg, &kakopomociv1.UpdateItemRequest{
		Id: item.GetId(), CategoryId: item.GetCategoryId(), Name: "Džemper", Unit: "pak",
	})
	if err != nil || upd.GetItem().GetName() != "Džemper" || upd.GetItem().GetUnit() != "pak" {
		t.Fatalf("update: %v, %v", err, upd)
	}
	_, err = e.coord.Supply.UpdateItem(bg, &kakopomociv1.UpdateItemRequest{Id: uuid.NewString(), CategoryId: item.GetCategoryId(), Name: "x", Unit: "kom"})
	wantCode(t, err, connect.CodeNotFound)

	// Archive (admin): the item leaves the default list.
	if _, err := e.admin.Supply.ArchiveItem(bg, &kakopomociv1.ArchiveItemRequest{Id: item.GetId()}); err != nil {
		t.Fatal(err)
	}
	resp, err := e.coord.Supply.ListItems(bg, &kakopomociv1.ListItemsRequest{Query: "Džemper"})
	if err != nil || len(resp.GetItems()) != 0 {
		t.Fatalf("archived item listed: %v, %v", err, resp)
	}
	_, err = e.admin.Supply.ArchiveItem(bg, &kakopomociv1.ArchiveItemRequest{Id: uuid.NewString()})
	wantCode(t, err, connect.CodeNotFound)

	for action, want := range map[string]int{"supply_item.create": 1, "supply_item.update": 1, "supply_item.archive": 1} {
		if n := e.auditCount(t, action); n != want {
			t.Fatalf("audit %s = %d, want %d", action, n, want)
		}
	}
}

func TestSupplyRequests(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	em := e.createEmergency(t, "Test", statusActive)
	loc := e.createLocation(t, "Točka", kindDonationPoint, 44.8, 20.4, false)
	other := e.createLocation(t, "Nije povezana", kindDonationPoint, 44.9, 20.4, false)
	e.attach(t, em, loc, siteOpen, "", "")
	item := e.createItem(t, "Test pelene", "pak")

	req := e.createRequest(t, em, loc, item, ptr("10"), prioHigh)
	if req.GetQuantityNeeded() != "10.00" || req.GetQuantityReceived() != "0.00" || req.GetProgress() != 0 ||
		req.GetItemName() != "Test pelene" || req.GetLocationName() != "Točka" || req.GetCategoryId() == "" {
		t.Fatalf("request = %v", req)
	}

	// Duplicate open request for the same site and item.
	_, err := e.coord.Supply.CreateRequest(bg, &kakopomociv1.CreateRequestRequest{
		EmergencyId: em.GetId(), LocationId: loc.GetId(), ItemId: item.GetId(), Priority: prioNormal,
	})
	wantCode(t, err, connect.CodeAlreadyExists)
	// The location must be attached; the emergency must exist.
	_, err = e.coord.Supply.CreateRequest(bg, &kakopomociv1.CreateRequestRequest{
		EmergencyId: em.GetId(), LocationId: other.GetId(), ItemId: item.GetId(), Priority: prioNormal,
	})
	wantCode(t, err, connect.CodeFailedPrecondition)
	_, err = e.coord.Supply.CreateRequest(bg, &kakopomociv1.CreateRequestRequest{
		EmergencyId: uuid.NewString(), LocationId: loc.GetId(), ItemId: item.GetId(), Priority: prioNormal,
	})
	wantCode(t, err, connect.CodeNotFound)
	_, err = e.coord.Supply.CreateRequest(bg, &kakopomociv1.CreateRequestRequest{
		EmergencyId: em.GetId(), LocationId: loc.GetId(), ItemId: uuid.NewString(), Priority: prioNormal,
	})
	wantCode(t, err, connect.CodeNotFound)
	// Validation: zero quantity, missing priority.
	_, err = e.coord.Supply.CreateRequest(bg, &kakopomociv1.CreateRequestRequest{
		EmergencyId: em.GetId(), LocationId: loc.GetId(), ItemId: item.GetId(), QuantityNeeded: ptr("0"), Priority: prioNormal,
	})
	wantCode(t, err, connect.CodeInvalidArgument)
	_, err = e.coord.Supply.CreateRequest(bg, &kakopomociv1.CreateRequestRequest{
		EmergencyId: em.GetId(), LocationId: loc.GetId(), ItemId: item.GetId(),
	})
	wantCode(t, err, connect.CodeInvalidArgument)

	// Progress counts donations after the request was created.
	e.move(t, em, loc, item, kDonation, "4")
	e.move(t, em, loc, item, kDistribution, "1") // out does not count as received
	list, err := e.coord.Supply.ListRequests(bg, &kakopomociv1.ListRequestsRequest{PageSize: 200, EmergencyId: em.GetId()})
	if err != nil || len(list.GetRequests()) != 1 {
		t.Fatalf("list: %v, %v", err, list)
	}
	got := list.GetRequests()[0]
	if got.GetQuantityReceived() != "4.00" || got.GetProgress() < 0.399 || got.GetProgress() > 0.401 {
		t.Fatalf("received/progress = %s / %v", got.GetQuantityReceived(), got.GetProgress())
	}

	// Update and status.
	up, err := e.coord.Supply.UpdateRequest(bg, &kakopomociv1.UpdateRequestRequest{
		Id: req.GetId(), QuantityNeeded: nil, Priority: prioUrgent, PublicNote: "hitno",
	})
	if err != nil || up.GetRequest().QuantityNeeded != nil || up.GetRequest().GetPriority() != prioUrgent || up.GetRequest().GetProgress() != 0 {
		t.Fatalf("update: %v, %v", err, up)
	}
	st, err := e.coord.Supply.SetRequestStatus(bg, &kakopomociv1.SetRequestStatusRequest{Id: req.GetId(), Status: kakopomociv1.RequestStatus_REQUEST_STATUS_FULFILLED})
	if err != nil || st.GetRequest().GetStatus() != kakopomociv1.RequestStatus_REQUEST_STATUS_FULFILLED {
		t.Fatalf("status: %v, %v", err, st)
	}
	open, err := e.coord.Supply.ListRequests(bg, &kakopomociv1.ListRequestsRequest{
		PageSize:    200,
		EmergencyId: em.GetId(), Statuses: []kakopomociv1.RequestStatus{kakopomociv1.RequestStatus_REQUEST_STATUS_OPEN},
	})
	if err != nil || len(open.GetRequests()) != 0 {
		t.Fatalf("open list: %v, %v", err, open)
	}
	for _, id := range []string{uuid.NewString()} {
		_, err = e.coord.Supply.UpdateRequest(bg, &kakopomociv1.UpdateRequestRequest{Id: id, Priority: prioNormal})
		wantCode(t, err, connect.CodeNotFound)
		_, err = e.coord.Supply.SetRequestStatus(bg, &kakopomociv1.SetRequestStatusRequest{Id: id, Status: kakopomociv1.RequestStatus_REQUEST_STATUS_OPEN})
		wantCode(t, err, connect.CodeNotFound)
	}

	for action, want := range map[string]int{"supply_request.create": 1, "supply_request.update": 1, "supply_request.set_status": 1} {
		if n := e.auditCount(t, action); n != want {
			t.Fatalf("audit %s = %d, want %d", action, n, want)
		}
	}
}

// Stock after mixed movements equals the expected sum, and each kind has its sign.
func TestStockMixedMovements(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	em := e.createEmergency(t, "Test", statusActive)
	loc := e.createLocation(t, "Točka", kindDonationPoint, 44.8, 20.4, false)
	other := e.createLocation(t, "Druga", kindDonationPoint, 44.9, 20.4, false)
	e.attach(t, em, loc, siteOpen, "", "")
	item := e.createItem(t, "Test brašno", "kg")

	m1 := e.move(t, em, loc, item, kDonation, "10")
	m2 := e.move(t, em, loc, item, kDonation, "5.5")
	m3 := e.move(t, em, loc, item, kDistribution, "3") // positive input, stored negative
	m4 := e.move(t, em, loc, item, kAdjustment, "-1.5")
	m5 := e.move(t, em, loc, item, kAdjustment, "0.5")
	for i, want := range []string{"10.00", "5.50", "-3.00", "-1.50", "0.50"} {
		got := []*kakopomociv1.StockMovement{m1, m2, m3, m4, m5}[i].GetQuantity()
		if got != want {
			t.Fatalf("movement %d quantity = %s, want %s", i+1, got, want)
		}
	}
	if got := e.stockOf(t, em, loc, item); got != "11.50" { // 10 + 5.5 - 3 - 1.5 + 0.5
		t.Fatalf("stock = %q, want 11.50", got)
	}
	if m3.GetRecordedByName() != "coord" || m3.GetItemName() != "Test brašno" || m3.GetLocationName() != "Točka" {
		t.Fatalf("movement fields = %v", m3)
	}

	// Stock for the whole emergency
	all, err := e.coord.Supply.GetStock(bg, &kakopomociv1.GetStockRequest{EmergencyId: em.GetId()})
	if err != nil || len(all.GetLines()) != 1 {
		t.Fatalf("stock all: %v, %v", err, all)
	}

	// ListMovements: newest first, paging, kind filter.
	var ids []string
	token := ""
	for range 10 {
		resp, err := e.coord.Supply.ListMovements(bg, &kakopomociv1.ListMovementsRequest{EmergencyId: em.GetId(), PageSize: 2, PageToken: token})
		if err != nil {
			t.Fatal(err)
		}
		for _, m := range resp.GetMovements() {
			ids = append(ids, m.GetId())
		}
		if token = resp.GetNextPageToken(); token == "" {
			break
		}
	}
	if len(ids) != 5 {
		t.Fatalf("paged movements = %d, want 5", len(ids))
	}
	seen := map[string]bool{}
	for _, id := range ids {
		if seen[id] {
			t.Fatalf("movement %s listed twice", id)
		}
		seen[id] = true
	}
	adj, err := e.coord.Supply.ListMovements(bg, &kakopomociv1.ListMovementsRequest{
		PageSize:    200,
		EmergencyId: em.GetId(), Kinds: []kakopomociv1.MovementKind{kAdjustment}, ItemId: ptr(item.GetId()), LocationId: ptr(loc.GetId()),
	})
	if err != nil || len(adj.GetMovements()) != 2 {
		t.Fatalf("kind filter: %v, %v", err, adj)
	}

	// Errors
	_, err = e.coord.Supply.RecordMovement(bg, &kakopomociv1.RecordMovementRequest{
		EmergencyId: em.GetId(), LocationId: loc.GetId(), ItemId: item.GetId(), Kind: kDonation, Quantity: "-2",
	})
	wantCode(t, err, connect.CodeInvalidArgument)
	_, err = e.coord.Supply.RecordMovement(bg, &kakopomociv1.RecordMovementRequest{
		EmergencyId: em.GetId(), LocationId: loc.GetId(), ItemId: item.GetId(), Kind: kAdjustment, Quantity: "0",
	})
	wantCode(t, err, connect.CodeInvalidArgument)
	_, err = e.coord.Supply.RecordMovement(bg, &kakopomociv1.RecordMovementRequest{
		EmergencyId: em.GetId(), LocationId: loc.GetId(), ItemId: item.GetId(), Kind: kTransferIn, Quantity: "1",
	})
	wantCode(t, err, connect.CodeInvalidArgument) // transfers go through Transfer
	_, err = e.coord.Supply.RecordMovement(bg, &kakopomociv1.RecordMovementRequest{
		EmergencyId: em.GetId(), LocationId: other.GetId(), ItemId: item.GetId(), Kind: kDonation, Quantity: "1",
	})
	wantCode(t, err, connect.CodeFailedPrecondition)
	_, err = e.coord.Supply.RecordMovement(bg, &kakopomociv1.RecordMovementRequest{
		EmergencyId: uuid.NewString(), LocationId: loc.GetId(), ItemId: item.GetId(), Kind: kDonation, Quantity: "1",
	})
	wantCode(t, err, connect.CodeNotFound)
	_, err = e.coord.Supply.RecordMovement(bg, &kakopomociv1.RecordMovementRequest{
		EmergencyId: em.GetId(), LocationId: loc.GetId(), ItemId: uuid.NewString(), Kind: kDonation, Quantity: "1",
	})
	wantCode(t, err, connect.CodeNotFound)

	if n := e.auditCount(t, "stock.movement"); n != 5 {
		t.Fatalf("audit stock.movement = %d, want 5", n)
	}
	if got := e.stockOf(t, em, loc, item); got != "11.50" {
		t.Fatalf("stock changed by failed calls: %q", got)
	}
}

func TestTransfer(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	em := e.createEmergency(t, "Test", statusActive)
	from := e.createLocation(t, "Izvor", kindDonationPoint, 44.8, 20.4, false)
	to := e.createLocation(t, "Odredište", kindShelter, 44.9, 20.4, false)
	loose := e.createLocation(t, "Nepovezana", kindShelter, 44.95, 20.4, false)
	e.attach(t, em, from, siteOpen, "", "")
	e.attach(t, em, to, siteOpen, "", "")
	item := e.createItem(t, "Test ćebad", "kom")
	e.move(t, em, from, item, kDonation, "10")

	resp, err := e.coord.Supply.Transfer(bg, &kakopomociv1.TransferRequest{
		EmergencyId: em.GetId(), FromLocationId: from.GetId(), ToLocationId: to.GetId(), ItemId: item.GetId(), Quantity: "4", Note: "prevoz",
	})
	if err != nil {
		t.Fatal(err)
	}
	out, in := resp.GetOut(), resp.GetIn()
	if out.GetKind() != kTransferOut || out.GetQuantity() != "-4.00" || out.GetLocationId() != from.GetId() ||
		in.GetKind() != kTransferIn || in.GetQuantity() != "4.00" || in.GetLocationId() != to.GetId() {
		t.Fatalf("transfer rows = %v / %v", out, in)
	}
	if resp.GetTransferGroupId() == "" || out.GetTransferGroupId() != resp.GetTransferGroupId() || in.GetTransferGroupId() != resp.GetTransferGroupId() {
		t.Fatalf("group ids = %q %q %q", resp.GetTransferGroupId(), out.GetTransferGroupId(), in.GetTransferGroupId())
	}
	if got := e.stockOf(t, em, from, item); got != "6.00" {
		t.Fatalf("source stock = %q", got)
	}
	if got := e.stockOf(t, em, to, item); got != "4.00" {
		t.Fatalf("target stock = %q", got)
	}
	if n := e.auditCount(t, "stock.transfer"); n != 1 {
		t.Fatalf("audit stock.transfer = %d", n)
	}

	// Errors before any row is written.
	_, err = e.coord.Supply.Transfer(bg, &kakopomociv1.TransferRequest{
		EmergencyId: em.GetId(), FromLocationId: from.GetId(), ToLocationId: from.GetId(), ItemId: item.GetId(), Quantity: "1",
	})
	wantCode(t, err, connect.CodeInvalidArgument)
	_, err = e.coord.Supply.Transfer(bg, &kakopomociv1.TransferRequest{
		EmergencyId: em.GetId(), FromLocationId: from.GetId(), ToLocationId: loose.GetId(), ItemId: item.GetId(), Quantity: "1",
	})
	wantCode(t, err, connect.CodeFailedPrecondition)
	_, err = e.coord.Supply.Transfer(bg, &kakopomociv1.TransferRequest{
		EmergencyId: em.GetId(), FromLocationId: from.GetId(), ToLocationId: to.GetId(), ItemId: item.GetId(), Quantity: "-1",
	})
	wantCode(t, err, connect.CodeInvalidArgument)
}

// A failure on the second row must leave no first row behind.
func TestTransferIsAtomic(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	em := e.createEmergency(t, "Test", statusActive)
	from := e.createLocation(t, "Izvor", kindDonationPoint, 44.8, 20.4, false)
	to := e.createLocation(t, "Odredište", kindShelter, 44.9, 20.4, false)
	e.attach(t, em, from, siteOpen, "", "")
	e.attach(t, em, to, siteOpen, "", "")
	item := e.createItem(t, "Test ćebad", "kom")
	e.move(t, em, from, item, kDonation, "10")

	// A trigger that rejects the incoming row of a transfer with the note "boom".
	e.exec(t, `CREATE FUNCTION fail_transfer_in() RETURNS trigger LANGUAGE plpgsql AS $$
		BEGIN RAISE EXCEPTION 'boom'; END $$`)
	e.exec(t, `CREATE TRIGGER fail_transfer_in BEFORE INSERT ON stock_movements
		FOR EACH ROW WHEN (NEW.kind = 'transfer_in' AND NEW.note = 'boom') EXECUTE FUNCTION fail_transfer_in()`)

	_, err := e.coord.Supply.Transfer(bg, &kakopomociv1.TransferRequest{
		EmergencyId: em.GetId(), FromLocationId: from.GetId(), ToLocationId: to.GetId(), ItemId: item.GetId(), Quantity: "4", Note: "boom",
	})
	wantCode(t, err, connect.CodeInternal)

	var n int
	if err := e.s.Pool.QueryRow(bg, `SELECT count(*) FROM stock_movements WHERE transfer_group_id IS NOT NULL`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Fatalf("%d transfer rows left after a failed transfer", n)
	}
	if got := e.stockOf(t, em, from, item); got != "10.00" {
		t.Fatalf("source stock = %q, want 10.00", got)
	}
	if c := e.auditCount(t, "stock.transfer"); c != 0 {
		t.Fatalf("audit rows after failed transfer = %d", c)
	}
}

func TestMergeItems(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	em := e.createEmergency(t, "Test", statusActive)
	site1 := e.createLocation(t, "Prva", kindDonationPoint, 44.8, 20.4, false)
	site2 := e.createLocation(t, "Druga", kindDonationPoint, 44.9, 20.4, false)
	site3 := e.createLocation(t, "Treća", kindDonationPoint, 44.95, 20.4, false)
	for _, l := range []*kakopomociv1.Location{site1, site2, site3} {
		e.attach(t, em, l, siteOpen, "", "")
	}
	source := e.createItem(t, "Voda 1.5l", "kom")
	target := e.createItem(t, "Flaširana voda", "kom")

	// site1: both items requested -> conflict, quantities add up, urgent wins.
	e.createRequest(t, em, site1, source, ptr("5"), prioNormal)
	e.createRequest(t, em, site1, target, ptr("3"), prioUrgent)
	// site2: only the source -> moved to the target.
	moved := e.createRequest(t, em, site2, source, ptr("2"), prioHigh)
	// site3: "any amount" on the source, number on the target -> any amount wins.
	e.createRequest(t, em, site3, source, nil, prioNormal)
	e.createRequest(t, em, site3, target, ptr("7"), prioNormal)

	e.move(t, em, site1, source, kDonation, "6")
	e.move(t, em, site1, target, kDonation, "4")
	e.move(t, em, site2, source, kDistribution, "1")

	// Merging an item into itself and unknown items.
	_, err := e.admin.Supply.MergeItems(bg, &kakopomociv1.MergeItemsRequest{SourceItemId: source.GetId(), TargetItemId: source.GetId()})
	wantCode(t, err, connect.CodeInvalidArgument)
	_, err = e.admin.Supply.MergeItems(bg, &kakopomociv1.MergeItemsRequest{SourceItemId: uuid.NewString(), TargetItemId: target.GetId()})
	wantCode(t, err, connect.CodeNotFound)

	resp, err := e.admin.Supply.MergeItems(bg, &kakopomociv1.MergeItemsRequest{SourceItemId: source.GetId(), TargetItemId: target.GetId()})
	if err != nil {
		t.Fatal(err)
	}
	if resp.GetTarget().GetId() != target.GetId() {
		t.Fatalf("target = %v", resp.GetTarget())
	}

	// Source archived, nothing points to it any more.
	var archived bool
	if err := e.s.Pool.QueryRow(bg, `SELECT archived_at IS NOT NULL FROM supply_items WHERE id = $1`, source.GetId()).Scan(&archived); err != nil || !archived {
		t.Fatalf("source archived = %v, %v", archived, err)
	}
	var refs int
	if err := e.s.Pool.QueryRow(bg, `SELECT (SELECT count(*) FROM supply_requests WHERE item_id = $1) + (SELECT count(*) FROM stock_movements WHERE item_id = $1)`, source.GetId()).Scan(&refs); err != nil || refs != 0 {
		t.Fatalf("%d rows still point to the source (%v)", refs, err)
	}

	open, err := e.coord.Supply.ListRequests(bg, &kakopomociv1.ListRequestsRequest{
		PageSize:    200,
		EmergencyId: em.GetId(), ItemId: ptr(target.GetId()), Statuses: []kakopomociv1.RequestStatus{kakopomociv1.RequestStatus_REQUEST_STATUS_OPEN},
	})
	if err != nil || len(open.GetRequests()) != 3 {
		t.Fatalf("open requests of the target: %v, %v", err, open)
	}
	for _, r := range open.GetRequests() {
		switch r.GetLocationId() {
		case site1.GetId():
			if r.GetQuantityNeeded() != "8.00" || r.GetPriority() != prioUrgent {
				t.Fatalf("site1 request = %v", r)
			}
		case site2.GetId():
			if r.GetId() != moved.GetId() || r.GetQuantityNeeded() != "2.00" {
				t.Fatalf("site2 request = %v", r)
			}
		case site3.GetId():
			if r.QuantityNeeded != nil {
				t.Fatalf("site3 request must be any amount: %v", r)
			}
		}
	}
	cancelled, err := e.coord.Supply.ListRequests(bg, &kakopomociv1.ListRequestsRequest{
		PageSize:    200,
		EmergencyId: em.GetId(), Statuses: []kakopomociv1.RequestStatus{kakopomociv1.RequestStatus_REQUEST_STATUS_CANCELLED},
	})
	if err != nil || len(cancelled.GetRequests()) != 2 {
		t.Fatalf("cancelled requests: %v, %v", err, cancelled)
	}

	// Stock follows the movements.
	if got := e.stockOf(t, em, site1, target); got != "10.00" {
		t.Fatalf("site1 stock = %q, want 10.00", got)
	}
	if got := e.stockOf(t, em, site2, target); got != "-1.00" {
		t.Fatalf("site2 stock = %q, want -1.00", got)
	}
	if n := e.auditCount(t, "supply_item.merge"); n != 1 {
		t.Fatalf("audit supply_item.merge = %d", n)
	}

	// The source is archived now: a new request for it is refused; merging into it too.
	_, err = e.coord.Supply.CreateRequest(bg, &kakopomociv1.CreateRequestRequest{
		EmergencyId: em.GetId(), LocationId: site1.GetId(), ItemId: source.GetId(), Priority: prioNormal,
	})
	wantCode(t, err, connect.CodeFailedPrecondition)
	_, err = e.admin.Supply.MergeItems(bg, &kakopomociv1.MergeItemsRequest{SourceItemId: target.GetId(), TargetItemId: source.GetId()})
	wantCode(t, err, connect.CodeFailedPrecondition)
	// A coordinator cannot merge.
	_, err = e.coord.Supply.MergeItems(bg, &kakopomociv1.MergeItemsRequest{SourceItemId: target.GetId(), TargetItemId: source.GetId()})
	wantCode(t, err, connect.CodePermissionDenied)
}
