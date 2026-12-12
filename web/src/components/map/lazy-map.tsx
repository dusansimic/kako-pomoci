import { lazy, Suspense, type ComponentProps } from "react"

import { Skeleton } from "@/components/ui/skeleton"

// The map (and MapLibre) loads on demand, so the public bundle stays small.
const AppMap = lazy(() => import("@/components/map/app-map"))

/** LazyMap loads the map code on first render and shows a skeleton meanwhile. */
export function LazyMap(props: ComponentProps<typeof AppMap>) {
  return (
    <Suspense fallback={<Skeleton className="h-full min-h-64 w-full" />}>
      <AppMap {...props} />
    </Suspense>
  )
}
