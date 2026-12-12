import { create } from "@bufbuild/protobuf"
import { useQuery } from "@connectrpc/connect-query"
import { useMemo } from "react"

import {
  LatLngSchema,
  LocationKind,
  type LatLng,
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

/** useVolunteerNeeds loads the open volunteer needs of an emergency (one request). */
export function useVolunteerNeeds(emergencyId: string | undefined) {
  return useQuery(
    PublicService.method.listVolunteerNeeds,
    { emergencyId: emergencyId ?? "" },
    { ...publicQueryOptions, enabled: !!emergencyId }
  )
}
