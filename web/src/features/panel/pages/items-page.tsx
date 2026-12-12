import { useQuery } from "@connectrpc/connect-query"
import { Archive, GitMerge, Pencil, Plus } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useRouteLoaderData } from "react-router"

import { Badge } from "@/components/ui/badge"
import { type SupplyItem } from "@/gen/kakopomoci/v1/common_pb"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useConfirm } from "@/features/panel/components/confirm"
import {
  ItemCombobox,
  NewItemForm,
} from "@/features/panel/components/item-combobox"
import {
  EmptyState,
  PageHeader,
  QueryBoundary,
} from "@/features/panel/components/page-parts"
import { SimpleSelect } from "@/features/panel/components/simple-select"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { useDebounced } from "@/features/panel/lib/use-debounced"
import { PANEL_ROUTE_ID } from "@/features/auth/api"
import { UserRole, type User } from "@/gen/kakopomoci/v1/common_pb"
import { SupplyService } from "@/gen/kakopomoci/v1/supply_pb"
import { Tx, useTx } from "@/lib/tx"

function MergeDialog({
  source,
  onClose,
}: {
  source: SupplyItem | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [target, setTarget] = useState<SupplyItem | null>(null)
  const merge = useRpcAction(SupplyService.method.mergeItems, {
    invalidate: [SupplyService],
    success: "panel:items.merged",
  })
  return (
    <Dialog
      open={source !== null}
      onOpenChange={(open) => {
        if (!open) {
          setTarget(null)
          onClose()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("panel:items.mergeTitle")}</DialogTitle>
          <DialogDescription>
            {t("panel:items.mergeHint", { name: source?.name })}
          </DialogDescription>
        </DialogHeader>
        <ItemCombobox
          allowCreate={false}
          value={target}
          onChange={setTarget}
          data-testid="merge-target"
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("panel:common.cancel")}
          </Button>
          <Button
            variant="destructive"
            data-testid="merge-submit"
            disabled={!target || target.id === source?.id || merge.isPending}
            onClick={async () => {
              if (!source || !target) return
              const res = await merge.run({
                sourceItemId: source.id,
                targetItemId: target.id,
              })
              if (res) {
                setTarget(null)
                onClose()
              }
            }}
          >
            {t("panel:items.merge")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** ItemsPage: supply catalog. Merge and archive are for admins only. Route /panel/artikli. */
export function ItemsPage() {
  const { t } = useTranslation()
  const tx = useTx()
  const user = useRouteLoaderData(PANEL_ROUTE_ID) as User | undefined
  const isAdmin = user?.role === UserRole.ADMIN
  const [search, setSearch] = useState("")
  const [category, setCategory] = useState("all")
  const [archived, setArchived] = useState(false)
  const query = useDebounced(search.trim(), 250)
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<SupplyItem | null>(null)
  const [merging, setMerging] = useState<SupplyItem | null>(null)
  const { ask, dialog } = useConfirm()

  const categories = useQuery(SupplyService.method.listCategories, {})
  const items = useQuery(SupplyService.method.listItems, {
    query,
    categoryId: category === "all" ? undefined : category,
    includeArchived: archived,
    limit: 200,
  })
  const archive = useRpcAction(SupplyService.method.archiveItem, {
    invalidate: [SupplyService],
    success: "panel:items.archived",
  })

  const categoryList = categories.data?.categories ?? []
  const categoryName = (id: string) =>
    tx(categoryList.find((c) => c.id === id)?.name ?? "")

  return (
    <div>
      <PageHeader
        title={t("panel:pages.items.title")}
        actions={
          <Button data-testid="item-create" onClick={() => setCreating(true)}>
            <Plus /> {t("panel:items.create")}
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex min-w-48 flex-1 flex-col gap-1.5">
          <Label htmlFor="item-search">{t("panel:common.search")}</Label>
          <Input
            id="item-search"
            data-testid="item-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("panel:items.searchPlaceholder")}
          />
        </div>
        <div className="flex w-56 flex-col gap-1.5">
          <Label htmlFor="item-category-filter">
            {t("panel:items.fields.category")}
          </Label>
          <SimpleSelect
            id="item-category-filter"
            data-testid="item-category-filter"
            value={category}
            onValueChange={setCategory}
            options={[
              { value: "all", label: t("panel:common.all") },
              ...categoryList.map((c) => ({
                value: c.id,
                label: tx(c.name),
              })),
            ]}
          />
        </div>
        <div className="flex items-center gap-2 pb-2">
          <Switch
            id="item-archived"
            checked={archived}
            onCheckedChange={setArchived}
          />
          <Label htmlFor="item-archived">{t("panel:items.showArchived")}</Label>
        </div>
      </div>
      <QueryBoundary query={items}>
        {(data) =>
          data.items.length === 0 ? (
            <EmptyState>{t("panel:items.empty")}</EmptyState>
          ) : (
            <Table data-testid="items-table">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("panel:items.fields.name")}</TableHead>
                  <TableHead>{t("panel:items.fields.category")}</TableHead>
                  <TableHead>{t("panel:items.fields.unit")}</TableHead>
                  <TableHead className="text-right">
                    {t("panel:common.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((item) => (
                  <TableRow
                    key={item.id}
                    data-testid="row-item"
                    data-id={item.id}
                  >
                    <TableCell className="font-medium">
                      <Tx>{item.name}</Tx>
                      {item.archivedAt ? (
                        <Badge variant="secondary" className="ml-2">
                          {t("panel:items.archivedBadge")}
                        </Badge>
                      ) : null}
                    </TableCell>
                    <TableCell>{categoryName(item.categoryId)}</TableCell>
                    <TableCell>
                      <Tx>{item.unit}</Tx>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          data-testid="item-edit"
                          onClick={() => setEditing(item)}
                        >
                          <Pencil /> {t("panel:common.edit")}
                        </Button>
                        {isAdmin && !item.archivedAt ? (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              data-testid="item-merge"
                              onClick={() => setMerging(item)}
                            >
                              <GitMerge /> {t("panel:items.merge")}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              data-testid="item-archive"
                              onClick={() =>
                                ask({
                                  title: t("panel:items.archiveConfirm.title"),
                                  description: t(
                                    "panel:items.archiveConfirm.text",
                                    { name: item.name }
                                  ),
                                  confirmLabel: t("panel:common.archive"),
                                  destructive: true,
                                  onConfirm: async () => {
                                    await archive.run({ id: item.id })
                                  },
                                })
                              }
                            >
                              <Archive /> {t("panel:common.archive")}
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )
        }
      </QueryBoundary>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          {creating ? (
            <NewItemForm
              initialName=""
              onCreated={() => setCreating(false)}
              onCancel={() => setCreating(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent>
          {editing ? (
            <NewItemForm
              key={editing.id}
              initialName={editing.name}
              item={editing}
              onCreated={() => setEditing(null)}
              onCancel={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
      {isAdmin ? (
        <MergeDialog source={merging} onClose={() => setMerging(null)} />
      ) : null}
      {dialog}
    </div>
  )
}
