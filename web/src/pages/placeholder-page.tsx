import { useTranslation } from "react-i18next"

/** PlaceholderPage is a stub that later phases replace. titleKey is a full key, for example "panel:pages.sites.title". */
export function PlaceholderPage({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation()
  return (
    <section className="flex flex-col gap-2">
      <h1 className="text-2xl font-semibold">{t(titleKey)}</h1>
      <p className="text-muted-foreground">{t("common:soon")}</p>
    </section>
  )
}
