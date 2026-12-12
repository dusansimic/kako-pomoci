import type { ComponentProps } from "react"

import { Map, MapControls } from "@/components/ui/map"
import { useGeo } from "@/stores/geo"

// OpenFreeMap styles. The dark style was checked with curl (HTTP 200).
export const MAP_STYLES = {
  light: "https://tiles.openfreemap.org/styles/liberty",
  dark: "https://tiles.openfreemap.org/styles/dark",
}

type AppMapProps = Omit<ComponentProps<typeof Map>, "styles"> & {
  /** Show the locate control. It stores the position in the geo store. */
  locate?: boolean
}

/**
 * AppMap is the map with the app defaults: OpenFreeMap styles, visible attribution,
 * zoom and locate controls. Import it with React.lazy (see lazy-map.tsx), never statically.
 */
export default function AppMap({
  children,
  locate = true,
  className = "h-full w-full",
  ...props
}: AppMapProps) {
  const setPosition = useGeo((s) => s.setPosition)

  return (
    <Map
      styles={MAP_STYLES}
      attributionControl={{ compact: false }}
      className={className}
      {...props}
    >
      <MapControls
        showZoom
        showLocate={locate}
        onLocate={(coords) =>
          setPosition({ lat: coords.latitude, lng: coords.longitude })
        }
      />
      {children}
    </Map>
  )
}
