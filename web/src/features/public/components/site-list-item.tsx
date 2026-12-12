import { useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router"

import {
  Priority,
  SiteStatus,
  type PublicSite,
} from "@/gen/kakopomoci/v1/common_pb"
import { locationKindInfo } from "@/lib/domain"
import { Tx, useTx } from "@/lib/tx"
import { cn } from "@/lib/utils"

import { formatDistance } from "../format"
import { PriorityBadge, SiteStatusBadge } from "./badges"
import { UpdatedAt } from "./updated-at"

type Props = {
  site: PublicSite
  slug: string
  selected: boolean
  onSelect: (id: string) => void
  /** Show the highest need priority badge (donation lists). */
  showPriority?: boolean
}

/** SiteListItem is one card of the site list. The main area selects the site on the map. */
export function SiteListItem({
  site,
  slug,
  selected,
  onSelect,
  showPriority = false,
}: Props) {
  const { t } = useTranslation()
  const tx = useTx()
  const ref = useRef<HTMLLIElement>(null)
  const location = site.location
  const id = location?.id ?? ""

  // A marker click selects the item: bring it into view.
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView?.({ block: "nearest" })
  }, [selected])

  if (!location) return null
  const kind = locationKindInfo(location.kind)
  const KindIcon = kind.icon
  const hasStatus = site.status !== SiteStatus.UNSPECIFIED

  let capacity: string | null = null
  if (site.capacity !== undefined && site.occupancy !== undefined) {
    capacity = t("public:sites.capacity", {
      occupancy: site.occupancy,
      capacity: site.capacity,
    })
  } else if (site.capacity !== undefined) {
    capacity = t("public:sites.capacityOnly", { capacity: site.capacity })
  } else if (site.occupancy !== undefined) {
    capacity = t("public:sites.occupancyOnly", { occupancy: site.occupancy })
  }

  return (
    <li
      ref={ref}
      data-testid="site-list-item"
      data-site-id={id}
      data-selected={selected}
      className={cn(
        "flex flex-col gap-2 rounded-2xl border bg-card p-3 text-card-foreground transition-colors",
        selected && "border-primary ring-2 ring-primary/40"
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(id)}
        className="flex w-full flex-col gap-2 rounded-xl text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="flex items-start gap-2">
          <KindIcon
            className="mt-0.5 size-4 shrink-0"
            style={{ color: kind.color }}
            aria-hidden
          />
          <span className="flex min-w-0 flex-col">
            <span className="font-medium">
              <Tx>{location.name}</Tx>
            </span>
            <span className="text-xs text-muted-foreground">
              {t(kind.labelKey)}
              {location.isPermanent ? ` · ${t("public:sites.permanent")}` : ""}
            </span>
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          {hasStatus ? <SiteStatusBadge status={site.status} /> : null}
          {showPriority && site.highestPriority !== Priority.UNSPECIFIED ? (
            <PriorityBadge priority={site.highestPriority} />
          ) : null}
          {site.openRequestCount > 0 ? (
            <span className="text-xs text-muted-foreground">
              {t("public:sites.openNeeds", { count: site.openRequestCount })}
            </span>
          ) : null}
        </span>
        <span className="flex flex-col gap-0.5 text-sm text-muted-foreground">
          {location.address || location.city ? (
            <span>
              {tx([location.address, location.city].filter(Boolean).join(", "))}
            </span>
          ) : null}
          {capacity ? (
            <span data-testid="site-capacity">{capacity}</span>
          ) : null}
          {site.distanceM !== undefined ? (
            <span data-testid="site-distance">
              {t("public:sites.distance", {
                distance: formatDistance(site.distanceM),
              })}
            </span>
          ) : null}
          {site.publicNote ? (
            <span className="text-foreground">{tx(site.publicNote)}</span>
          ) : null}
        </span>
      </button>
      <div className="flex items-center justify-between gap-2">
        <UpdatedAt
          value={site.updatedAt}
          className="text-xs text-muted-foreground"
        />
        <Link
          to={`/v/${slug}/lokacija/${id}`}
          aria-label={`${t("public:sites.details")}: ${tx(location.name)}`}
          className="rounded-md text-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {t("public:sites.details")}
        </Link>
      </div>
    </li>
  )
}
