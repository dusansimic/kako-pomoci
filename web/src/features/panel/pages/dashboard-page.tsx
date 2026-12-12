import { useQuery } from "@connectrpc/connect-query"
import {
  Building2,
  ClipboardList,
  HandHeart,
  PackagePlus,
  Warehouse,
} from "lucide-react"
import { lazy, Suspense } from "react"
import { useTranslation } from "react-i18next"
import { Link, useSearchParams } from "react-router"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  EmptyState,
  PageHeader,
  PriorityBadge,
  QueryBoundary,
  SiteStatusBadge,
} from "@/features/panel/components/page-parts"
import { SimpleSelect } from "@/features/panel/components/simple-select"
import {
  PRIORITY_VALUES,
  SITE_STATUS_VALUES,
} from "@/features/panel/lib/labels"
import { EmergencyStatus } from "@/gen/kakopomoci/v1/common_pb"
import {
  EmergencyService,
  type GetStatsResponse,
} from "@/gen/kakopomoci/v1/emergency_pb"
import { useTx } from "@/lib/tx"

const DonationsChart = lazy(
  () => import("@/features/panel/components/donations-chart")
)

function StatCard({
  title,
  testId,
  children,
}: {
  title: string
  testId: string
  children: React.ReactNode
}) {
  return (
    <Card data-testid={testId}>
      <CardHeader>
        <CardDescription>{title}</CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

function Stats({ stats }: { stats: GetStatsResponse }) {
  const { t } = useTranslation()
  const byPriority = new Map(
    stats.openRequestsByPriority.map((p) => [p.priority, p.count])
  )
  const byStatus = new Map(stats.sitesByStatus.map((s) => [s.status, s.count]))
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title={t("panel:dashboard.openRequests")}
          testId="stat-open-requests"
        >
          <ul className="flex flex-col gap-1.5">
            {PRIORITY_VALUES.map((p) => (
              <li key={p} className="flex items-center justify-between">
                <PriorityBadge priority={p} />
                <span className="text-lg font-semibold tabular-nums">
                  {byPriority.get(p) ?? 0}
                </span>
              </li>
            ))}
          </ul>
        </StatCard>
        <StatCard
          title={t("panel:dashboard.donations24h")}
          testId="stat-donations-24h"
        >
          <span className="text-4xl font-semibold tabular-nums">
            {stats.donationsLast24h}
          </span>
        </StatCard>
        <StatCard title={t("panel:dashboard.sites")} testId="stat-sites">
          <ul className="flex flex-col gap-1.5">
            {SITE_STATUS_VALUES.map((s) => (
              <li key={s} className="flex items-center justify-between">
                <SiteStatusBadge status={s} />
                <span className="text-lg font-semibold tabular-nums">
                  {byStatus.get(s) ?? 0}
                </span>
              </li>
            ))}
          </ul>
        </StatCard>
        <StatCard
          title={t("panel:dashboard.openVolunteerNeeds")}
          testId="stat-volunteer-needs"
        >
          <span className="text-4xl font-semibold tabular-nums">
            {stats.openVolunteerNeeds}
          </span>
        </StatCard>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t("panel:dashboard.donationsPerDay")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Suspense fallback={<Skeleton className="h-64 w-full" />}>
            <DonationsChart
              data={stats.donationsByDay}
              label={t("panel:dashboard.donationEntries")}
            />
          </Suspense>
        </CardContent>
      </Card>
    </>
  )
}

function EmergencyDashboard({ id }: { id: string }) {
  const { t } = useTranslation()
  const stats = useQuery(EmergencyService.method.getStats, {
    emergencyId: id,
    days: 14,
  })
  const links = [
    { to: `/panel/v/${id}/lokacije`, key: "sites", icon: Building2 },
    { to: `/panel/v/${id}/potrebe`, key: "requests", icon: ClipboardList },
    { to: `/panel/v/${id}/prijem`, key: "intake", icon: PackagePlus },
    { to: `/panel/v/${id}/zalihe`, key: "stock", icon: Warehouse },
    { to: `/panel/v/${id}/volonteri`, key: "volunteers", icon: HandHeart },
  ]
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {links.map((l) => (
          <Button
            key={l.key}
            variant="outline"
            nativeButton={false}
            render={<Link to={l.to} />}
          >
            <l.icon /> {t(`panel:nav.${l.key}`)}
          </Button>
        ))}
      </div>
      <QueryBoundary query={stats}>
        {(data) => <Stats stats={data} />}
      </QueryBoundary>
    </div>
  )
}

/** DashboardPage: emergency picker and the dashboard of the selected emergency. Route /panel. */
export function DashboardPage() {
  const { t } = useTranslation()
  const tx = useTx()
  const [params, setParams] = useSearchParams()
  const list = useQuery(EmergencyService.method.list, { statuses: [] })

  return (
    <div>
      <PageHeader title={t("panel:pages.dashboard.title")} />
      <QueryBoundary query={list}>
        {(data) => {
          const emergencies = data.emergencies
          if (emergencies.length === 0)
            return (
              <EmptyState>
                {t("panel:dashboard.noEmergencies")}{" "}
                <Link className="underline" to="/panel/vanredne-situacije">
                  {t("panel:emergencies.create")}
                </Link>
              </EmptyState>
            )
          const requested = params.get("v")
          const selected =
            emergencies.find((e) => e.id === requested) ??
            emergencies.find((e) => e.status === EmergencyStatus.ACTIVE) ??
            emergencies[0]
          return (
            <div className="flex flex-col gap-4">
              <div className="max-w-md">
                <SimpleSelect
                  data-testid="emergency-picker"
                  aria-label={t("panel:dashboard.pickEmergency")}
                  value={selected.id}
                  onValueChange={(v) => setParams({ v })}
                  options={emergencies.map((e) => ({
                    value: e.id,
                    label: tx(e.title),
                  }))}
                />
              </div>
              <EmergencyDashboard key={selected.id} id={selected.id} />
            </div>
          )
        }}
      </QueryBoundary>
    </div>
  )
}
