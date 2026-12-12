import { useTranslation } from "react-i18next"
import { Link, isRouteErrorResponse, useRouteError } from "react-router"

import { Button } from "@/components/ui/button"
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

/** RouteError is the errorElement of the router. */
export function RouteError() {
  const { t } = useTranslation()
  const error = useRouteError()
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
