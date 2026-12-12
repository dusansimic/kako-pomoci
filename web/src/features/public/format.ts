import { LocationKind } from "@/gen/kakopomoci/v1/common_pb"

/** formatDistance returns "350 m" or "1,2 km". */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.max(1, Math.round(meters / 10) * 10)} m`
  const km = meters / 1000
  const text = km < 10 ? km.toFixed(1) : String(Math.round(km))
  return `${text.replace(".", ",")} km`
}

/** mapsDirectionsUrl is the Google Maps link with the location as destination. */
export function mapsDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
}

/** telHref makes a tel: link. It removes spaces and characters that are not valid in a number. */
export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`
}

/** kindSlug is the stable id of a kind for test ids, for example "medical_point". */
export function kindSlug(kind: LocationKind): string {
  return (LocationKind[kind] ?? "unspecified").toLowerCase()
}

/** progressPercent turns a ratio (0..1, maybe more) into a whole percent from 0 to 100. */
export function progressPercent(progress: number | undefined): number | null {
  if (progress === undefined || Number.isNaN(progress)) return null
  return Math.min(100, Math.max(0, Math.round(progress * 100)))
}
