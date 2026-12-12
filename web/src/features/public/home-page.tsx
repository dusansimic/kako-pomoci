import { Phone } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Link, Navigate } from "react-router"

import { Skeleton } from "@/components/ui/skeleton"
import {
  EmergencyStatus,
  type PublicLocation,
} from "@/gen/kakopomoci/v1/common_pb"
import { locationKindInfo } from "@/lib/domain"
import { Tx, useTx } from "@/lib/tx"

import { useEmergencies, usePermanentLocations } from "./api"
import { EmptyState, ErrorState } from "./components/states"
import { UpdatedAt } from "./components/updated-at"
import { telHref } from "./format"

function PermanentLocationCard({ location }: { location: PublicLocation }) {
  const { t } = useTranslation()
  const tx = useTx()
  const kind = locationKindInfo(location.kind)
  const Icon = kind.icon
  return (
    <li
      data-testid="permanent-location"
      className="flex flex-col gap-1 rounded-2xl border bg-card p-3"
    >
      <div className="flex items-start gap-2">
        <Icon
          className="mt-0.5 size-4 shrink-0"
          style={{ color: kind.color }}
          aria-hidden
        />
        <div className="flex flex-col">
          <span className="font-medium">
            <Tx>{location.name}</Tx>
          </span>
          <span className="text-xs text-muted-foreground">
            {t(kind.labelKey)}
          </span>
        </div>
      </div>
      {location.address || location.city ? (
        <p className="text-sm text-muted-foreground">
          {tx([location.address, location.city].filter(Boolean).join(", "))}
        </p>
      ) : null}
      {location.openingHours ? (
        <p className="text-sm">
          {t("public:location.hours")}: {tx(location.openingHours)}
        </p>
      ) : null}
      {location.phone ? (
        <a
          href={telHref(location.phone)}
          className="inline-flex w-fit items-center gap-1 rounded-md text-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <Phone className="size-3.5" aria-hidden />
          {location.phone}
        </a>
      ) : null}
    </li>
  )
}

function PermanentLocations() {
  const { t } = useTranslation()
  const query = usePermanentLocations()
  return (
    <section
      aria-labelledby="permanent-heading"
      className="flex flex-col gap-3"
      data-testid="permanent-locations"
    >
      <div>
        <h2 id="permanent-heading" className="text-xl font-semibold">
          {t("public:home.permanent.title")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("public:home.permanent.text")}
        </p>
      </div>
      {query.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.locations.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t("public:home.permanent.empty")}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {query.data.locations.map((location) => (
            <PermanentLocationCard key={location.id} location={location} />
          ))}
        </ul>
      )}
    </section>
  )
}

/** HomePage lists active emergencies. With exactly one, it goes straight to it. */
export function HomePage() {
  const { t } = useTranslation()
  const query = useEmergencies()
  const active =
    query.data?.emergencies.filter(
      (e) => e.status === EmergencyStatus.ACTIVE
    ) ?? []

  if (query.isSuccess && active.length === 1) {
    return <Navigate to={`/v/${active[0].slug}`} replace />
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-semibold">
            {t("public:pages.home.title")}
          </h1>
          <p className="text-muted-foreground">{t("public:home.intro")}</p>
        </div>
        {query.isPending ? (
          <div
            data-testid="list-skeleton"
            role="status"
            aria-busy="true"
            aria-label={t("common:loading")}
            className="grid gap-3 sm:grid-cols-2"
          >
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : query.isError ? (
          <ErrorState
            error={query.error}
            onRetry={() => void query.refetch()}
          />
        ) : active.length === 0 ? (
          <EmptyState
            title={t("public:home.empty.title")}
            text={t("public:home.empty.text")}
          />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {active.map((emergency) => (
              <li
                key={emergency.id}
                data-testid="emergency-card"
                data-slug={emergency.slug}
                className="relative flex flex-col gap-2 rounded-2xl border bg-card p-4 focus-within:ring-[3px] focus-within:ring-ring/50 hover:bg-accent/40"
              >
                <h2 className="text-lg font-semibold">
                  <Link
                    to={`/v/${emergency.slug}`}
                    className="outline-none after:absolute after:inset-0 after:rounded-2xl"
                  >
                    <Tx>{emergency.title}</Tx>
                  </Link>
                </h2>
                {emergency.summary ? (
                  <p className="text-sm text-muted-foreground">
                    <Tx>{emergency.summary}</Tx>
                  </p>
                ) : null}
                <UpdatedAt
                  value={emergency.updatedAt}
                  className="text-xs text-muted-foreground"
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      <PermanentLocations />
    </div>
  )
}
