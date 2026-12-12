//go:build integration

package service_test

import (
	"testing"
	"time"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"
	"google.golang.org/protobuf/types/known/timestamppb"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
)

func TestVolunteerNeeds(t *testing.T) {
	t.Parallel()
	e := newEnv(t)
	em := e.createEmergency(t, "Test", statusActive)
	loc := e.createLocation(t, "Točka", kindDonationPoint, 44.8, 20.4, false)
	loose := e.createLocation(t, "Nepovezana", kindDonationPoint, 44.9, 20.4, false)
	e.attach(t, em, loc, siteOpen, "", "")

	start := timestamppb.New(time.Now().Add(time.Hour))
	end := timestamppb.New(time.Now().Add(5 * time.Hour))

	withLoc, err := e.coord.Volunteer.CreateNeed(bg, &kakopomociv1.CreateNeedRequest{EmergencyId: em.GetId(), Need: &kakopomociv1.VolunteerNeedInput{
		LocationId: ptr(loc.GetId()), Title: "Slaganje paketa", Description: "d", PeopleNeeded: ptr(int32(5)),
		Skills: []string{"vozačka", "prva pomoć"}, StartsAt: start, EndsAt: end, Contact: "060 123",
	}})
	if err != nil {
		t.Fatal(err)
	}
	n := withLoc.GetNeed()
	if n.GetLocationId() != loc.GetId() || n.GetLocationName() != "Točka" || n.GetPeopleNeeded() != 5 || len(n.GetSkills()) != 2 ||
		n.GetStatus() != kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_OPEN || n.GetCreatedBy() == "" {
		t.Fatalf("need = %v", n)
	}
	noLoc, err := e.coord.Volunteer.CreateNeed(bg, &kakopomociv1.CreateNeedRequest{EmergencyId: em.GetId(), Need: &kakopomociv1.VolunteerNeedInput{
		Title: "Dežurstvo na telefonu", StartsAt: start, Contact: "ime",
	}})
	if err != nil || noLoc.GetNeed().LocationId != nil || noLoc.GetNeed().PeopleNeeded != nil {
		t.Fatalf("need without location: %v, %v", err, noLoc)
	}

	list, err := e.coord.Volunteer.ListNeeds(bg, &kakopomociv1.ListNeedsRequest{EmergencyId: em.GetId()})
	if err != nil || len(list.GetNeeds()) != 2 {
		t.Fatalf("list: %v, %v", err, list)
	}
	byLoc, err := e.coord.Volunteer.ListNeeds(bg, &kakopomociv1.ListNeedsRequest{EmergencyId: em.GetId(), LocationId: ptr(loc.GetId())})
	if err != nil || len(byLoc.GetNeeds()) != 1 {
		t.Fatalf("list by location: %v, %v", err, byLoc)
	}

	upd, err := e.coord.Volunteer.UpdateNeed(bg, &kakopomociv1.UpdateNeedRequest{Id: n.GetId(), Need: &kakopomociv1.VolunteerNeedInput{
		Title: "Novi naslov", StartsAt: start, Contact: "x",
	}})
	if err != nil || upd.GetNeed().GetTitle() != "Novi naslov" || upd.GetNeed().LocationId != nil || upd.GetNeed().GetLocationName() != "" {
		t.Fatalf("update: %v, %v", err, upd)
	}
	st, err := e.coord.Volunteer.SetNeedStatus(bg, &kakopomociv1.SetNeedStatusRequest{Id: n.GetId(), Status: kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_FILLED})
	if err != nil || st.GetNeed().GetStatus() != kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_FILLED {
		t.Fatalf("status: %v, %v", err, st)
	}
	open, err := e.coord.Volunteer.ListNeeds(bg, &kakopomociv1.ListNeedsRequest{
		EmergencyId: em.GetId(), Statuses: []kakopomociv1.VolunteerNeedStatus{kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_OPEN},
	})
	if err != nil || len(open.GetNeeds()) != 1 {
		t.Fatalf("open list: %v, %v", err, open)
	}

	// NotFound, validation, location not attached.
	_, err = e.coord.Volunteer.UpdateNeed(bg, &kakopomociv1.UpdateNeedRequest{Id: uuid.NewString(), Need: &kakopomociv1.VolunteerNeedInput{Title: "x", StartsAt: start, Contact: "x"}})
	wantCode(t, err, connect.CodeNotFound)
	_, err = e.coord.Volunteer.SetNeedStatus(bg, &kakopomociv1.SetNeedStatusRequest{Id: uuid.NewString(), Status: kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_OPEN})
	wantCode(t, err, connect.CodeNotFound)
	_, err = e.coord.Volunteer.CreateNeed(bg, &kakopomociv1.CreateNeedRequest{EmergencyId: uuid.NewString(), Need: &kakopomociv1.VolunteerNeedInput{Title: "x", StartsAt: start, Contact: "x"}})
	wantCode(t, err, connect.CodeNotFound)
	_, err = e.coord.Volunteer.CreateNeed(bg, &kakopomociv1.CreateNeedRequest{EmergencyId: em.GetId(), Need: &kakopomociv1.VolunteerNeedInput{
		LocationId: ptr(loose.GetId()), Title: "x", StartsAt: start, Contact: "x",
	}})
	wantCode(t, err, connect.CodeFailedPrecondition)
	_, err = e.coord.Volunteer.CreateNeed(bg, &kakopomociv1.CreateNeedRequest{EmergencyId: em.GetId(), Need: &kakopomociv1.VolunteerNeedInput{
		Title: "x", StartsAt: end, EndsAt: start, Contact: "x", // ends before it starts
	}})
	wantCode(t, err, connect.CodeInvalidArgument)
	_, err = e.coord.Volunteer.CreateNeed(bg, &kakopomociv1.CreateNeedRequest{EmergencyId: em.GetId(), Need: &kakopomociv1.VolunteerNeedInput{
		Title: "", StartsAt: start, Contact: "x",
	}})
	wantCode(t, err, connect.CodeInvalidArgument)

	for action, want := range map[string]int{"volunteer_need.create": 2, "volunteer_need.update": 1, "volunteer_need.set_status": 1} {
		if c := e.auditCount(t, action); c != want {
			t.Fatalf("audit %s = %d, want %d", action, c, want)
		}
	}
}
