//go:build integration

package service_test

import (
	"testing"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
)

func TestEmergencyLifecycle(t *testing.T) {
	t.Parallel()
	e := newEnv(t)

	first := e.createEmergency(t, "Poplave 2026", statusUnspecified)
	if first.GetStatus() != statusDraft {
		t.Fatalf("default status = %v, want DRAFT", first.GetStatus())
	}
	if first.GetSlug() != "test-emergency" {
		t.Fatalf("slug = %q", first.GetSlug())
	}
	// The same base slug again: the service adds a suffix.
	second := e.createEmergency(t, "Poplave 2026", statusActive)
	if second.GetSlug() != "test-emergency-2" {
		t.Fatalf("second slug = %q, want test-emergency-2", second.GetSlug())
	}
	third := e.createEmergency(t, "Poplave 2026", statusActive)
	if third.GetSlug() != "test-emergency-3" {
		t.Fatalf("third slug = %q, want test-emergency-3", third.GetSlug())
	}

	// Get
	got, err := e.coord.Emergency.Get(bg, &kakopomociv1.EmergencyServiceGetRequest{Id: first.GetId()})
	if err != nil {
		t.Fatal(err)
	}
	if got.GetEmergency().GetTitle() != "Poplave 2026" || len(got.GetSites()) != 0 {
		t.Fatalf("get = %v", got)
	}

	// Update; a slug of another emergency gives AlreadyExists.
	upd := &kakopomociv1.EmergencyInput{
		Slug: "poplave-2026", Title: "Poplave 2026 (izmena)", Summary: "s", Kind: "storm",
		Center: &kakopomociv1.LatLng{Lat: 45, Lng: 19}, DefaultZoom: 8,
	}
	ur, err := e.coord.Emergency.Update(bg, &kakopomociv1.EmergencyServiceUpdateRequest{Id: first.GetId(), Emergency: upd})
	if err != nil {
		t.Fatal(err)
	}
	if ur.GetEmergency().GetSlug() != "poplave-2026" || ur.GetEmergency().GetKind() != "storm" || ur.GetEmergency().GetDefaultZoom() != 8 {
		t.Fatalf("update = %v", ur.GetEmergency())
	}
	upd.Slug = second.GetSlug()
	_, err = e.coord.Emergency.Update(bg, &kakopomociv1.EmergencyServiceUpdateRequest{Id: first.GetId(), Emergency: upd})
	wantCode(t, err, connect.CodeAlreadyExists)

	// SetStatus: ended_at follows the status.
	sr, err := e.coord.Emergency.SetStatus(bg, &kakopomociv1.EmergencyServiceSetStatusRequest{Id: first.GetId(), Status: statusResolved})
	if err != nil {
		t.Fatal(err)
	}
	if sr.GetEmergency().GetStatus() != statusResolved || sr.GetEmergency().GetEndedAt() == nil {
		t.Fatalf("resolved = %v", sr.GetEmergency())
	}
	sr, err = e.coord.Emergency.SetStatus(bg, &kakopomociv1.EmergencyServiceSetStatusRequest{Id: first.GetId(), Status: statusActive})
	if err != nil {
		t.Fatal(err)
	}
	if sr.GetEmergency().GetEndedAt() != nil {
		t.Fatal("ended_at must be cleared when the emergency is active again")
	}

	// List with and without a filter.
	all, err := e.coord.Emergency.List(bg, &kakopomociv1.EmergencyServiceListRequest{})
	if err != nil || len(all.GetEmergencies()) != 3 {
		t.Fatalf("list all: %v, %d", err, len(all.GetEmergencies()))
	}
	if _, err := e.coord.Emergency.SetStatus(bg, &kakopomociv1.EmergencyServiceSetStatusRequest{Id: third.GetId(), Status: statusArchived}); err != nil {
		t.Fatal(err)
	}
	archived, err := e.coord.Emergency.List(bg, &kakopomociv1.EmergencyServiceListRequest{Statuses: []kakopomociv1.EmergencyStatus{statusArchived}})
	if err != nil || len(archived.GetEmergencies()) != 1 || archived.GetEmergencies()[0].GetId() != third.GetId() {
		t.Fatalf("list archived: %v, %v", err, archived)
	}

	// NotFound and validation.
	_, err = e.coord.Emergency.Get(bg, &kakopomociv1.EmergencyServiceGetRequest{Id: uuid.NewString()})
	wantCode(t, err, connect.CodeNotFound)
	_, err = e.coord.Emergency.SetStatus(bg, &kakopomociv1.EmergencyServiceSetStatusRequest{Id: uuid.NewString(), Status: statusActive})
	wantCode(t, err, connect.CodeNotFound)
	_, err = e.coord.Emergency.Get(bg, &kakopomociv1.EmergencyServiceGetRequest{Id: "not-a-uuid"})
	wantCode(t, err, connect.CodeInvalidArgument)
	_, err = e.coord.Emergency.Create(bg, &kakopomociv1.EmergencyServiceCreateRequest{Emergency: &kakopomociv1.EmergencyInput{
		Slug: "Bad Slug", Title: "x", Kind: "flood", Center: &kakopomociv1.LatLng{Lat: 91, Lng: 0}, DefaultZoom: 10,
	}})
	wantCode(t, err, connect.CodeInvalidArgument)

	// Audit rows: 3 creates, 2 updates tried (1 succeeded), 4 status changes.
	if n := e.auditCount(t, "emergency.create"); n != 3 {
		t.Fatalf("emergency.create audit rows = %d", n)
	}
	if n := e.auditCount(t, "emergency.update"); n != 1 {
		t.Fatalf("emergency.update audit rows = %d (the failed update must leave none)", n)
	}
	if n := e.auditCount(t, "emergency.set_status"); n != 3 {
		t.Fatalf("emergency.set_status audit rows = %d", n)
	}
}

const statusUnspecified = kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_UNSPECIFIED

func TestSitesAndStats(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	em := e.createEmergency(t, "Test", statusActive)
	loc1 := e.createLocation(t, "Sabirni centar", kindDonationPoint, 44.80, 20.46, false)
	loc2 := e.createLocation(t, "Sklonište", kindShelter, 44.81, 20.47, false)
	item := e.createItem(t, "Test voda", "l")

	s1 := e.attach(t, em, loc1, siteOpen, "javna", "interna")
	if s1.GetInternalNote() != "interna" || s1.GetPublicNote() != "javna" || s1.GetLocation().GetName() != "Sabirni centar" {
		t.Fatalf("attach = %v", s1)
	}
	e.attach(t, em, loc2, siteOpen, "", "")

	// Attach twice: AlreadyExists. Unknown emergency/location: NotFound.
	_, err := e.coord.Emergency.AttachLocation(bg, &kakopomociv1.AttachLocationRequest{
		EmergencyId: em.GetId(), LocationId: loc1.GetId(), Site: &kakopomociv1.SiteInput{Status: siteOpen},
	})
	wantCode(t, err, connect.CodeAlreadyExists)
	_, err = e.coord.Emergency.AttachLocation(bg, &kakopomociv1.AttachLocationRequest{
		EmergencyId: uuid.NewString(), LocationId: loc1.GetId(), Site: &kakopomociv1.SiteInput{Status: siteOpen},
	})
	wantCode(t, err, connect.CodeNotFound)
	_, err = e.coord.Emergency.AttachLocation(bg, &kakopomociv1.AttachLocationRequest{
		EmergencyId: em.GetId(), LocationId: uuid.NewString(), Site: &kakopomociv1.SiteInput{Status: siteOpen},
	})
	wantCode(t, err, connect.CodeNotFound)

	// An archived location cannot be attached.
	loc3 := e.createLocation(t, "Stara tačka", kindDonationPoint, 44.7, 20.4, false)
	if _, err := e.coord.Location.Archive(bg, &kakopomociv1.ArchiveRequest{Id: loc3.GetId()}); err != nil {
		t.Fatal(err)
	}
	_, err = e.coord.Emergency.AttachLocation(bg, &kakopomociv1.AttachLocationRequest{
		EmergencyId: em.GetId(), LocationId: loc3.GetId(), Site: &kakopomociv1.SiteInput{Status: siteOpen},
	})
	wantCode(t, err, connect.CodeFailedPrecondition)

	// UpdateSite
	us, err := e.coord.Emergency.UpdateSite(bg, &kakopomociv1.UpdateSiteRequest{
		EmergencyId: em.GetId(), LocationId: loc2.GetId(),
		Site: &kakopomociv1.SiteInput{Status: kakopomociv1.SiteStatus_SITE_STATUS_FULL, PublicNote: "popunjeno", Capacity: ptr(int32(50)), Occupancy: ptr(int32(50))},
	})
	if err != nil {
		t.Fatal(err)
	}
	if us.GetSite().GetStatus() != kakopomociv1.SiteStatus_SITE_STATUS_FULL || us.GetSite().GetCapacity() != 50 || us.GetSite().GetUpdatedBy() == "" {
		t.Fatalf("update site = %v", us.GetSite())
	}
	_, err = e.coord.Emergency.UpdateSite(bg, &kakopomociv1.UpdateSiteRequest{
		EmergencyId: em.GetId(), LocationId: uuid.NewString(), Site: &kakopomociv1.SiteInput{Status: siteOpen},
	})
	wantCode(t, err, connect.CodeNotFound)

	// Requests and a donation feed the stats and the open request count.
	e.createRequest(t, em, loc1, item, ptr("10"), kakopomociv1.Priority_PRIORITY_URGENT)
	e.move(t, em, loc1, item, kakopomociv1.MovementKind_MOVEMENT_KIND_DONATION_IN, "3")
	if _, err := e.coord.Volunteer.CreateNeed(bg, &kakopomociv1.CreateNeedRequest{EmergencyId: em.GetId(), Need: &kakopomociv1.VolunteerNeedInput{
		Title: "Pomoć", StartsAt: now(), Contact: "060",
	}}); err != nil {
		t.Fatal(err)
	}

	got, err := e.coord.Emergency.Get(bg, &kakopomociv1.EmergencyServiceGetRequest{Id: em.GetId()})
	if err != nil || len(got.GetSites()) != 2 {
		t.Fatalf("get: %v, %d sites", err, len(got.GetSites()))
	}
	for _, s := range got.GetSites() {
		if s.GetLocation().GetId() == loc1.GetId() && s.GetOpenRequestCount() != 1 {
			t.Fatalf("open request count = %d", s.GetOpenRequestCount())
		}
	}

	st, err := e.coord.Emergency.GetStats(bg, &kakopomociv1.GetStatsRequest{EmergencyId: em.GetId(), Days: ptr(int32(7))})
	if err != nil {
		t.Fatal(err)
	}
	if st.GetDonationsLast_24H() != 1 || st.GetOpenVolunteerNeeds() != 1 {
		t.Fatalf("stats = %v", st)
	}
	if len(st.GetOpenRequestsByPriority()) != 4 || st.GetOpenRequestsByPriority()[0].GetCount() != 1 {
		t.Fatalf("priorities = %v", st.GetOpenRequestsByPriority())
	}
	if len(st.GetSitesByStatus()) != 3 || len(st.GetDonationsByDay()) != 7 || st.GetDonationsByDay()[6].GetCount() != 1 {
		t.Fatalf("sites/days = %v / %v", st.GetSitesByStatus(), st.GetDonationsByDay())
	}
	_, err = e.coord.Emergency.GetStats(bg, &kakopomociv1.GetStatsRequest{EmergencyId: uuid.NewString()})
	wantCode(t, err, connect.CodeNotFound)

	// Detach
	if _, err := e.coord.Emergency.DetachLocation(bg, &kakopomociv1.DetachLocationRequest{EmergencyId: em.GetId(), LocationId: loc2.GetId()}); err != nil {
		t.Fatal(err)
	}
	_, err = e.coord.Emergency.DetachLocation(bg, &kakopomociv1.DetachLocationRequest{EmergencyId: em.GetId(), LocationId: loc2.GetId()})
	wantCode(t, err, connect.CodeNotFound)

	for action, want := range map[string]int{
		"emergency.attach_location": 2, "emergency.update_site": 1, "emergency.detach_location": 1,
	} {
		if n := e.auditCount(t, action); n != want {
			t.Fatalf("audit %s = %d, want %d", action, n, want)
		}
	}
}
