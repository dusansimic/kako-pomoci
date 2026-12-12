//go:build integration

package service_test

import (
	"sort"
	"strings"
	"testing"
	"time"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"
	"google.golang.org/protobuf/encoding/protojson"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/known/timestamppb"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
)

const secretNote = "SECRET-INTERNAL-NOTE"

// publicFixture has an active emergency with sites, requests and needs, and
// a draft emergency that holds secrets.
type publicFixture struct {
	*env
	active, draft                    *kakopomociv1.Emergency
	near, mid, far, hospital, closed *kakopomociv1.Location
	water, dzemper                   *kakopomociv1.SupplyItem
}

func newPublicFixture(t *testing.T) *publicFixture {
	t.Helper()
	e := newEnv(t)
	f := &publicFixture{env: e}
	f.active = e.createEmergencySlug(t, "poplave", "Poplave", statusActive)
	f.draft = e.createEmergencySlug(t, "nacrt", "Nacrt", statusDraft)

	// Sites around (44.80, 20.46); distances grow with the latitude offset.
	f.near = e.createLocation(t, "Blizu", kindDonationPoint, 44.801, 20.46, false)
	f.mid = e.createLocation(t, "Srednje", kindDonationPoint, 44.85, 20.46, false)
	f.far = e.createLocation(t, "Daleko", kindDonationPoint, 45.30, 20.46, false)
	f.closed = e.createLocation(t, "Zatvoreno", kindDonationPoint, 44.802, 20.46, false)
	f.hospital = e.createLocation(t, "Klinički centar", kindHospital, 44.79, 20.47, true)

	for _, l := range []*kakopomociv1.Location{f.near, f.mid, f.far} {
		e.attach(t, f.active, l, siteOpen, "javna napomena "+l.GetName(), secretNote)
	}
	e.attach(t, f.active, f.closed, siteClosed, "", secretNote)
	e.attach(t, f.draft, f.near, siteOpen, "", secretNote)

	f.water = e.createItem(t, "Flaširana voda", "l")
	f.dzemper = e.createItem(t, "Džemper", "kom")
	return f
}

// assertNoSecrets marshals a response and checks it has no internal data.
func assertNoSecrets(t *testing.T, what string, m proto.Message, forbidden ...string) {
	t.Helper()
	b, err := protojson.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	for _, s := range append([]string{secretNote, "internal", "created_by", "createdBy"}, forbidden...) {
		if strings.Contains(strings.ToLower(string(b)), strings.ToLower(s)) {
			t.Fatalf("%s leaks %q: %s", what, s, b)
		}
	}
}

func TestPublicEmergencies(t *testing.T) {
	t.Parallel()
	f := newPublicFixture(t)
	resolved := f.createEmergencySlug(t, "stara", "Stara", statusResolved)
	archived := f.createEmergencySlug(t, "arhiva", "Arhiva", statusArchived)

	list, err := f.anon.Public.ListEmergencies(bg, &kakopomociv1.ListEmergenciesRequest{})
	if err != nil || len(list.GetEmergencies()) != 1 || list.GetEmergencies()[0].GetId() != f.active.GetId() {
		t.Fatalf("list: %v, %v", err, list)
	}
	withResolved, err := f.anon.Public.ListEmergencies(bg, &kakopomociv1.ListEmergenciesRequest{IncludeResolved: true})
	if err != nil || len(withResolved.GetEmergencies()) != 2 {
		t.Fatalf("list with resolved: %v, %v", err, withResolved)
	}
	for _, em := range withResolved.GetEmergencies() {
		if em.GetId() == f.draft.GetId() || em.GetId() == archived.GetId() {
			t.Fatalf("draft or archived emergency in the public list: %v", em)
		}
	}
	if withResolved.GetEmergencies()[0].GetStatus() != statusActive {
		t.Fatal("active emergencies must come first")
	}

	got, err := f.anon.Public.GetEmergency(bg, &kakopomociv1.GetEmergencyRequest{Slug: "poplave"})
	if err != nil || got.GetEmergency().GetTitle() != "Poplave" || got.GetEmergency().GetUpdatedAt() == nil {
		t.Fatalf("get: %v, %v", err, got)
	}
	if _, err := f.anon.Public.GetEmergency(bg, &kakopomociv1.GetEmergencyRequest{Slug: resolved.GetSlug()}); err != nil {
		t.Fatalf("resolved must be readable: %v", err)
	}
	for _, slug := range []string{"nacrt", "arhiva", "ne-postoji"} {
		_, err = f.anon.Public.GetEmergency(bg, &kakopomociv1.GetEmergencyRequest{Slug: slug})
		wantCode(t, err, connect.CodeNotFound)
	}
	_, err = f.anon.Public.GetEmergency(bg, &kakopomociv1.GetEmergencyRequest{Slug: "Bad Slug"})
	wantCode(t, err, connect.CodeInvalidArgument)
}

// Public answers never carry internal notes or data of draft emergencies.
func TestPublicNeverLeaks(t *testing.T) {
	t.Parallel()
	f := newPublicFixture(t)
	f.createRequest(t, f.active, f.near, f.water, ptr("10"), prioUrgent)
	f.createRequest(t, f.draft, f.near, f.water, ptr("99"), prioUrgent)
	start := timestamppb.New(time.Now().Add(time.Hour))
	for _, em := range []*kakopomociv1.Emergency{f.active, f.draft} {
		if _, err := f.coord.Volunteer.CreateNeed(bg, &kakopomociv1.CreateNeedRequest{EmergencyId: em.GetId(), Need: &kakopomociv1.VolunteerNeedInput{
			LocationId: ptr(f.near.GetId()), Title: "Pomoć " + em.GetSlug(), StartsAt: start, Contact: "060",
		}}); err != nil {
			t.Fatal(err)
		}
	}

	// The panel sees the secret (the test is meaningful).
	em, err := f.coord.Emergency.Get(bg, &kakopomociv1.EmergencyServiceGetRequest{Id: f.active.GetId()})
	if err != nil || !strings.Contains(protojson.Format(em), secretNote) {
		t.Fatalf("panel must see the internal note: %v", err)
	}

	// Active emergency: no secrets in any public response.
	emergencies, err := f.anon.Public.ListEmergencies(bg, &kakopomociv1.ListEmergenciesRequest{IncludeResolved: true})
	if err != nil {
		t.Fatal(err)
	}
	assertNoSecrets(t, "ListEmergencies", emergencies)

	sites, err := f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{EmergencyId: f.active.GetId()})
	if err != nil {
		t.Fatal(err)
	}
	assertNoSecrets(t, "ListLocations", sites)
	nearby, err := f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{EmergencyId: f.active.GetId(), Near: &kakopomociv1.LatLng{Lat: 44.8, Lng: 20.46}})
	if err != nil {
		t.Fatal(err)
	}
	assertNoSecrets(t, "ListLocations near", nearby)
	loc, err := f.anon.Public.GetLocation(bg, &kakopomociv1.GetLocationRequest{EmergencyId: f.active.GetId(), Id: f.near.GetId()})
	if err != nil {
		t.Fatal(err)
	}
	assertNoSecrets(t, "GetLocation", loc)
	search, err := f.anon.Public.SearchNeeds(bg, &kakopomociv1.SearchNeedsRequest{EmergencyId: f.active.GetId(), Query: "voda"})
	if err != nil || len(search.GetMatches()) != 1 {
		t.Fatalf("search: %v, %v", err, search)
	}
	assertNoSecrets(t, "SearchNeeds", search)
	vols, err := f.anon.Public.ListVolunteerNeeds(bg, &kakopomociv1.ListVolunteerNeedsRequest{EmergencyId: f.active.GetId()})
	if err != nil {
		t.Fatal(err)
	}
	assertNoSecrets(t, "ListVolunteerNeeds", vols)
	perm, err := f.anon.Public.ListPermanentLocations(bg, &kakopomociv1.ListPermanentLocationsRequest{})
	if err != nil {
		t.Fatal(err)
	}
	assertNoSecrets(t, "ListPermanentLocations", perm)

	// The public site shows the public note, not the internal one.
	if got := loc.GetSite().GetPublicNote(); got != "javna napomena Blizu" {
		t.Fatalf("public note = %q", got)
	}

	// Draft emergency: nothing at all (including the hospital).
	dl, err := f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{EmergencyId: f.draft.GetId()})
	if err != nil || len(dl.GetSites()) != 0 {
		t.Fatalf("draft sites: %v, %v", err, dl)
	}
	dn, err := f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{EmergencyId: f.draft.GetId(), Near: &kakopomociv1.LatLng{Lat: 44.8, Lng: 20.46}})
	if err != nil || len(dn.GetSites()) != 0 {
		t.Fatalf("draft nearby: %v, %v", err, dn)
	}
	_, err = f.anon.Public.GetLocation(bg, &kakopomociv1.GetLocationRequest{EmergencyId: f.draft.GetId(), Id: f.near.GetId()})
	wantCode(t, err, connect.CodeNotFound)
	_, err = f.anon.Public.GetLocation(bg, &kakopomociv1.GetLocationRequest{EmergencyId: f.draft.GetId(), Id: f.hospital.GetId()})
	wantCode(t, err, connect.CodeNotFound)
	ds, err := f.anon.Public.SearchNeeds(bg, &kakopomociv1.SearchNeedsRequest{EmergencyId: f.draft.GetId(), Query: "voda"})
	if err != nil || len(ds.GetMatches()) != 0 {
		t.Fatalf("draft search: %v, %v", err, ds)
	}
	dv, err := f.anon.Public.ListVolunteerNeeds(bg, &kakopomociv1.ListVolunteerNeedsRequest{EmergencyId: f.draft.GetId()})
	if err != nil || len(dv.GetNeeds()) != 0 {
		t.Fatalf("draft volunteer needs: %v, %v", err, dv)
	}
	// The public volunteer list of the active emergency has only its own need.
	if len(vols.GetNeeds()) != 1 || vols.GetNeeds()[0].GetTitle() != "Pomoć poplave" {
		t.Fatalf("volunteer needs = %v", vols)
	}

	// Archived emergency is hidden too, and its data.
	if _, err := f.coord.Emergency.SetStatus(bg, &kakopomociv1.EmergencyServiceSetStatusRequest{Id: f.active.GetId(), Status: statusArchived}); err != nil {
		t.Fatal(err)
	}
	as, err := f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{EmergencyId: f.active.GetId()})
	if err != nil || len(as.GetSites()) != 0 {
		t.Fatalf("archived sites: %v, %v", err, as)
	}
}

// No public message type has an internal field.
func TestPublicMessagesHaveNoInternalFields(t *testing.T) {
	t.Parallel()
	forbidden := map[string]bool{"internal_note": true, "created_by": true, "recorded_by": true, "updated_by": true}
	file, err := protoregistry.GlobalFiles.FindFileByPath("kakopomoci/v1/public.proto")
	if err != nil {
		t.Fatal(err)
	}
	seen := map[protoreflect.FullName]bool{}
	var walk func(md protoreflect.MessageDescriptor)
	walk = func(md protoreflect.MessageDescriptor) {
		if seen[md.FullName()] {
			return
		}
		seen[md.FullName()] = true
		for i := range md.Fields().Len() {
			fd := md.Fields().Get(i)
			if forbidden[string(fd.Name())] {
				t.Errorf("%s has the internal field %s", md.FullName(), fd.Name())
			}
			if fd.Message() != nil && strings.HasPrefix(string(fd.Message().FullName()), "kakopomoci.v1.") {
				walk(fd.Message())
			}
		}
	}
	svc := file.Services().Get(0)
	for i := range svc.Methods().Len() {
		walk(svc.Methods().Get(i).Output())
	}
	if len(seen) < 8 {
		t.Fatalf("walked only %d messages", len(seen))
	}
	for name := range seen {
		if name == "kakopomoci.v1.Site" || name == "kakopomoci.v1.Emergency" || name == "kakopomoci.v1.Location" {
			t.Errorf("public API reaches the panel message %s", name)
		}
	}
}

func TestPublicNearbyOrder(t *testing.T) {
	t.Parallel()
	f := newPublicFixture(t)
	center := &kakopomociv1.LatLng{Lat: 44.80, Lng: 20.46}

	resp, err := f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{EmergencyId: f.active.GetId(), Near: center})
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	var dists []float64
	for _, s := range resp.GetSites() {
		names = append(names, s.GetLocation().GetName())
		if s.DistanceM == nil {
			t.Fatalf("distance missing for %s", s.GetLocation().GetName())
		}
		dists = append(dists, s.GetDistanceM())
	}
	want := []string{"Blizu", "Zatvoreno", "Klinički centar", "Srednje", "Daleko"}
	if strings.Join(names, ",") != strings.Join(want, ",") {
		t.Fatalf("nearby order = %v, want %v", names, want)
	}
	if !sort.Float64sAreSorted(dists) {
		t.Fatalf("distances not ascending: %v", dists)
	}

	// Radius and kinds
	small, err := f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{EmergencyId: f.active.GetId(), Near: center, RadiusM: ptr(5000.0)})
	if err != nil || len(small.GetSites()) != 3 { // Blizu, Zatvoreno, hospital
		t.Fatalf("radius: %v, %v", err, small)
	}
	kinds, err := f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{
		EmergencyId: f.active.GetId(), Near: center, Kinds: []kakopomociv1.LocationKind{kindHospital},
	})
	if err != nil || len(kinds.GetSites()) != 1 || kinds.GetSites()[0].GetLocation().GetName() != "Klinički centar" {
		t.Fatalf("kinds: %v, %v", err, kinds)
	}

	// Without "near": A to Z, no distance.
	plain, err := f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{EmergencyId: f.active.GetId()})
	if err != nil || len(plain.GetSites()) != 5 || plain.GetSites()[0].DistanceM != nil {
		t.Fatalf("plain: %v, %v", err, plain)
	}
}

func TestPublicPermanentLocations(t *testing.T) {
	t.Parallel()
	f := newPublicFixture(t)

	// The hospital is not attached but listed for the active emergency, open.
	sites, err := f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{EmergencyId: f.active.GetId()})
	if err != nil {
		t.Fatal(err)
	}
	var hospital *kakopomociv1.PublicSite
	for _, s := range sites.GetSites() {
		if s.GetLocation().GetId() == f.hospital.GetId() {
			hospital = s
		}
	}
	if hospital == nil || hospital.GetStatus() != siteOpen || !hospital.GetLocation().GetIsPermanent() {
		t.Fatalf("hospital = %v", hospital)
	}
	// GetLocation works for it too.
	got, err := f.anon.Public.GetLocation(bg, &kakopomociv1.GetLocationRequest{EmergencyId: f.active.GetId(), Id: f.hospital.GetId()})
	if err != nil || got.GetSite().GetLocation().GetName() != "Klinički centar" || got.GetSite().GetStatus() != siteOpen {
		t.Fatalf("get hospital: %v, %v", err, got)
	}
	// A normal location that is not attached is not visible.
	other := f.createLocation(t, "Nepovezano", kindDonationPoint, 44.9, 20.4, false)
	_, err = f.anon.Public.GetLocation(bg, &kakopomociv1.GetLocationRequest{EmergencyId: f.active.GetId(), Id: other.GetId()})
	wantCode(t, err, connect.CodeNotFound)

	// Attached with its own status: that status wins.
	f.attach(t, f.active, f.hospital, siteClosed, "zatvoreno do daljeg", "")
	got, err = f.anon.Public.GetLocation(bg, &kakopomociv1.GetLocationRequest{EmergencyId: f.active.GetId(), Id: f.hospital.GetId()})
	if err != nil || got.GetSite().GetStatus() != siteClosed || got.GetSite().GetPublicNote() != "zatvoreno do daljeg" {
		t.Fatalf("attached hospital: %v, %v", err, got)
	}
	sites, err = f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{EmergencyId: f.active.GetId()})
	if err != nil || len(sites.GetSites()) != 5 { // listed once, not twice
		t.Fatalf("sites after attach: %v, %v", err, sites)
	}

	// A resolved emergency shows it as well; the permanent list has it.
	resolved := f.createEmergencySlug(t, "zavrsena", "Završena", statusResolved)
	rs, err := f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{EmergencyId: resolved.GetId()})
	if err != nil || len(rs.GetSites()) != 1 {
		t.Fatalf("resolved sites: %v, %v", err, rs)
	}
	perm, err := f.anon.Public.ListPermanentLocations(bg, &kakopomociv1.ListPermanentLocationsRequest{})
	if err != nil || len(perm.GetLocations()) != 1 || perm.GetLocations()[0].GetId() != f.hospital.GetId() {
		t.Fatalf("permanent: %v, %v", err, perm)
	}

	// An archived permanent location disappears.
	if _, err := f.coord.Location.Archive(bg, &kakopomociv1.ArchiveRequest{Id: f.hospital.GetId()}); err != nil {
		t.Fatal(err)
	}
	rs, err = f.anon.Public.ListLocations(bg, &kakopomociv1.ListLocationsRequest{EmergencyId: resolved.GetId()})
	if err != nil || len(rs.GetSites()) != 0 {
		t.Fatalf("archived hospital still listed: %v, %v", err, rs)
	}
}

func TestPublicGetLocationAndNeeds(t *testing.T) {
	t.Parallel()
	f := newPublicFixture(t)
	f.createRequest(t, f.active, f.near, f.dzemper, ptr("10"), prioNormal)
	f.createRequest(t, f.active, f.near, f.water, ptr("20"), prioUrgent)
	f.move(t, f.active, f.near, f.water, kDonation, "5")
	start := timestamppb.New(time.Now().Add(time.Hour))
	past := timestamppb.New(time.Now().Add(-48 * time.Hour))
	mk := func(loc *kakopomociv1.Location, title string, s, end *timestamppb.Timestamp) *kakopomociv1.VolunteerNeed {
		in := &kakopomociv1.VolunteerNeedInput{Title: title, StartsAt: s, EndsAt: end, Contact: "060"}
		if loc != nil {
			in.LocationId = ptr(loc.GetId())
		}
		resp, err := f.coord.Volunteer.CreateNeed(bg, &kakopomociv1.CreateNeedRequest{EmergencyId: f.active.GetId(), Need: in})
		if err != nil {
			t.Fatal(err)
		}
		return resp.GetNeed()
	}
	mk(f.near, "Na tački", start, nil)
	mk(f.mid, "Na drugoj tački", start, nil)
	mk(nil, "Bez lokacije", start, nil)
	mk(f.near, "Završeno", past, timestamppb.New(time.Now().Add(-24*time.Hour)))
	cancelled := mk(f.near, "Otkazano", start, nil)
	if _, err := f.coord.Volunteer.SetNeedStatus(bg, &kakopomociv1.SetNeedStatusRequest{Id: cancelled.GetId(), Status: kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_CANCELLED}); err != nil {
		t.Fatal(err)
	}

	got, err := f.anon.Public.GetLocation(bg, &kakopomociv1.GetLocationRequest{EmergencyId: f.active.GetId(), Id: f.near.GetId()})
	if err != nil {
		t.Fatal(err)
	}
	if got.GetSite().GetOpenRequestCount() != 2 || got.GetSite().GetHighestPriority() != prioUrgent {
		t.Fatalf("site = %v", got.GetSite())
	}
	if len(got.GetNeeds()) != 2 || got.GetNeeds()[0].GetItemName() != "Flaširana voda" || got.GetNeeds()[0].GetPriority() != prioUrgent {
		t.Fatalf("needs = %v", got.GetNeeds())
	}
	w := got.GetNeeds()[0]
	if w.GetQuantityNeeded() != "20.00" || w.GetQuantityReceived() != "5.00" || w.GetProgress() < 0.249 || w.GetProgress() > 0.251 || w.GetLocationName() != "Blizu" {
		t.Fatalf("water need = %v", w)
	}
	if len(got.GetVolunteerNeeds()) != 1 || got.GetVolunteerNeeds()[0].GetTitle() != "Na tački" {
		t.Fatalf("volunteer needs = %v", got.GetVolunteerNeeds())
	}
	_, err = f.anon.Public.GetLocation(bg, &kakopomociv1.GetLocationRequest{EmergencyId: f.active.GetId(), Id: uuid.NewString()})
	wantCode(t, err, connect.CodeNotFound)

	// ListVolunteerNeeds: all open needs, including the one without a location.
	all, err := f.anon.Public.ListVolunteerNeeds(bg, &kakopomociv1.ListVolunteerNeedsRequest{EmergencyId: f.active.GetId()})
	if err != nil {
		t.Fatal(err)
	}
	var titles []string
	for _, n := range all.GetNeeds() {
		titles = append(titles, n.GetTitle())
		if n.GetTitle() == "Bez lokacije" && (n.LocationId != nil || n.GetLocationName() != "") {
			t.Fatalf("need without a location has location data: %v", n)
		}
		if n.GetTitle() == "Na tački" && n.GetLocationName() != "Blizu" {
			t.Fatalf("location name = %q", n.GetLocationName())
		}
	}
	if strings.Join(titles, ",") != "Na tački,Na drugoj tački,Bez lokacije" {
		t.Fatalf("titles = %v", titles)
	}
	one, err := f.anon.Public.ListVolunteerNeeds(bg, &kakopomociv1.ListVolunteerNeedsRequest{EmergencyId: f.active.GetId(), LocationId: ptr(f.mid.GetId())})
	if err != nil || len(one.GetNeeds()) != 1 || one.GetNeeds()[0].GetTitle() != "Na drugoj tački" {
		t.Fatalf("by location: %v, %v", err, one)
	}
	_, err = f.anon.Public.ListVolunteerNeeds(bg, &kakopomociv1.ListVolunteerNeedsRequest{EmergencyId: "bad"})
	wantCode(t, err, connect.CodeInvalidArgument)
}

func TestPublicSearchNeeds(t *testing.T) {
	t.Parallel()
	f := newPublicFixture(t)
	// Water at three sites with different priorities; closed site is excluded.
	f.createRequest(t, f.active, f.far, f.water, ptr("5"), prioUrgent)
	f.createRequest(t, f.active, f.near, f.water, ptr("5"), prioNormal)
	f.createRequest(t, f.active, f.mid, f.water, ptr("5"), prioNormal)
	f.createRequest(t, f.active, f.closed, f.water, ptr("5"), prioUrgent)
	f.createRequest(t, f.active, f.near, f.dzemper, nil, prioHigh)

	// Cyrillic finds Latin data.
	for _, q := range []string{"вода", "voda", "VODA", "flasirana", "џемпер"} {
		resp, err := f.anon.Public.SearchNeeds(bg, &kakopomociv1.SearchNeedsRequest{EmergencyId: f.active.GetId(), Query: q})
		if err != nil || len(resp.GetMatches()) == 0 {
			t.Fatalf("search %q: %v, %v", q, err, resp)
		}
	}

	// Priority first, then item name.
	resp, err := f.anon.Public.SearchNeeds(bg, &kakopomociv1.SearchNeedsRequest{EmergencyId: f.active.GetId(), Query: "вода"})
	if err != nil || len(resp.GetMatches()) != 3 {
		t.Fatalf("water: %v, %v", err, resp)
	}
	if resp.GetMatches()[0].GetNeed().GetPriority() != prioUrgent || resp.GetMatches()[0].GetSite().GetLocation().GetName() != "Daleko" {
		t.Fatalf("first match = %v", resp.GetMatches()[0])
	}
	for _, m := range resp.GetMatches() {
		if m.GetSite().GetStatus() == siteClosed || m.GetSite().GetLocation().GetName() == "Zatvoreno" {
			t.Fatalf("closed site in results: %v", m)
		}
		if m.GetSite().DistanceM != nil {
			t.Fatal("distance without near")
		}
	}

	// With near: priority first, then distance.
	near, err := f.anon.Public.SearchNeeds(bg, &kakopomociv1.SearchNeedsRequest{
		EmergencyId: f.active.GetId(), Query: "voda", Near: &kakopomociv1.LatLng{Lat: 44.80, Lng: 20.46},
	})
	if err != nil || len(near.GetMatches()) != 3 {
		t.Fatalf("near: %v, %v", err, near)
	}
	var order []string
	for _, m := range near.GetMatches() {
		order = append(order, m.GetSite().GetLocation().GetName())
		if m.GetSite().DistanceM == nil {
			t.Fatal("distance missing with near")
		}
	}
	if strings.Join(order, ",") != "Daleko,Blizu,Srednje" { // urgent first, then the two normal ones by distance
		t.Fatalf("near order = %v", order)
	}

	// Wildcards are literal: "%" and "_" match nothing; limit works.
	for _, q := range []string{"%", "_", "%%%", `\`} {
		r, err := f.anon.Public.SearchNeeds(bg, &kakopomociv1.SearchNeedsRequest{EmergencyId: f.active.GetId(), Query: q})
		if err != nil || len(r.GetMatches()) != 0 {
			t.Fatalf("search %q: %v, %v", q, err, r)
		}
	}
	lim, err := f.anon.Public.SearchNeeds(bg, &kakopomociv1.SearchNeedsRequest{EmergencyId: f.active.GetId(), Query: "voda", Limit: ptr(int32(1))})
	if err != nil || len(lim.GetMatches()) != 1 {
		t.Fatalf("limit: %v, %v", err, lim)
	}
	_, err = f.anon.Public.SearchNeeds(bg, &kakopomociv1.SearchNeedsRequest{EmergencyId: f.active.GetId(), Query: ""})
	wantCode(t, err, connect.CodeInvalidArgument)
	_, err = f.anon.Public.SearchNeeds(bg, &kakopomociv1.SearchNeedsRequest{EmergencyId: f.active.GetId(), Query: "   "})
	wantCode(t, err, connect.CodeInvalidArgument)
}
