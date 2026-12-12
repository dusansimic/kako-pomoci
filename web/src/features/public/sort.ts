import {
  Priority,
  type PublicSite,
  type PublicSupplyNeed,
} from "@/gen/kakopomoci/v1/common_pb"
import type { NeedMatch } from "@/gen/kakopomoci/v1/public_pb"
import { comparePriority } from "@/lib/domain"

/** sortSites puts the sites with the most urgent needs first, then the nearest ones. */
export function sortSites(sites: PublicSite[]): PublicSite[] {
  return [...sites].sort(
    (a, b) =>
      comparePriority(a.highestPriority, b.highestPriority) ||
      (a.distanceM ?? Infinity) - (b.distanceM ?? Infinity)
  )
}

/** sortMatches puts urgent needs first. The sort is stable, so server order (distance) stays inside a priority. */
export function sortMatches(matches: NeedMatch[]): NeedMatch[] {
  return [...matches].sort((a, b) =>
    comparePriority(a.need?.priority ?? 0, b.need?.priority ?? 0)
  )
}

const PRIORITY_ORDER = [
  Priority.URGENT,
  Priority.HIGH,
  Priority.NORMAL,
  Priority.LOW,
  Priority.UNSPECIFIED,
]

/** groupByPriority groups needs in priority order (urgent first). Empty groups are left out. */
export function groupByPriority(needs: PublicSupplyNeed[]) {
  return PRIORITY_ORDER.map((priority) => ({
    priority,
    needs: needs.filter((n) => n.priority === priority),
  })).filter((g) => g.needs.length > 0)
}
