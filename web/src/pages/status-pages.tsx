import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, isRouteErrorResponse, useRouteError } from "react-router"

import { Button } from "@/components/ui/button"
import {
  isChunkLoadError,
  reloadedRecently,
  reloadOnceForChunkError,
} from "@/lib/chunk-reload"
import { errorMessage } from "@/lib/errors"

function StatusPage({
  code,
  title,
  text,
  action,
}: {
  code?: string
  title: string
  text: string
  action?: React.ReactNode
}) {
  const { t } = useTranslation()
  return (
    <section
      className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center"
      role="alert"
    >
      {code ? (
        <p className="text-5xl font-semibold text-muted-foreground">{code}</p>
      ) : null}
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-muted-foreground">{text}</p>
      {action ?? (
        <Button render={<Link to="/" />} nativeButton={false}>
          {t("common:actions.goHome")}
        </Button>
      )}
    </section>
  )
}

export function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <StatusPage
      code="404"
      title={t("common:errors.notFound.title")}
      text={t("common:errors.notFound.text")}
    />
  )
}

export function ForbiddenPage() {
  const { t } = useTranslation()
  return (
    <StatusPage
      code="403"
      title={t("common:errors.forbidden.title")}
      text={t("common:errors.forbidden.text")}
    />
  )
}

/** ChunkError handles a lazy chunk that failed to load: one automatic reload, then a button. */
function ChunkError() {
  const { t } = useTranslation()
  // Read once at mount: the effect below sets the guard.
  const [blocked] = useState(reloadedRecently)
  useEffect(() => {
    if (!blocked) reloadOnceForChunkError()
  }, [blocked])
  if (!blocked) {
    return (
      <StatusPage
        title={t("common:errors.chunk.title")}
        text={t("common:errors.chunk.reloading")}
        action={<span />}
      />
    )
  }
  return (
    <StatusPage
      title={t("common:errors.chunk.title")}
      text={t("common:errors.chunk.failed")}
      action={
        <Button onClick={() => window.location.reload()}>
          {t("common:errors.chunk.reload")}
        </Button>
      }
    />
  )
}

/** RouteError is the errorElement of the router. */
export function RouteError() {
  const { t } = useTranslation()
  const error = useRouteError()
  if (isChunkLoadError(error)) return <ChunkError />
  if (isRouteErrorResponse(error)) {
    if (error.status === 404) return <NotFoundPage />
    if (error.status === 403) return <ForbiddenPage />
  }
  return (
    <StatusPage
      title={t("common:errors.title")}
      text={errorMessage(error, t)}
      action={
        <Button onClick={() => window.location.reload()}>
          {t("common:actions.retry")}
        </Button>
      }
    />
  )
}
