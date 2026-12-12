//go:build integration

package db_test

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/shopspring/decimal"

	"github.com/dusansimic/kako-pomoci/backend/internal/db"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/testutil"
)

func TestMain(m *testing.M) {
	os.Exit(testutil.Run(m))
}

func dec(s string) decimal.Decimal { return decimal.RequireFromString(s) }

// emergency creates an active emergency centered on Belgrade.
func emergency(t *testing.T, q *sqlc.Queries) sqlc.Emergency {
	t.Helper()
	e, err := q.CreateEmergency(context.Background(), sqlc.CreateEmergencyParams{
		Slug: "poplave-2026", Title: "Poplave", Kind: "flood", Status: sqlc.EmergencyStatusActive,
		CenterLat: 44.8, CenterLng: 20.46, DefaultZoom: 10,
	})
	if err != nil {
		t.Fatalf("create emergency: %v", err)
	}
	return e
}

// site creates a location at (lat, lng) and attaches it to the emergency.
func site(t *testing.T, q *sqlc.Queries, e sqlc.Emergency, name string, kind sqlc.LocationKind, lat, lng float64) sqlc.Location {
	t.Helper()
	ctx := context.Background()
	l, err := q.CreateLocation(ctx, sqlc.CreateLocationParams{Name: name, Kind: kind, Lat: lat, Lng: lng})
	if err != nil {
		t.Fatalf("create location %s: %v", name, err)
	}
	if _, err := q.AttachLocation(ctx, sqlc.AttachLocationParams{
		EmergencyID: e.ID, LocationID: l.ID, Status: sqlc.SiteStatusOpen,
	}); err != nil {
		t.Fatalf("attach %s: %v", name, err)
	}
	return l
}

func itemByName(t *testing.T, q *sqlc.Queries, name string) sqlc.SupplyItem {
	t.Helper()
	items, err := q.ListSupplyItems(context.Background(), sqlc.ListSupplyItemsParams{
		Query: &name, Lim: 5,
	})
	if err != nil || len(items) == 0 {
		t.Fatalf("find item %q: %v (%d rows)", name, err, len(items))
	}
	return sqlc.SupplyItem{
		ID: items[0].ID, CategoryID: items[0].CategoryID, Name: items[0].Name, Unit: items[0].Unit,
	}
}

func TestSeedCatalog(t *testing.T) {
	q := sqlc.New(testutil.NewDB(t))
	cats, err := q.ListSupplyCategories(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(cats) != 10 {
		t.Fatalf("categories = %d, want 10", len(cats))
	}
	items, err := q.ListSupplyItems(context.Background(), sqlc.ListSupplyItemsParams{Lim: 500})
	if err != nil {
		t.Fatal(err)
	}
	if len(items) < 80 {
		t.Fatalf("seeded items = %d, want >= 80", len(items))
	}
}

func TestCreateUserAndLogin(t *testing.T) {
	ctx := context.Background()
	q := sqlc.New(testutil.NewDB(t))

	hash := "hash"
	u, err := q.CreateUser(ctx, sqlc.CreateUserParams{
		Username: "Marija", Email: "Marija@Example.org", DisplayName: "Marija", Role: sqlc.UserRoleCoordinator, PasswordHash: &hash,
	})
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	if u.ID == uuid.Nil || u.CreatedAt.IsZero() {
		t.Fatalf("defaults not applied: %+v", u)
	}

	for _, login := range []string{"marija", "MARIJA@example.ORG"} {
		got, err := q.GetUserByLogin(ctx, login)
		if err != nil || got.ID != u.ID {
			t.Fatalf("login %q: id=%v err=%v", login, got.ID, err)
		}
	}

	_, err = q.CreateUser(ctx, sqlc.CreateUserParams{
		Username: "MARIJA", Email: "other@example.org", Role: sqlc.UserRoleAdmin,
	})
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "23505" {
		t.Fatalf("duplicate username: want unique violation, got %v", err)
	}
}

func TestSessionLookupAndTouch(t *testing.T) {
	ctx := context.Background()
	pool := testutil.NewDB(t)
	q := sqlc.New(pool)

	u, err := q.CreateUser(ctx, sqlc.CreateUserParams{Username: "ana", Email: "ana@example.org", Role: sqlc.UserRoleAdmin})
	if err != nil {
		t.Fatal(err)
	}
	s, err := q.CreateSession(ctx, sqlc.CreateSessionParams{
		VerifierHash: []byte("x"), UserID: u.ID, ExpiresAt: time.Now().Add(time.Hour), UserAgent: "test",
	})
	if err != nil {
		t.Fatal(err)
	}
	lastSeen := func() time.Time {
		t.Helper()
		list, err := q.ListUserSessions(ctx, u.ID)
		if err != nil || len(list) != 1 {
			t.Fatalf("list sessions: %d err=%v", len(list), err)
		}
		return list[0].LastSeenAt
	}

	row, err := q.GetSessionAndTouch(ctx, sqlc.GetSessionAndTouchParams{ID: s.ID, IdleSeconds: 3600})
	if err != nil || row.UserID != u.ID || row.Role != sqlc.UserRoleAdmin {
		t.Fatalf("lookup: %+v err=%v", row, err)
	}
	// Fresh session: last_seen_at is not older than 1 minute, so no write.
	if !lastSeen().Equal(s.LastSeenAt) {
		t.Fatal("session was touched too early")
	}

	// Seen 5 minutes ago: the lookup touches it.
	if _, err := pool.Exec(ctx, "UPDATE sessions SET last_seen_at = now() - interval '5 minutes' WHERE id = $1", s.ID); err != nil {
		t.Fatal(err)
	}
	aged := lastSeen()
	if _, err := q.GetSessionAndTouch(ctx, sqlc.GetSessionAndTouchParams{ID: s.ID, IdleSeconds: 3600}); err != nil {
		t.Fatal(err)
	}
	if !lastSeen().After(aged) {
		t.Fatal("session was not touched")
	}

	// Idle longer than the idle limit: not found.
	if _, err := pool.Exec(ctx, "UPDATE sessions SET last_seen_at = now() - interval '2 hours' WHERE id = $1", s.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := q.GetSessionAndTouch(ctx, sqlc.GetSessionAndTouchParams{ID: s.ID, IdleSeconds: 3600}); err == nil {
		t.Fatal("idle session must not be found")
	}
}

func TestRevokedSessionNotReturned(t *testing.T) {
	ctx := context.Background()
	q := sqlc.New(testutil.NewDB(t))
	u, _ := q.CreateUser(ctx, sqlc.CreateUserParams{Username: "ivan", Email: "ivan@example.org", Role: sqlc.UserRoleCoordinator})
	s, _ := q.CreateSession(ctx, sqlc.CreateSessionParams{VerifierHash: []byte("x"), UserID: u.ID, ExpiresAt: time.Now().Add(time.Hour)})

	if n, err := q.RevokeSession(ctx, s.ID); err != nil || n != 1 {
		t.Fatalf("revoke: n=%d err=%v", n, err)
	}
	if _, err := q.GetSessionAndTouch(ctx, sqlc.GetSessionAndTouchParams{ID: s.ID, IdleSeconds: 3600}); err == nil {
		t.Fatal("revoked session must not be found")
	}
}

func TestNearbyLocationsNearestFirst(t *testing.T) {
	ctx := context.Background()
	pool := testutil.NewDB(t)
	q := sqlc.New(pool)
	e := emergency(t, q)

	// Belgrade center is 44.8 / 20.46; longitude steps of 0.01 are ~0.8 km.
	far := site(t, q, e, "Daleko", sqlc.LocationKindShelter, 44.8, 20.50)
	near := site(t, q, e, "Blizu", sqlc.LocationKindDonationPoint, 44.8, 20.465)
	mid := site(t, q, e, "Srednje", sqlc.LocationKindDonationPoint, 44.8, 20.48)
	_ = site(t, q, e, "Van radijusa", sqlc.LocationKindDonationPoint, 45.5, 21.5)

	rows, err := q.ListNearbyLocations(ctx, sqlc.ListNearbyLocationsParams{
		EmergencyID: e.ID, Lat: 44.8, Lng: 20.46, RadiusM: 10_000, Kinds: []sqlc.LocationKind{}, Lim: 10,
	})
	if err != nil {
		t.Fatal(err)
	}
	var got []uuid.UUID
	for _, r := range rows {
		got = append(got, r.ID)
	}
	want := []uuid.UUID{near.ID, mid.ID, far.ID}
	if len(got) != len(want) {
		t.Fatalf("got %d rows, want %d", len(got), len(want))
	}
	for i := range want {
		if got[i] != want[i] {
			t.Fatalf("order mismatch at %d: got %v want %v", i, got, want)
		}
	}
	if rows[0].DistanceM <= 0 || rows[0].DistanceM > rows[1].DistanceM {
		t.Fatalf("distances not ascending: %v, %v", rows[0].DistanceM, rows[1].DistanceM)
	}

	// Enum array parameter: only shelters.
	shelters, err := q.ListNearbyLocations(ctx, sqlc.ListNearbyLocationsParams{
		EmergencyID: e.ID, Lat: 44.8, Lng: 20.46, RadiusM: 10_000,
		Kinds: []sqlc.LocationKind{sqlc.LocationKindShelter}, Lim: 10,
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(shelters) != 1 || shelters[0].ID != far.ID {
		t.Fatalf("kind filter: got %d rows", len(shelters))
	}
}

func TestStockSumAndSignChecks(t *testing.T) {
	ctx := context.Background()
	q := sqlc.New(testutil.NewDB(t))
	e := emergency(t, q)
	l := site(t, q, e, "Skladiste", sqlc.LocationKindDonationPoint, 44.8, 20.46)
	water := itemByName(t, q, "Voda flaširana")

	move := func(kind sqlc.MovementKind, qty string) error {
		_, err := q.InsertStockMovement(ctx, sqlc.InsertStockMovementParams{
			EmergencyID: e.ID, LocationID: l.ID, ItemID: water.ID, Kind: kind, Quantity: dec(qty),
		})
		return err
	}
	for _, m := range []struct {
		kind sqlc.MovementKind
		qty  string
	}{
		{sqlc.MovementKindDonationIn, "100"},
		{sqlc.MovementKindDonationIn, "20.5"},
		{sqlc.MovementKindDistributionOut, "-30.25"},
	} {
		if err := move(m.kind, m.qty); err != nil {
			t.Fatalf("insert %s %s: %v", m.kind, m.qty, err)
		}
	}

	stock, err := q.GetStock(ctx, sqlc.GetStockParams{EmergencyID: e.ID, LocationID: &l.ID})
	if err != nil {
		t.Fatal(err)
	}
	if len(stock) != 1 || !stock[0].Quantity.Equal(dec("90.25")) {
		t.Fatalf("stock = %+v, want one row of 90.25", stock)
	}
	bal, err := q.GetStockBalance(ctx, sqlc.GetStockBalanceParams{EmergencyID: e.ID, LocationID: l.ID, ItemID: water.ID})
	if err != nil || !bal.Equal(dec("90.25")) {
		t.Fatalf("balance = %v err=%v", bal, err)
	}

	// CHECK: wrong sign per kind is rejected.
	for _, bad := range []struct {
		kind sqlc.MovementKind
		qty  string
	}{
		{sqlc.MovementKindDonationIn, "-1"},
		{sqlc.MovementKindDistributionOut, "5"},
		{sqlc.MovementKindAdjustment, "0"},
	} {
		err := move(bad.kind, bad.qty)
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != "23514" {
			t.Fatalf("%s %s: want check violation, got %v", bad.kind, bad.qty, err)
		}
	}
}

func TestSearchNeedsAccentInsensitiveUrgentFirst(t *testing.T) {
	ctx := context.Background()
	q := sqlc.New(testutil.NewDB(t))
	e := emergency(t, q)
	a := site(t, q, e, "Tacka A", sqlc.LocationKindDonationPoint, 44.8, 20.46)
	b := site(t, q, e, "Tacka B", sqlc.LocationKindDonationPoint, 44.9, 20.60)
	water := itemByName(t, q, "Voda flaširana")

	mk := func(l sqlc.Location, p sqlc.Priority) {
		t.Helper()
		if _, err := q.CreateSupplyRequest(ctx, sqlc.CreateSupplyRequestParams{
			EmergencyID: e.ID, LocationID: l.ID, ItemID: water.ID, Priority: p,
		}); err != nil {
			t.Fatal(err)
		}
	}
	mk(a, sqlc.PriorityNormal)
	mk(b, sqlc.PriorityUrgent)

	// Search without the diacritic, upper case.
	rows, err := q.SearchNeeds(ctx, sqlc.SearchNeedsParams{EmergencyID: e.ID, Query: "FLASIRANA", Lim: 10})
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 || rows[0].LocationID != b.ID || rows[0].Priority != sqlc.PriorityUrgent {
		t.Fatalf("urgent must come first: %+v", rows)
	}

	// With a position the distance orders rows inside one priority.
	near, err := q.SearchNeedsNear(ctx, sqlc.SearchNeedsNearParams{
		EmergencyID: e.ID, Query: "voda", Lat: 44.8, Lng: 20.46, Lim: 10,
	})
	if err != nil || len(near) != 2 {
		t.Fatalf("near: %d rows err=%v", len(near), err)
	}
	if near[0].Priority != sqlc.PriorityUrgent || near[0].DistanceM <= 0 {
		t.Fatalf("near order: %+v", near[0])
	}
}

func TestWithTxRollsBack(t *testing.T) {
	ctx := context.Background()
	pool := testutil.NewDB(t)
	errBoom := errors.New("boom")

	err := db.WithTx(ctx, pool, func(q *sqlc.Queries) error {
		if _, err := q.CreateUser(ctx, sqlc.CreateUserParams{Username: "tmp", Email: "tmp@example.org", Role: sqlc.UserRoleCoordinator}); err != nil {
			return err
		}
		return errBoom
	})
	if !errors.Is(err, errBoom) {
		t.Fatalf("err = %v", err)
	}
	n, err := sqlc.New(pool).CountUsers(ctx)
	if err != nil || n != 0 {
		t.Fatalf("users after rollback = %d err=%v", n, err)
	}
}

// A pool opened before the migrations ran must fail instead of keeping
// connections without the enum types. After the migrations a new pool works.
func TestNewPoolBeforeMigrations(t *testing.T) {
	ctx := context.Background()
	url := testutil.NewEmptyDatabaseURL(t)

	if pool, err := db.NewPool(ctx, url); err == nil {
		pool.Close()
		t.Fatal("NewPool succeeded on a database without migrations")
	} else if !errors.Is(err, db.ErrTypesMissing) {
		t.Fatalf("error = %v, want ErrTypesMissing", err)
	}

	sqlDB, err := db.OpenSQL(url)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = sqlDB.Close() }()
	if err := db.MigrateUp(ctx, sqlDB); err != nil {
		t.Fatal(err)
	}

	pool, err := db.NewPool(ctx, url)
	if err != nil {
		t.Fatalf("NewPool after migrations: %v", err)
	}
	defer pool.Close()
	var roles []sqlc.UserRole
	if err := pool.QueryRow(ctx, "SELECT enum_range(NULL::user_role)").Scan(&roles); err != nil {
		t.Fatalf("enum array scan: %v", err)
	}
	if len(roles) == 0 {
		t.Fatal("no roles decoded")
	}
}
