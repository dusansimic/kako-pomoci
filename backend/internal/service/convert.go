package service

import (
	"strings"

	connect "connectrpc.com/connect/v2"
	"github.com/google/uuid"
	"github.com/shopspring/decimal"

	kakopomociv1 "github.com/dusansimic/kako-pomoci/backend/gen/kakopomoci/v1"
	"github.com/dusansimic/kako-pomoci/backend/internal/db/sqlc"
)

// ---------------------------------------------------------------- enums
//
// Each enum has a to-proto function (unknown value gives UNSPECIFIED) and a
// from-proto function (UNSPECIFIED or unknown gives an InvalidArgument error).

func emergencyStatusToProto(s sqlc.EmergencyStatus) kakopomociv1.EmergencyStatus {
	switch s {
	case sqlc.EmergencyStatusDraft:
		return kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_DRAFT
	case sqlc.EmergencyStatusActive:
		return kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_ACTIVE
	case sqlc.EmergencyStatusResolved:
		return kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_RESOLVED
	case sqlc.EmergencyStatusArchived:
		return kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_ARCHIVED
	default:
		return kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_UNSPECIFIED
	}
}

func emergencyStatusFromProto(s kakopomociv1.EmergencyStatus) (sqlc.EmergencyStatus, error) {
	switch s {
	case kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_DRAFT:
		return sqlc.EmergencyStatusDraft, nil
	case kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_ACTIVE:
		return sqlc.EmergencyStatusActive, nil
	case kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_RESOLVED:
		return sqlc.EmergencyStatusResolved, nil
	case kakopomociv1.EmergencyStatus_EMERGENCY_STATUS_ARCHIVED:
		return sqlc.EmergencyStatusArchived, nil
	default:
		return "", connect.NewError(connect.CodeInvalidArgument, "emergency status is not valid")
	}
}

func emergencyStatusesFromProto(in []kakopomociv1.EmergencyStatus) ([]sqlc.EmergencyStatus, error) {
	return mapEnums(in, emergencyStatusFromProto)
}

func locationKindToProto(k sqlc.LocationKind) kakopomociv1.LocationKind {
	switch k {
	case sqlc.LocationKindDonationPoint:
		return kakopomociv1.LocationKind_LOCATION_KIND_DONATION_POINT
	case sqlc.LocationKindShelter:
		return kakopomociv1.LocationKind_LOCATION_KIND_SHELTER
	case sqlc.LocationKindHospital:
		return kakopomociv1.LocationKind_LOCATION_KIND_HOSPITAL
	case sqlc.LocationKindMedicalPoint:
		return kakopomociv1.LocationKind_LOCATION_KIND_MEDICAL_POINT
	case sqlc.LocationKindDistributionPoint:
		return kakopomociv1.LocationKind_LOCATION_KIND_DISTRIBUTION_POINT
	case sqlc.LocationKindVolunteerHub:
		return kakopomociv1.LocationKind_LOCATION_KIND_VOLUNTEER_HUB
	case sqlc.LocationKindOther:
		return kakopomociv1.LocationKind_LOCATION_KIND_OTHER
	default:
		return kakopomociv1.LocationKind_LOCATION_KIND_UNSPECIFIED
	}
}

func locationKindFromProto(k kakopomociv1.LocationKind) (sqlc.LocationKind, error) {
	switch k {
	case kakopomociv1.LocationKind_LOCATION_KIND_DONATION_POINT:
		return sqlc.LocationKindDonationPoint, nil
	case kakopomociv1.LocationKind_LOCATION_KIND_SHELTER:
		return sqlc.LocationKindShelter, nil
	case kakopomociv1.LocationKind_LOCATION_KIND_HOSPITAL:
		return sqlc.LocationKindHospital, nil
	case kakopomociv1.LocationKind_LOCATION_KIND_MEDICAL_POINT:
		return sqlc.LocationKindMedicalPoint, nil
	case kakopomociv1.LocationKind_LOCATION_KIND_DISTRIBUTION_POINT:
		return sqlc.LocationKindDistributionPoint, nil
	case kakopomociv1.LocationKind_LOCATION_KIND_VOLUNTEER_HUB:
		return sqlc.LocationKindVolunteerHub, nil
	case kakopomociv1.LocationKind_LOCATION_KIND_OTHER:
		return sqlc.LocationKindOther, nil
	default:
		return "", connect.NewError(connect.CodeInvalidArgument, "location kind is not valid")
	}
}

func locationKindsFromProto(in []kakopomociv1.LocationKind) ([]sqlc.LocationKind, error) {
	return mapEnums(in, locationKindFromProto)
}

func siteStatusToProto(s sqlc.SiteStatus) kakopomociv1.SiteStatus {
	switch s {
	case sqlc.SiteStatusOpen:
		return kakopomociv1.SiteStatus_SITE_STATUS_OPEN
	case sqlc.SiteStatusFull:
		return kakopomociv1.SiteStatus_SITE_STATUS_FULL
	case sqlc.SiteStatusClosed:
		return kakopomociv1.SiteStatus_SITE_STATUS_CLOSED
	default:
		return kakopomociv1.SiteStatus_SITE_STATUS_UNSPECIFIED
	}
}

func siteStatusFromProto(s kakopomociv1.SiteStatus) (sqlc.SiteStatus, error) {
	switch s {
	case kakopomociv1.SiteStatus_SITE_STATUS_OPEN:
		return sqlc.SiteStatusOpen, nil
	case kakopomociv1.SiteStatus_SITE_STATUS_FULL:
		return sqlc.SiteStatusFull, nil
	case kakopomociv1.SiteStatus_SITE_STATUS_CLOSED:
		return sqlc.SiteStatusClosed, nil
	default:
		return "", connect.NewError(connect.CodeInvalidArgument, "site status is not valid")
	}
}

func priorityToProto(p sqlc.Priority) kakopomociv1.Priority {
	switch p {
	case sqlc.PriorityUrgent:
		return kakopomociv1.Priority_PRIORITY_URGENT
	case sqlc.PriorityHigh:
		return kakopomociv1.Priority_PRIORITY_HIGH
	case sqlc.PriorityNormal:
		return kakopomociv1.Priority_PRIORITY_NORMAL
	case sqlc.PriorityLow:
		return kakopomociv1.Priority_PRIORITY_LOW
	default:
		return kakopomociv1.Priority_PRIORITY_UNSPECIFIED
	}
}

func priorityFromProto(p kakopomociv1.Priority) (sqlc.Priority, error) {
	switch p {
	case kakopomociv1.Priority_PRIORITY_URGENT:
		return sqlc.PriorityUrgent, nil
	case kakopomociv1.Priority_PRIORITY_HIGH:
		return sqlc.PriorityHigh, nil
	case kakopomociv1.Priority_PRIORITY_NORMAL:
		return sqlc.PriorityNormal, nil
	case kakopomociv1.Priority_PRIORITY_LOW:
		return sqlc.PriorityLow, nil
	default:
		return "", connect.NewError(connect.CodeInvalidArgument, "priority is not valid")
	}
}

func prioritiesFromProto(in []kakopomociv1.Priority) ([]sqlc.Priority, error) {
	return mapEnums(in, priorityFromProto)
}

func requestStatusToProto(s sqlc.RequestStatus) kakopomociv1.RequestStatus {
	switch s {
	case sqlc.RequestStatusOpen:
		return kakopomociv1.RequestStatus_REQUEST_STATUS_OPEN
	case sqlc.RequestStatusFulfilled:
		return kakopomociv1.RequestStatus_REQUEST_STATUS_FULFILLED
	case sqlc.RequestStatusCancelled:
		return kakopomociv1.RequestStatus_REQUEST_STATUS_CANCELLED
	default:
		return kakopomociv1.RequestStatus_REQUEST_STATUS_UNSPECIFIED
	}
}

func requestStatusFromProto(s kakopomociv1.RequestStatus) (sqlc.RequestStatus, error) {
	switch s {
	case kakopomociv1.RequestStatus_REQUEST_STATUS_OPEN:
		return sqlc.RequestStatusOpen, nil
	case kakopomociv1.RequestStatus_REQUEST_STATUS_FULFILLED:
		return sqlc.RequestStatusFulfilled, nil
	case kakopomociv1.RequestStatus_REQUEST_STATUS_CANCELLED:
		return sqlc.RequestStatusCancelled, nil
	default:
		return "", connect.NewError(connect.CodeInvalidArgument, "request status is not valid")
	}
}

func requestStatusesFromProto(in []kakopomociv1.RequestStatus) ([]sqlc.RequestStatus, error) {
	return mapEnums(in, requestStatusFromProto)
}

func movementKindToProto(k sqlc.MovementKind) kakopomociv1.MovementKind {
	switch k {
	case sqlc.MovementKindDonationIn:
		return kakopomociv1.MovementKind_MOVEMENT_KIND_DONATION_IN
	case sqlc.MovementKindTransferIn:
		return kakopomociv1.MovementKind_MOVEMENT_KIND_TRANSFER_IN
	case sqlc.MovementKindDistributionOut:
		return kakopomociv1.MovementKind_MOVEMENT_KIND_DISTRIBUTION_OUT
	case sqlc.MovementKindTransferOut:
		return kakopomociv1.MovementKind_MOVEMENT_KIND_TRANSFER_OUT
	case sqlc.MovementKindAdjustment:
		return kakopomociv1.MovementKind_MOVEMENT_KIND_ADJUSTMENT
	default:
		return kakopomociv1.MovementKind_MOVEMENT_KIND_UNSPECIFIED
	}
}

func movementKindFromProto(k kakopomociv1.MovementKind) (sqlc.MovementKind, error) {
	switch k {
	case kakopomociv1.MovementKind_MOVEMENT_KIND_DONATION_IN:
		return sqlc.MovementKindDonationIn, nil
	case kakopomociv1.MovementKind_MOVEMENT_KIND_TRANSFER_IN:
		return sqlc.MovementKindTransferIn, nil
	case kakopomociv1.MovementKind_MOVEMENT_KIND_DISTRIBUTION_OUT:
		return sqlc.MovementKindDistributionOut, nil
	case kakopomociv1.MovementKind_MOVEMENT_KIND_TRANSFER_OUT:
		return sqlc.MovementKindTransferOut, nil
	case kakopomociv1.MovementKind_MOVEMENT_KIND_ADJUSTMENT:
		return sqlc.MovementKindAdjustment, nil
	default:
		return "", connect.NewError(connect.CodeInvalidArgument, "movement kind is not valid")
	}
}

func movementKindsFromProto(in []kakopomociv1.MovementKind) ([]sqlc.MovementKind, error) {
	return mapEnums(in, movementKindFromProto)
}

func needStatusToProto(s sqlc.VolunteerNeedStatus) kakopomociv1.VolunteerNeedStatus {
	switch s {
	case sqlc.VolunteerNeedStatusOpen:
		return kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_OPEN
	case sqlc.VolunteerNeedStatusFilled:
		return kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_FILLED
	case sqlc.VolunteerNeedStatusCancelled:
		return kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_CANCELLED
	default:
		return kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_UNSPECIFIED
	}
}

func needStatusFromProto(s kakopomociv1.VolunteerNeedStatus) (sqlc.VolunteerNeedStatus, error) {
	switch s {
	case kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_OPEN:
		return sqlc.VolunteerNeedStatusOpen, nil
	case kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_FILLED:
		return sqlc.VolunteerNeedStatusFilled, nil
	case kakopomociv1.VolunteerNeedStatus_VOLUNTEER_NEED_STATUS_CANCELLED:
		return sqlc.VolunteerNeedStatusCancelled, nil
	default:
		return "", connect.NewError(connect.CodeInvalidArgument, "volunteer need status is not valid")
	}
}

func needStatusesFromProto(in []kakopomociv1.VolunteerNeedStatus) ([]sqlc.VolunteerNeedStatus, error) {
	return mapEnums(in, needStatusFromProto)
}

// mapEnums converts a list. It never returns nil, so an empty filter reaches
// the database as an empty array (the queries test cardinality = 0).
func mapEnums[P, D any](in []P, f func(P) (D, error)) ([]D, error) {
	out := make([]D, 0, len(in))
	for _, p := range in {
		d, err := f(p)
		if err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, nil
}

// ------------------------------------------------------- decimal helpers

// parseQuantity parses a decimal string from a request.
func parseQuantity(s, field string) (decimal.Decimal, error) {
	d, err := decimal.NewFromString(strings.TrimSpace(s))
	if err != nil {
		return decimal.Zero, connect.NewError(connect.CodeInvalidArgument, field+" is not a valid number")
	}
	return d, nil
}

func optQuantity(s *string, field string) (*decimal.Decimal, error) {
	if s == nil {
		return nil, nil
	}
	d, err := parseQuantity(*s, field)
	if err != nil {
		return nil, err
	}
	if !d.IsPositive() {
		return nil, connect.NewError(connect.CodeInvalidArgument, field+" must be greater than zero")
	}
	return &d, nil
}

// decString formats a quantity with two decimals (the database scale).
func decString(d decimal.Decimal) string { return d.StringFixed(2) }

func optDecString(d *decimal.Decimal) *string {
	if d == nil {
		return nil
	}
	s := decString(*d)
	return &s
}

// progress is received / needed. It is nil without a needed quantity.
func progress(received decimal.Decimal, needed *decimal.Decimal) *float64 {
	if needed == nil || !needed.IsPositive() {
		return nil
	}
	f, _ := received.Div(*needed).Float64()
	return &f
}

// --------------------------------------------------------------- misc

func uuidString(id *uuid.UUID) string {
	if id == nil {
		return ""
	}
	return id.String()
}

func optUUIDString(id *uuid.UUID) *string {
	if id == nil {
		return nil
	}
	s := id.String()
	return &s
}

func emptyToNil(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func latLng(lat, lng float64) *kakopomociv1.LatLng {
	return &kakopomociv1.LatLng{Lat: lat, Lng: lng}
}
