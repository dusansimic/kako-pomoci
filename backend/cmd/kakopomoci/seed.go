package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/shopspring/decimal"

	"github.com/dusansimic/kako-pomoci/backend/internal/db"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
)

const demoSlug = "poplave-demo"

// seed runs `kakopomoci seed --demo`. It is for development and e2e tests.
func seed(args []string) error {
	fs := flag.NewFlagSet("seed", flag.ContinueOnError)
	demo := fs.Bool("demo", false, "insert one demo emergency with locations, requests, stock and volunteer needs")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if !*demo {
		return errors.New("usage: kakopomoci seed --demo")
	}

	url, err := loadDBConfig()
	if err != nil {
		return err
	}
	ctx := context.Background()
	pool, err := db.NewPool(ctx, url)
	if err != nil {
		return err
	}
	defer pool.Close()

	created := false
	err = db.WithTx(ctx, pool, func(q *sqlc.Queries) error {
		var err error
		created, err = seedDemo(ctx, q)
		return err
	})
	if err != nil {
		return fmt.Errorf("seed demo: %w", err)
	}
	if created {
		_, _ = fmt.Fprintf(os.Stdout, "demo emergency %q created\n", demoSlug)
	} else {
		_, _ = fmt.Fprintf(os.Stdout, "demo emergency %q already exists, nothing to do\n", demoSlug)
	}
	return nil
}

type demoLocation struct {
	name, address, city string
	kind                sqlc.LocationKind
	lat, lng            float64
	phone, hours        string
	permanent           bool
	status              sqlc.SiteStatus
	note                string
	capacity, occupancy *int32
}

func i32(n int32) *int32 { return &n }

func seedDemo(ctx context.Context, q *sqlc.Queries) (bool, error) {
	if _, err := q.GetEmergencyBySlug(ctx, demoSlug); err == nil {
		return false, nil
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return false, err
	}

	now := time.Now()
	em, err := q.CreateEmergency(ctx, sqlc.CreateEmergencyParams{
		Slug:        demoSlug,
		Title:       "Poplave — demo",
		Summary:     "Demo vanredna situacija za razvoj i testiranje.",
		Description: "Ovo su izmišljeni podaci. Lokacije i količine ne postoje.",
		Kind:        "flood",
		Status:      sqlc.EmergencyStatusActive,
		CenterLat:   45.2671,
		CenterLng:   19.8335,
		DefaultZoom: 12,
		StartedAt:   &now,
	})
	if err != nil {
		return false, err
	}

	locs := []demoLocation{
		{"Sportski centar Spens", "Sutjeska 2", "Novi Sad", sqlc.LocationKindShelter, 45.2480, 19.8460, "021 000 001", "0-24", false, sqlc.SiteStatusOpen, "Doneti ličnu kartu.", i32(300), i32(120)},
		{"Osnovna škola Jovan Popović", "Jovana Popovića 1", "Novi Sad", sqlc.LocationKindShelter, 45.2395, 19.8097, "021 000 002", "0-24", false, sqlc.SiteStatusFull, "Smeštaj je popunjen.", i32(80), i32(80)},
		{"Klinički centar Vojvodine", "Hajduk Veljkova 1", "Novi Sad", sqlc.LocationKindHospital, 45.2457, 19.8283, "021 000 003", "0-24", true, sqlc.SiteStatusOpen, "", nil, nil},
		{"Dom zdravlja — punkt prve pomoći", "Bulevar Cara Lazara 5", "Novi Sad", sqlc.LocationKindMedicalPoint, 45.2560, 19.8300, "021 000 004", "08-20", false, sqlc.SiteStatusOpen, "", nil, nil},
		{"Punkt za donacije — Trg slobode", "Trg slobode", "Novi Sad", sqlc.LocationKindDonationPoint, 45.2552, 19.8451, "021 000 005", "09-21", false, sqlc.SiteStatusOpen, "Primamo vodu, hranu i higijenu.", nil, nil},
		{"Punkt za donacije — Liman", "Futoška 20", "Novi Sad", sqlc.LocationKindDonationPoint, 45.2380, 19.8420, "021 000 006", "10-18", false, sqlc.SiteStatusOpen, "", nil, nil},
		{"Crveni krst — podela pomoći", "Pap Pavla 3", "Novi Sad", sqlc.LocationKindDistributionPoint, 45.2600, 19.8350, "021 000 007", "08-16", false, sqlc.SiteStatusClosed, "Danas ne radi.", nil, nil},
		{"Volonterski centar", "Zmaj Jovina 10", "Novi Sad", sqlc.LocationKindVolunteerHub, 45.2700, 19.8300, "021 000 008", "08-22", false, sqlc.SiteStatusOpen, "Prijava volontera na licu mesta.", nil, nil},
	}

	ids := make([]uuid.UUID, len(locs))
	for i, l := range locs {
		row, err := q.CreateLocation(ctx, sqlc.CreateLocationParams{
			Name: l.name, Kind: l.kind, Address: l.address, City: l.city,
			Lat: l.lat, Lng: l.lng, Phone: l.phone, OpeningHours: l.hours,
			IsPermanent: l.permanent,
		})
		if err != nil {
			return false, err
		}
		ids[i] = row.ID
		if _, err := q.AttachLocation(ctx, sqlc.AttachLocationParams{
			EmergencyID: em.ID, LocationID: row.ID, Status: l.status,
			PublicNote: l.note, Capacity: l.capacity, Occupancy: l.occupancy,
		}); err != nil {
			return false, err
		}
	}
	const (
		spens, school, _, _, donationSquare, donationLiman, _, hub = 0, 1, 2, 3, 4, 5, 6, 7
	)

	// Catalog items by name.
	items, err := q.ListSupplyItems(ctx, sqlc.ListSupplyItemsParams{Lim: 1000})
	if err != nil {
		return false, err
	}
	itemID := func(name string) (uuid.UUID, error) {
		for _, it := range items {
			if it.Name == name {
				return it.ID, nil
			}
		}
		return uuid.Nil, fmt.Errorf("catalog item %q not found; run the migrations", name)
	}
	water, err := itemID("Voda flaširana")
	if err != nil {
		return false, err
	}
	bread, err := itemID("Hleb")
	if err != nil {
		return false, err
	}
	diapers, err := itemID("Pelene za bebe")
	if err != nil {
		return false, err
	}
	blankets, err := itemID("Ćebad")
	if err != nil {
		return false, err
	}
	soap, err := itemID("Sapun")
	if err != nil {
		return false, err
	}

	dec := decimal.NewFromInt
	decPtr := func(n int64) *decimal.Decimal { d := dec(n); return &d }
	requests := []sqlc.CreateSupplyRequestParams{
		{EmergencyID: em.ID, LocationID: ids[donationSquare], ItemID: water, QuantityNeeded: decPtr(2000), Priority: sqlc.PriorityUrgent, PublicNote: "Najpotrebnije."},
		{EmergencyID: em.ID, LocationID: ids[donationSquare], ItemID: soap, QuantityNeeded: decPtr(300), Priority: sqlc.PriorityNormal},
		{EmergencyID: em.ID, LocationID: ids[donationLiman], ItemID: diapers, QuantityNeeded: decPtr(150), Priority: sqlc.PriorityHigh},
		{EmergencyID: em.ID, LocationID: ids[spens], ItemID: blankets, QuantityNeeded: decPtr(200), Priority: sqlc.PriorityHigh},
		{EmergencyID: em.ID, LocationID: ids[school], ItemID: bread, Priority: sqlc.PriorityLow}, // any amount
	}
	for _, r := range requests {
		if _, err := q.CreateSupplyRequest(ctx, r); err != nil {
			return false, err
		}
	}

	// Ledger: donations, one distribution and one transfer.
	move := func(loc uuid.UUID, item uuid.UUID, kind sqlc.MovementKind, qty int64, donor string, group *uuid.UUID) error {
		var d *string
		if donor != "" {
			d = &donor
		}
		_, err := q.InsertStockMovement(ctx, sqlc.InsertStockMovementParams{
			EmergencyID: em.ID, LocationID: loc, ItemID: item, Kind: kind,
			Quantity: dec(qty), DonorName: d, TransferGroupID: group,
		})
		return err
	}
	group := uuid.New()
	steps := []func() error{
		func() error {
			return move(ids[donationSquare], water, sqlc.MovementKindDonationIn, 600, "Pekara Sunce", nil)
		},
		func() error {
			return move(ids[donationSquare], water, sqlc.MovementKindDonationIn, 400, "", nil)
		},
		func() error {
			return move(ids[donationSquare], water, sqlc.MovementKindDistributionOut, -250, "", nil)
		},
		func() error {
			return move(ids[donationLiman], diapers, sqlc.MovementKindDonationIn, 40, "Apoteka Zdravlje", nil)
		},
		func() error { return move(ids[spens], blankets, sqlc.MovementKindDonationIn, 90, "", nil) },
		func() error {
			return move(ids[donationSquare], soap, sqlc.MovementKindDonationIn, 120, "", nil)
		},
		func() error {
			return move(ids[donationSquare], soap, sqlc.MovementKindTransferOut, -50, "", &group)
		},
		func() error {
			return move(ids[school], soap, sqlc.MovementKindTransferIn, 50, "", &group)
		},
	}
	for _, step := range steps {
		if err := step(); err != nil {
			return false, err
		}
	}

	// Volunteer needs.
	tomorrow := now.Add(24 * time.Hour).Truncate(time.Hour)
	needs := []sqlc.CreateVolunteerNeedParams{
		{EmergencyID: em.ID, LocationID: &ids[donationSquare], Title: "Pakovanje paketa", Description: "Sortiranje i pakovanje donacija.", PeopleNeeded: i32(10), Skills: []string{}, StartsAt: tomorrow, Contact: "021 000 005"},
		{EmergencyID: em.ID, LocationID: &ids[hub], Title: "Vozači sa kombijem", Description: "Prevoz donacija između punktova.", PeopleNeeded: i32(3), Skills: []string{"vozačka B"}, StartsAt: tomorrow.Add(2 * time.Hour), Contact: "021 000 008"},
		{EmergencyID: em.ID, Title: "Medicinsko osoblje", Description: "Dežurstvo u skloništima.", Skills: []string{"medicina"}, StartsAt: tomorrow, Contact: "volonteri@example.org"},
	}
	for _, n := range needs {
		if _, err := q.CreateVolunteerNeed(ctx, n); err != nil {
			return false, err
		}
	}
	return true, nil
}
