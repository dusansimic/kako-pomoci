package service

import (
	"context"
	"strconv"
	"time"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/audit"
	"github.com/dusansimic/kako-pomoci/backend/internal/auth"
	"github.com/dusansimic/kako-pomoci/backend/internal/db"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/rpcerr"
	"github.com/dusansimic/kako-pomoci/backend/internal/textutil"
)

// maxEmergencyList caps the panel emergency list (it has no paging).
const maxEmergencyList = 500

// EmergencyService implements kakopomoci.v1.EmergencyService.
type EmergencyService struct {
	Deps
}

// NewEmergencyService returns the emergency service.
func NewEmergencyService(d Deps) *EmergencyService { return &EmergencyService{Deps: d} }

// actor is the id of the signed-in user, or nil.
func actor(ctx context.Context) *uuid.UUID {
	p := auth.PrincipalFromContext(ctx)
	if p == nil {
		return nil
	}
	id := p.UserID
	return &id
}

func emergencyToProto(e sqlc.Emergency) *kakopomociv1.Emergency {
	return &kakopomociv1.Emergency{
		Id:          e.ID.String(),
		Slug:        e.Slug,
		Title:       e.Title,
		Summary:     e.Summary,
		Description: e.Description,
		Kind:        e.Kind,
		Status:      emergencyStatusToProto(e.Status),
		Center:      latLng(e.CenterLat, e.CenterLng),
		DefaultZoom: e.DefaultZoom,
		StartedAt:   ts(e.StartedAt),
		EndedAt:     tsPtr(e.EndedAt),
		CreatedBy:   uuidString(e.CreatedBy),
		CreatedAt:   ts(e.CreatedAt),
		UpdatedAt:   ts(e.UpdatedAt),
	}
}

func locationToProto(l sqlc.Location) *kakopomociv1.Location {
	return &kakopomociv1.Location{
		Id:           l.ID.String(),
		Name:         l.Name,
		Kind:         locationKindToProto(l.Kind),
		Address:      l.Address,
		City:         l.City,
		Position:     latLng(l.Lat, l.Lng),
		Phone:        l.Phone,
		Email:        l.Email,
		Website:      l.Website,
		OpeningHours: l.OpeningHours,
		Description:  l.Description,
		IsPermanent:  l.IsPermanent,
		ArchivedAt:   tsPtr(l.ArchivedAt),
		CreatedAt:    ts(l.CreatedAt),
		UpdatedAt:    ts(l.UpdatedAt),
	}
}

func siteToProto(emergencyID uuid.UUID, r sqlc.ListEmergencySitesRow) *kakopomociv1.Site {
	return &kakopomociv1.Site{
		EmergencyId: emergencyID.String(),
		Location: locationToProto(sqlc.Location{
			ID: r.ID, Name: r.Name, Kind: r.Kind, Address: r.Address, City: r.City,
			Lat: r.Lat, Lng: r.Lng, Phone: r.Phone, Email: r.Email, Website: r.Website,
			OpeningHours: r.OpeningHours, Description: r.Description, IsPermanent: r.IsPermanent,
			ArchivedAt: r.ArchivedAt, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt,
		}),
		Status:           siteStatusToProto(r.SiteStatus),
		PublicNote:       r.PublicNote,
		InternalNote:     r.InternalNote,
		Capacity:         r.Capacity,
		Occupancy:        r.Occupancy,
		UpdatedAt:        ts(r.SiteUpdatedAt),
		UpdatedBy:        uuidString(r.SiteUpdatedBy),
		OpenRequestCount: int32(r.OpenRequests), //nolint:gosec // a row count fits int32
	}
}

// requireEmergency returns NotFound when the emergency does not exist.
func requireEmergency(ctx context.Context, q *sqlc.Queries, id uuid.UUID) (sqlc.Emergency, error) {
	e, err := q.GetEmergency(ctx, id)
	if err != nil {
		return sqlc.Emergency{}, err
	}
	return e, nil
}

// uniqueSlug returns base, or base-2, base-3, ... for the first free slug.
func uniqueSlug(ctx context.Context, q *sqlc.Queries, base string) (string, error) {
	if base == "" {
		base = "emergency"
	}
	slug := base
	for n := 2; ; n++ {
		exists, err := q.EmergencySlugExists(ctx, slug)
		if err != nil {
			return "", err
		}
		if !exists {
			return slug, nil
		}
		if n > 1000 {
			return "", connect.NewError(connect.CodeResourceExhausted, "no free slug")
		}
		slug = base + "-" + strconv.Itoa(n)
	}
}

// List returns emergencies, newest first.
func (s *EmergencyService) List(ctx context.Context, req *kakopomociv1.EmergencyServiceListRequest) (*kakopomociv1.EmergencyServiceListResponse, error) {
	statuses, err := emergencyStatusesFromProto(req.GetStatuses())
	if err != nil {
		return nil, err
	}
	rows, err := sqlc.New(s.Pool).ListEmergencies(ctx, sqlc.ListEmergenciesParams{Statuses: statuses, Lim: maxEmergencyList})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	out := make([]*kakopomociv1.Emergency, len(rows))
	for i, r := range rows {
		out[i] = emergencyToProto(r)
	}
	return &kakopomociv1.EmergencyServiceListResponse{Emergencies: out}, nil
}

// Get returns an emergency with all its sites (two queries, no N+1).
func (s *EmergencyService) Get(ctx context.Context, req *kakopomociv1.EmergencyServiceGetRequest) (*kakopomociv1.EmergencyServiceGetResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	q := sqlc.New(s.Pool)
	e, err := q.GetEmergency(ctx, id)
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	rows, err := q.ListEmergencySites(ctx, sqlc.ListEmergencySitesParams{EmergencyID: id, Kinds: []sqlc.LocationKind{}})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	sites := make([]*kakopomociv1.Site, len(rows))
	for i, r := range rows {
		sites[i] = siteToProto(id, r)
	}
	return &kakopomociv1.EmergencyServiceGetResponse{Emergency: emergencyToProto(e), Sites: sites}, nil
}

// Create adds an emergency (default status DRAFT). The slug of the request is
// the base: when it is taken, the service adds -2, -3, ... so it stays unique.
func (s *EmergencyService) Create(ctx context.Context, req *kakopomociv1.EmergencyServiceCreateRequest) (*kakopomociv1.EmergencyServiceCreateResponse, error) {
	in := req.GetEmergency()
	status := sqlc.EmergencyStatusDraft
	if req.GetStatus() != kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_UNSPECIFIED {
		var err error
		if status, err = emergencyStatusFromProto(req.GetStatus()); err != nil {
			return nil, err
		}
	}

	var e sqlc.Emergency
	err := db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		base := in.GetSlug()
		if base == "" {
			base = textutil.Slugify(in.GetTitle())
		}
		slug, err := uniqueSlug(ctx, q, base)
		if err != nil {
			return err
		}
		e, err = q.CreateEmergency(ctx, sqlc.CreateEmergencyParams{
			Slug:        slug,
			Title:       in.GetTitle(),
			Summary:     in.GetSummary(),
			Description: in.GetDescription(),
			Kind:        in.GetKind(),
			Status:      status,
			CenterLat:   in.GetCenter().GetLat(),
			CenterLng:   in.GetCenter().GetLng(),
			DefaultZoom: in.GetDefaultZoom(),
			StartedAt:   timePtr(in.GetStartedAt()),
			EndedAt:     timePtr(in.GetEndedAt()),
			CreatedBy:   actor(ctx),
		})
		if err != nil {
			return err
		}
		return audit.Write(ctx, q, "emergency.create", "emergency", e.ID, map[string]any{
			"slug": e.Slug, "title": e.Title, "kind": e.Kind, "status": string(e.Status),
		})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.EmergencyServiceCreateResponse{Emergency: emergencyToProto(e)}, nil
}

// Update replaces the editable fields. A slug that another emergency uses
// gives AlreadyExists.
func (s *EmergencyService) Update(ctx context.Context, req *kakopomociv1.EmergencyServiceUpdateRequest) (*kakopomociv1.EmergencyServiceUpdateResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	in := req.GetEmergency()

	var e sqlc.Emergency
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		var err error
		e, err = q.UpdateEmergency(ctx, sqlc.UpdateEmergencyParams{
			ID:          id,
			Slug:        in.GetSlug(),
			Title:       in.GetTitle(),
			Summary:     in.GetSummary(),
			Description: in.GetDescription(),
			Kind:        in.GetKind(),
			CenterLat:   in.GetCenter().GetLat(),
			CenterLng:   in.GetCenter().GetLng(),
			DefaultZoom: in.GetDefaultZoom(),
			StartedAt:   timePtr(in.GetStartedAt()),
			EndedAt:     timePtr(in.GetEndedAt()),
		})
		if err != nil {
			return err
		}
		return audit.Write(ctx, q, "emergency.update", "emergency", e.ID, map[string]any{
			"slug": e.Slug, "title": e.Title, "summary": e.Summary, "kind": e.Kind,
			"center_lat": e.CenterLat, "center_lng": e.CenterLng, "default_zoom": e.DefaultZoom,
		})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.EmergencyServiceUpdateResponse{Emergency: emergencyToProto(e)}, nil
}

// SetStatus changes the lifecycle status.
func (s *EmergencyService) SetStatus(ctx context.Context, req *kakopomociv1.EmergencyServiceSetStatusRequest) (*kakopomociv1.EmergencyServiceSetStatusResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	status, err := emergencyStatusFromProto(req.GetStatus())
	if err != nil {
		return nil, err
	}

	var e sqlc.Emergency
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		before, err := q.GetEmergency(ctx, id)
		if err != nil {
			return err
		}
		e, err = q.SetEmergencyStatus(ctx, sqlc.SetEmergencyStatusParams{ID: id, Status: status})
		if err != nil {
			return err
		}
		return audit.Write(ctx, q, "emergency.set_status", "emergency", id, map[string]any{
			"from": string(before.Status), "to": string(status),
		})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.EmergencyServiceSetStatusResponse{Emergency: emergencyToProto(e)}, nil
}

// GetStats returns the dashboard numbers. Series and lists have one entry for
// each priority, site status and day (zero when empty).
func (s *EmergencyService) GetStats(ctx context.Context, req *kakopomociv1.GetStatsRequest) (*kakopomociv1.GetStatsResponse, error) {
	id, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	days := int32(14)
	if req.Days != nil {
		days = req.GetDays()
	}

	q := sqlc.New(s.Pool)
	if _, err := q.GetEmergency(ctx, id); err != nil {
		return nil, rpcerr.Map(err)
	}
	counters, err := q.GetEmergencyCounters(ctx, id)
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	prios, err := q.CountOpenRequestsByPriority(ctx, id)
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	sites, err := q.CountSitesByStatus(ctx, id)
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	perDay, err := q.CountDonationsPerDay(ctx, sqlc.CountDonationsPerDayParams{EmergencyID: id, Days: days})
	if err != nil {
		return nil, rpcerr.Map(err)
	}

	prioCount := map[sqlc.Priority]int64{}
	for _, r := range prios {
		prioCount[r.Priority] = r.Total
	}
	siteCount := map[sqlc.SiteStatus]int64{}
	for _, r := range sites {
		siteCount[r.Status] = r.Total
	}

	resp := &kakopomociv1.GetStatsResponse{
		DonationsLast_24H:  int32(counters.Donations24h),      //nolint:gosec // count fits int32
		OpenVolunteerNeeds: int32(counters.OpenVolunteerNeeds), //nolint:gosec // count fits int32
	}
	for _, p := range []sqlc.Priority{sqlc.PriorityUrgent, sqlc.PriorityHigh, sqlc.PriorityNormal, sqlc.PriorityLow} {
		resp.OpenRequestsByPriority = append(resp.OpenRequestsByPriority, &kakopomociv1.PriorityCount{
			Priority: priorityToProto(p), Count: int32(prioCount[p]), //nolint:gosec // count fits int32
		})
	}
	for _, st := range []sqlc.SiteStatus{sqlc.SiteStatusOpen, sqlc.SiteStatusFull, sqlc.SiteStatusClosed} {
		resp.SitesByStatus = append(resp.SitesByStatus, &kakopomociv1.SiteStatusCount{
			Status: siteStatusToProto(st), Count: int32(siteCount[st]), //nolint:gosec // count fits int32
		})
	}
	for _, d := range perDay {
		resp.DonationsByDay = append(resp.DonationsByDay, &kakopomociv1.DailyCount{
			Date: d.Day.Format(time.DateOnly), Count: int32(d.Donations), //nolint:gosec // count fits int32
		})
	}
	return resp, nil
}

// siteOf reads one site with its request counts, inside the transaction.
func siteOf(ctx context.Context, q *sqlc.Queries, emergencyID, locationID uuid.UUID) (*kakopomociv1.Site, error) {
	rows, err := q.ListEmergencySites(ctx, sqlc.ListEmergencySitesParams{
		EmergencyID: emergencyID, LocationID: &locationID, Kinds: []sqlc.LocationKind{},
	})
	if err != nil {
		return nil, err
	}
	if len(rows) == 0 {
		return nil, connect.NewError(connect.CodeNotFound, "the location is not attached to the emergency")
	}
	return siteToProto(emergencyID, rows[0]), nil
}

// AttachLocation links a location to an emergency.
func (s *EmergencyService) AttachLocation(ctx context.Context, req *kakopomociv1.AttachLocationRequest) (*kakopomociv1.AttachLocationResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	locationID, err := parseUUID(req.GetLocationId(), "location_id")
	if err != nil {
		return nil, err
	}
	in := req.GetSite()
	status, err := siteStatusFromProto(in.GetStatus())
	if err != nil {
		return nil, err
	}

	var site *kakopomociv1.Site
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		if _, err := requireEmergency(ctx, q, emergencyID); err != nil {
			return err
		}
		loc, err := q.GetLocation(ctx, locationID)
		if err != nil {
			return err
		}
		if loc.ArchivedAt != nil {
			return connect.NewError(connect.CodeFailedPrecondition, "the location is archived")
		}
		if _, err := q.AttachLocation(ctx, sqlc.AttachLocationParams{
			EmergencyID:  emergencyID,
			LocationID:   locationID,
			Status:       status,
			PublicNote:   in.GetPublicNote(),
			InternalNote: in.GetInternalNote(),
			Capacity:     in.Capacity,
			Occupancy:    in.Occupancy,
			UpdatedBy:    actor(ctx),
		}); err != nil {
			return err
		}
		if err := audit.Write(ctx, q, "emergency.attach_location", "emergency", emergencyID, map[string]any{
			"location_id": locationID.String(), "status": string(status),
		}); err != nil {
			return err
		}
		site, err = siteOf(ctx, q, emergencyID, locationID)
		return err
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.AttachLocationResponse{Site: site}, nil
}

// UpdateSite changes the per-emergency fields of a site.
func (s *EmergencyService) UpdateSite(ctx context.Context, req *kakopomociv1.UpdateSiteRequest) (*kakopomociv1.UpdateSiteResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	locationID, err := parseUUID(req.GetLocationId(), "location_id")
	if err != nil {
		return nil, err
	}
	in := req.GetSite()
	status, err := siteStatusFromProto(in.GetStatus())
	if err != nil {
		return nil, err
	}

	var site *kakopomociv1.Site
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		before, err := q.GetSite(ctx, sqlc.GetSiteParams{EmergencyID: emergencyID, LocationID: locationID})
		if err != nil {
			return err
		}
		if _, err := q.UpdateSite(ctx, sqlc.UpdateSiteParams{
			EmergencyID:  emergencyID,
			LocationID:   locationID,
			Status:       status,
			PublicNote:   in.GetPublicNote(),
			InternalNote: in.GetInternalNote(),
			Capacity:     in.Capacity,
			Occupancy:    in.Occupancy,
			UpdatedBy:    actor(ctx),
		}); err != nil {
			return err
		}
		if err := audit.Write(ctx, q, "emergency.update_site", "emergency", emergencyID, map[string]any{
			"location_id": locationID.String(), "status_from": string(before.Status), "status_to": string(status),
			"capacity": in.Capacity, "occupancy": in.Occupancy,
		}); err != nil {
			return err
		}
		site, err = siteOf(ctx, q, emergencyID, locationID)
		return err
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.UpdateSiteResponse{Site: site}, nil
}

// DetachLocation removes the link between a location and an emergency.
func (s *EmergencyService) DetachLocation(ctx context.Context, req *kakopomociv1.DetachLocationRequest) (*kakopomociv1.DetachLocationResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	locationID, err := parseUUID(req.GetLocationId(), "location_id")
	if err != nil {
		return nil, err
	}
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		n, err := q.DetachLocation(ctx, sqlc.DetachLocationParams{EmergencyID: emergencyID, LocationID: locationID})
		if err != nil {
			return err
		}
		if n == 0 {
			return connect.NewError(connect.CodeNotFound, "the location is not attached to the emergency")
		}
		return audit.Write(ctx, q, "emergency.detach_location", "emergency", emergencyID, map[string]any{
			"location_id": locationID.String(),
		})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.DetachLocationResponse{}, nil
}
