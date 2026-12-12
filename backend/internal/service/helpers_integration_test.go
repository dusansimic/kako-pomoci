//go:build integration

package service_test

import (
	"context"
	"os"
	"testing"

	connect "connectrpc.com/connect/v2"
	"google.golang.org/protobuf/types/known/timestamppb"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/testutil"
)

func TestMain(m *testing.M) { os.Exit(testutil.Run(m)) }

var bg = context.Background()

// env is a server with a coordinator, an admin and an anonymous client.
type env struct {
	s     *testutil.Server
	coord *testutil.Client
	admin *testutil.Client
	anon  *testutil.Client
}

func newEnv(t *testing.T) *env {
	t.Helper()
	s := testutil.NewServer(t)
	s.CreateUser(t, "coord", sqlc.UserRoleCoordinator)
	s.CreateUser(t, "root", sqlc.UserRoleAdmin)
	return &env{s: s, coord: s.LoginAs(t, "coord"), admin: s.LoginAs(t, "root"), anon: s.NewClient(t)}
}

func wantCode(t *testing.T, err error, want connect.Code) {
	t.Helper()
	if err == nil {
		t.Fatalf("no error, want code %v", want)
	}
	if got := connect.CodeOf(err); got != want {
		t.Fatalf("code = %v (err=%v), want %v", got, err, want)
	}
}

func ptr[T any](v T) *T { return &v }

// auditCount counts the audit rows with an action.
func (e *env) auditCount(t *testing.T, action string) int {
	t.Helper()
	var n int
	if err := e.s.Pool.QueryRow(bg, `SELECT count(*) FROM audit_log WHERE action = $1`, action).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func (e *env) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := e.s.Pool.Exec(bg, sql, args...); err != nil {
		t.Fatalf("exec %q: %v", sql, err)
	}
}

func (e *env) createEmergency(t *testing.T, title string, status kakopomociv1.EmergencyStatus) *kakopomociv1.Emergency {
	t.Helper()
	resp, err := e.coord.Emergency.Create(bg, &kakopomociv1.EmergencyServiceCreateRequest{
		Emergency: &kakopomociv1.EmergencyInput{
			Slug:        "test-emergency",
			Title:       title,
			Kind:        "flood",
			Center:      &kakopomociv1.LatLng{Lat: 44.8, Lng: 20.46},
			DefaultZoom: 10,
		},
		Status: status,
	})
	if err != nil {
		t.Fatalf("create emergency: %v", err)
	}
	return resp.GetEmergency()
}

func (e *env) createEmergencySlug(t *testing.T, slug, title string, status kakopomociv1.EmergencyStatus) *kakopomociv1.Emergency {
	t.Helper()
	resp, err := e.coord.Emergency.Create(bg, &kakopomociv1.EmergencyServiceCreateRequest{
		Emergency: &kakopomociv1.EmergencyInput{
			Slug: slug, Title: title, Kind: "flood", Center: &kakopomociv1.LatLng{Lat: 44.8, Lng: 20.46}, DefaultZoom: 10,
		},
		Status: status,
	})
	if err != nil {
		t.Fatalf("create emergency: %v", err)
	}
	return resp.GetEmergency()
}

func (e *env) createLocation(t *testing.T, name string, kind kakopomociv1.LocationKind, lat, lng float64, permanent bool) *kakopomociv1.Location {
	t.Helper()
	resp, err := e.coord.Location.Create(bg, &kakopomociv1.LocationServiceCreateRequest{
		Location: &kakopomociv1.LocationInput{
			Name: name, Kind: kind, City: "Beograd", Position: &kakopomociv1.LatLng{Lat: lat, Lng: lng}, IsPermanent: permanent,
		},
	})
	if err != nil {
		t.Fatalf("create location %q: %v", name, err)
	}
	return resp.GetLocation()
}

func (e *env) attach(t *testing.T, em *kakopomociv1.Emergency, loc *kakopomociv1.Location, status kakopomociv1.SiteStatus, publicNote, internalNote string) *kakopomociv1.Site {
	t.Helper()
	resp, err := e.coord.Emergency.AttachLocation(bg, &kakopomociv1.AttachLocationRequest{
		EmergencyId: em.GetId(), LocationId: loc.GetId(),
		Site: &kakopomociv1.SiteInput{Status: status, PublicNote: publicNote, InternalNote: internalNote},
	})
	if err != nil {
		t.Fatalf("attach %q: %v", loc.GetName(), err)
	}
	return resp.GetSite()
}

func (e *env) category(t *testing.T) *kakopomociv1.SupplyCategory {
	t.Helper()
	resp, err := e.coord.Supply.ListCategories(bg, &kakopomociv1.ListCategoriesRequest{})
	if err != nil || len(resp.GetCategories()) == 0 {
		t.Fatalf("categories: %v (%d)", err, len(resp.GetCategories()))
	}
	return resp.GetCategories()[0]
}

func (e *env) createItem(t *testing.T, name, unit string) *kakopomociv1.SupplyItem {
	t.Helper()
	resp, err := e.coord.Supply.CreateItem(bg, &kakopomociv1.CreateItemRequest{
		CategoryId: e.category(t).GetId(), Name: name, Unit: unit,
	})
	if err != nil {
		t.Fatalf("create item %q: %v", name, err)
	}
	return resp.GetItem()
}

func (e *env) createRequest(t *testing.T, em *kakopomociv1.Emergency, loc *kakopomociv1.Location, item *kakopomociv1.SupplyItem, qty *string, p kakopomociv1.Priority) *kakopomociv1.SupplyRequest {
	t.Helper()
	resp, err := e.coord.Supply.CreateRequest(bg, &kakopomociv1.CreateRequestRequest{
		EmergencyId: em.GetId(), LocationId: loc.GetId(), ItemId: item.GetId(), QuantityNeeded: qty, Priority: p,
	})
	if err != nil {
		t.Fatalf("create request: %v", err)
	}
	return resp.GetRequest()
}

func (e *env) move(t *testing.T, em *kakopomociv1.Emergency, loc *kakopomociv1.Location, item *kakopomociv1.SupplyItem, kind kakopomociv1.MovementKind, qty string) *kakopomociv1.StockMovement {
	t.Helper()
	resp, err := e.coord.Supply.RecordMovement(bg, &kakopomociv1.RecordMovementRequest{
		EmergencyId: em.GetId(), LocationId: loc.GetId(), ItemId: item.GetId(), Kind: kind, Quantity: qty,
	})
	if err != nil {
		t.Fatalf("record movement: %v", err)
	}
	return resp.GetMovement()
}

// stockOf returns the stock line quantity ("" when there is no line).
func (e *env) stockOf(t *testing.T, em *kakopomociv1.Emergency, loc *kakopomociv1.Location, item *kakopomociv1.SupplyItem) string {
	t.Helper()
	resp, err := e.coord.Supply.GetStock(bg, &kakopomociv1.GetStockRequest{EmergencyId: em.GetId(), LocationId: ptr(loc.GetId())})
	if err != nil {
		t.Fatal(err)
	}
	for _, l := range resp.GetLines() {
		if l.GetItemId() == item.GetId() {
			return l.GetQuantity()
		}
	}
	return ""
}

func now() *timestamppb.Timestamp { return timestamppb.Now() }

const (
	kindDonationPoint = kakopomociv1.LocationKind_LOCATION_KIND_DONATION_POINT
	kindHospital      = kakopomociv1.LocationKind_LOCATION_KIND_HOSPITAL
	kindShelter       = kakopomociv1.LocationKind_LOCATION_KIND_SHELTER

	statusDraft    = kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_DRAFT
	statusActive   = kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_ACTIVE
	statusResolved = kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_RESOLVED
	statusArchived = kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_ARCHIVED

	siteOpen   = kakopomociv1.SiteStatus_SITE_STATUS_OPEN
	siteClosed = kakopomociv1.SiteStatus_SITE_STATUS_CLOSED
)
