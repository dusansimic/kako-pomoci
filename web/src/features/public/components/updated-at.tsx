import type { Timestamp } from "@bufbuild/protobuf/wkt"
import { useTranslation } from "react-i18next"

import { formatRelative, toDate } from "@/lib/dates"
import { usePrefs } from "@/stores/prefs"

/** UpdatedAt renders "Ažurirano pre 5 minuta". It renders nothing without a date. */
export function UpdatedAt({
  value,
  className,
}: {
  value: Timestamp | undefined
  className?: string
}) {
  const { t } = useTranslation()
  const script = usePrefs((s) => s.script)
  const date = toDate(value)
  if (!date) return null
  return (
    <time dateTime={date.toISOString()} className={className}>
      {t("common:time.updated", { when: formatRelative(date, script) })}
    </time>
  )
}
