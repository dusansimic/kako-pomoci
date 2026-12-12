package service

import (
	"context"
	"time"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"
	"github.com/shopspring/decimal"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/rpcerr"
	"github.com/dusansimic/kako-pomoci/backend/internal/textutil"
)

const (
	// defaultNearRadiusM is the search radius when "near" has no radius: the
	// whole country, so a user far from every site still gets the nearest ones.
	defaultNearRadiusM = 500_000
	// maxPublicSites caps one ListLocations answer.
	maxPublicSites = 500

	defaultSearchLimit = 50
)

// PublicService implements kakopomoci.v1.PublicService. It reads only
// published data (emergencies with status active or resolved) and never
// returns internal notes, creators or audit data: the queries select explicit
// public columns.
type PublicService struct {
	Deps
}

// NewPublicService returns the public service.
func NewPublicService(d Deps) *PublicService { return &PublicService{Deps: d} }

// publicLocation holds the public columns of a location.
type publicLocation struct {
	ID           uuid.UUID
	Name         string
	Kind         sqlc.LocationKind
	Address      string
	City         string
	Lat, Lng     float64
	Phone        string
	Email        string
	Website      string
	OpeningHours string
	Description  string
	IsPermanent  bool
}

func (l publicLocation) proto() *kakopomociv1.PublicLocation {
	return &kakopomociv1.PublicLocation{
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
	}
}

// publicSite holds the public columns of a site.
type publicSite struct {
	Location        publicLocation
	Status          sqlc.SiteStatus
	PublicNote      string
	Capacity        *int32
	Occupancy       *int32
	UpdatedAt       time.Time
	OpenRequests    int64
	HighestPriority sqlc.Priority
	DistanceM       *float64
}

func (s publicSite) proto(emergencyID uuid.UUID) *kakopomociv1.PublicSite {
	return &kakopomociv1.PublicSite{
		EmergencyId:      emergencyID.String(),
		Location:         s.Location.proto(),
		Status:           siteStatusToProto(s.Status),
		PublicNote:       s.PublicNote,
		Capacity:         s.Capacity,
		Occupancy:        s.Occupancy,
		UpdatedAt:        ts(s.UpdatedAt),
		OpenRequestCount: int32(s.OpenRequests), //nolint:gosec // a row count fits int32
		HighestPriority:  priorityToProto(s.HighestPriority),
		DistanceM:        s.DistanceM,
	}
}

func publicEmergencyProto(r sqlc.GetPublicEmergencyBySlugRow) *kakopomociv1.PublicEmergency {
	return &kakopomociv1.PublicEmergency{
		Id:          r.ID.String(),
		Slug:        r.Slug,
		Title:       r.Title,
		Summary:     r.Summary,
		Description: r.Description,
		Kind:        r.Kind,
		Status:      emergencyStatusToProto(r.Status),
		Center:      latLng(r.CenterLat, r.CenterLng),
		DefaultZoom: r.DefaultZoom,
		StartedAt:   ts(r.StartedAt),
		EndedAt:     tsPtr(r.EndedAt),
		UpdatedAt:   ts(r.UpdatedAt),
	}
}

func publicNeedProto(r sqlc.ListPublicVolunteerNeedsRow, emergencyID uuid.UUID) *kakopomociv1.PublicVolunteerNeed {
	out := &kakopomociv1.PublicVolunteerNeed{
		Id:           r.ID.String(),
		EmergencyId:  emergencyID.String(),
		LocationId:   optUUIDString(r.LocationID),
		Title:        r.Title,
		Description:  r.Description,
		PeopleNeeded: r.PeopleNeeded,
		Skills:       r.Skills,
		StartsAt:     ts(r.StartsAt),
		EndsAt:       tsPtr(r.EndsAt),
		Contact:      r.Contact,
		UpdatedAt:    ts(r.UpdatedAt),
	}
	if r.LocationName != nil {
		out.LocationName = *r.LocationName
	}
	return out
}

// priorityFromText reads the text of a priority; empty or unknown gives "".
func priorityFromText(s string) sqlc.Priority {
	switch p := sqlc.Priority(s); p {
	case sqlc.PriorityUrgent, sqlc.PriorityHigh, sqlc.PriorityNormal, sqlc.PriorityLow:
		return p
	default:
		return ""
	}
}

// ListEmergencies returns active emergencies, and resolved ones when asked.
func (s *PublicService) ListEmergencies(ctx context.Context, req *kakopomociv1.ListEmergenciesRequest) (*kakopomociv1.ListEmergenciesResponse, error) {
	rows, err := sqlc.New(s.Pool).ListPublicEmergencies(ctx, req.GetIncludeResolved())
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	out := make([]*kakopomociv1.PublicEmergency, len(rows))
	for i, r := range rows {
		out[i] = publicEmergencyProto(sqlc.GetPublicEmergencyBySlugRow{
			ID: r.ID, Slug: r.Slug, Title: r.Title, Summary: r.Summary, Kind: r.Kind, Status: r.Status,
			CenterLat: r.CenterLat, CenterLng: r.CenterLng, DefaultZoom: r.DefaultZoom,
			StartedAt: r.StartedAt, EndedAt: r.EndedAt, UpdatedAt: r.UpdatedAt,
		})
	}
	return &kakopomociv1.ListEmergenciesResponse{Emergencies: out}, nil
}

// GetEmergency returns one active or resolved emergency by slug. Drafts and
// archived emergencies give NotFound.
func (s *PublicService) GetEmergency(ctx context.Context, req *kakopomociv1.GetEmergencyRequest) (*kakopomociv1.GetEmergencyResponse, error) {
	r, err := sqlc.New(s.Pool).GetPublicEmergencyBySlug(ctx, req.GetSlug())
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.GetEmergencyResponse{Emergency: publicEmergencyProto(r)}, nil
}

// ListLocations returns the sites of an emergency, with permanent locations
// (hospitals) added. With "near" the sites come nearest first and have
// distance_m; without it they come A to Z.
func (s *PublicService) ListLocations(ctx context.Context, req *kakopomociv1.ListLocationsRequest) (*kakopomociv1.ListLocationsResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	kinds, err := locationKindsFromProto(req.GetKinds())
	if err != nil {
		return nil, err
	}
	q := sqlc.New(s.Pool)

	var sites []*kakopomociv1.PublicSite
	if req.Near != nil {
		radius := float64(defaultNearRadiusM)
		if req.RadiusM != nil {
			radius = req.GetRadiusM()
		}
		rows, err := q.ListNearbyLocations(ctx, sqlc.ListNearbyLocationsParams{
			EmergencyID: emergencyID, Kinds: kinds,
			Lat: req.GetNear().GetLat(), Lng: req.GetNear().GetLng(), RadiusM: radius, Lim: maxPublicSites,
		})
		if err != nil {
			return nil, rpcerr.Map(err)
		}
		sites = make([]*kakopomociv1.PublicSite, len(rows))
		for i, r := range rows {
			d := r.DistanceM
			sites[i] = publicSite{
				Location: publicLocation{
					ID: r.ID, Name: r.Name, Kind: r.Kind, Address: r.Address, City: r.City, Lat: r.Lat, Lng: r.Lng,
					Phone: r.Phone, OpeningHours: r.OpeningHours, IsPermanent: r.IsPermanent,
				},
				Status: r.SiteStatus, PublicNote: r.PublicNote, Capacity: r.Capacity, Occupancy: r.Occupancy,
				UpdatedAt: r.UpdatedAt, OpenRequests: r.OpenRequests, HighestPriority: priorityFromText(r.HighestPriority),
				DistanceM: &d,
			}.proto(emergencyID)
		}
	} else {
		rows, err := q.ListPublicLocations(ctx, sqlc.ListPublicLocationsParams{EmergencyID: emergencyID, Kinds: kinds})
		if err != nil {
			return nil, rpcerr.Map(err)
		}
		sites = make([]*kakopomociv1.PublicSite, len(rows))
		for i, r := range rows {
			sites[i] = publicSite{
				Location: publicLocation{
					ID: r.ID, Name: r.Name, Kind: r.Kind, Address: r.Address, City: r.City, Lat: r.Lat, Lng: r.Lng,
					Phone: r.Phone, OpeningHours: r.OpeningHours, IsPermanent: r.IsPermanent,
				},
				Status: r.SiteStatus, PublicNote: r.PublicNote, Capacity: r.Capacity, Occupancy: r.Occupancy,
				UpdatedAt: r.UpdatedAt, OpenRequests: r.OpenRequests, HighestPriority: priorityFromText(r.HighestPriority),
			}.proto(emergencyID)
		}
	}
	return &kakopomociv1.ListLocationsResponse{Sites: sites}, nil
}

// GetLocation returns one site with its open supply needs and volunteer
// needs. Permanent locations work without an attached site row.
func (s *PublicService) GetLocation(ctx context.Context, req *kakopomociv1.GetLocationRequest) (*kakopomociv1.GetLocationResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	q := sqlc.New(s.Pool)

	loc, err := q.GetPublicLocation(ctx, sqlc.GetPublicLocationParams{EmergencyID: emergencyID, ID: id})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	reqs, err := q.ListPublicLocationRequests(ctx, sqlc.ListPublicLocationRequestsParams{EmergencyID: emergencyID, LocationID: id})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	vols, err := q.ListPublicVolunteerNeeds(ctx, sqlc.ListPublicVolunteerNeedsParams{EmergencyID: emergencyID, LocationID: &id})
	if err != nil {
		return nil, rpcerr.Map(err)
	}

	site := publicSite{
		Location: publicLocation{
			ID: loc.ID, Name: loc.Name, Kind: loc.Kind, Address: loc.Address, City: loc.City, Lat: loc.Lat, Lng: loc.Lng,
			Phone: loc.Phone, Email: loc.Email, Website: loc.Website, OpeningHours: loc.OpeningHours,
			Description: loc.Description, IsPermanent: loc.IsPermanent,
		},
		Status: loc.SiteStatus, PublicNote: loc.PublicNote, Capacity: loc.Capacity, Occupancy: loc.Occupancy,
		UpdatedAt: loc.UpdatedAt, OpenRequests: int64(len(reqs)),
	}
	needs := make([]*kakopomociv1.PublicSupplyNeed, len(reqs))
	for i, r := range reqs {
		if i == 0 {
			site.HighestPriority = r.Priority // rows are ordered by priority
		}
		needs[i] = publicSupplyNeed(supplyNeedRow{
			RequestID: r.ID, LocationID: loc.ID, LocationName: loc.Name,
			ItemID: r.ItemID, ItemName: r.ItemName, Unit: r.ItemUnit, CategoryID: r.CategoryID,
			Needed: r.QuantityNeeded, Received: r.Received, Priority: r.Priority, Note: r.PublicNote, UpdatedAt: r.UpdatedAt,
		})
	}
	volunteers := make([]*kakopomociv1.PublicVolunteerNeed, len(vols))
	for i, v := range vols {
		volunteers[i] = publicNeedProto(v, emergencyID)
	}
	return &kakopomociv1.GetLocationResponse{
		Site: site.proto(emergencyID), Needs: needs, VolunteerNeeds: volunteers,
	}, nil
}

// ListVolunteerNeeds returns the open volunteer needs of an emergency, also
// those without a location. Needs that already ended are left out.
func (s *PublicService) ListVolunteerNeeds(ctx context.Context, req *kakopomociv1.ListVolunteerNeedsRequest) (*kakopomociv1.ListVolunteerNeedsResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	locationID, err := optUUID(req.LocationId, "location_id")
	if err != nil {
		return nil, err
	}
	rows, err := sqlc.New(s.Pool).ListPublicVolunteerNeeds(ctx, sqlc.ListPublicVolunteerNeedsParams{
		EmergencyID: emergencyID, LocationID: locationID,
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	out := make([]*kakopomociv1.PublicVolunteerNeed, len(rows))
	for i, r := range rows {
		out[i] = publicNeedProto(r, emergencyID)
	}
	return &kakopomociv1.ListVolunteerNeedsResponse{Needs: out}, nil
}

// supplyNeedRow holds the public columns of an open supply request.
type supplyNeedRow struct {
	RequestID, LocationID, ItemID, CategoryID uuid.UUID
	LocationName, ItemName, Unit, Note        string
	Needed                                    *decimal.Decimal
	Received                                  decimal.Decimal
	Priority                                  sqlc.Priority
	UpdatedAt                                 time.Time
}

func publicSupplyNeed(r supplyNeedRow) *kakopomociv1.PublicSupplyNeed {
	return &kakopomociv1.PublicSupplyNeed{
		RequestId:        r.RequestID.String(),
		LocationId:       r.LocationID.String(),
		LocationName:     r.LocationName,
		ItemId:           r.ItemID.String(),
		ItemName:         r.ItemName,
		Unit:             r.Unit,
		CategoryId:       r.CategoryID.String(),
		QuantityNeeded:   optDecString(r.Needed),
		QuantityReceived: decString(r.Received),
		Progress:         progress(r.Received, r.Needed),
		Priority:         priorityToProto(r.Priority),
		PublicNote:       r.Note,
		UpdatedAt:        ts(r.UpdatedAt),
	}
}

// SearchNeeds answers "where can I bring X". The text is normalised (Cyrillic
// to Latin) and matched without case and accents. Order: priority, then
// distance (with "near") or item name.
func (s *PublicService) SearchNeeds(ctx context.Context, req *kakopomociv1.SearchNeedsRequest) (*kakopomociv1.SearchNeedsResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	query, like := textutil.SearchTerms(req.GetQuery())
	if query == "" {
		return nil, connect.NewError(connect.CodeInvalidArgument, "query is empty")
	}
	limit := int32(defaultSearchLimit)
	if req.Limit != nil {
		limit = req.GetLimit()
	}
	q := sqlc.New(s.Pool)

	var matches []*kakopomociv1.NeedMatch
	if req.Near != nil {
		rows, err := q.SearchNeedsNear(ctx, sqlc.SearchNeedsNearParams{
			EmergencyID: emergencyID, Query: query, LikeQuery: like,
			Lat: req.GetNear().GetLat(), Lng: req.GetNear().GetLng(), Lim: limit,
		})
		if err != nil {
			return nil, rpcerr.Map(err)
		}
		for _, r := range rows {
			d := r.DistanceM
			matches = append(matches, needMatch(emergencyID, sqlc.SearchNeedsRow{
				RequestID: r.RequestID, Priority: r.Priority, QuantityNeeded: r.QuantityNeeded, RequestNote: r.RequestNote,
				ItemID: r.ItemID, ItemName: r.ItemName, ItemUnit: r.ItemUnit, LocationID: r.LocationID,
				LocationName: r.LocationName, LocationKind: r.LocationKind, Address: r.Address, City: r.City,
				Lat: r.Lat, Lng: r.Lng, Phone: r.Phone, OpeningHours: r.OpeningHours, IsPermanent: r.IsPermanent,
				CategoryID: r.CategoryID, RequestUpdatedAt: r.RequestUpdatedAt, Received: r.Received,
				SiteNote: r.SiteNote, Capacity: r.Capacity, Occupancy: r.Occupancy, SiteUpdatedAt: r.SiteUpdatedAt,
				SiteStatus: r.SiteStatus,
			}, &d))
		}
	} else {
		rows, err := q.SearchNeeds(ctx, sqlc.SearchNeedsParams{
			EmergencyID: emergencyID, Query: query, LikeQuery: like, Lim: limit,
		})
		if err != nil {
			return nil, rpcerr.Map(err)
		}
		for _, r := range rows {
			matches = append(matches, needMatch(emergencyID, r, nil))
		}
	}
	return &kakopomociv1.SearchNeedsResponse{Matches: matches}, nil
}

func needMatch(emergencyID uuid.UUID, r sqlc.SearchNeedsRow, distance *float64) *kakopomociv1.NeedMatch {
	site := publicSite{
		Location: publicLocation{
			ID: r.LocationID, Name: r.LocationName, Kind: r.LocationKind, Address: r.Address, City: r.City,
			Lat: r.Lat, Lng: r.Lng, Phone: r.Phone, OpeningHours: r.OpeningHours, IsPermanent: r.IsPermanent,
		},
		Status: r.SiteStatus, PublicNote: r.SiteNote, Capacity: r.Capacity, Occupancy: r.Occupancy,
		UpdatedAt: r.SiteUpdatedAt, OpenRequests: 1, HighestPriority: r.Priority, DistanceM: distance,
	}
	return &kakopomociv1.NeedMatch{
		Need: publicSupplyNeed(supplyNeedRow{
			RequestID: r.RequestID, LocationID: r.LocationID, LocationName: r.LocationName,
			ItemID: r.ItemID, ItemName: r.ItemName, Unit: r.ItemUnit, CategoryID: r.CategoryID,
			Needed: r.QuantityNeeded, Received: r.Received, Priority: r.Priority, Note: r.RequestNote, UpdatedAt: r.RequestUpdatedAt,
		}),
		Site: site.proto(emergencyID),
	}
}

// ListPermanentLocations returns places that every emergency shows (hospitals).
func (s *PublicService) ListPermanentLocations(ctx context.Context, _ *kakopomociv1.ListPermanentLocationsRequest) (*kakopomociv1.ListPermanentLocationsResponse, error) {
	rows, err := sqlc.New(s.Pool).ListPermanentLocations(ctx)
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	out := make([]*kakopomociv1.PublicLocation, len(rows))
	for i, r := range rows {
		out[i] = publicLocation{
			ID: r.ID, Name: r.Name, Kind: r.Kind, Address: r.Address, City: r.City, Lat: r.Lat, Lng: r.Lng,
			Phone: r.Phone, Email: r.Email, Website: r.Website, OpeningHours: r.OpeningHours,
			Description: r.Description, IsPermanent: r.IsPermanent,
		}.proto()
	}
	return &kakopomociv1.ListPermanentLocationsResponse{Locations: out}, nil
}
