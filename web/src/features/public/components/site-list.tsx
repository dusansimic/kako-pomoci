import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

import type { PublicSite } from "@/gen/kakopomoci/v1/common_pb"

import { EmptyState, ErrorState, ListSkeleton } from "./states"
import { SiteListItem } from "./site-list-item"

type Props = {
  sites: PublicSite[]
  slug: string
  isPending: boolean
  error: unknown
  onRetry: () => void
  selectedId: string | null
  onSelect: (id: string) => void
  showPriority?: boolean
  emptyAction?: ReactNode
}

/** SiteList shows the sites, or a skeleton, an error with retry, or an empty state. */
export function SiteList({
  sites,
  slug,
  isPending,
  error,
  onRetry,
  selectedId,
  onSelect,
  showPriority,
  emptyAction,
}: Props) {
  const { t } = useTranslation()
  if (isPending) return <ListSkeleton />
  if (error) return <ErrorState error={error} onRetry={onRetry} />
  if (sites.length === 0) {
    return (
      <EmptyState
        title={t("public:sites.empty.title")}
        text={t("public:sites.empty.text")}
        action={emptyAction}
      />
    )
  }
  return (
    <ul className="flex flex-col gap-3">
      {sites.map((site) => (
        <SiteListItem
          key={site.location?.id}
          site={site}
          slug={slug}
          selected={site.location?.id === selectedId}
          onSelect={onSelect}
          showPriority={showPriority}
        />
      ))}
    </ul>
  )
}
