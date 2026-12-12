import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CircleHelp,
  Flame,
  Minus,
  UsersRound,
  XCircle,
  type LucideIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import { Priority, SiteStatus } from "@/gen/kakopomoci/v1/common_pb"
import { priorityInfo, siteStatusInfo } from "@/lib/domain"
import { cn } from "@/lib/utils"

const STATUS_ICONS: Record<SiteStatus, LucideIcon> = {
  [SiteStatus.UNSPECIFIED]: CircleHelp,
  [SiteStatus.OPEN]: CheckCircle2,
  [SiteStatus.FULL]: UsersRound,
  [SiteStatus.CLOSED]: XCircle,
}

const PRIORITY_ICONS: Record<Priority, LucideIcon> = {
  [Priority.UNSPECIFIED]: CircleHelp,
  [Priority.URGENT]: Flame,
  [Priority.HIGH]: ArrowUp,
  [Priority.NORMAL]: Minus,
  [Priority.LOW]: ArrowDown,
}

/** SiteStatusBadge shows the status with an icon and text (color is not the only signal). */
export function SiteStatusBadge({
  status,
  className,
}: {
  status: SiteStatus
  className?: string
}) {
  const { t } = useTranslation()
  const info = siteStatusInfo(status)
  const Icon = STATUS_ICONS[status] ?? CircleHelp
  return (
    <Badge
      variant="secondary"
      data-testid="site-status"
      data-status={SiteStatus[status]?.toLowerCase()}
      className={cn(info.badgeClass, className)}
    >
      <Icon aria-hidden />
      {t(info.labelKey)}
    </Badge>
  )
}

/** PriorityBadge shows the priority with an icon and text. */
export function PriorityBadge({
  priority,
  className,
}: {
  priority: Priority
  className?: string
}) {
  const { t } = useTranslation()
  const info = priorityInfo(priority)
  const Icon = PRIORITY_ICONS[priority] ?? CircleHelp
  return (
    <Badge
      variant="secondary"
      data-testid="priority-badge"
      className={cn(info.badgeClass, className)}
    >
      <Icon aria-hidden />
      {t(info.labelKey)}
    </Badge>
  )
}
