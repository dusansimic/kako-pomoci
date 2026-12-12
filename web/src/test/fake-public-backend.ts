import { create, type MessageInitShape } from "@bufbuild/protobuf"
import { timestampFromDate } from "@bufbuild/protobuf/wkt"
import { Code, ConnectError, createRouterTransport } from "@connectrpc/connect"

import {
  EmergencyStatus,
  LatLngSchema,
  LocationKind,
  Priority,
  PublicEmergencySchema,
  PublicLocationSchema,
  PublicSiteSchema,
  PublicSupplyNeedSchema,
  PublicVolunteerNeedSchema,
  SiteStatus,
} from "@/gen/kakopomoci/v1/common_pb"
import {
  PublicService,
  type GetLocationResponse,
  type NeedMatch,
} from "@/gen/kakopomoci/v1/public_pb"

export function makeEmergency(
  init: MessageInitShape<typeof PublicEmergencySchema> = {}
) {
  return create(PublicEmergencySchema, {
    id: "e1",
    slug: "poplave-2026",
    title: "Poplave 2026",
    summary: "Poplave u zapadnoj Srbiji",
    status: EmergencyStatus.ACTIVE,
    center: create(LatLngSchema, { lat: 44.0, lng: 20.0 }),
    defaultZoom: 9,
    updatedAt: timestampFromDate(new Date(Date.now() - 5 * 60_000)),
    ...init,
  })
}

type SiteInit = {
  id: string
  name?: string
  kind?: LocationKind
  status?: SiteStatus
  lat?: number
  lng?: number
  address?: string
  phone?: string
  openingHours?: string
  highestPriority?: Priority
  capacity?: number
  occupancy?: number
  distanceM?: number
  isPermanent?: boolean
  publicNote?: string
}

export function makeSite(init: SiteInit) {
  return create(PublicSiteSchema, {
    emergencyId: "e1",
    location: create(PublicLocationSchema, {
      id: init.id,
      name: init.name ?? `Lokacija ${init.id}`,
      kind: init.kind ?? LocationKind.DONATION_POINT,
      address: init.address ?? "Glavna 1",
      city: "Šabac",
      phone: init.phone ?? "",
      openingHours: init.openingHours ?? "",
      isPermanent: init.isPermanent ?? false,
      position: create(LatLngSchema, {
        lat: init.lat ?? 44.75,
        lng: init.lng ?? 19.7,
      }),
    }),
    status: init.status ?? SiteStatus.OPEN,
    publicNote: init.publicNote ?? "",
    capacity: init.capacity,
    occupancy: init.occupancy,
    distanceM: init.distanceM,
    highestPriority: init.highestPriority ?? Priority.UNSPECIFIED,
    openRequestCount: init.highestPriority ? 1 : 0,
    updatedAt: timestampFromDate(new Date(Date.now() - 2 * 3_600_000)),
  })
}

export function makeNeed(init: {
  id: string
  item: string
  priority: Priority
  needed?: string
  received?: string
  progress?: number
  unit?: string
  locationId?: string
  locationName?: string
}) {
  return create(PublicSupplyNeedSchema, {
    requestId: init.id,
    locationId: init.locationId ?? "l1",
    locationName: init.locationName ?? "Lokacija l1",
    itemId: `item-${init.id}`,
    itemName: init.item,
    unit: init.unit ?? "kom",
    quantityNeeded: init.needed,
    quantityReceived: init.received ?? "0",
    progress: init.progress,
    priority: init.priority,
  })
}

export function makeVolunteerNeed(init: {
  id: string
  title: string
  locationId?: string
  people?: number
  contact?: string
}) {
  return create(PublicVolunteerNeedSchema, {
    id: init.id,
    emergencyId: "e1",
    locationId: init.locationId,
    locationName: "",
    title: init.title,
    description: "Pomoć pri pakovanju",
    peopleNeeded: init.people,
    skills: ["vozačka dozvola"],
    contact: init.contact ?? "",
  })
}

export type PublicBackendData = {
  emergencies?: ReturnType<typeof makeEmergency>[]
  sites?: ReturnType<typeof makeSite>[]
  permanent?: ReturnType<typeof create<typeof PublicLocationSchema>>[]
  /** Needs and volunteer needs by location id. */
  details?: Record<
    string,
    Pick<Partial<GetLocationResponse>, "needs" | "volunteerNeeds">
  >
  matches?: NeedMatch[]
  /** Open volunteer needs of the emergency (ListVolunteerNeeds). */
  volunteerNeeds?: ReturnType<typeof makeVolunteerNeed>[]
}

/** fakePublicBackend is a fake PublicService. The calls object records the requests. */
export function fakePublicBackend(data: PublicBackendData = {}) {
  const emergencies = data.emergencies ?? [makeEmergency()]
  const sites = data.sites ?? []
  const calls = {
    listEmergencies: 0,
    listLocations: [] as unknown[],
    searchNeeds: [] as unknown[],
    getLocation: [] as unknown[],
    listVolunteerNeeds: [] as unknown[],
  }
  const transport = createRouterTransport(({ service }) => {
    service(PublicService, {
      listEmergencies: () => {
        calls.listEmergencies++
        return { emergencies }
      },
      getEmergency: (req) => {
        const emergency = emergencies.find((e) => e.slug === req.slug)
        if (!emergency) throw new ConnectError("not found", Code.NotFound)
        return { emergency }
      },
      listLocations: (req) => {
        calls.listLocations.push(req)
        const kinds = req.kinds
        return {
          sites: sites.filter(
            (s) =>
              kinds.length === 0 ||
              kinds.includes(s.location?.kind ?? LocationKind.UNSPECIFIED)
          ),
        }
      },
      getLocation: (req) => {
        calls.getLocation.push(req)
        const site = sites.find((s) => s.location?.id === req.id)
        const detail = data.details?.[req.id]
        return {
          site,
          needs: detail?.needs ?? [],
          volunteerNeeds: detail?.volunteerNeeds ?? [],
        }
      },
      listVolunteerNeeds: (req) => {
        calls.listVolunteerNeeds.push(req)
        return {
          needs: (data.volunteerNeeds ?? []).filter(
            (n) =>
              req.locationId === undefined || n.locationId === req.locationId
          ),
        }
      },
      searchNeeds: (req) => {
        calls.searchNeeds.push(req)
        return { matches: data.matches ?? [] }
      },
      listPermanentLocations: () => ({ locations: data.permanent ?? [] }),
    })
  })
  return { transport, calls }
}
