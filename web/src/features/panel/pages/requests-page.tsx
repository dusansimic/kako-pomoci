import { useInfiniteQuery } from "@connectrpc/connect-query"
import { Check, Pencil, Plus, X } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router"

import { Button } from "@/components/ui/button"
import { type SupplyRequest } from "@/gen/kakopomoci/v1/common_pb"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Progress } from "@/components/ui/progress"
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
  EmptyState,
  PageHeader,
  PriorityBadge,
  QueryBoundary,
  RequestStatusBadge,
} from "@/features/panel/components/page-parts"
import { RequestFormDialog } from "@/features/panel/components/request-form"
import { SimpleSelect } from "@/features/panel/components/simple-select"
import {
  isPositiveQuantity,
  normalizeQuantity,
} from "@/features/panel/lib/format"
import {
  PRIORITY_VALUES,
  REQUEST_STATUS_KEYS,
  REQUEST_STATUS_VALUES,
} from "@/features/panel/lib/labels"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { useEmergencySites } from "@/features/panel/lib/use-sites"
import { Priority, RequestStatus } from "@/gen/kakopomoci/v1/common_pb"
import { EmergencyService } from "@/gen/kakopomoci/v1/emergency_pb"
import { SupplyService } from "@/gen/kakopomoci/v1/supply_pb"
import { priorityInfo } from "@/lib/domain"
import { Tx } from "@/lib/tx"
import { toast } from "sonner"

function RequestProgress({ request }: { request: SupplyRequest }) {
  const { t } = useTranslation()
  if (request.quantityNeeded === undefined)
    return (
      <span className="text-sm text-muted-foreground">
        {t("panel:requests.received", {
          received: request.quantityReceived,
          unit: request.unit,
        })}
      </span>
    )
  const percent = Math.min(100, Math.round((request.progress ?? 0) * 100))
  return (
    <div
      className="flex min-w-40 flex-col gap-1"
      data-testid="request-progress"
    >
      <Progress value={percent} aria-label={t("panel:requests.progress")} />
      <span className="text-xs text-muted-foreground tabular-nums">
        {request.quantityReceived} / {request.quantityNeeded} {request.unit} (
        {percent}%)
      </span>
    </div>
  )
}

function RequestRow({
  request,
  onCancel,
}: {
  request: SupplyRequest
  onCancel: (request: SupplyRequest) => void
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [quantity, setQuantity] = useState(request.quantityNeeded ?? "")
  const [priority, setPriority] = useState(String(request.priority))
  const [note, setNote] = useState(request.publicNote)
  const update = useRpcAction(SupplyService.method.updateRequest, {
    invalidate: [SupplyService, EmergencyService],
    success: "panel:requests.updated",
  })
  const setStatus = useRpcAction(SupplyService.method.setRequestStatus, {
    invalidate: [SupplyService, EmergencyService],
    success: "panel:requests.statusChanged",
  })

  function startEditing() {
    setQuantity(request.quantityNeeded ?? "")
    setPriority(String(request.priority))
    setNote(request.publicNote)
    setEditing(true)
  }

  async function save() {
    if (quantity.trim() !== "" && !isPositiveQuantity(quantity)) {
      toast.error(t("panel:validation.quantity"))
      return
    }
    const normalized = normalizeQuantity(quantity)
    const res = await update.run({
      id: request.id,
      quantityNeeded: normalized === "" ? undefined : normalized,
      priority: Number(priority) as Priority,
      publicNote: note.trim(),
    })
    if (res) setEditing(false)
  }

  const open = request.status === RequestStatus.OPEN

  return (
    <TableRow data-testid="row-request" data-id={request.id}>
      <TableCell className="font-medium">
        <Tx>{request.itemName}</Tx>
        <div className="text-xs font-normal text-muted-foreground">
          <Tx>{request.locationName}</Tx>
        </div>
        {editing ? (
          <Input
            className="mt-2"
            aria-label={t("panel:requests.fields.note")}
            data-testid="request-edit-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("panel:requests.fields.note")}
          />
        ) : request.publicNote ? (
          <div className="mt-1 text-xs font-normal text-muted-foreground">
            <Tx>{request.publicNote}</Tx>
          </div>
        ) : null}
      </TableCell>
      <TableCell>
        {editing ? (
          <div className="flex items-center gap-1">
            <Input
              className="w-24"
              inputMode="decimal"
              aria-label={t("panel:requests.fields.quantity")}
              data-testid="request-edit-quantity"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void save()
              }}
            />
            <span className="text-sm text-muted-foreground">
              {request.unit}
            </span>
          </div>
        ) : (
          <RequestProgress request={request} />
        )}
      </TableCell>
      <TableCell>
        {editing ? (
          <SimpleSelect
            size="sm"
            className="w-32"
            aria-label={t("panel:requests.fields.priority")}
            data-testid="request-edit-priority"
            value={priority}
            onValueChange={setPriority}
            options={PRIORITY_VALUES.map((p) => ({
              value: String(p),
              label: t(`common:${priorityInfo(p).labelKey}`),
            }))}
          />
        ) : (
          <PriorityBadge priority={request.priority} />
        )}
      </TableCell>
      <TableCell>
        <RequestStatusBadge status={request.status} />
      </TableCell>
      <TableCell className="text-right">
        <div className="flex flex-wrap justify-end gap-2">
          {editing ? (
            <>
              <Button
                size="sm"
                data-testid="request-save"
                disabled={update.isPending}
                onClick={() => void save()}
              >
                <Check /> {t("panel:common.save")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setEditing(false)}
              >
                <X /> {t("panel:common.cancel")}
              </Button>
            </>
          ) : (
            <>
              {open ? (
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="request-edit"
                  onClick={startEditing}
                >
                  <Pencil /> {t("panel:common.edit")}
                </Button>
              ) : null}
              {open ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    data-testid="request-fulfill"
                    onClick={() =>
                      void setStatus.run({
                        id: request.id,
                        status: RequestStatus.FULFILLED,
                      })
                    }
                  >
                    {t("panel:requests.fulfill")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    data-testid="request-cancel"
                    onClick={() => onCancel(request)}
                  >
                    {t("panel:requests.cancel")}
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  data-testid="request-reopen"
                  onClick={() =>
                    void setStatus.run({
                      id: request.id,
                      status: RequestStatus.OPEN,
                    })
                  }
                >
                  {t("panel:requests.reopen")}
                </Button>
              )}
            </>
          )}
        </div>
      </TableCell>
    </TableRow>
  )
}

/** RequestsPage: supply requests of an emergency with filters, create, inline edit and status. Route /panel/v/:id/potrebe. */
export function RequestsPage() {
  const { t } = useTranslation()
  const { id = "" } = useParams()
  const { options: siteOptions } = useEmergencySites(id)
  const [site, setSite] = useState("all")
  const [priority, setPriority] = useState("all")
  const [status, setStatus] = useState(String(RequestStatus.OPEN))
  const [createOpen, setCreateOpen] = useState(false)
  const { ask, dialog } = useConfirm()
  const setRequestStatus = useRpcAction(SupplyService.method.setRequestStatus, {
    invalidate: [SupplyService, EmergencyService],
    success: "panel:requests.statusChanged",
  })

  const list = useInfiniteQuery(
    SupplyService.method.listRequests,
    {
      pageToken: "",
      emergencyId: id,
      locationId: site === "all" ? undefined : site,
      priorities: priority === "all" ? [] : [Number(priority) as Priority],
      statuses: status === "all" ? [] : [Number(status) as RequestStatus],
      pageSize: 50,
    },
    {
      pageParamKey: "pageToken",
      getNextPageParam: (last) => last.nextPageToken || undefined,
    }
  )
  const requests = list.data?.pages.flatMap((p) => p.requests) ?? []

  return (
    <div>
      <PageHeader
        title={t("panel:pages.requests.title")}
        actions={
          <Button
            data-testid="request-create"
            disabled={siteOptions.length === 0}
            onClick={() => setCreateOpen(true)}
          >
            <Plus /> {t("panel:requests.create")}
          </Button>
        }
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="request-filter-site">
            {t("panel:requests.fields.site")}
          </Label>
          <SimpleSelect
            id="request-filter-site"
            data-testid="request-filter-site"
            value={site}
            onValueChange={setSite}
            options={[
              { value: "all", label: t("panel:common.all") },
              ...siteOptions,
            ]}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="request-filter-priority">
            {t("panel:requests.fields.priority")}
          </Label>
          <SimpleSelect
            id="request-filter-priority"
            data-testid="request-filter-priority"
            value={priority}
            onValueChange={setPriority}
            options={[
              { value: "all", label: t("panel:common.all") },
              ...PRIORITY_VALUES.map((p) => ({
                value: String(p),
                label: t(`common:${priorityInfo(p).labelKey}`),
              })),
            ]}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="request-filter-status">
            {t("panel:requests.fields.status")}
          </Label>
          <SimpleSelect
            id="request-filter-status"
            data-testid="request-filter-status"
            value={status}
            onValueChange={setStatus}
            options={[
              { value: "all", label: t("panel:common.all") },
              ...REQUEST_STATUS_VALUES.map((s) => ({
                value: String(s),
                label: t(REQUEST_STATUS_KEYS[s]),
              })),
            ]}
          />
        </div>
      </div>
      <QueryBoundary query={list}>
        {() =>
          requests.length === 0 ? (
            <EmptyState>{t("panel:requests.empty")}</EmptyState>
          ) : (
            <>
              <Table data-testid="requests-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("panel:requests.fields.item")}</TableHead>
                    <TableHead>{t("panel:requests.progress")}</TableHead>
                    <TableHead>{t("panel:requests.fields.priority")}</TableHead>
                    <TableHead>{t("panel:requests.fields.status")}</TableHead>
                    <TableHead className="text-right">
                      {t("panel:common.actions")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requests.map((r) => (
                    <RequestRow
                      key={r.id}
                      request={r}
                      onCancel={(request) =>
                        ask({
                          title: t("panel:requests.cancelConfirm.title"),
                          description: t("panel:requests.cancelConfirm.text", {
                            item: request.itemName,
                            site: request.locationName,
                          }),
                          confirmLabel: t("panel:requests.cancel"),
                          destructive: true,
                          onConfirm: async () => {
                            await setRequestStatus.run({
                              id: request.id,
                              status: RequestStatus.CANCELLED,
                            })
                          },
                        })
                      }
                    />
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
      <RequestFormDialog
        emergencyId={id}
        siteOptions={siteOptions}
        defaultSiteId={site === "all" ? undefined : site}
        open={createOpen}
        onOpenChange={setCreateOpen}
      />
      {dialog}
    </div>
  )
}
