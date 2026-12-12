import { lazy, Suspense, type ComponentProps } from "react"

import { Skeleton } from "@/components/ui/skeleton"

// The map code (mapcn + MapLibre) loads on demand and stays out of the main bundle.
// It is the same lazy split as components/map/lazy-map.tsx, one level up: the markers
// import the map module, so they must be in the lazy chunk too.
const SiteMap = lazy(() => import("./site-map"))

/** LazySiteMap loads the site map on first render. */
export function LazySiteMap(props: ComponentProps<typeof SiteMap>) {
  return (
    <Suspense fallback={<Skeleton className="h-full min-h-64 w-full" />}>
      <SiteMap {...props} />
    </Suspense>
  )
}
