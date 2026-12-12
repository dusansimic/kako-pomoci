import type { ConnectError } from "@connectrpc/connect"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  EMERGENCY_STATUS_CLASS,
  EMERGENCY_STATUS_KEYS,
  REQUEST_STATUS_KEYS,
  VOLUNTEER_STATUS_KEYS,
} from "@/features/panel/lib/labels"
import { panelErrorMessage } from "@/features/panel/lib/errors"
import {
  EmergencyStatus,
  Priority,
  RequestStatus,
  SiteStatus,
  VolunteerNeedStatus,
} from "@/gen/kakopomoci/v1/common_pb"
import { priorityInfo, siteStatusInfo } from "@/lib/domain"
import { cn } from "@/lib/utils"

/** PageHeader is the title row of a panel page with optional actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description ? (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  )
}

/** QueryError shows a failed query with a retry button. */
export function QueryError({
  error,
  onRetry,
}: {
  error: ConnectError | Error | null
  onRetry?: () => void
}) {
  const { t } = useTranslation()
  return (
    <Alert variant="destructive" data-testid="query-error">
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
        <span>{panelErrorMessage(error, t)}</span>
        {onRetry ? (
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t("common:actions.retry")}
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}

export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-busy>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
      {children}
    </p>
  )
}

type QueryLike<T> = {
  isPending: boolean
  isError: boolean
  error: ConnectError | null
  data: T | undefined
  refetch: () => unknown
}

/** QueryBoundary renders a skeleton while loading, an error with retry, or the children with the data. */
export function QueryBoundary<T>({
  query,
  children,
}: {
  query: QueryLike<T>
  children: (data: T) => ReactNode
}) {
  if (query.isPending) return <TableSkeleton />
  if (query.isError || query.data === undefined)
    return (
      <QueryError error={query.error} onRetry={() => void query.refetch()} />
    )
  return <>{children(query.data)}</>
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const { t } = useTranslation()
  const info = priorityInfo(priority)
  return (
    <Badge variant="secondary" className={cn(info.badgeClass)}>
      {t(`common:${info.labelKey}`)}
    </Badge>
  )
}

export function SiteStatusBadge({ status }: { status: SiteStatus }) {
  const { t } = useTranslation()
  const info = siteStatusInfo(status)
  return (
    <Badge variant="secondary" className={cn(info.badgeClass)}>
      {t(`common:${info.labelKey}`)}
    </Badge>
  )
}

export function EmergencyStatusBadge({ status }: { status: EmergencyStatus }) {
  const { t } = useTranslation()
  return (
    <Badge variant="secondary" className={EMERGENCY_STATUS_CLASS[status]}>
      {t(EMERGENCY_STATUS_KEYS[status])}
    </Badge>
  )
}

export function RequestStatusBadge({ status }: { status: RequestStatus }) {
  const { t } = useTranslation()
  return (
    <Badge variant={status === RequestStatus.OPEN ? "default" : "secondary"}>
      {t(REQUEST_STATUS_KEYS[status])}
    </Badge>
  )
}

export function VolunteerStatusBadge({
  status,
}: {
  status: VolunteerNeedStatus
}) {
  const { t } = useTranslation()
  return (
    <Badge
      variant={status === VolunteerNeedStatus.OPEN ? "default" : "secondary"}
    >
      {t(VOLUNTEER_STATUS_KEYS[status])}
    </Badge>
  )
}
