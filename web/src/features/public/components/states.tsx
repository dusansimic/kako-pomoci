import { TriangleAlert } from "lucide-react"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessage } from "@/lib/errors"

/** ErrorState shows an error with a retry button. */
export function ErrorState({
  error,
  onRetry,
}: {
  error: unknown
  onRetry?: () => void
}) {
  const { t } = useTranslation()
  return (
    <div
      role="alert"
      data-testid="error-state"
      className="flex flex-col items-start gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4"
    >
      <div className="flex items-center gap-2 font-medium">
        <TriangleAlert className="size-4 text-destructive" aria-hidden />
        {t("public:state.error")}
      </div>
      <p className="text-sm text-muted-foreground">
        {error ? errorMessage(error, t) : t("public:state.errorText")}
      </p>
      {onRetry ? (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          {t("common:actions.retry")}
        </Button>
      ) : null}
    </div>
  )
}

/** EmptyState is a centered message with an optional action. */
export function EmptyState({
  title,
  text,
  action,
}: {
  title: string
  text?: string
  action?: ReactNode
}) {
  return (
    <div
      data-testid="empty-state"
      className="flex flex-col items-center gap-2 rounded-2xl border border-dashed p-8 text-center"
    >
      <p className="font-medium">{title}</p>
      {text ? <p className="text-sm text-muted-foreground">{text}</p> : null}
      {action}
    </div>
  )
}

/** ListSkeleton has the same height as list cards, so the page does not jump. */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  const { t } = useTranslation()
  return (
    <div
      data-testid="list-skeleton"
      role="status"
      aria-busy="true"
      aria-label={t("common:loading")}
      className="flex flex-col gap-3"
    >
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-28 w-full" />
      ))}
    </div>
  )
}
