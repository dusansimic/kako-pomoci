import { create } from "@bufbuild/protobuf"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import {
  LocationKind,
  PublicSiteSchema,
  SiteStatus,
  type PublicEmergency,
  type PublicSite,
} from "@/gen/kakopomoci/v1/common_pb"
import { locationKindInfo } from "@/lib/domain"
import { cn } from "@/lib/utils"

import {
  NEED_HELP_KINDS,
  useNear,
  usePermanentLocations,
  useSites,
} from "./api"
import { EmergencyBoundary } from "./components/emergency-boundary"
import { LazySiteMap } from "./components/lazy-site-map"
import { MapListLayout } from "./components/map-list-layout"
import { NearMeButton } from "./components/near-me-button"
import { BackLink } from "./components/page-header"
import { SiteList } from "./components/site-list"
import { kindSlug } from "./format"

/** KindFilter is a row of toggle chips. No chip selected means all kinds. */
function KindFilter({
  selected,
  onToggle,
  onReset,
}: {
  selected: LocationKind[]
  onToggle: (kind: LocationKind) => void
  onReset: () => void
}) {
  const { t } = useTranslation()
  const chip = (active: boolean) =>
    cn("rounded-4xl", active && "ring-2 ring-primary/30")
  return (
    <div
      role="group"
      aria-label={t("public:needHelp.filterLabel")}
      className="flex flex-wrap gap-2"
    >
      <Button
        type="button"
        size="sm"
        variant={selected.length === 0 ? "default" : "outline"}
        aria-pressed={selected.length === 0}
        onClick={onReset}
        data-testid="kind-filter-all"
        className={chip(selected.length === 0)}
      >
        {t("public:needHelp.filterAll")}
      </Button>
      {NEED_HELP_KINDS.map((kind) => {
        const info = locationKindInfo(kind)
        const Icon = info.icon
        const active = selected.includes(kind)
        return (
          <Button
            key={kind}
            type="button"
            size="sm"
            variant={active ? "default" : "outline"}
            aria-pressed={active}
            onClick={() => onToggle(kind)}
            data-testid={`kind-filter-${kindSlug(kind)}`}
            className={chip(active)}
          >
            <Icon aria-hidden data-icon="inline-start" />
            {t(info.labelKey)}
          </Button>
        )
      })}
    </div>
  )
}

function NeedHelpContent({
  emergency,
  slug,
}: {
  emergency: PublicEmergency
  slug: string
}) {
  const { t } = useTranslation()
  const [kinds, setKinds] = useState<LocationKind[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const near = useNear()
  const sitesQuery = useSites(emergency.id, NEED_HELP_KINDS, near)
  const permanent = usePermanentLocations()

  // Permanent locations (hospitals...) are part of the list even if the server did not
  // attach them to this emergency. Attached ones come from the sites query.
  const sites = useMemo(() => {
    const list: PublicSite[] = [...(sitesQuery.data?.sites ?? [])]
    const known = new Set(list.map((s) => s.location?.id))
    for (const location of permanent.data?.locations ?? []) {
      if (known.has(location.id) || !NEED_HELP_KINDS.includes(location.kind))
        continue
      list.push(
        create(PublicSiteSchema, {
          emergencyId: emergency.id,
          location,
          status: SiteStatus.UNSPECIFIED,
        })
      )
    }
    return list
  }, [sitesQuery.data, permanent.data, emergency.id])

  const visible = useMemo(
    () =>
      sites.filter(
        (s) =>
          s.location && (kinds.length === 0 || kinds.includes(s.location.kind))
      ),
    [sites, kinds]
  )

  const toggle = (kind: LocationKind) =>
    setKinds((prev) =>
      prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]
    )
  const reset = () => setKinds([])

  return (
    <MapListLayout
      toolbar={
        <div className="flex flex-col gap-3">
          <KindFilter selected={kinds} onToggle={toggle} onReset={reset} />
          <NearMeButton />
        </div>
      }
      list={
        <SiteList
          sites={visible}
          slug={slug}
          isPending={sitesQuery.isPending}
          error={sitesQuery.error}
          onRetry={() => void sitesQuery.refetch()}
          selectedId={selectedId}
          onSelect={setSelectedId}
          emptyAction={
            kinds.length > 0 ? (
              <Button type="button" variant="outline" size="sm" onClick={reset}>
                {t("public:sites.empty.reset")}
              </Button>
            ) : undefined
          }
        />
      }
      map={
        <LazySiteMap
          sites={visible}
          selectedId={selectedId}
          onSelect={setSelectedId}
          center={emergency.center}
          zoom={emergency.defaultZoom || undefined}
        />
      }
    />
  )
}

/** NeedHelpPage is "I need help": shelters, hospitals, medical and distribution points. */
export function NeedHelpPage() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-4">
      <EmergencyBoundary>
        {(emergency, slug) => (
          <>
            <BackLink to={`/v/${slug}`}>{t("public:help.back")}</BackLink>
            <div>
              <h1 className="text-2xl font-semibold">
                {t("public:pages.needHelp.title")}
              </h1>
              <p className="text-sm text-muted-foreground">
                {t("public:needHelp.intro")}
              </p>
            </div>
            <NeedHelpContent emergency={emergency} slug={slug} />
          </>
        )}
      </EmergencyBoundary>
    </div>
  )
}
