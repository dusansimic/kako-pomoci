import {
  Building2,
  Cross,
  HandHeart,
  Home,
  MapPin,
  Package,
  PackageOpen,
  Stethoscope,
  type LucideIcon,
} from "lucide-react"

import {
  LocationKind,
  Priority,
  SiteStatus,
} from "@/gen/kakopomoci/v1/common_pb"

// Label keys are in the "common" namespace, for example t("enums.priority.urgent").

export type LocationKindInfo = {
  /** i18n key (common namespace) */
  labelKey: string
  icon: LucideIcon
  /** hex color for map markers and chips */
  color: string
}

const LOCATION_KINDS: Record<LocationKind, LocationKindInfo> = {
  [LocationKind.UNSPECIFIED]: {
    labelKey: "enums.locationKind.unspecified",
    icon: MapPin,
    color: "#64748b",
  },
  [LocationKind.DONATION_POINT]: {
    labelKey: "enums.locationKind.donationPoint",
    icon: Package,
    color: "#2563eb",
  },
  [LocationKind.SHELTER]: {
    labelKey: "enums.locationKind.shelter",
    icon: Home,
    color: "#7c3aed",
  },
  [LocationKind.HOSPITAL]: {
    labelKey: "enums.locationKind.hospital",
    icon: Cross,
    color: "#dc2626",
  },
  [LocationKind.MEDICAL_POINT]: {
    labelKey: "enums.locationKind.medicalPoint",
    icon: Stethoscope,
    color: "#e11d48",
  },
  [LocationKind.DISTRIBUTION_POINT]: {
    labelKey: "enums.locationKind.distributionPoint",
    icon: PackageOpen,
    color: "#d97706",
  },
  [LocationKind.VOLUNTEER_HUB]: {
    labelKey: "enums.locationKind.volunteerHub",
    icon: HandHeart,
    color: "#059669",
  },
  [LocationKind.OTHER]: {
    labelKey: "enums.locationKind.other",
    icon: Building2,
    color: "#475569",
  },
}

export function locationKindInfo(kind: LocationKind): LocationKindInfo {
  return LOCATION_KINDS[kind] ?? LOCATION_KINDS[LocationKind.UNSPECIFIED]
}

export type SiteStatusInfo = {
  labelKey: string
  /** hex color for the marker ring */
  color: string
  /** Tailwind classes for a badge */
  badgeClass: string
}

const SITE_STATUSES: Record<SiteStatus, SiteStatusInfo> = {
  [SiteStatus.UNSPECIFIED]: {
    labelKey: "enums.siteStatus.unspecified",
    color: "#94a3b8",
    badgeClass: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  },
  [SiteStatus.OPEN]: {
    labelKey: "enums.siteStatus.open",
    color: "#16a34a",
    badgeClass: "bg-green-600/15 text-green-700 dark:text-green-400",
  },
  [SiteStatus.FULL]: {
    labelKey: "enums.siteStatus.full",
    color: "#ea580c",
    badgeClass: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
  },
  [SiteStatus.CLOSED]: {
    labelKey: "enums.siteStatus.closed",
    color: "#6b7280",
    badgeClass: "bg-gray-500/15 text-gray-700 dark:text-gray-300",
  },
}

export function siteStatusInfo(status: SiteStatus): SiteStatusInfo {
  return SITE_STATUSES[status] ?? SITE_STATUSES[SiteStatus.UNSPECIFIED]
}

export type PriorityInfo = {
  labelKey: string
  color: string
  badgeClass: string
  /** 0 is the most urgent. Use it to sort. UNSPECIFIED sorts last. */
  rank: number
}

const PRIORITIES: Record<Priority, PriorityInfo> = {
  [Priority.UNSPECIFIED]: {
    labelKey: "enums.priority.unspecified",
    color: "#94a3b8",
    badgeClass: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
    rank: 4,
  },
  [Priority.URGENT]: {
    labelKey: "enums.priority.urgent",
    color: "#dc2626",
    badgeClass: "bg-red-600/15 text-red-700 dark:text-red-400",
    rank: 0,
  },
  [Priority.HIGH]: {
    labelKey: "enums.priority.high",
    color: "#ea580c",
    badgeClass: "bg-orange-500/15 text-orange-700 dark:text-orange-400",
    rank: 1,
  },
  [Priority.NORMAL]: {
    labelKey: "enums.priority.normal",
    color: "#2563eb",
    badgeClass: "bg-blue-600/15 text-blue-700 dark:text-blue-400",
    rank: 2,
  },
  [Priority.LOW]: {
    labelKey: "enums.priority.low",
    color: "#64748b",
    badgeClass: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
    rank: 3,
  },
}

export function priorityInfo(priority: Priority): PriorityInfo {
  return PRIORITIES[priority] ?? PRIORITIES[Priority.UNSPECIFIED]
}

/** comparePriority sorts urgent first. */
export function comparePriority(a: Priority, b: Priority): number {
  return priorityInfo(a).rank - priorityInfo(b).rank
}
