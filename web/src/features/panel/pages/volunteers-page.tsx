import { useQuery } from "@connectrpc/connect-query"
import { Pencil, Plus } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router"

import { Button } from "@/components/ui/button"
import { type VolunteerNeed } from "@/gen/kakopomoci/v1/common_pb"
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
  PageHeader,
  QueryBoundary,
} from "@/features/panel/components/page-parts"
import { SimpleSelect } from "@/features/panel/components/simple-select"
import { VolunteerFormDialog } from "@/features/panel/components/volunteer-form"
import {
  VOLUNTEER_STATUS_KEYS,
  VOLUNTEER_STATUS_VALUES,
} from "@/features/panel/lib/labels"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { useEmergencySites } from "@/features/panel/lib/use-sites"
import { VolunteerNeedStatus } from "@/gen/kakopomoci/v1/common_pb"
import { EmergencyService } from "@/gen/kakopomoci/v1/emergency_pb"
import { VolunteerService } from "@/gen/kakopomoci/v1/volunteer_pb"
import { formatDateTime } from "@/lib/dates"
import { Tx } from "@/lib/tx"
import { usePrefs } from "@/stores/prefs"

/** VolunteersPage: volunteer needs CRUD with status switch. Route /panel/v/:id/volonteri. */
export function VolunteersPage() {
  const { t } = useTranslation()
  const script = usePrefs((s) => s.script)
  const { id = "" } = useParams()
  const { options } = useEmergencySites(id)
  const [editing, setEditing] = useState<VolunteerNeed | null>(null)
  const [open, setOpen] = useState(false)
  const list = useQuery(VolunteerService.method.listNeeds, {
    emergencyId: id,
    statuses: [],
  })
  const setStatus = useRpcAction(VolunteerService.method.setNeedStatus, {
    invalidate: [VolunteerService, EmergencyService],
    success: "panel:volunteers.statusChanged",
  })

  return (
    <div>
      <PageHeader
        title={t("panel:pages.volunteers.title")}
        actions={
          <Button
            data-testid="volunteer-create"
            onClick={() => {
              setEditing(null)
              setOpen(true)
            }}
          >
            <Plus /> {t("panel:volunteers.create")}
          </Button>
        }
      />
      <QueryBoundary query={list}>
        {(data) =>
          data.needs.length === 0 ? (
            <EmptyState>{t("panel:volunteers.empty")}</EmptyState>
          ) : (
            <Table data-testid="volunteers-table">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("panel:volunteers.fields.title")}</TableHead>
                  <TableHead>{t("panel:volunteers.fields.people")}</TableHead>
                  <TableHead>{t("panel:volunteers.fields.startsAt")}</TableHead>
                  <TableHead>{t("panel:volunteers.fields.status")}</TableHead>
                  <TableHead className="text-right">
                    {t("panel:common.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.needs.map((n) => (
                  <TableRow
                    key={n.id}
                    data-testid="row-volunteer"
                    data-id={n.id}
                  >
                    <TableCell className="font-medium">
                      <Tx>{n.title}</Tx>
                      <div className="text-xs font-normal text-muted-foreground">
                        {n.locationName ? (
                          <Tx>{n.locationName}</Tx>
                        ) : (
                          t("panel:volunteers.noSite")
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {n.peopleNeeded ?? "–"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDateTime(n.startsAt, script)}
                    </TableCell>
                    <TableCell>
                      <SimpleSelect
                        size="sm"
                        className="w-36"
                        aria-label={t("panel:volunteers.fields.status")}
                        data-testid={`volunteer-status-${n.id}`}
                        value={String(n.status)}
                        onValueChange={(v) => {
                          const status = Number(v) as VolunteerNeedStatus
                          if (status !== n.status)
                            void setStatus.run({ id: n.id, status })
                        }}
                        options={VOLUNTEER_STATUS_VALUES.map((s) => ({
                          value: String(s),
                          label: t(VOLUNTEER_STATUS_KEYS[s]),
                        }))}
                      />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        data-testid="volunteer-edit"
                        onClick={() => {
                          setEditing(n)
                          setOpen(true)
                        }}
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
      <VolunteerFormDialog
        emergencyId={id}
        need={editing}
        open={open}
        siteOptions={options}
        onOpenChange={setOpen}
      />
    </div>
  )
}
