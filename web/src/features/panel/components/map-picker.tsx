import { useEffect } from "react"

import { LazyMap } from "@/components/map/lazy-map"
import { LocationPin } from "@/components/map/location-marker"
import { MapMarker, MarkerContent, useMap } from "@/components/ui/map"
import { roundCoordinate } from "@/features/panel/lib/format"
import { LocationKind } from "@/gen/kakopomoci/v1/common_pb"

export type Point = { lat: number; lng: number }

function PickerEvents({
  value,
  onPick,
}: {
  value: Point | null
  onPick: (point: Point) => void
}) {
  const { map } = useMap()

  // A click on the map moves the marker.
  useEffect(() => {
    if (!map) return
    const handler = (e: { lngLat: { lat: number; lng: number } }) =>
      onPick({
        lat: roundCoordinate(e.lngLat.lat),
        lng: roundCoordinate(e.lngLat.lng),
      })
    map.on("click", handler)
    return () => {
      map.off("click", handler)
    }
  }, [map, onPick])

  // When the position is typed in the inputs and is out of view, pan there.
  useEffect(() => {
    if (!map || !value) return
    if (!map.getBounds().contains([value.lng, value.lat]))
      map.easeTo({ center: [value.lng, value.lat], duration: 400 })
  }, [map, value])

  return null
}

type Props = {
  /** Current position, or null when the inputs are empty or not valid. */
  value: Point | null
  onChange: (point: Point) => void
  /** Initial view of the map. */
  center: Point
  zoom: number
  kind?: LocationKind
  className?: string
}

/**
 * MapPicker is a map with one draggable marker. A click on the map also places the marker.
 * The lat/lng inputs of the form stay in sync through value and onChange.
 */
export function MapPicker({
  value,
  onChange,
  center,
  zoom,
  kind = LocationKind.OTHER,
  className = "h-64 w-full overflow-hidden rounded-lg border",
}: Props) {
  return (
    <div className={className} data-testid="map-picker">
      <LazyMap
        center={[value?.lng ?? center.lng, value?.lat ?? center.lat]}
        zoom={zoom}
      >
        <PickerEvents value={value} onPick={onChange} />
        {value ? (
          <MapMarker
            latitude={value.lat}
            longitude={value.lng}
            draggable
            onDragEnd={(p) =>
              onChange({
                lat: roundCoordinate(p.lat),
                lng: roundCoordinate(p.lng),
              })
            }
          >
            <MarkerContent>
              <LocationPin kind={kind} />
            </MarkerContent>
          </MapMarker>
        ) : null}
      </LazyMap>
    </div>
  )
}
