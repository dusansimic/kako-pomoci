import { useQuery } from "@connectrpc/connect-query"
import { ArrowLeftRight, PackageMinus, SlidersHorizontal } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router"

import { Button } from "@/components/ui/button"
import { type SupplyItem } from "@/gen/kakopomoci/v1/common_pb"
import { Label } from "@/components/ui/label"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { MovementsList } from "@/features/panel/components/movements-list"
import {
  EmptyState,
  PageHeader,
  QueryBoundary,
} from "@/features/panel/components/page-parts"
import { SimpleSelect } from "@/features/panel/components/simple-select"
import {
  itemOfLine,
  StockDialog,
  type StockMode,
} from "@/features/panel/components/stock-forms"
import { useEmergencySites } from "@/features/panel/lib/use-sites"
import type { StockLine } from "@/gen/kakopomoci/v1/common_pb"
import { SupplyService } from "@/gen/kakopomoci/v1/supply_pb"
import { Tx } from "@/lib/tx"

type DialogState = {
  mode: StockMode
  site?: string
  item?: SupplyItem | null
}

/** StockPage: stock per site, movement history and stock actions. Route /panel/v/:id/zalihe. */
export function StockPage() {
  const { t } = useTranslation()
  const { id = "" } = useParams()
  const { emergency, options } = useEmergencySites(id)
  const [site, setSite] = useState("all")
  const [dialog, setDialog] = useState<DialogState | null>(null)

  const stock = useQuery(SupplyService.method.getStock, {
    emergencyId: id,
    locationId: site === "all" ? undefined : site,
  })

  function openDialog(mode: StockMode, line?: StockLine) {
    setDialog({
      mode,
      site: line?.locationId ?? (site === "all" ? undefined : site),
      item: line ? itemOfLine(line) : null,
    })
  }

  return (
    <div>
      <PageHeader
        title={t("panel:pages.stock.title")}
        description={emergency ? <Tx>{emergency.title}</Tx> : null}
        actions={
          <>
            <Button
              variant="outline"
              data-testid="stock-distribute"
              onClick={() => openDialog("distribution")}
            >
              <PackageMinus /> {t("panel:stock.distribution.action")}
            </Button>
            <Button
              variant="outline"
              data-testid="stock-transfer"
              onClick={() => openDialog("transfer")}
            >
              <ArrowLeftRight /> {t("panel:stock.transfer.action")}
            </Button>
            <Button
              variant="outline"
              data-testid="stock-adjust"
              onClick={() => openDialog("adjustment")}
            >
              <SlidersHorizontal /> {t("panel:stock.adjustment.action")}
            </Button>
          </>
        }
      />
      <div className="mb-4 max-w-xs">
        <Label htmlFor="stock-filter-site" className="mb-1.5">
          {t("panel:stock.fields.site")}
        </Label>
        <SimpleSelect
          id="stock-filter-site"
          data-testid="stock-filter-site"
          value={site}
          onValueChange={setSite}
          options={[{ value: "all", label: t("panel:common.all") }, ...options]}
        />
      </div>
      <section aria-labelledby="stock-title" className="mb-8">
        <h2 id="stock-title" className="mb-3 text-lg font-semibold">
          {t("panel:stock.current")}
        </h2>
        <QueryBoundary query={stock}>
          {(data) =>
            data.lines.length === 0 ? (
              <EmptyState>{t("panel:stock.empty")}</EmptyState>
            ) : (
              <Table data-testid="stock-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("panel:stock.fields.site")}</TableHead>
                    <TableHead>{t("panel:stock.fields.item")}</TableHead>
                    <TableHead className="text-right">
                      {t("panel:stock.fields.quantity")}
                    </TableHead>
                    <TableHead className="text-right">
                      {t("panel:common.actions")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.lines.map((line) => (
                    <TableRow
                      key={`${line.locationId}:${line.itemId}`}
                      data-testid="row-stock"
                      data-id={`${line.locationId}:${line.itemId}`}
                    >
                      <TableCell>
                        <Tx>{line.locationName}</Tx>
                      </TableCell>
                      <TableCell className="font-medium">
                        <Tx>{line.itemName}</Tx>
                      </TableCell>
                      <TableCell
                        className="text-right tabular-nums"
                        data-testid="stock-quantity"
                      >
                        {line.quantity} <Tx>{line.unit}</Tx>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openDialog("distribution", line)}
                          >
                            {t("panel:stock.distribution.short")}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openDialog("transfer", line)}
                          >
                            {t("panel:stock.transfer.short")}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          }
        </QueryBoundary>
      </section>
      <section aria-labelledby="movements-title">
        <h2 id="movements-title" className="mb-3 text-lg font-semibold">
          {t("panel:stock.history")}
        </h2>
        <MovementsList
          emergencyId={id}
          locationId={site === "all" ? undefined : site}
        />
      </section>
      <StockDialog
        key={
          dialog ? `${dialog.mode}:${dialog.site}:${dialog.item?.id}` : "closed"
        }
        mode={dialog?.mode ?? null}
        emergencyId={id}
        siteOptions={options}
        initialSite={dialog?.site}
        initialItem={dialog?.item}
        onClose={() => setDialog(null)}
      />
    </div>
  )
}
