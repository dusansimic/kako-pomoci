import { Code, ConnectError } from "@connectrpc/connect"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, useParams } from "react-router"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { PublicEmergency } from "@/gen/kakopomoci/v1/common_pb"

import { useEmergency } from "../api"
import { EmptyState, ErrorState } from "./states"

/**
 * EmergencyBoundary loads the emergency of the :slug route param and renders children
 * only when it is loaded. It handles the loading, not found and error states.
 */
export function EmergencyBoundary({
  children,
}: {
  children: (emergency: PublicEmergency, slug: string) => ReactNode
}) {
  const { t } = useTranslation()
  const { slug = "" } = useParams()
  const query = useEmergency(slug)

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-4" data-testid="page-skeleton">
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-5 w-1/2" />
        <Skeleton className="h-32 w-full" />
      </div>
    )
  }
  if (query.isError) {
    const notFound = ConnectError.from(query.error).code === Code.NotFound
    if (notFound) {
      return (
        <EmptyState
          title={t("public:emergency.notFound.title")}
          text={t("public:emergency.notFound.text")}
          action={
            <Button render={<Link to="/" />} nativeButton={false}>
              {t("common:actions.goHome")}
            </Button>
          }
        />
      )
    }
    return (
      <ErrorState error={query.error} onRetry={() => void query.refetch()} />
    )
  }
  const emergency = query.data.emergency
  if (!emergency) {
    return <EmptyState title={t("public:emergency.notFound.title")} />
  }
  return <>{children(emergency, slug)}</>
}
