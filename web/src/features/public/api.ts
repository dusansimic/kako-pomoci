import { create } from "@bufbuild/protobuf"
import {
  createQueryOptions,
  useQuery,
  useTransport,
} from "@connectrpc/connect-query"
import { useQueries } from "@tanstack/react-query"
import { useMemo } from "react"

import {
  LatLngSchema,
  LocationKind,
  type LatLng,
  type PublicSite,
  type PublicVolunteerNeed,
} from "@/gen/kakopomoci/v1/common_pb"
import { PublicService } from "@/gen/kakopomoci/v1/public_pb"
import { publicQueryOptions } from "@/lib/query-client"
import { useGeo } from "@/stores/geo"

/** Kinds shown on the "I want to help" page. */
export const HELP_KINDS = [
  LocationKind.DONATION_POINT,
  LocationKind.VOLUNTEER_HUB,
]

/** Kinds shown on the "I need help" page. */
export const NEED_HELP_KINDS = [
  LocationKind.SHELTER,
  LocationKind.HOSPITAL,
  LocationKind.MEDICAL_POINT,
  LocationKind.DISTRIBUTION_POINT,
]

/** Positions are rounded (about 10 m) so small GPS changes do not refetch. */
function round(value: number): number {
  return Math.round(value * 10_000) / 10_000
}

/** useNear returns the user position as a LatLng message, or undefined. */
export function useNear(): LatLng | undefined {
  const position = useGeo((s) => s.position)
  const lat = position ? round(position.lat) : undefined
  const lng = position ? round(position.lng) : undefined
  return useMemo(
    () =>
      lat === undefined || lng === undefined
        ? undefined
        : create(LatLngSchema, { lat, lng }),
    [lat, lng]
  )
}

export function useEmergencies() {
  return useQuery(PublicService.method.listEmergencies, {}, publicQueryOptions)
}

export function usePermanentLocations() {
  return useQuery(
    PublicService.method.listPermanentLocations,
    {},
    publicQueryOptions
  )
}

export function useEmergency(slug: string | undefined) {
  return useQuery(
    PublicService.method.getEmergency,
    { slug: slug ?? "" },
    { ...publicQueryOptions, enabled: !!slug }
  )
}

export function useSites(
  emergencyId: string | undefined,
  kinds: LocationKind[],
  near: LatLng | undefined
) {
  return useQuery(
    PublicService.method.listLocations,
    { emergencyId: emergencyId ?? "", kinds, near },
    { ...publicQueryOptions, enabled: !!emergencyId }
  )
}

export function useLocationDetail(
  emergencyId: string | undefined,
  id: string | undefined
) {
  return useQuery(
    PublicService.method.getLocation,
    { emergencyId: emergencyId ?? "", id: id ?? "" },
    { ...publicQueryOptions, enabled: !!emergencyId && !!id }
  )
}

export function useSearchNeeds(
  emergencyId: string | undefined,
  query: string,
  near: LatLng | undefined
) {
  const text = query.trim()
  return useQuery(
    PublicService.method.searchNeeds,
    { emergencyId: emergencyId ?? "", query: text, near },
    { ...publicQueryOptions, enabled: !!emergencyId && text.length > 0 }
  )
}

/** Cap for the number of sites asked for volunteer needs. */
const MAX_VOLUNTEER_SITES = 40

export type VolunteerNeedEntry = {
  need: PublicVolunteerNeed
  site: PublicSite
}

/**
 * useVolunteerNeeds collects the volunteer needs of the given sites.
 * PublicService has no "list volunteer needs" method, so it calls GetLocation for each site.
 */
export function useVolunteerNeeds(
  emergencyId: string | undefined,
  sites: PublicSite[]
) {
  const transport = useTransport()
  const list = sites.slice(0, MAX_VOLUNTEER_SITES)
  const results = useQueries({
    queries: list.map((site) => ({
      ...createQueryOptions(
        PublicService.method.getLocation,
        { emergencyId: emergencyId ?? "", id: site.location?.id ?? "" },
        { transport }
      ),
      ...publicQueryOptions,
      enabled: !!emergencyId && !!site.location?.id,
    })),
  })
  const isPending = results.some((r) => r.isPending)
  const error = results.find((r) => r.isError)?.error ?? null
  const refetch = () => {
    results.forEach((r) => void r.refetch())
  }
  const entries: VolunteerNeedEntry[] = []
  results.forEach((r, i) => {
    for (const need of r.data?.volunteerNeeds ?? []) {
      entries.push({ need, site: list[i] })
    }
  })
  return { entries, isPending, error, refetch }
}
