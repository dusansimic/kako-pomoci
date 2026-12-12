import {
  EmergencyStatus,
  LocationKind,
  MovementKind,
  Priority,
  RequestStatus,
  SiteStatus,
  VolunteerNeedStatus,
} from "@/gen/kakopomoci/v1/common_pb"

// All values are full i18n keys.

export const EMERGENCY_STATUS_KEYS: Record<EmergencyStatus, string> = {
  [EmergencyStatus.UNSPECIFIED]: "common:enums.emergencyStatus.unspecified",
  [EmergencyStatus.DRAFT]: "common:enums.emergencyStatus.draft",
  [EmergencyStatus.ACTIVE]: "common:enums.emergencyStatus.active",
  [EmergencyStatus.RESOLVED]: "common:enums.emergencyStatus.resolved",
  [EmergencyStatus.ARCHIVED]: "common:enums.emergencyStatus.archived",
}

export const EMERGENCY_STATUS_CLASS: Record<EmergencyStatus, string> = {
  [EmergencyStatus.UNSPECIFIED]:
    "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  [EmergencyStatus.DRAFT]: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  [EmergencyStatus.ACTIVE]:
    "bg-green-600/15 text-green-700 dark:text-green-400",
  [EmergencyStatus.RESOLVED]: "bg-blue-600/15 text-blue-700 dark:text-blue-400",
  [EmergencyStatus.ARCHIVED]: "bg-gray-500/15 text-gray-700 dark:text-gray-300",
}

export const REQUEST_STATUS_KEYS: Record<RequestStatus, string> = {
  [RequestStatus.UNSPECIFIED]: "common:enums.requestStatus.unspecified",
  [RequestStatus.OPEN]: "common:enums.requestStatus.open",
  [RequestStatus.FULFILLED]: "common:enums.requestStatus.fulfilled",
  [RequestStatus.CANCELLED]: "common:enums.requestStatus.cancelled",
}

export const VOLUNTEER_STATUS_KEYS: Record<VolunteerNeedStatus, string> = {
  [VolunteerNeedStatus.UNSPECIFIED]: "panel:enums.volunteerStatus.unspecified",
  [VolunteerNeedStatus.OPEN]: "panel:enums.volunteerStatus.open",
  [VolunteerNeedStatus.FILLED]: "panel:enums.volunteerStatus.filled",
  [VolunteerNeedStatus.CANCELLED]: "panel:enums.volunteerStatus.cancelled",
}

export const MOVEMENT_KIND_KEYS: Record<MovementKind, string> = {
  [MovementKind.UNSPECIFIED]: "panel:enums.movementKind.unspecified",
  [MovementKind.DONATION_IN]: "panel:enums.movementKind.donationIn",
  [MovementKind.TRANSFER_IN]: "panel:enums.movementKind.transferIn",
  [MovementKind.DISTRIBUTION_OUT]: "panel:enums.movementKind.distributionOut",
  [MovementKind.TRANSFER_OUT]: "panel:enums.movementKind.transferOut",
  [MovementKind.ADJUSTMENT]: "panel:enums.movementKind.adjustment",
}

/** Kinds of emergency accepted by the server. */
export const EMERGENCY_KINDS = [
  "flood",
  "fire",
  "earthquake",
  "storm",
  "other",
] as const

export const LOCATION_KIND_VALUES = [
  LocationKind.DONATION_POINT,
  LocationKind.SHELTER,
  LocationKind.HOSPITAL,
  LocationKind.MEDICAL_POINT,
  LocationKind.DISTRIBUTION_POINT,
  LocationKind.VOLUNTEER_HUB,
  LocationKind.OTHER,
] as const

export const SITE_STATUS_VALUES = [
  SiteStatus.OPEN,
  SiteStatus.FULL,
  SiteStatus.CLOSED,
] as const

export const PRIORITY_VALUES = [
  Priority.URGENT,
  Priority.HIGH,
  Priority.NORMAL,
  Priority.LOW,
] as const

export const REQUEST_STATUS_VALUES = [
  RequestStatus.OPEN,
  RequestStatus.FULFILLED,
  RequestStatus.CANCELLED,
] as const

export const VOLUNTEER_STATUS_VALUES = [
  VolunteerNeedStatus.OPEN,
  VolunteerNeedStatus.FILLED,
  VolunteerNeedStatus.CANCELLED,
] as const

export const EMERGENCY_STATUS_VALUES = [
  EmergencyStatus.DRAFT,
  EmergencyStatus.ACTIVE,
  EmergencyStatus.RESOLVED,
  EmergencyStatus.ARCHIVED,
] as const
