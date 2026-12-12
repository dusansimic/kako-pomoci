import { Search, X } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useSearchParams } from "react-router"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  LocationKind,
  type PublicEmergency,
  type PublicSite,
} from "@/gen/kakopomoci/v1/common_pb"
import type { NeedMatch } from "@/gen/kakopomoci/v1/public_pb"
import { useTx } from "@/lib/tx"

import {
  HELP_KINDS,
  useNear,
  useSearchNeeds,
  useSites,
  useVolunteerNeeds,
} from "./api"
import { EmergencyBoundary } from "./components/emergency-boundary"
import { LazySiteMap } from "./components/lazy-site-map"
import { MapListLayout } from "./components/map-list-layout"
import { NearMeButton } from "./components/near-me-button"
import { NeedItem } from "./components/need-item"
import { BackLink } from "./components/page-header"
import { SiteList } from "./components/site-list"
import { EmptyState, ErrorState, ListSkeleton } from "./components/states"
import { VolunteerNeedItem } from "./components/volunteer-need-item"
import { formatDistance } from "./format"
import { sortMatches, sortSites } from "./sort"

type Tab = "donations" | "volunteers"
const TAB_PARAM = "tab"
const VOLUNTEERS_VALUE = "volonteri"

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(id)
  }, [value, ms])
  return debounced
}

function SiteLink({ match, slug }: { match: NeedMatch; slug: string }) {
  const { t } = useTranslation()
  const tx = useTx()
  const location = match.site?.location
  if (!location) return null
  return (
    <p className="text-sm text-muted-foreground">
      <Link
        to={`/v/${slug}/lokacija/${location.id}`}
        className="rounded-md font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        {t("public:help.donations.at", { name: tx(location.name) })}
      </Link>
      {match.site?.distanceM !== undefined
        ? ` · ${formatDistance(match.site.distanceM)}`
        : ""}
    </p>
  )
}

function HelpContent({
  emergency,
  slug,
}: {
  emergency: PublicEmergency
  slug: string
}) {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const tab: Tab =
    params.get(TAB_PARAM) === VOLUNTEERS_VALUE ? "volunteers" : "donations"
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [text, setText] = useState("")
  const query = useDebounced(text.trim(), 250)
  const near = useNear()

  const sitesQuery = useSites(emergency.id, HELP_KINDS, near)
  const allSites = useMemo(
    () => sitesQuery.data?.sites ?? [],
    [sitesQuery.data]
  )
  const donationSites = useMemo(
    () =>
      sortSites(
        allSites.filter((s) => s.location?.kind === LocationKind.DONATION_POINT)
      ),
    [allSites]
  )
  const searching = tab === "donations" && query.length > 0
  const search = useSearchNeeds(emergency.id, searching ? query : "", near)
  const matches = useMemo(
    () => sortMatches(search.data?.matches ?? []),
    [search.data]
  )

  const volunteers = useVolunteerNeeds(emergency.id)
  const volunteerNeeds = useMemo(
    () => volunteers.data?.needs ?? [],
    [volunteers.data]
  )
  const sitesById = useMemo(
    () => new Map(allSites.map((s) => [s.location?.id, s])),
    [allSites]
  )
  const volunteerSiteIds = useMemo(
    () => new Set(volunteerNeeds.map((n) => n.locationId)),
    [volunteerNeeds]
  )

  // Map markers follow the visible list.
  const mapSites = useMemo(() => {
    if (tab === "volunteers") {
      return allSites.filter(
        (s) =>
          s.location?.kind === LocationKind.VOLUNTEER_HUB ||
          volunteerSiteIds.has(s.location?.id)
      )
    }
    if (searching) {
      const seen = new Map<string, PublicSite>()
      for (const m of matches) {
        const id = m.site?.location?.id
        if (m.site && id && !seen.has(id)) seen.set(id, m.site)
      }
      return [...seen.values()]
    }
    return donationSites
  }, [tab, searching, allSites, donationSites, matches, volunteerSiteIds])

  const setTab = (value: Tab) => {
    setSelectedId(null)
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value === "volunteers") next.set(TAB_PARAM, VOLUNTEERS_VALUE)
        else next.delete(TAB_PARAM)
        return next
      },
      { replace: true }
    )
  }

  const toolbar = (
    <div className="flex flex-wrap items-center gap-3">
      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value as Tab)}
        className="gap-0"
      >
        <TabsList aria-label={t("public:pages.help.title")}>
          <TabsTrigger value="donations" data-testid="tab-donations">
            {t("public:help.tabs.donations")}
          </TabsTrigger>
          <TabsTrigger value="volunteers" data-testid="tab-volunteers">
            {t("public:help.tabs.volunteers")}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <NearMeButton />
    </div>
  )

  let list
  if (tab === "donations") {
    list = (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {t("public:help.donations.intro")}
        </p>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={100}
            aria-label={t("public:help.donations.searchLabel")}
            placeholder={t("public:help.donations.searchPlaceholder")}
            data-testid="search-input"
            className="pr-10 pl-9"
          />
          {text ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="absolute top-1/2 right-1 -translate-y-1/2"
              aria-label={t("public:help.donations.searchClear")}
              onClick={() => setText("")}
            >
              <X aria-hidden />
            </Button>
          ) : null}
        </div>
        {searching ? (
          search.isPending ? (
            <ListSkeleton rows={3} />
          ) : search.isError ? (
            <ErrorState
              error={search.error}
              onRetry={() => void search.refetch()}
            />
          ) : matches.length === 0 ? (
            <EmptyState
              title={t("public:help.donations.searchEmpty", { query })}
            />
          ) : (
            <>
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {t("public:help.donations.searchResults", {
                  count: matches.length,
                })}
              </p>
              <ul className="flex flex-col gap-3" data-testid="search-results">
                {matches.map((m) => (
                  <NeedItem
                    key={m.need?.requestId}
                    need={m.need!}
                    footer={<SiteLink match={m} slug={slug} />}
                  />
                ))}
              </ul>
            </>
          )
        ) : (
          <SiteList
            sites={donationSites}
            slug={slug}
            isPending={sitesQuery.isPending}
            error={sitesQuery.error}
            onRetry={() => void sitesQuery.refetch()}
            selectedId={selectedId}
            onSelect={setSelectedId}
            showPriority
          />
        )}
      </div>
    )
  } else {
    list = (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {t("public:help.volunteers.intro")}
        </p>
        {sitesQuery.isError ? (
          <ErrorState
            error={sitesQuery.error}
            onRetry={() => void sitesQuery.refetch()}
          />
        ) : volunteers.isError ? (
          <ErrorState
            error={volunteers.error}
            onRetry={() => void volunteers.refetch()}
          />
        ) : sitesQuery.isPending || volunteers.isPending ? (
          <ListSkeleton rows={3} />
        ) : volunteerNeeds.length === 0 ? (
          <EmptyState title={t("public:help.volunteers.empty")} />
        ) : (
          <ul className="flex flex-col gap-3" data-testid="volunteer-needs">
            {volunteerNeeds.map((need) => {
              const site = sitesById.get(need.locationId)
              return (
                <VolunteerNeedItem
                  key={need.id}
                  need={need}
                  locationName={site?.location?.name}
                  onSelectLocation={
                    site
                      ? () => setSelectedId(site.location?.id ?? null)
                      : undefined
                  }
                />
              )
            })}
          </ul>
        )}
      </div>
    )
  }

  return (
    <MapListLayout
      toolbar={toolbar}
      list={list}
      map={
        <LazySiteMap
          sites={mapSites}
          selectedId={selectedId}
          onSelect={setSelectedId}
          center={emergency.center}
          zoom={emergency.defaultZoom || undefined}
        />
      }
    />
  )
}

/** HelpPage is "I want to help": donation points and volunteer needs on a map and in a list. */
export function HelpPage() {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-4">
      <EmergencyBoundary>
        {(emergency, slug) => (
          <>
            <BackLink to={`/v/${slug}`}>{t("public:help.back")}</BackLink>
            <h1 className="text-2xl font-semibold">
              {t("public:pages.help.title")}
            </h1>
            <HelpContent emergency={emergency} slug={slug} />
          </>
        )}
      </EmergencyBoundary>
    </div>
  )
}
