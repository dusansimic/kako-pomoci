import { useEffect, useMemo, useRef } from "react"
import { useTranslation } from "react-i18next"

import AppMap from "@/components/map/app-map"
import { LocationPin } from "@/components/map/location-marker"
import {
  MapMarker,
  MarkerContent,
  MarkerTooltip,
  useMap,
} from "@/components/ui/map"
import type { PublicSite } from "@/gen/kakopomoci/v1/common_pb"
import { locationKindInfo, siteStatusInfo } from "@/lib/domain"
import { useTx } from "@/lib/tx"
import { useGeo } from "@/stores/geo"

export type SiteMapProps = {
  sites: PublicSite[]
  selectedId: string | null
  onSelect: (id: string) => void
  center?: { lat: number; lng: number }
  zoom?: number
}

/** FlyToSelected moves the map to the selected site. */
function FlyToSelected({
  sites,
  selectedId,
}: Pick<SiteMapProps, "sites" | "selectedId">) {
  const { map } = useMap()
  useEffect(() => {
    if (!map || !selectedId) return
    const pos = sites.find((s) => s.location?.id === selectedId)?.location
      ?.position
    if (!pos) return
    map.flyTo({
      center: [pos.lng, pos.lat],
      zoom: Math.max(map.getZoom(), 14),
      duration: 600,
    })
    // Only a new selection moves the map, not a data refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, selectedId])
  return null
}

/** FitSites fits the view to all sites when the set of sites changes. */
function FitSites({ sites }: Pick<SiteMapProps, "sites">) {
  const { map, mapLib } = useMap()
  const key = sites
    .map((s) => s.location?.id)
    .sort()
    .join(",")
  const lastKey = useRef("")
  useEffect(() => {
    if (!map || !mapLib || !key || key === lastKey.current) return
    const points = sites.flatMap((s) =>
      s.location?.position
        ? [
            [s.location.position.lng, s.location.position.lat] as [
              number,
              number,
            ],
          ]
        : []
    )
    if (points.length === 0) return
    lastKey.current = key
    if (points.length === 1) {
      map.jumpTo({ center: points[0], zoom: 13 })
      return
    }
    const bounds = points.reduce(
      (b, p) => b.extend(p),
      new mapLib.LngLatBounds(points[0], points[0])
    )
    map.fitBounds(bounds, { padding: 48, maxZoom: 15, duration: 0 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, mapLib, key])
  return null
}

/**
 * SiteMap draws the sites as markers. It is the map half of the map + list pair:
 * a marker click calls onSelect, the selected marker is enlarged and the map flies to it.
 * Import it only through lazy-site-map.tsx.
 */
export default function SiteMap({
  sites,
  selectedId,
  onSelect,
  center,
  zoom = 9,
}: SiteMapProps) {
  const { t } = useTranslation()
  const tx = useTx()
  const position = useGeo((s) => s.position)
  const initial = useMemo(
    () => (center ? ([center.lng, center.lat] as [number, number]) : undefined),
    [center]
  )

  return (
    <AppMap center={initial} zoom={zoom} className="h-full w-full">
      <FitSites sites={sites} />
      <FlyToSelected sites={sites} selectedId={selectedId} />
      {sites.map((site) => {
        const location = site.location
        const pos = location?.position
        if (!location || !pos) return null
        const selected = location.id === selectedId
        const name = tx(location.name)
        return (
          <MapMarker
            key={location.id}
            latitude={pos.lat}
            longitude={pos.lng}
            onClick={() => onSelect(location.id)}
          >
            <MarkerContent>
              <button
                type="button"
                data-testid="site-marker"
                data-site-id={location.id}
                data-selected={selected}
                aria-label={name}
                className="rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
              >
                <LocationPin
                  kind={location.kind}
                  status={site.status}
                  selected={selected}
                />
              </button>
            </MarkerContent>
            <MarkerTooltip>
              <div className="text-sm font-medium">{name}</div>
              <div className="text-xs text-muted-foreground">
                {t(locationKindInfo(location.kind).labelKey)} ·{" "}
                {t(siteStatusInfo(site.status).labelKey)}
              </div>
            </MarkerTooltip>
          </MapMarker>
        )
      })}
      {position ? (
        <MapMarker latitude={position.lat} longitude={position.lng}>
          <MarkerContent>
            <div
              data-testid="user-marker"
              className="size-4 rounded-full border-2 border-white bg-blue-600 shadow-md"
            />
          </MarkerContent>
        </MapMarker>
      ) : null}
    </AppMap>
  )
}
