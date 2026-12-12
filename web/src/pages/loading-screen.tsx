import { useTranslation } from "react-i18next"

/** LoadingScreen is shown while the router loads the first page (guards run there). */
export function LoadingScreen() {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      className="flex min-h-svh items-center justify-center text-muted-foreground"
    >
      {t("common:loading")}
    </div>
  )
}
