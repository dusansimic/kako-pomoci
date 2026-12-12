import { Phone } from "lucide-react"
import { useTranslation } from "react-i18next"

import type { PublicVolunteerNeed } from "@/gen/kakopomoci/v1/common_pb"
import { formatDateTime } from "@/lib/dates"
import { useTx } from "@/lib/tx"
import { usePrefs } from "@/stores/prefs"

import { telHref } from "../format"

const PHONE_RE = /^\+?[\d\s/().-]{6,}$/

/** VolunteerNeedItem shows what volunteers are needed: where, when, how many, contact. */
export function VolunteerNeedItem({
  need,
  locationName,
  onSelectLocation,
}: {
  need: PublicVolunteerNeed
  /** Overrides need.locationName (for example the site name). */
  locationName?: string
  onSelectLocation?: () => void
}) {
  const { t } = useTranslation()
  const tx = useTx()
  const script = usePrefs((s) => s.script)
  const where = locationName ?? need.locationName
  const starts = formatDateTime(need.startsAt, script)
  const ends = formatDateTime(need.endsAt, script)

  return (
    <li
      data-testid="volunteer-need-item"
      data-location-id={need.locationId ?? ""}
      className="flex flex-col gap-1.5 rounded-2xl border bg-card p-3"
    >
      <span className="font-medium">{tx(need.title)}</span>
      {need.description ? (
        <p className="text-sm">{tx(need.description)}</p>
      ) : null}
      <ul className="flex flex-col gap-0.5 text-sm text-muted-foreground">
        {where ? (
          <li>
            {onSelectLocation ? (
              <button
                type="button"
                onClick={onSelectLocation}
                className="rounded-md text-left underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
              >
                {t("public:help.volunteers.location", { name: tx(where) })}
              </button>
            ) : (
              t("public:help.volunteers.location", { name: tx(where) })
            )}
          </li>
        ) : null}
        {need.peopleNeeded !== undefined ? (
          <li>
            {t("public:help.volunteers.people", { count: need.peopleNeeded })}
          </li>
        ) : null}
        {need.skills.length > 0 ? (
          <li>
            {t("public:help.volunteers.skills", {
              skills: need.skills.map((s) => tx(s)).join(", "),
            })}
          </li>
        ) : null}
        {starts ? (
          <li>{t("public:help.volunteers.starts", { when: starts })}</li>
        ) : null}
        {ends ? (
          <li>{t("public:help.volunteers.ends", { when: ends })}</li>
        ) : null}
      </ul>
      {need.contact ? (
        PHONE_RE.test(need.contact) ? (
          <a
            href={telHref(need.contact)}
            className="inline-flex w-fit items-center gap-1 rounded-md text-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            <Phone className="size-3.5" aria-hidden />
            {need.contact}
          </a>
        ) : (
          <p className="text-sm">
            {t("public:help.volunteers.contact", { contact: tx(need.contact) })}
          </p>
        )
      ) : null}
    </li>
  )
}
