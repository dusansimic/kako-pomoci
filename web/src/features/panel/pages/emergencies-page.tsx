import { useQuery } from "@connectrpc/connect-query"
import { Pencil, Plus } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"
import { type Emergency } from "@/gen/kakopomoci/v1/common_pb"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useConfirm } from "@/features/panel/components/confirm"
import { EmergencyFormDialog } from "@/features/panel/components/emergency-form"
import {
  EmergencyStatusBadge,
  EmptyState,
  PageHeader,
  QueryBoundary,
} from "@/features/panel/components/page-parts"
import { SimpleSelect } from "@/features/panel/components/simple-select"
import {
  EMERGENCY_STATUS_KEYS,
  EMERGENCY_STATUS_VALUES,
} from "@/features/panel/lib/labels"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { EmergencyStatus } from "@/gen/kakopomoci/v1/common_pb"
import { EmergencyService } from "@/gen/kakopomoci/v1/emergency_pb"
import { formatDateTime } from "@/lib/dates"
import { Tx } from "@/lib/tx"
import { usePrefs } from "@/stores/prefs"

/** EmergenciesPage: table of emergencies with create, edit and status change. Route /panel/vanredne-situacije. */
export function EmergenciesPage() {
  const { t } = useTranslation()
  const script = usePrefs((s) => s.script)
  const list = useQuery(EmergencyService.method.list, { statuses: [] })
  const [editing, setEditing] = useState<Emergency | null>(null)
  const [open, setOpen] = useState(false)
  const { ask, dialog } = useConfirm()
  const setStatus = useRpcAction(EmergencyService.method.setStatus, {
    invalidate: [EmergencyService],
    success: "panel:emergencies.statusChanged",
  })

  function openForm(emergency: Emergency | null) {
    setEditing(emergency)
    setOpen(true)
  }

  function changeStatus(emergency: Emergency, status: EmergencyStatus) {
    if (status === emergency.status) return
    ask({
      title: t("panel:emergencies.statusConfirm.title"),
      description: t("panel:emergencies.statusConfirm.text", {
        title: emergency.title,
        status: t(EMERGENCY_STATUS_KEYS[status]),
      }),
      confirmLabel: t("panel:emergencies.statusConfirm.confirm"),
      onConfirm: async () => {
        await setStatus.run({ id: emergency.id, status })
      },
    })
  }

  return (
    <div>
      <PageHeader
        title={t("panel:pages.emergencies.title")}
        actions={
          <Button data-testid="emergency-create" onClick={() => openForm(null)}>
            <Plus /> {t("panel:emergencies.create")}
          </Button>
        }
      />
      <QueryBoundary query={list}>
        {(data) =>
          data.emergencies.length === 0 ? (
            <EmptyState>{t("panel:emergencies.empty")}</EmptyState>
          ) : (
            <Table data-testid="emergencies-table">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("panel:emergencies.fields.title")}</TableHead>
                  <TableHead>{t("panel:emergencies.fields.kind")}</TableHead>
                  <TableHead>{t("panel:emergencies.fields.status")}</TableHead>
                  <TableHead>
                    {t("panel:emergencies.fields.startedAt")}
                  </TableHead>
                  <TableHead className="text-right">
                    {t("panel:common.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.emergencies.map((e) => (
                  <TableRow
                    key={e.id}
                    data-testid="row-emergency"
                    data-id={e.id}
                  >
                    <TableCell className="font-medium">
                      <Link
                        className="hover:underline"
                        to={`/panel?v=${e.id}`}
                        data-testid="emergency-link"
                      >
                        <Tx>{e.title}</Tx>
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        /{e.slug}
                      </div>
                    </TableCell>
                    <TableCell>
                      {t(`panel:enums.emergencyKind.${e.kind}`, {
                        defaultValue: e.kind,
                      })}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <EmergencyStatusBadge status={e.status} />
                        <SimpleSelect
                          size="sm"
                          className="w-36"
                          aria-label={t("panel:emergencies.changeStatus")}
                          data-testid={`emergency-status-${e.id}`}
                          value={String(e.status)}
                          onValueChange={(v) =>
                            changeStatus(e, Number(v) as EmergencyStatus)
                          }
                          options={EMERGENCY_STATUS_VALUES.map((s) => ({
                            value: String(s),
                            label: t(EMERGENCY_STATUS_KEYS[s]),
                          }))}
                        />
                      </div>
                    </TableCell>
                    <TableCell>{formatDateTime(e.startedAt, script)}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        data-testid="emergency-edit"
                        onClick={() => openForm(e)}
                      >
                        <Pencil /> {t("panel:common.edit")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )
        }
      </QueryBoundary>
      <EmergencyFormDialog
        emergency={editing}
        open={open}
        onOpenChange={setOpen}
      />
      {dialog}
    </div>
  )
}
