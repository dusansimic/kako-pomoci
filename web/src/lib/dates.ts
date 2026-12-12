import { timestampDate, type Timestamp } from "@bufbuild/protobuf/wkt"
import { format, formatDistanceToNow, type Locale } from "date-fns"
import { sr } from "date-fns/locale/sr"
import { srLatn } from "date-fns/locale/sr-Latn"

import type { Script } from "@/lib/translit"

export type DateInput = Date | Timestamp | number | string | null | undefined

/** dateLocale returns the date-fns locale for the script. */
export function dateLocale(script: Script): Locale {
  return script === "sr-Cyrl" ? sr : srLatn
}

/** toDate converts any date input to a Date. Returns null for empty or invalid input. */
export function toDate(input: DateInput): Date | null {
  if (input === null || input === undefined) return null
  let date: Date
  if (input instanceof Date) date = input
  else if (typeof input === "number" || typeof input === "string")
    date = new Date(input)
  else date = timestampDate(input)
  return Number.isNaN(date.getTime()) ? null : date
}

/** formatRelative returns text like "pre 5 minuta". Returns "" for empty input. */
export function formatRelative(input: DateInput, script: Script): string {
  const date = toDate(input)
  if (!date) return ""
  return formatDistanceToNow(date, {
    addSuffix: true,
    locale: dateLocale(script),
  })
}

/** formatDateTime returns text like "12.12.2026. 14:30". Returns "" for empty input. */
export function formatDateTime(input: DateInput, script: Script): string {
  const date = toDate(input)
  if (!date) return ""
  return format(date, "dd.MM.yyyy. HH:mm", { locale: dateLocale(script) })
}
