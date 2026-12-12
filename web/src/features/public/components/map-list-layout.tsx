import { List, Map as MapIcon } from "lucide-react"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { useMediaQuery } from "../use-media-query"

type Props = {
  /** Content above the list and map (filters, search, near me). */
  toolbar?: ReactNode
  /** The list column. */
  list: ReactNode
  /** The map. It is mounted only when visible, so MapLibre does not load on a phone list view. */
  map: ReactNode
}

/**
 * MapListLayout is the split view of the store-locator pattern. On a wide screen the list
 * and the map are side by side. On a phone the list is the default and a toggle shows the map.
 * The heights are fixed by CSS, so nothing jumps while data loads.
 */
export function MapListLayout({ toolbar, list, map }: Props) {
  const { t } = useTranslation()
  const [view, setView] = useState<"list" | "map">("list")
  const wide = useMediaQuery("(min-width: 768px)")
  const showMap = wide || view === "map"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        {toolbar}
        <div
          role="group"
          aria-label={t("public:sites.viewLabel")}
          className="inline-flex gap-1 md:hidden"
        >
          <Button
            type="button"
            size="sm"
            variant={view === "list" ? "default" : "outline"}
            aria-pressed={view === "list"}
            onClick={() => setView("list")}
            data-testid="view-list"
          >
            <List aria-hidden data-icon="inline-start" />
            {t("public:sites.viewList")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={view === "map" ? "default" : "outline"}
            aria-pressed={view === "map"}
            onClick={() => setView("map")}
            data-testid="view-map"
          >
            <MapIcon aria-hidden data-icon="inline-start" />
            {t("public:sites.viewMap")}
          </Button>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-[minmax(20rem,26rem)_1fr]">
        <section
          aria-label={t("public:sites.listLabel")}
          className={cn(
            "min-w-0 md:max-h-[calc(100svh-14rem)] md:overflow-y-auto md:pr-1",
            view === "map" && "hidden md:block"
          )}
        >
          {list}
        </section>
        <section
          aria-label={t("public:sites.mapLabel")}
          className={cn(
            "h-[65svh] min-h-80 overflow-hidden rounded-2xl border md:sticky md:top-4 md:h-[calc(100svh-14rem)]",
            view === "list" && "hidden md:block"
          )}
        >
          {showMap ? map : null}
        </section>
      </div>
    </div>
  )
}
