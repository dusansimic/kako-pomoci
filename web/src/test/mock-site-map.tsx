import type { ComponentProps } from "react"

import type SiteMap from "@/features/public/components/site-map"

/**
 * Test double for the lazy site map. MapLibre needs WebGL, so tests use this instead.
 * It renders one button per site with the same test ids as the real markers.
 * Use: vi.mock("@/features/public/components/lazy-site-map", () => import("@/test/mock-site-map"))
 */
export function LazySiteMap({
  sites,
  selectedId,
  onSelect,
}: ComponentProps<typeof SiteMap>) {
  return (
    <div data-testid="map-mock">
      {sites.map((site) => {
        const id = site.location?.id ?? ""
        return (
          <button
            key={id}
            type="button"
            data-testid="site-marker"
            data-site-id={id}
            data-selected={id === selectedId}
            onClick={() => onSelect(id)}
          >
            {`marker ${site.location?.name}`}
          </button>
        )
      })}
    </div>
  )
}
