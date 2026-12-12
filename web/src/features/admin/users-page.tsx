import { useInfiniteQuery } from "@connectrpc/connect-query"
import {
  Ban,
  Check,
  Copy,
  KeyRound,
  Pencil,
  Plus,
  UserCheck,
} from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { Badge } from "@/components/ui/badge"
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { UserFormDialog } from "@/features/admin/user-form"
import { useConfirm } from "@/features/panel/components/confirm"
import {
  EmptyState,
  PageHeader,
  QueryBoundary,
} from "@/features/panel/components/page-parts"
import { generatePassword } from "@/features/panel/lib/format"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { useDebounced } from "@/features/panel/lib/use-debounced"
import { AdminService } from "@/gen/kakopomoci/v1/admin_pb"
import { UserRole, type User } from "@/gen/kakopomoci/v1/common_pb"
import { formatDateTime } from "@/lib/dates"
import { Tx } from "@/lib/tx"
import { usePrefs } from "@/stores/prefs"

function TempPasswordDialog({
  password,
  username,
  onClose,
}: {
  password: string | null
  username: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  return (
    <Dialog
      open={password !== null}
      onOpenChange={(open) => {
        if (!open) {
          setCopied(false)
          onClose()
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("admin:users.tempPassword.title")}</DialogTitle>
          <DialogDescription>
            {t("admin:users.tempPassword.text", { username })}
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <code
            data-testid="temp-password"
            className="flex-1 rounded-md bg-muted px-3 py-2 font-mono text-lg select-all"
          >
            {password}
          </code>
          <Button
            variant="outline"
            size="icon"
            aria-label={t("admin:users.tempPassword.copy")}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(password ?? "")
                setCopied(true)
                toast.success(t("admin:users.tempPassword.copied"))
              } catch {
                toast.error(t("common:errors.generic"))
              }
            }}
          >
            {copied ? <Check /> : <Copy />}
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          {t("admin:users.tempPassword.once")}
        </p>
        <DialogFooter>
          <Button onClick={onClose}>{t("panel:common.close")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** UsersPage: users table with create, edit, disable/enable and password reset. Route /panel/admin/korisnici. */
export function UsersPage() {
  const { t } = useTranslation()
  const script = usePrefs((s) => s.script)
  const [search, setSearch] = useState("")
  const query = useDebounced(search.trim(), 250)
  const [editing, setEditing] = useState<User | null>(null)
  const [open, setOpen] = useState(false)
  const [temp, setTemp] = useState<{
    password: string
    username: string
  } | null>(null)
  const { ask, dialog } = useConfirm()

  const list = useInfiniteQuery(
    AdminService.method.listUsers,
    { pageToken: "", query, pageSize: 50 },
    {
      pageParamKey: "pageToken",
      getNextPageParam: (last) => last.nextPageToken || undefined,
    }
  )
  const update = useRpcAction(AdminService.method.updateUser, {
    invalidate: [AdminService],
  })
  const reset = useRpcAction(AdminService.method.resetPassword, {
    invalidate: [AdminService],
  })
  const users = list.data?.pages.flatMap((p) => p.users) ?? []

  return (
    <div>
      <PageHeader
        title={t("admin:pages.users.title")}
        actions={
          <Button
            data-testid="user-create"
            onClick={() => {
              setEditing(null)
              setOpen(true)
            }}
          >
            <Plus /> {t("admin:users.create")}
          </Button>
        }
      />
      <div className="mb-4 flex max-w-sm flex-col gap-1.5">
        <Label htmlFor="user-search">{t("panel:common.search")}</Label>
        <Input
          id="user-search"
          data-testid="user-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("admin:users.searchPlaceholder")}
        />
      </div>
      <QueryBoundary query={list}>
        {() =>
          users.length === 0 ? (
            <EmptyState>{t("admin:users.empty")}</EmptyState>
          ) : (
            <>
              <Table data-testid="users-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("admin:users.fields.user")}</TableHead>
                    <TableHead>{t("admin:users.fields.role")}</TableHead>
                    <TableHead>{t("admin:users.fields.login")}</TableHead>
                    <TableHead>{t("admin:users.fields.lastLogin")}</TableHead>
                    <TableHead className="text-right">
                      {t("panel:common.actions")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((u) => {
                    const disabled = Boolean(u.disabledAt)
                    return (
                      <TableRow
                        key={u.id}
                        data-testid="row-user"
                        data-id={u.id}
                        data-disabled={disabled}
                      >
                        <TableCell className="font-medium">
                          <Tx>{u.displayName}</Tx>
                          {disabled ? (
                            <Badge variant="secondary" className="ml-2">
                              {t("admin:users.disabledBadge")}
                            </Badge>
                          ) : null}
                          <div className="text-xs font-normal text-muted-foreground">
                            {u.username} · {u.email}
                          </div>
                        </TableCell>
                        <TableCell>
                          {u.role === UserRole.ADMIN
                            ? t("common:enums.userRole.admin")
                            : t("common:enums.userRole.coordinator")}
                        </TableCell>
                        <TableCell className="text-sm">
                          {[
                            u.hasPassword ? t("admin:users.password") : null,
                            u.googleLinked ? "Google" : null,
                          ]
                            .filter(Boolean)
                            .join(", ") || t("admin:users.noLogin")}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDateTime(u.lastLoginAt, script) || "–"}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              data-testid="user-edit"
                              onClick={() => {
                                setEditing(u)
                                setOpen(true)
                              }}
                            >
                              <Pencil /> {t("panel:common.edit")}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              data-testid="user-reset-password"
                              onClick={() =>
                                ask({
                                  title: t("admin:users.resetConfirm.title"),
                                  description: t(
                                    "admin:users.resetConfirm.text",
                                    {
                                      username: u.username,
                                    }
                                  ),
                                  confirmLabel: t("admin:users.resetPassword"),
                                  destructive: true,
                                  onConfirm: async () => {
                                    // The server has no "generate" call: the client makes the temporary password.
                                    const password = generatePassword()
                                    const res = await reset.run({
                                      id: u.id,
                                      newPassword: password,
                                    })
                                    if (res)
                                      setTemp({
                                        password,
                                        username: u.username,
                                      })
                                  },
                                })
                              }
                            >
                              <KeyRound /> {t("admin:users.resetPassword")}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              data-testid={
                                disabled ? "user-enable" : "user-disable"
                              }
                              onClick={() =>
                                ask({
                                  title: disabled
                                    ? t("admin:users.enableConfirm.title")
                                    : t("admin:users.disableConfirm.title"),
                                  description: disabled
                                    ? t("admin:users.enableConfirm.text", {
                                        username: u.username,
                                      })
                                    : t("admin:users.disableConfirm.text", {
                                        username: u.username,
                                      }),
                                  confirmLabel: disabled
                                    ? t("admin:users.enable")
                                    : t("admin:users.disable"),
                                  destructive: !disabled,
                                  onConfirm: async () => {
                                    const res = await update.run({
                                      id: u.id,
                                      disabled: !disabled,
                                    })
                                    if (res)
                                      toast.success(
                                        disabled
                                          ? t("admin:users.enabled")
                                          : t("admin:users.disabledDone")
                                      )
                                  },
                                })
                              }
                            >
                              {disabled ? <UserCheck /> : <Ban />}{" "}
                              {disabled
                                ? t("admin:users.enable")
                                : t("admin:users.disable")}
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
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
      <UserFormDialog user={editing} open={open} onOpenChange={setOpen} />
      <TempPasswordDialog
        password={temp?.password ?? null}
        username={temp?.username ?? ""}
        onClose={() => setTemp(null)}
      />
      {dialog}
    </div>
  )
}
