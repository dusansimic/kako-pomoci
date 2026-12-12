import { useInfiniteQuery, useQuery } from "@connectrpc/connect-query"
import { LogOut } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
  EmptyState,
  PageHeader,
  QueryBoundary,
} from "@/features/panel/components/page-parts"
import { SimpleSelect } from "@/features/panel/components/simple-select"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { AdminService } from "@/gen/kakopomoci/v1/admin_pb"
import { formatDateTime, formatRelative } from "@/lib/dates"
import { usePrefs } from "@/stores/prefs"

/** SessionsPage: all sessions with user filter, revoke one and revoke all of a user. Route /panel/admin/sesije. */
export function SessionsPage() {
  const { t } = useTranslation()
  const script = usePrefs((s) => s.script)
  const [userId, setUserId] = useState("all")
  const [includeRevoked, setIncludeRevoked] = useState(false)
  const { ask, dialog } = useConfirm()

  const users = useQuery(AdminService.method.listUsers, {
    query: "",
    pageSize: 200,
  })
  const list = useInfiniteQuery(
    AdminService.method.listSessions,
    {
      pageToken: "",
      userId: userId === "all" ? undefined : userId,
      includeRevoked,
      pageSize: 50,
    },
    {
      pageParamKey: "pageToken",
      getNextPageParam: (last) => last.nextPageToken || undefined,
    }
  )
  const revoke = useRpcAction(AdminService.method.revokeSession, {
    invalidate: [AdminService],
    success: "admin:sessions.revoked",
  })
  const revokeAll = useRpcAction(AdminService.method.revokeUserSessions, {
    invalidate: [AdminService],
  })
  const sessions = list.data?.pages.flatMap((p) => p.sessions) ?? []
  const selectedUser = users.data?.users.find((u) => u.id === userId)

  return (
    <div>
      <PageHeader
        title={t("admin:pages.sessions.title")}
        actions={
          userId !== "all" ? (
            <Button
              variant="destructive"
              data-testid="sessions-revoke-all"
              onClick={() =>
                ask({
                  title: t("admin:sessions.revokeAllConfirm.title"),
                  description: t("admin:sessions.revokeAllConfirm.text", {
                    username: selectedUser?.username ?? "",
                  }),
                  confirmLabel: t("admin:sessions.revokeAll"),
                  destructive: true,
                  onConfirm: async () => {
                    const res = await revokeAll.run({ userId })
                    if (res)
                      toast.success(
                        t("admin:sessions.revokedCount", {
                          count: res.revokedCount,
                        })
                      )
                  },
                })
              }
            >
              <LogOut /> {t("admin:sessions.revokeAll")}
            </Button>
          ) : null
        }
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex w-64 flex-col gap-1.5">
          <Label htmlFor="session-filter-user">
            {t("admin:sessions.fields.user")}
          </Label>
          <SimpleSelect
            id="session-filter-user"
            data-testid="session-filter-user"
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
        <div className="flex items-center gap-2 pb-2">
          <Switch
            id="session-revoked"
            checked={includeRevoked}
            onCheckedChange={setIncludeRevoked}
          />
          <Label htmlFor="session-revoked">
            {t("admin:sessions.showRevoked")}
          </Label>
        </div>
      </div>
      <QueryBoundary query={list}>
        {() =>
          sessions.length === 0 ? (
            <EmptyState>{t("admin:sessions.empty")}</EmptyState>
          ) : (
            <>
              <Table data-testid="sessions-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("admin:sessions.fields.user")}</TableHead>
                    <TableHead>{t("admin:sessions.fields.device")}</TableHead>
                    <TableHead>{t("admin:sessions.fields.created")}</TableHead>
                    <TableHead>{t("admin:sessions.fields.lastSeen")}</TableHead>
                    <TableHead>{t("admin:sessions.fields.expires")}</TableHead>
                    <TableHead className="text-right">
                      {t("panel:common.actions")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sessions.map((s) => (
                    <TableRow
                      key={s.id}
                      data-testid="row-session"
                      data-id={s.id}
                      data-revoked={Boolean(s.revokedAt)}
                    >
                      <TableCell className="font-medium">
                        {s.username}
                        {s.current ? (
                          <Badge className="ml-2">
                            {t("admin:sessions.current")}
                          </Badge>
                        ) : null}
                        {s.revokedAt ? (
                          <Badge variant="secondary" className="ml-2">
                            {t("admin:sessions.revokedBadge")}
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <div className="max-w-64 truncate text-sm">
                          {s.userAgent || "–"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {s.ip}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDateTime(s.createdAt, script)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatRelative(s.lastSeenAt, script)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDateTime(s.expiresAt, script)}
                      </TableCell>
                      <TableCell className="text-right">
                        {s.revokedAt ? null : (
                          <Button
                            variant="outline"
                            size="sm"
                            data-testid="session-revoke"
                            disabled={revoke.isPending}
                            onClick={() =>
                              ask({
                                title: t("admin:sessions.revokeConfirm.title"),
                                description: t(
                                  "admin:sessions.revokeConfirm.text",
                                  { username: s.username }
                                ),
                                confirmLabel: t("common:actions.revoke"),
                                destructive: true,
                                onConfirm: async () => {
                                  await revoke.run({ sessionId: s.id })
                                },
                              })
                            }
                          >
                            {t("common:actions.revoke")}
                          </Button>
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
      {dialog}
    </div>
  )
}
