import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { MapMarker, MarkerContent, MarkerTooltip } from "@/components/ui/map"
import { LocationKind, SiteStatus } from "@/gen/kakopomoci/v1/common_pb"
import { locationKindInfo, siteStatusInfo } from "@/lib/domain"
import { cn } from "@/lib/utils"

type PinProps = {
  kind: LocationKind
  status?: SiteStatus
  selected?: boolean
  className?: string
}

/** LocationPin is the round marker graphic: icon by kind, fill color by kind, ring color by status. */
export function LocationPin({
  kind,
  status = SiteStatus.UNSPECIFIED,
  selected = false,
  className,
}: PinProps) {
  const kindInfo = locationKindInfo(kind)
  const statusInfo = siteStatusInfo(status)
  const Icon = kindInfo.icon
  return (
    <div
      data-testid="location-pin"
      className={cn(
        "flex size-8 items-center justify-center rounded-full border-2 border-white text-white shadow-lg transition-transform",
        selected && "scale-125",
        className
      )}
      style={{
        backgroundColor: kindInfo.color,
        boxShadow: `0 0 0 3px ${statusInfo.color}, 0 2px 6px rgb(0 0 0 / 0.35)`,
      }}
    >
      <Icon className="size-4" aria-hidden />
    </div>
  )
}

type LocationMarkerProps = PinProps & {
  lat: number
  lng: number
  name: string
  onClick?: () => void
  /** Optional MarkerPopup or other marker subcomponents. */
  children?: ReactNode
}

/** LocationMarker puts a LocationPin on the map. Use it only inside <Map>. */
export function LocationMarker({
  lat,
  lng,
  name,
  onClick,
  children,
  ...pin
}: LocationMarkerProps) {
  const { t } = useTranslation()
  return (
    <MapMarker latitude={lat} longitude={lng} onClick={onClick}>
      <MarkerContent>
        <LocationPin {...pin} />
      </MarkerContent>
      <MarkerTooltip>
        <div className="text-sm font-medium">{name}</div>
        <div className="text-xs text-muted-foreground">
          {t(locationKindInfo(pin.kind).labelKey)}
          {pin.status !== undefined
            ? ` · ${t(siteStatusInfo(pin.status).labelKey)}`
            : ""}
        </div>
      </MarkerTooltip>
      {children}
    </MapMarker>
  )
}
