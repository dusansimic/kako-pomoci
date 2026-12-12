//go:build integration

package service_test

import (
	"testing"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
)

func TestLocationCRUD(t *testing.T) {
	t.Parallel()
	e := newEnv(t)

	a := e.createLocation(t, "Bolnica Sombor", kindHospital, 45.77, 19.11, true)
	b := e.createLocation(t, "100% pomoć", kindDonationPoint, 44.8, 20.4, false)
	c := e.createLocation(t, "Centar_1", kindDonationPoint, 44.9, 20.5, false)
	d := e.createLocation(t, "Centar 2", kindShelter, 44.7, 20.3, false)

	// Get and Update
	g, err := e.coord.Location.Get(bg, &kakopomociv1.LocationServiceGetRequest{Id: a.GetId()})
	if err != nil || g.GetLocation().GetName() != "Bolnica Sombor" || !g.GetLocation().GetIsPermanent() {
		t.Fatalf("get: %v, %v", err, g)
	}
	upd, err := e.coord.Location.Update(bg, &kakopomociv1.LocationServiceUpdateRequest{Id: d.GetId(), Location: &kakopomociv1.LocationInput{
		Name: "Centar 2 (novo)", Kind: kindShelter, Phone: "011", Position: &kakopomociv1.LatLng{Lat: 44.71, Lng: 20.31},
		Email: "a@b.rs", Website: "https://example.org",
	}})
	if err != nil || upd.GetLocation().GetName() != "Centar 2 (novo)" || upd.GetLocation().GetPhone() != "011" {
		t.Fatalf("update: %v, %v", err, upd)
	}

	// List: A to Z with paging (page size 2 over 4 rows).
	var names []string
	token := ""
	for range 5 {
		resp, err := e.coord.Location.List(bg, &kakopomociv1.LocationServiceListRequest{PageSize: 2, PageToken: token})
		if err != nil {
			t.Fatal(err)
		}
		for _, l := range resp.GetLocations() {
			names = append(names, l.GetName())
		}
		if token = resp.GetNextPageToken(); token == "" {
			break
		}
	}
	if len(names) != 4 || names[0] != "100% pomoć" || names[3] != "Centar_1" && names[3] != "Centar 2 (novo)" {
		t.Fatalf("paged names = %v", names)
	}

	search := func(q string) []string {
		resp, err := e.coord.Location.List(bg, &kakopomociv1.LocationServiceListRequest{PageSize: 200, Query: q})
		if err != nil {
			t.Fatalf("search %q: %v", q, err)
		}
		var out []string
		for _, l := range resp.GetLocations() {
			out = append(out, l.GetName())
		}
		return out
	}
	// Cyrillic input finds Latin data; accents and case do not matter.
	if got := search("болница"); len(got) != 1 || got[0] != "Bolnica Sombor" {
		t.Fatalf("cyrillic search = %v", got)
	}
	if got := search("BOLNICA"); len(got) != 1 {
		t.Fatalf("case search = %v", got)
	}
	// LIKE wildcards in user input match literally.
	if got := search("%"); len(got) != 1 || got[0] != "100% pomoć" {
		t.Fatalf("percent search = %v", got)
	}
	if got := search("_"); len(got) != 1 || got[0] != "Centar_1" {
		t.Fatalf("underscore search = %v", got)
	}

	// Kinds filter
	k, err := e.coord.Location.List(bg, &kakopomociv1.LocationServiceListRequest{PageSize: 200, Kinds: []kakopomociv1.LocationKind{kindHospital}})
	if err != nil || len(k.GetLocations()) != 1 {
		t.Fatalf("kinds: %v, %v", err, k)
	}

	// Archive hides, include_archived shows, Restore brings it back.
	if _, err := e.coord.Location.Archive(bg, &kakopomociv1.ArchiveRequest{Id: c.GetId()}); err != nil {
		t.Fatal(err)
	}
	if got := search("Centar_1"); len(got) != 0 {
		t.Fatalf("archived visible: %v", got)
	}
	arch, err := e.coord.Location.List(bg, &kakopomociv1.LocationServiceListRequest{PageSize: 200, IncludeArchived: true, Query: "Centar_1"})
	if err != nil || len(arch.GetLocations()) != 1 || arch.GetLocations()[0].GetArchivedAt() == nil {
		t.Fatalf("include archived: %v, %v", err, arch)
	}
	if _, err := e.coord.Location.Restore(bg, &kakopomociv1.RestoreRequest{Id: c.GetId()}); err != nil {
		t.Fatal(err)
	}
	if got := search("Centar_1"); len(got) != 1 {
		t.Fatalf("restored not visible: %v", got)
	}
	_ = b

	// NotFound and validation
	_, err = e.coord.Location.Get(bg, &kakopomociv1.LocationServiceGetRequest{Id: uuid.NewString()})
	wantCode(t, err, connect.CodeNotFound)
	_, err = e.coord.Location.Archive(bg, &kakopomociv1.ArchiveRequest{Id: uuid.NewString()})
	wantCode(t, err, connect.CodeNotFound)
	_, err = e.coord.Location.Update(bg, &kakopomociv1.LocationServiceUpdateRequest{Id: uuid.NewString(), Location: &kakopomociv1.LocationInput{
		Name: "x", Kind: kindShelter, Position: &kakopomociv1.LatLng{},
	}})
	wantCode(t, err, connect.CodeNotFound)
	_, err = e.coord.Location.Create(bg, &kakopomociv1.LocationServiceCreateRequest{Location: &kakopomociv1.LocationInput{
		Name: "x", Kind: kindShelter, Position: &kakopomociv1.LatLng{Lat: 100},
	}})
	wantCode(t, err, connect.CodeInvalidArgument)
	_, err = e.coord.Location.Create(bg, &kakopomociv1.LocationServiceCreateRequest{Location: &kakopomociv1.LocationInput{
		Name: "x", Kind: kakopomociv1.LocationKind_LOCATION_KIND_UNSPECIFIED, Position: &kakopomociv1.LatLng{},
	}})
	wantCode(t, err, connect.CodeInvalidArgument)
	_, err = e.coord.Location.Create(bg, &kakopomociv1.LocationServiceCreateRequest{Location: &kakopomociv1.LocationInput{
		Name: "x", Kind: kindShelter, Email: "not-an-email", Position: &kakopomociv1.LatLng{},
	}})
	wantCode(t, err, connect.CodeInvalidArgument)

	for action, want := range map[string]int{"location.create": 4, "location.update": 1, "location.archive": 1, "location.restore": 1} {
		if n := e.auditCount(t, action); n != want {
			t.Fatalf("audit %s = %d, want %d", action, n, want)
		}
	}
}
