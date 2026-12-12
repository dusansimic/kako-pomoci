import { timestampFromDate } from "@bufbuild/protobuf/wkt"
import { useInfiniteQuery, useQuery } from "@connectrpc/connect-query"
import { endOfDay, startOfDay } from "date-fns"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import { useDebounced } from "@/features/panel/lib/use-debounced"
import { AdminService } from "@/gen/kakopomoci/v1/admin_pb"
import { formatDateTime } from "@/lib/dates"
import { usePrefs } from "@/stores/prefs"

function parseDay(value: string): Date | null {
  if (!value) return null
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

/** AuditPage: audit log with filters (user, entity type, date range) and cursor pagination. Route /panel/admin/dnevnik. */
export function AuditPage() {
  const { t } = useTranslation()
  const script = usePrefs((s) => s.script)
  const [userId, setUserId] = useState("all")
  const [entityType, setEntityType] = useState("")
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const debouncedEntity = useDebounced(entityType.trim(), 300)

  const users = useQuery(AdminService.method.listUsers, {
    query: "",
    pageSize: 200,
  })
  const fromDate = parseDay(from)
  const toDate = parseDay(to)
  const list = useInfiniteQuery(
    AdminService.method.listAuditLog,
    {
      pageToken: "",
      userId: userId === "all" ? undefined : userId,
      entityType: debouncedEntity === "" ? undefined : debouncedEntity,
      from: fromDate ? timestampFromDate(startOfDay(fromDate)) : undefined,
      to: toDate ? timestampFromDate(endOfDay(toDate)) : undefined,
      pageSize: 50,
    },
    {
      pageParamKey: "pageToken",
      getNextPageParam: (last) => last.nextPageToken || undefined,
    }
  )
  const entries = list.data?.pages.flatMap((p) => p.entries) ?? []

  return (
    <div>
      <PageHeader title={t("admin:pages.audit.title")} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-user">{t("admin:audit.fields.user")}</Label>
          <SimpleSelect
            id="audit-user"
            data-testid="audit-filter-user"
            value={userId}
            onValueChange={setUserId}
            options={[
              { value: "all", label: t("panel:common.all") },
              ...(users.data?.users ?? []).map((u) => ({
                value: u.id,
                label: `${u.username} (${u.displayName})`,
              })),
            ]}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-entity">
            {t("admin:audit.fields.entityType")}
          </Label>
          <Input
            id="audit-entity"
            data-testid="audit-filter-entity"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
            placeholder={t("admin:audit.entityPlaceholder")}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-from">{t("admin:audit.fields.from")}</Label>
          <Input
            id="audit-from"
            type="date"
            data-testid="audit-filter-from"
            value={from}
            max={to || undefined}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="audit-to">{t("admin:audit.fields.to")}</Label>
          <Input
            id="audit-to"
            type="date"
            data-testid="audit-filter-to"
            value={to}
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
      </div>
      <QueryBoundary query={list}>
        {() =>
          entries.length === 0 ? (
            <EmptyState>{t("admin:audit.empty")}</EmptyState>
          ) : (
            <>
              <Table data-testid="audit-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("admin:audit.fields.when")}</TableHead>
                    <TableHead>{t("admin:audit.fields.user")}</TableHead>
                    <TableHead>{t("admin:audit.fields.action")}</TableHead>
                    <TableHead>{t("admin:audit.fields.entity")}</TableHead>
                    <TableHead>{t("admin:audit.fields.data")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.map((e) => (
                    <TableRow
                      key={String(e.id)}
                      data-testid="row-audit"
                      data-id={String(e.id)}
                    >
                      <TableCell className="whitespace-nowrap">
                        {formatDateTime(e.createdAt, script)}
                      </TableCell>
                      <TableCell>{e.username || "–"}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {e.action}
                      </TableCell>
                      <TableCell className="text-sm">
                        {e.entityType}
                        {e.entityId ? (
                          <div className="font-mono text-xs text-muted-foreground">
                            {e.entityId}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {e.data && Object.keys(e.data).length > 0 ? (
                          <details data-testid="audit-data">
                            <summary className="cursor-pointer text-sm text-primary">
                              {t("admin:audit.showData")}
                            </summary>
                            <pre className="mt-2 max-w-md overflow-x-auto rounded-md bg-muted p-2 text-xs">
                              {JSON.stringify(e.data, null, 2)}
                            </pre>
                          </details>
                        ) : (
                          <span className="text-muted-foreground">–</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {list.hasNextPage ? (
                <div className="mt-4 flex justify-center">
                  <Button
                    variant="outline"
                    data-testid="audit-load-more"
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
    </div>
  )
}
