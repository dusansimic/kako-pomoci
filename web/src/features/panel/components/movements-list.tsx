import { useInfiniteQuery } from "@connectrpc/connect-query"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  EmptyState,
  QueryBoundary,
} from "@/features/panel/components/page-parts"
import { MOVEMENT_KIND_KEYS } from "@/features/panel/lib/labels"
import { MovementKind } from "@/gen/kakopomoci/v1/common_pb"
import { SupplyService } from "@/gen/kakopomoci/v1/supply_pb"
import { formatDateTime } from "@/lib/dates"
import { Tx } from "@/lib/tx"
import { usePrefs } from "@/stores/prefs"

type Props = {
  emergencyId: string
  locationId?: string
  kinds?: MovementKind[]
  pageSize?: number
  /** Show only the first page and no "load more" button. */
  recentOnly?: boolean
  testId?: string
}

function signed(kind: MovementKind, quantity: string): string {
  if (
    kind === MovementKind.DISTRIBUTION_OUT ||
    kind === MovementKind.TRANSFER_OUT
  )
    return `−${quantity.replace(/^-/, "")}`
  if (quantity.startsWith("-")) return `−${quantity.slice(1)}`
  return `+${quantity}`
}

/** MovementsList shows stock movements of an emergency, newest first, with cursor pagination. */
export function MovementsList({
  emergencyId,
  locationId,
  kinds = [],
  pageSize = 20,
  recentOnly = false,
  testId = "movements-table",
}: Props) {
  const { t } = useTranslation()
  const script = usePrefs((s) => s.script)
  const list = useInfiniteQuery(
    SupplyService.method.listMovements,
    { pageToken: "", emergencyId, locationId, kinds, pageSize },
    {
      pageParamKey: "pageToken",
      getNextPageParam: (last) => last.nextPageToken || undefined,
    }
  )
  const movements = list.data?.pages.flatMap((p) => p.movements) ?? []

  return (
    <QueryBoundary query={list}>
      {() =>
        movements.length === 0 ? (
          <EmptyState>{t("panel:stock.noMovements")}</EmptyState>
        ) : (
          <>
            <Table data-testid={testId}>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("panel:stock.fields.when")}</TableHead>
                  <TableHead>{t("panel:stock.fields.kind")}</TableHead>
                  <TableHead>{t("panel:stock.fields.site")}</TableHead>
                  <TableHead>{t("panel:stock.fields.item")}</TableHead>
                  <TableHead className="text-right">
                    {t("panel:stock.fields.quantity")}
                  </TableHead>
                  <TableHead>{t("panel:stock.fields.details")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movements.map((m) => (
                  <TableRow
                    key={m.id}
                    data-testid="row-movement"
                    data-id={m.id}
                  >
                    <TableCell className="whitespace-nowrap">
                      {formatDateTime(m.occurredAt, script)}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {t(MOVEMENT_KIND_KEYS[m.kind])}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Tx>{m.locationName}</Tx>
                    </TableCell>
                    <TableCell>
                      <Tx>{m.itemName}</Tx>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {signed(m.kind, m.quantity)} <Tx>{m.unit}</Tx>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      <Tx>
                        {[m.donorName, m.recipient, m.note, m.recordedByName]
                          .filter(Boolean)
                          .join(" · ")}
                      </Tx>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {!recentOnly && list.hasNextPage ? (
              <div className="mt-4 flex justify-center">
                <Button
                  variant="outline"
                  data-testid="movements-load-more"
                  disabled={list.isFetchingNextPage}
                  onClick={() => void list.fetchNextPage()}
                >
                  {t("panel:common.loadMore")}
                </Button>
              </div>
            ) : null}
          </>
        )
      }
    </QueryBoundary>
  )
}
