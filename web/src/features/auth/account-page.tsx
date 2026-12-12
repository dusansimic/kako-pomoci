import { useMutation, useQuery } from "@connectrpc/connect-query"
import { useForm } from "@tanstack/react-form"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { z } from "zod"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { AuthService } from "@/gen/kakopomoci/v1/auth_pb"
import { formatDateTime, formatRelative } from "@/lib/dates"
import { errorMessage } from "@/lib/errors"
import { usePrefs } from "@/stores/prefs"

const MIN_PASSWORD = 10

function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const { t } = useTranslation()
  const change = useMutation(AuthService.method.changePassword)

  const schema = useMemo(
    () =>
      z
        .object({
          currentPassword: z
            .string()
            .min(1, t("panel:account.validation.required")),
          newPassword: z
            .string()
            .min(
              MIN_PASSWORD,
              t("panel:account.validation.min", { count: MIN_PASSWORD })
            ),
          confirm: z.string(),
          revokeOthers: z.boolean(),
        })
        .refine((v) => v.newPassword === v.confirm, {
          path: ["confirm"],
          message: t("panel:account.validation.mismatch"),
        }),
    [t]
  )

  const form = useForm({
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirm: "",
      revokeOthers: false,
    },
    validators: { onSubmit: schema },
    onSubmit: async ({ value, formApi }) => {
      change.reset()
      try {
        await change.mutateAsync({
          currentPassword: value.currentPassword,
          newPassword: value.newPassword,
          revokeOtherSessions: value.revokeOthers,
        })
      } catch {
        return
      }
      toast.success(t("panel:account.password.success"))
      formApi.reset()
    },
  })

  if (!hasPassword) {
    return (
      <Alert>
        <AlertDescription>
          {t("panel:account.password.noPassword")}
        </AlertDescription>
      </Alert>
    )
  }

  const textField = (
    name: "currentPassword" | "newPassword" | "confirm",
    labelKey: string,
    autoComplete: string
  ) => (
    <form.Field name={name}>
      {(field) => {
        const invalid = field.state.meta.isTouched && !field.state.meta.isValid
        return (
          <Field data-invalid={invalid}>
            <FieldLabel htmlFor={`pw-${name}`}>{t(labelKey)}</FieldLabel>
            <Input
              id={`pw-${name}`}
              type="password"
              autoComplete={autoComplete}
              value={field.state.value}
              aria-invalid={invalid}
              onBlur={field.handleBlur}
              onChange={(e) => field.handleChange(e.target.value)}
            />
            {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
          </Field>
        )
      }}
    </form.Field>
  )

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <FieldGroup>
        {change.error ? (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(change.error, t)}</AlertDescription>
          </Alert>
        ) : null}
        {textField(
          "currentPassword",
          "panel:account.password.current",
          "current-password"
        )}
        {textField("newPassword", "panel:account.password.new", "new-password")}
        {textField("confirm", "panel:account.password.confirm", "new-password")}
        <form.Field name="revokeOthers">
          {(field) => (
            <Field orientation="horizontal">
              <Checkbox
                id="pw-revoke-others"
                checked={field.state.value}
                onCheckedChange={(checked) => field.handleChange(checked)}
              />
              <FieldLabel htmlFor="pw-revoke-others">
                {t("panel:account.password.revokeOthers")}
              </FieldLabel>
            </Field>
          )}
        </form.Field>
        <Button type="submit" disabled={change.isPending}>
          {t("panel:account.password.submit")}
        </Button>
      </FieldGroup>
    </form>
  )
}

function SessionsList() {
  const { t } = useTranslation()
  const script = usePrefs((s) => s.script)
  const sessions = useQuery(AuthService.method.listMySessions, {
    pageSize: 100,
  })
  const revoke = useMutation(AuthService.method.revokeMySession)

  if (sessions.isPending) return <Skeleton className="h-20 w-full" />
  if (sessions.isError)
    return (
      <Alert variant="destructive">
        <AlertDescription>{errorMessage(sessions.error, t)}</AlertDescription>
      </Alert>
    )

  const list = sessions.data.sessions
  if (list.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        {t("panel:account.sessions.empty")}
      </p>
    )

  return (
    <ul
      className="flex flex-col divide-y"
      aria-label={t("panel:account.sessions.title")}
    >
      {list.map((s) => (
        <li
          key={s.id}
          className="flex flex-wrap items-center justify-between gap-2 py-3"
        >
          <div className="flex min-w-0 flex-col gap-0.5 text-sm">
            <div className="flex items-center gap-2">
              <span className="truncate font-medium">
                {s.userAgent || s.ip}
              </span>
              {s.current ? (
                <Badge>{t("panel:account.sessions.current")}</Badge>
              ) : null}
            </div>
            <span className="text-muted-foreground">
              {s.ip} ·{" "}
              {t("panel:account.sessions.lastSeen", {
                when: formatRelative(s.lastSeenAt, script),
              })}
            </span>
            <span className="text-muted-foreground">
              {t("panel:account.sessions.created", {
                when: formatDateTime(s.createdAt, script),
              })}
            </span>
          </div>
          {s.current || s.revokedAt ? null : (
            <Button
              variant="outline"
              size="sm"
              disabled={revoke.isPending}
              onClick={async () => {
                try {
                  await revoke.mutateAsync({ sessionId: s.id })
                  toast.success(t("panel:account.sessions.revoked"))
                  await sessions.refetch()
                } catch (error) {
                  toast.error(errorMessage(error, t))
                }
              }}
            >
              {t("panel:account.sessions.revoke")}
            </Button>
          )}
        </li>
      ))}
    </ul>
  )
}

/** AccountPage: own account (password change, sessions). Route /panel/nalog. */
export function AccountPage() {
  const { t } = useTranslation()
  const me = useQuery(AuthService.method.me, {})
  const user = me.data?.user

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-semibold">{t("panel:account.title")}</h1>
      <Card>
        <CardHeader>
          <CardTitle>{t("panel:account.password.title")}</CardTitle>
          <CardDescription>{user?.email}</CardDescription>
        </CardHeader>
        <CardContent>
          {user ? (
            <PasswordForm hasPassword={user.hasPassword} />
          ) : (
            <Skeleton className="h-40 w-full" />
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("panel:account.sessions.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <SessionsList />
        </CardContent>
      </Card>
    </div>
  )
}
