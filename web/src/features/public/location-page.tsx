import { Code, ConnectError } from "@connectrpc/connect"
import { Clock, Globe, Mail, MapPin, Navigation, Phone } from "lucide-react"
import { useMemo, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, useParams } from "react-router"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Priority,
  SiteStatus,
  type PublicLocation,
  type PublicSite,
  type PublicSupplyNeed,
  type PublicVolunteerNeed,
} from "@/gen/kakopomoci/v1/common_pb"
import { comparePriority, locationKindInfo, priorityInfo } from "@/lib/domain"
import { Tx, useTx } from "@/lib/tx"

import { useLocationDetail, usePermanentLocations } from "./api"
import { SiteStatusBadge } from "./components/badges"
import { EmergencyBoundary } from "./components/emergency-boundary"
import { NeedItem } from "./components/need-item"
import { BackLink } from "./components/page-header"
import { EmptyState, ErrorState } from "./components/states"
import { UpdatedAt } from "./components/updated-at"
import { VolunteerNeedItem } from "./components/volunteer-need-item"
import { mapsDirectionsUrl, telHref } from "./format"
import { groupByPriority } from "./sort"

function InfoRow({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span className="mt-0.5 text-muted-foreground">{icon}</span>
      <span className="min-w-0 break-words">{children}</span>
    </li>
  )
}

const LINK_CLASS =
  "rounded-md font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"

function safeWebsite(url: string): string | null {
  try {
    const parsed = new URL(url.includes("://") ? url : `https://${url}`)
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.href
      : null
  } catch {
    return null
  }
}

function LocationView({
  slug,
  location,
  site,
  needs,
  volunteerNeeds,
}: {
  slug: string
  location: PublicLocation
  site?: PublicSite
  needs: PublicSupplyNeed[]
  volunteerNeeds: PublicVolunteerNeed[]
}) {
  const { t } = useTranslation()
  const tx = useTx()
  const kind = locationKindInfo(location.kind)
  const KindIcon = kind.icon
  const groups = useMemo(() => groupByPriority(needs), [needs])
  const pos = location.position
  const website = location.website ? safeWebsite(location.website) : null
  const hasStatus = site && site.status !== SiteStatus.UNSPECIFIED

  let capacity: string | null = null
  if (site?.capacity !== undefined && site.occupancy !== undefined) {
    capacity = t("public:sites.capacity", {
      occupancy: site.occupancy,
      capacity: site.capacity,
    })
  } else if (site?.capacity !== undefined) {
    capacity = t("public:sites.capacityOnly", { capacity: site.capacity })
  } else if (site?.occupancy !== undefined) {
    capacity = t("public:sites.occupancyOnly", { occupancy: site.occupancy })
  }

  return (
    <div className="flex flex-col gap-6">
      <BackLink to={`/v/${slug}`}>{t("public:location.back")}</BackLink>
      <header className="flex flex-col gap-2">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <KindIcon
            className="size-4"
            style={{ color: kind.color }}
            aria-hidden
          />
          {t(kind.labelKey)}
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">
          <Tx>{location.name}</Tx>
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          {hasStatus ? <SiteStatusBadge status={site.status} /> : null}
          {capacity ? (
            <span className="text-sm" data-testid="site-capacity">
              {capacity}
            </span>
          ) : null}
        </div>
        {site?.publicNote ? (
          <p className="rounded-2xl bg-muted p-3 text-sm">
            {tx(site.publicNote)}
          </p>
        ) : null}
        <UpdatedAt
          value={site?.updatedAt}
          className="text-xs text-muted-foreground"
        />
      </header>

      <section aria-label={t("public:pages.location.title")}>
        <ul className="flex flex-col gap-2 text-sm">
          {location.address || location.city ? (
            <InfoRow icon={<MapPin className="size-4" aria-hidden />}>
              <span className="sr-only">{t("public:location.address")}: </span>
              {tx([location.address, location.city].filter(Boolean).join(", "))}
            </InfoRow>
          ) : null}
          {location.openingHours ? (
            <InfoRow icon={<Clock className="size-4" aria-hidden />}>
              {t("public:location.hours")}: {tx(location.openingHours)}
            </InfoRow>
          ) : null}
          {location.phone ? (
            <InfoRow icon={<Phone className="size-4" aria-hidden />}>
              <a
                href={telHref(location.phone)}
                data-testid="location-phone"
                className={LINK_CLASS}
              >
                {location.phone}
              </a>
            </InfoRow>
          ) : null}
          {location.email ? (
            <InfoRow icon={<Mail className="size-4" aria-hidden />}>
              <a href={`mailto:${location.email}`} className={LINK_CLASS}>
                {location.email}
              </a>
            </InfoRow>
          ) : null}
          {website ? (
            <InfoRow icon={<Globe className="size-4" aria-hidden />}>
              <a
                href={website}
                target="_blank"
                rel="noopener noreferrer"
                className={LINK_CLASS}
              >
                {location.website}
              </a>
            </InfoRow>
          ) : null}
        </ul>
        {location.description ? (
          <p className="mt-3 max-w-prose text-sm whitespace-pre-line">
            <Tx>{location.description}</Tx>
          </p>
        ) : null}
        {pos ? (
          <Button
            className="mt-4"
            size="lg"
            nativeButton={false}
            render={
              <a
                href={mapsDirectionsUrl(pos.lat, pos.lng)}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="open-in-maps"
              />
            }
          >
            <Navigation aria-hidden data-icon="inline-start" />
            {t("public:location.openInMaps")}
          </Button>
        ) : null}
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="needs-heading">
        <h2 id="needs-heading" className="text-xl font-semibold">
          {t("public:location.needs.title")}
        </h2>
        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("public:location.needs.empty")}
          </p>
        ) : (
          groups.map((group) => (
            <div
              key={group.priority}
              data-testid="need-group"
              data-priority={Priority[group.priority].toLowerCase()}
              className="flex flex-col gap-2"
            >
              <h3 className="text-sm font-semibold text-muted-foreground">
                {t(priorityInfo(group.priority).labelKey)} ({group.needs.length}
                )
              </h3>
              <ul className="flex flex-col gap-2">
                {group.needs.map((need) => (
                  <NeedItem key={need.requestId} need={need} />
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      {volunteerNeeds.length > 0 ? (
        <section
          className="flex flex-col gap-3"
          aria-labelledby="volunteers-heading"
        >
          <h2 id="volunteers-heading" className="text-xl font-semibold">
            {t("public:location.volunteers.title")}
          </h2>
          <ul className="flex flex-col gap-2">
            {volunteerNeeds.map((need) => (
              <VolunteerNeedItem key={need.id} need={need} locationName="" />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

/** PermanentFallback shows a permanent location that is not attached to this emergency. */
function PermanentFallback({ slug, id }: { slug: string; id: string }) {
  const query = usePermanentLocations()
  const location = query.data?.locations.find((l) => l.id === id)
  if (query.isPending) return <Skeleton className="h-40 w-full" />
  if (query.isError)
    return (
      <ErrorState error={query.error} onRetry={() => void query.refetch()} />
    )
  if (!location) return <LocationNotFound slug={slug} />
  return (
    <LocationView
      slug={slug}
      location={location}
      needs={[]}
      volunteerNeeds={[]}
    />
  )
}

function LocationNotFound({ slug }: { slug: string }) {
  const { t } = useTranslation()
  return (
    <EmptyState
      title={t("public:location.notFound.title")}
      text={t("public:location.notFound.text")}
      action={
        <Button render={<Link to={`/v/${slug}`} />} nativeButton={false}>
          {t("public:emergency.back")}
        </Button>
      }
    />
  )
}

function LocationContent({
  emergencyId,
  slug,
}: {
  emergencyId: string
  slug: string
}) {
  const { id = "" } = useParams()
  const query = useLocationDetail(emergencyId, id)

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-4" data-testid="page-skeleton">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }
  if (query.isError) {
    if (ConnectError.from(query.error).code === Code.NotFound) {
      return <PermanentFallback slug={slug} id={id} />
    }
    return (
      <ErrorState error={query.error} onRetry={() => void query.refetch()} />
    )
  }
  const { site, needs, volunteerNeeds } = query.data
  if (!site?.location) return <LocationNotFound slug={slug} />
  const sorted = [...needs].sort((a, b) =>
    comparePriority(a.priority, b.priority)
  )
  return (
    <LocationView
      slug={slug}
      location={site.location}
      site={site}
      needs={sorted}
      volunteerNeeds={volunteerNeeds}
    />
  )
}

/** LocationPage is the detail of one site: status, contact, needed supplies and volunteer needs. */
export function LocationPage() {
  return (
    <EmergencyBoundary>
      {(emergency, slug) => (
        <LocationContent emergencyId={emergency.id} slug={slug} />
      )}
    </EmergencyBoundary>
  )
}
