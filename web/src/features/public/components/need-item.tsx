import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import { Progress } from "@/components/ui/progress"
import { Priority, type PublicSupplyNeed } from "@/gen/kakopomoci/v1/common_pb"
import { priorityInfo } from "@/lib/domain"
import { useTx } from "@/lib/tx"

import { progressPercent } from "../format"
import { PriorityBadge } from "./badges"

/** formatQuantity trims a decimal string: "10.500" becomes "10.5", "100.000" becomes "100". */
export function formatQuantity(value: string | undefined): string {
  if (value === undefined || value === "") return ""
  const n = Number(value)
  if (Number.isNaN(n)) return value
  return String(Math.round(n * 1000) / 1000).replace(".", ",")
}

/** NeedItem is one needed supply with priority, quantities and a progress bar. */
export function NeedItem({
  need,
  footer,
  showPriority = true,
}: {
  need: PublicSupplyNeed
  /** Extra content, for example the site name in search results. */
  footer?: ReactNode
  showPriority?: boolean
}) {
  const { t } = useTranslation()
  const tx = useTx()
  const percent = progressPercent(need.progress)
  const received = formatQuantity(need.quantityReceived)
  const needed = formatQuantity(need.quantityNeeded)
  const unit = tx(need.unit)

  return (
    <li
      data-testid="need-item"
      data-priority={(Priority[need.priority] ?? "unspecified").toLowerCase()}
      className="flex flex-col gap-2 rounded-2xl border bg-card p-3"
      style={{
        borderLeftColor: priorityInfo(need.priority).color,
        borderLeftWidth: 4,
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{tx(need.itemName)}</span>
        {showPriority ? <PriorityBadge priority={need.priority} /> : null}
      </div>
      {needed ? (
        <p className="text-sm text-muted-foreground">
          {t("public:location.needs.received", { received, needed, unit })}
        </p>
      ) : received && received !== "0" ? (
        <p className="text-sm text-muted-foreground">
          {t("public:location.needs.receivedOnly", { received, unit })}
        </p>
      ) : null}
      {percent !== null ? (
        <Progress
          value={percent}
          aria-label={t("public:location.needs.progressLabel", {
            item: tx(need.itemName),
          })}
          className="gap-1"
        >
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            {percent}%
          </span>
        </Progress>
      ) : null}
      {need.publicNote ? (
        <p className="text-sm">{tx(need.publicNote)}</p>
      ) : null}
      {footer}
    </li>
  )
}
