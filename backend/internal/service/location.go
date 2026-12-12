package service

import (
	"context"
	"strings"

	"github.com/google/uuid"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/audit"
	"github.com/dusansimic/kako-pomoci/backend/internal/db"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/rpcerr"
	"github.com/dusansimic/kako-pomoci/backend/internal/textutil"
)

// LocationService implements kakopomoci.v1.LocationService.
type LocationService struct {
	Deps
}

// NewLocationService returns the location service.
func NewLocationService(d Deps) *LocationService { return &LocationService{Deps: d} }

func locationAudit(l sqlc.Location) map[string]any {
	return map[string]any{
		"name": l.Name, "kind": string(l.Kind), "city": l.City, "address": l.Address,
		"lat": l.Lat, "lng": l.Lng, "is_permanent": l.IsPermanent,
	}
}

// List returns locations A to Z with keyset pagination on (name, id).
func (s *LocationService) List(ctx context.Context, req *kakopomociv1.LocationServiceListRequest) (*kakopomociv1.LocationServiceListResponse, error) {
	kinds, err := locationKindsFromProto(req.GetKinds())
	if err != nil {
		return nil, err
	}
	afterName, afterID, err := decodeNameToken(req.GetPageToken())
	if err != nil {
		return nil, err
	}
	size := pageSize(req.GetPageSize())

	var query *string
	if _, like := textutil.SearchTerms(req.GetQuery()); like != "" {
		query = &like
	}

	rows, err := sqlc.New(s.Pool).ListLocations(ctx, sqlc.ListLocationsParams{
		IncludeArchived: req.GetIncludeArchived(),
		Kinds:           kinds,
		Query:           query,
		AfterName:       afterName,
		AfterID:         afterID,
		Lim:             size + 1,
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}

	next := ""
	if len(rows) > int(size) {
		rows = rows[:size]
		last := rows[len(rows)-1]
		next = encodePageToken(last.Name + "\x00" + last.ID.String())
	}
	out := make([]*kakopomociv1.Location, len(rows))
	for i, r := range rows {
		out[i] = locationToProto(sqlc.Location{
			ID: r.ID, Name: r.Name, Kind: r.Kind, Address: r.Address, City: r.City,
			Lat: r.Lat, Lng: r.Lng, Phone: r.Phone, Email: r.Email, Website: r.Website,
			OpeningHours: r.OpeningHours, Description: r.Description, IsPermanent: r.IsPermanent,
			ArchivedAt: r.ArchivedAt, CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt,
		})
	}
	return &kakopomociv1.LocationServiceListResponse{Locations: out, NextPageToken: next}, nil
}

// decodeNameToken decodes a "name NUL id" page token. An empty token gives nils.
func decodeNameToken(token string) (*string, *uuid.UUID, error) {
	raw, err := decodePageToken(token)
	if err != nil || raw == "" {
		return nil, nil, err
	}
	name, idStr, ok := strings.Cut(raw, "\x00")
	if !ok {
		return nil, nil, errBadToken()
	}
	id, err := uuid.Parse(idStr)
	if err != nil {
		return nil, nil, errBadToken()
	}
	return &name, &id, nil
}

// Get returns one location.
func (s *LocationService) Get(ctx context.Context, req *kakopomociv1.LocationServiceGetRequest) (*kakopomociv1.LocationServiceGetResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	l, err := sqlc.New(s.Pool).GetLocation(ctx, id)
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.LocationServiceGetResponse{Location: locationToProto(l)}, nil
}

// Create adds a location.
func (s *LocationService) Create(ctx context.Context, req *kakopomociv1.LocationServiceCreateRequest) (*kakopomociv1.LocationServiceCreateResponse, error) {
	in := req.GetLocation()
	kind, err := locationKindFromProto(in.GetKind())
	if err != nil {
		return nil, err
	}
	var l sqlc.Location
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		var err error
		l, err = q.CreateLocation(ctx, sqlc.CreateLocationParams{
			Name:         strings.TrimSpace(in.GetName()),
			Kind:         kind,
			Address:      in.GetAddress(),
			City:         in.GetCity(),
			Lat:          in.GetPosition().GetLat(),
			Lng:          in.GetPosition().GetLng(),
			Phone:        in.GetPhone(),
			Email:        in.GetEmail(),
			Website:      in.GetWebsite(),
			OpeningHours: in.GetOpeningHours(),
			Description:  in.GetDescription(),
			IsPermanent:  in.GetIsPermanent(),
		})
		if err != nil {
			return err
		}
		return audit.Write(ctx, q, "location.create", "location", l.ID, locationAudit(l))
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.LocationServiceCreateResponse{Location: locationToProto(l)}, nil
}

// Update replaces the editable fields of a location.
func (s *LocationService) Update(ctx context.Context, req *kakopomociv1.LocationServiceUpdateRequest) (*kakopomociv1.LocationServiceUpdateResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	in := req.GetLocation()
	kind, err := locationKindFromProto(in.GetKind())
	if err != nil {
		return nil, err
	}
	var l sqlc.Location
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		var err error
		l, err = q.UpdateLocation(ctx, sqlc.UpdateLocationParams{
			ID:           id,
			Name:         strings.TrimSpace(in.GetName()),
			Kind:         kind,
			Address:      in.GetAddress(),
			City:         in.GetCity(),
			Lat:          in.GetPosition().GetLat(),
			Lng:          in.GetPosition().GetLng(),
			Phone:        in.GetPhone(),
			Email:        in.GetEmail(),
			Website:      in.GetWebsite(),
			OpeningHours: in.GetOpeningHours(),
			Description:  in.GetDescription(),
			IsPermanent:  in.GetIsPermanent(),
		})
		if err != nil {
			return err
		}
		return audit.Write(ctx, q, "location.update", "location", l.ID, locationAudit(l))
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.LocationServiceUpdateResponse{Location: locationToProto(l)}, nil
}

// Archive hides a location from the public pages and from pickers.
func (s *LocationService) Archive(ctx context.Context, req *kakopomociv1.ArchiveRequest) (*kakopomociv1.ArchiveResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	var l sqlc.Location
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		var err error
		if l, err = q.ArchiveLocation(ctx, id); err != nil {
			return err
		}
		return audit.Write(ctx, q, "location.archive", "location", id, map[string]any{"name": l.Name})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.ArchiveResponse{Location: locationToProto(l)}, nil
}

// Restore undoes Archive.
func (s *LocationService) Restore(ctx context.Context, req *kakopomociv1.RestoreRequest) (*kakopomociv1.RestoreResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	var l sqlc.Location
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		var err error
		if l, err = q.RestoreLocation(ctx, id); err != nil {
			return err
		}
		return audit.Write(ctx, q, "location.restore", "location", id, map[string]any{"name": l.Name})
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.RestoreResponse{Location: locationToProto(l)}, nil
}
