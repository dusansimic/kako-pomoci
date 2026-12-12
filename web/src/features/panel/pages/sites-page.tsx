import { useQuery } from "@connectrpc/connect-query"
import { Link2, Pencil, Plus, Unlink } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router"

import { LazyMap } from "@/components/map/lazy-map"
import { type Emergency, type Site } from "@/gen/kakopomoci/v1/common_pb"
import { LocationMarker } from "@/components/map/location-marker"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useConfirm } from "@/features/panel/components/confirm"
import { LocationCombobox } from "@/features/panel/components/location-combobox"
import { LocationFormDialog } from "@/features/panel/components/location-form"
import {
  EmptyState,
  PageHeader,
  QueryBoundary,
} from "@/features/panel/components/page-parts"
import { SimpleSelect } from "@/features/panel/components/simple-select"
import {
  SiteFormDialog,
  siteInputOf,
} from "@/features/panel/components/site-form"
import { DEFAULT_CENTER, DEFAULT_ZOOM } from "@/features/panel/lib/format"
import { SITE_STATUS_VALUES } from "@/features/panel/lib/labels"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { SiteStatus, type Location } from "@/gen/kakopomoci/v1/common_pb"
import { EmergencyService } from "@/gen/kakopomoci/v1/emergency_pb"
import { locationKindInfo, siteStatusInfo } from "@/lib/domain"
import { Tx } from "@/lib/tx"

function AttachDialog({
  open,
  onOpenChange,
  emergencyId,
  attachedIds,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  emergencyId: string
  attachedIds: string[]
}) {
  const { t } = useTranslation()
  const [picked, setPicked] = useState<Location | null>(null)
  const attach = useRpcAction(EmergencyService.method.attachLocation, {
    invalidate: [EmergencyService],
    success: "panel:sites.attached",
  })
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setPicked(null)
        onOpenChange(next)
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("panel:sites.attachTitle")}</DialogTitle>
          <DialogDescription>{t("panel:sites.attachHint")}</DialogDescription>
        </DialogHeader>
        <LocationCombobox
          value={picked}
          onChange={setPicked}
          excludeIds={attachedIds}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("panel:common.cancel")}
          </Button>
          <Button
            data-testid="site-attach-submit"
            disabled={!picked || attach.isPending}
            onClick={async () => {
              if (!picked) return
              const res = await attach.run({
                emergencyId,
                locationId: picked.id,
                site: { status: SiteStatus.OPEN },
              })
              if (res) {
                setPicked(null)
                onOpenChange(false)
              }
            }}
          >
            {t("panel:sites.attach")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function SitesContent({
  emergency,
  sites,
}: {
  emergency: Emergency
  sites: Site[]
}) {
  const { t } = useTranslation()
  const [attachOpen, setAttachOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<Site | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const { ask, dialog } = useConfirm()
  const updateSite = useRpcAction(EmergencyService.method.updateSite, {
    invalidate: [EmergencyService],
    success: "panel:sites.statusChanged",
  })
  const attach = useRpcAction(EmergencyService.method.attachLocation, {
    invalidate: [EmergencyService],
    success: "panel:sites.attached",
  })
  const detach = useRpcAction(EmergencyService.method.detachLocation, {
    invalidate: [EmergencyService],
    success: "panel:sites.detached",
  })

  const center = emergency.center ?? DEFAULT_CENTER
  const zoom = emergency.defaultZoom || DEFAULT_ZOOM

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          data-testid="site-attach"
          onClick={() => setAttachOpen(true)}
        >
          <Link2 /> {t("panel:sites.attachExisting")}
        </Button>
        <Button data-testid="site-create" onClick={() => setCreateOpen(true)}>
          <Plus /> {t("panel:sites.createNew")}
        </Button>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="min-w-0">
          {sites.length === 0 ? (
            <EmptyState>{t("panel:sites.empty")}</EmptyState>
          ) : (
            <Table data-testid="sites-table">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("panel:sites.fields.location")}</TableHead>
                  <TableHead>{t("panel:sites.fields.status")}</TableHead>
                  <TableHead>{t("panel:sites.fields.occupancy")}</TableHead>
                  <TableHead>{t("panel:sites.fields.openRequests")}</TableHead>
                  <TableHead className="text-right">
                    {t("panel:common.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sites.map((s) => {
                  const loc = s.location
                  if (!loc) return null
                  return (
                    <TableRow
                      key={loc.id}
                      data-testid="row-site"
                      data-id={loc.id}
                      data-state={selected === loc.id ? "selected" : undefined}
                      onClick={() => setSelected(loc.id)}
                    >
                      <TableCell className="font-medium">
                        <Tx>{loc.name}</Tx>
                        <div className="text-xs font-normal text-muted-foreground">
                          {t(`common:${locationKindInfo(loc.kind).labelKey}`)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <SimpleSelect
                          size="sm"
                          className="w-32"
                          aria-label={t("panel:sites.fields.status")}
                          data-testid={`site-status-${loc.id}`}
                          value={String(s.status)}
                          onValueChange={(v) => {
                            const status = Number(v) as SiteStatus
                            if (status !== s.status)
                              void updateSite.run({
                                emergencyId: emergency.id,
                                locationId: loc.id,
                                site: siteInputOf(s, status),
                              })
                          }}
                          options={SITE_STATUS_VALUES.map((st) => ({
                            value: String(st),
                            label: t(`common:${siteStatusInfo(st).labelKey}`),
                          }))}
                        />
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {s.occupancy ?? "–"} / {s.capacity ?? "–"}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {s.openRequestCount}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            data-testid="site-edit"
                            onClick={() => setEditing(s)}
                          >
                            <Pencil /> {t("panel:common.edit")}
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            data-testid="site-detach"
                            onClick={() =>
                              ask({
                                title: t("panel:sites.detachConfirm.title"),
                                description: t(
                                  "panel:sites.detachConfirm.text",
                                  {
                                    name: loc.name,
                                  }
                                ),
                                confirmLabel: t("panel:sites.detach"),
                                destructive: true,
                                onConfirm: async () => {
                                  await detach.run({
                                    emergencyId: emergency.id,
                                    locationId: loc.id,
                                  })
                                },
                              })
                            }
                          >
                            <Unlink /> {t("panel:sites.detach")}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </div>
        <div className="h-80 overflow-hidden rounded-lg border xl:h-[28rem]">
          <LazyMap center={[center.lng, center.lat]} zoom={zoom}>
            {sites.map((s) =>
              s.location?.position ? (
                <LocationMarker
                  key={s.location.id}
                  lat={s.location.position.lat}
                  lng={s.location.position.lng}
                  name={s.location.name}
                  kind={s.location.kind}
                  status={s.status}
                  selected={selected === s.location.id}
                  onClick={() => setSelected(s.location?.id ?? null)}
                />
              ) : null
            )}
          </LazyMap>
        </div>
      </div>
      <AttachDialog
        open={attachOpen}
        onOpenChange={setAttachOpen}
        emergencyId={emergency.id}
        attachedIds={sites.flatMap((s) => (s.location ? [s.location.id] : []))}
      />
      <LocationFormDialog
        location={null}
        open={createOpen}
        onOpenChange={setCreateOpen}
        center={center}
        zoom={zoom}
        onSaved={(location) =>
          void attach.run({
            emergencyId: emergency.id,
            locationId: location.id,
            site: { status: SiteStatus.OPEN },
          })
        }
      />
      <SiteFormDialog site={editing} onClose={() => setEditing(null)} />
      {dialog}
    </div>
  )
}

/** SitesPage: sites of one emergency (table + map). Route /panel/v/:id/lokacije. */
export function SitesPage() {
  const { t } = useTranslation()
  const { id = "" } = useParams()
  const query = useQuery(EmergencyService.method.get, { id })
  return (
    <div>
      <PageHeader
        title={t("panel:pages.sites.title")}
        description={
          query.data?.emergency ? <Tx>{query.data.emergency.title}</Tx> : null
        }
      />
      <QueryBoundary query={query}>
        {(data) =>
          data.emergency ? (
            <SitesContent emergency={data.emergency} sites={data.sites} />
          ) : null
        }
      </QueryBoundary>
    </div>
  )
}
