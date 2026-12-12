import { useInfiniteQuery } from "@connectrpc/connect-query"
import { Archive, ArchiveRestore, Pencil, Plus } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
import { LocationFormDialog } from "@/features/panel/components/location-form"
import {
  EmptyState,
  PageHeader,
  QueryBoundary,
} from "@/features/panel/components/page-parts"
import { SimpleSelect } from "@/features/panel/components/simple-select"
import { LOCATION_KIND_VALUES } from "@/features/panel/lib/labels"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { useDebounced } from "@/features/panel/lib/use-debounced"
import type { Location } from "@/gen/kakopomoci/v1/common_pb"
import { LocationKind } from "@/gen/kakopomoci/v1/common_pb"
import { LocationService } from "@/gen/kakopomoci/v1/location_pb"
import { locationKindInfo } from "@/lib/domain"
import { Tx } from "@/lib/tx"

/** LocationsPage: all locations with search, kind filter, archive toggle and CRUD. Route /panel/lokacije. */
export function LocationsPage() {
  const { t } = useTranslation()
  const [search, setSearch] = useState("")
  const [kind, setKind] = useState("all")
  const [archived, setArchived] = useState(false)
  const query = useDebounced(search.trim(), 250)
  const [editing, setEditing] = useState<Location | null>(null)
  const [open, setOpen] = useState(false)
  const { ask, dialog } = useConfirm()

  const list = useInfiniteQuery(
    LocationService.method.list,
    {
      pageToken: "",
      query,
      kinds: kind === "all" ? [] : [Number(kind) as LocationKind],
      includeArchived: archived,
      pageSize: 50,
    },
    {
      pageParamKey: "pageToken",
      getNextPageParam: (last) => last.nextPageToken || undefined,
    }
  )
  const archive = useRpcAction(LocationService.method.archive, {
    invalidate: [LocationService],
    success: "panel:locations.archived",
  })
  const restore = useRpcAction(LocationService.method.restore, {
    invalidate: [LocationService],
    success: "panel:locations.restored",
  })

  const locations = list.data?.pages.flatMap((p) => p.locations) ?? []

  return (
    <div>
      <PageHeader
        title={t("panel:pages.locations.title")}
        actions={
          <Button
            data-testid="location-create"
            onClick={() => {
              setEditing(null)
              setOpen(true)
            }}
          >
            <Plus /> {t("panel:locations.create")}
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex min-w-48 flex-1 flex-col gap-1.5">
          <Label htmlFor="location-search">{t("panel:common.search")}</Label>
          <Input
            id="location-search"
            data-testid="location-search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("panel:locations.searchPlaceholder")}
          />
        </div>
        <div className="flex w-56 flex-col gap-1.5">
          <Label htmlFor="location-kind-filter">
            {t("panel:locations.fields.kind")}
          </Label>
          <SimpleSelect
            id="location-kind-filter"
            data-testid="location-kind-filter"
            value={kind}
            onValueChange={setKind}
            options={[
              { value: "all", label: t("panel:common.all") },
              ...LOCATION_KIND_VALUES.map((k) => ({
                value: String(k),
                label: t(`common:${locationKindInfo(k).labelKey}`),
              })),
            ]}
          />
        </div>
        <div className="flex items-center gap-2 pb-2">
          <Switch
            id="location-archived"
            data-testid="location-archived-toggle"
            checked={archived}
            onCheckedChange={setArchived}
          />
          <Label htmlFor="location-archived">
            {t("panel:locations.showArchived")}
          </Label>
        </div>
      </div>
      <QueryBoundary query={list}>
        {() =>
          locations.length === 0 ? (
            <EmptyState>{t("panel:locations.empty")}</EmptyState>
          ) : (
            <>
              <Table data-testid="locations-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("panel:locations.fields.name")}</TableHead>
                    <TableHead>{t("panel:locations.fields.kind")}</TableHead>
                    <TableHead>{t("panel:locations.fields.city")}</TableHead>
                    <TableHead className="text-right">
                      {t("panel:common.actions")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {locations.map((l) => (
                    <TableRow
                      key={l.id}
                      data-testid="row-location"
                      data-id={l.id}
                    >
                      <TableCell className="font-medium">
                        <Tx>{l.name}</Tx>
                        {l.archivedAt ? (
                          <Badge variant="secondary" className="ml-2">
                            {t("panel:locations.archivedBadge")}
                          </Badge>
                        ) : null}
                        <div className="text-xs font-normal text-muted-foreground">
                          <Tx>{l.address}</Tx>
                        </div>
                      </TableCell>
                      <TableCell>
                        {t(`common:${locationKindInfo(l.kind).labelKey}`)}
                      </TableCell>
                      <TableCell>
                        <Tx>{l.city}</Tx>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            data-testid="location-edit"
                            onClick={() => {
                              setEditing(l)
                              setOpen(true)
                            }}
                          >
                            <Pencil /> {t("panel:common.edit")}
                          </Button>
                          {l.archivedAt ? (
                            <Button
                              variant="outline"
                              size="sm"
                              data-testid="location-restore"
                              onClick={() => void restore.run({ id: l.id })}
                            >
                              <ArchiveRestore /> {t("panel:common.restore")}
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              data-testid="location-archive"
                              onClick={() =>
                                ask({
                                  title: t(
                                    "panel:locations.archiveConfirm.title"
                                  ),
                                  description: t(
                                    "panel:locations.archiveConfirm.text",
                                    { name: l.name }
                                  ),
                                  confirmLabel: t("panel:common.archive"),
                                  destructive: true,
                                  onConfirm: async () => {
                                    await archive.run({ id: l.id })
                                  },
                                })
                              }
                            >
                              <Archive /> {t("panel:common.archive")}
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {list.hasNextPage ? (
                <div className="mt-4 flex justify-center">
                  <Button
                    variant="outline"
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
      <LocationFormDialog
        location={editing}
        open={open}
        onOpenChange={setOpen}
      />
      {dialog}
    </div>
  )
}
