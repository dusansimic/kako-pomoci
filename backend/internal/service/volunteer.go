package service

import (
	"context"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/audit"
	"github.com/dusansimic/kako-pomoci/backend/internal/db"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
	"github.com/dusansimic/kako-pomoci/backend/internal/rpcerr"
)

// maxNeedList caps the panel volunteer need list (it has no paging).
const maxNeedList = 500

// VolunteerService implements kakopomoci.v1.VolunteerService.
type VolunteerService struct {
	Deps
}

// NewVolunteerService returns the volunteer service.
func NewVolunteerService(d Deps) *VolunteerService { return &VolunteerService{Deps: d} }

func needToProto(n sqlc.GetVolunteerNeedRow) *kakopomociv1.VolunteerNeed {
	out := &kakopomociv1.VolunteerNeed{
		Id:           n.ID.String(),
		EmergencyId:  n.EmergencyID.String(),
		LocationId:   optUUIDString(n.LocationID),
		Title:        n.Title,
		Description:  n.Description,
		PeopleNeeded: n.PeopleNeeded,
		Skills:       n.Skills,
		StartsAt:     ts(n.StartsAt),
		EndsAt:       tsPtr(n.EndsAt),
		Contact:      n.Contact,
		Status:       needStatusToProto(n.Status),
		CreatedBy:    uuidString(n.CreatedBy),
		CreatedAt:    ts(n.CreatedAt),
		UpdatedAt:    ts(n.UpdatedAt),
	}
	if n.LocationName != nil {
		out.LocationName = *n.LocationName
	}
	return out
}

// ListNeeds returns volunteer needs of an emergency, newest first.
func (s *VolunteerService) ListNeeds(ctx context.Context, req *kakopomociv1.ListNeedsRequest) (*kakopomociv1.ListNeedsResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	locationID, err := optUUID(req.LocationId, "location_id")
	if err != nil {
		return nil, err
	}
	statuses, err := needStatusesFromProto(req.GetStatuses())
	if err != nil {
		return nil, err
	}
	rows, err := sqlc.New(s.Pool).ListVolunteerNeeds(ctx, sqlc.ListVolunteerNeedsParams{
		EmergencyID: emergencyID, LocationID: locationID, Statuses: statuses, Lim: maxNeedList,
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	out := make([]*kakopomociv1.VolunteerNeed, len(rows))
	for i, r := range rows {
		out[i] = needToProto(sqlc.GetVolunteerNeedRow(r))
	}
	return &kakopomociv1.ListNeedsResponse{Needs: out}, nil
}

// CreateNeed adds an open need. A location must be attached to the emergency.
func (s *VolunteerService) CreateNeed(ctx context.Context, req *kakopomociv1.CreateNeedRequest) (*kakopomociv1.CreateNeedResponse, error) {
	emergencyID, err := parseUUID(req.GetEmergencyId(), "emergency_id")
	if err != nil {
		return nil, err
	}
	in := req.GetNeed()
	locationID, err := optUUID(in.LocationId, "location_id")
	if err != nil {
		return nil, err
	}

	var out sqlc.GetVolunteerNeedRow
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		if locationID != nil {
			if err := requireSite(ctx, q, emergencyID, *locationID); err != nil {
				return err
			}
		} else if _, err := requireEmergency(ctx, q, emergencyID); err != nil {
			return err
		}
		created, err := q.CreateVolunteerNeed(ctx, sqlc.CreateVolunteerNeedParams{
			EmergencyID:  emergencyID,
			LocationID:   locationID,
			Title:        in.GetTitle(),
			Description:  in.GetDescription(),
			PeopleNeeded: in.PeopleNeeded,
			Skills:       skillsOrEmpty(in.GetSkills()),
			StartsAt:     in.GetStartsAt().AsTime(),
			EndsAt:       timePtr(in.GetEndsAt()),
			Contact:      in.GetContact(),
			CreatedBy:    actor(ctx),
		})
		if err != nil {
			return err
		}
		if err := audit.Write(ctx, q, "volunteer_need.create", "volunteer_need", created.ID, map[string]any{
			"emergency_id": emergencyID.String(), "location_id": optUUIDString(locationID), "title": created.Title,
			"people_needed": created.PeopleNeeded,
		}); err != nil {
			return err
		}
		out, err = q.GetVolunteerNeed(ctx, created.ID)
		return err
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.CreateNeedResponse{Need: needToProto(out)}, nil
}

// UpdateNeed replaces the editable fields of a need.
func (s *VolunteerService) UpdateNeed(ctx context.Context, req *kakopomociv1.UpdateNeedRequest) (*kakopomociv1.UpdateNeedResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	in := req.GetNeed()
	locationID, err := optUUID(in.LocationId, "location_id")
	if err != nil {
		return nil, err
	}

	var out sqlc.GetVolunteerNeedRow
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		before, err := q.GetVolunteerNeed(ctx, id)
		if err != nil {
			return err
		}
		if locationID != nil {
			if err := requireSite(ctx, q, before.EmergencyID, *locationID); err != nil {
				return err
			}
		}
		if _, err := q.UpdateVolunteerNeed(ctx, sqlc.UpdateVolunteerNeedParams{
			ID:           id,
			LocationID:   locationID,
			Title:        in.GetTitle(),
			Description:  in.GetDescription(),
			PeopleNeeded: in.PeopleNeeded,
			Skills:       skillsOrEmpty(in.GetSkills()),
			StartsAt:     in.GetStartsAt().AsTime(),
			EndsAt:       timePtr(in.GetEndsAt()),
			Contact:      in.GetContact(),
		}); err != nil {
			return err
		}
		if err := audit.Write(ctx, q, "volunteer_need.update", "volunteer_need", id, map[string]any{
			"location_id": optUUIDString(locationID), "title": in.GetTitle(), "people_needed": in.PeopleNeeded,
		}); err != nil {
			return err
		}
		out, err = q.GetVolunteerNeed(ctx, id)
		return err
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.UpdateNeedResponse{Need: needToProto(out)}, nil
}

// SetNeedStatus opens, fills or cancels a need.
func (s *VolunteerService) SetNeedStatus(ctx context.Context, req *kakopomociv1.SetNeedStatusRequest) (*kakopomociv1.SetNeedStatusResponse, error) {
	id, err := parseUUID(req.GetId(), "id")
	if err != nil {
		return nil, err
	}
	status, err := needStatusFromProto(req.GetStatus())
	if err != nil {
		return nil, err
	}
	var out sqlc.GetVolunteerNeedRow
	err = db.WithTx(ctx, s.Pool, func(q *sqlc.Queries) error {
		if _, err := q.SetVolunteerNeedStatus(ctx, sqlc.SetVolunteerNeedStatusParams{ID: id, Status: status}); err != nil {
			return err
		}
		if err := audit.Write(ctx, q, "volunteer_need.set_status", "volunteer_need", id, map[string]any{"status": string(status)}); err != nil {
			return err
		}
		var err error
		out, err = q.GetVolunteerNeed(ctx, id)
		return err
	})
	if err != nil {
		return nil, rpcerr.Map(err)
	}
	return &kakopomociv1.SetNeedStatusResponse{Need: needToProto(out)}, nil
}

// skillsOrEmpty never returns nil: the column is NOT NULL.
func skillsOrEmpty(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}
