import { useForm } from "@tanstack/react-form"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FieldGroup } from "@/components/ui/field"
import {
  FieldRow,
  SelectField,
  TextField,
} from "@/features/panel/components/form-fields"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { UserRole, type User } from "@/gen/kakopomoci/v1/common_pb"
import { AdminService } from "@/gen/kakopomoci/v1/admin_pb"

const MIN_PASSWORD = 10

type Values = {
  username: string
  email: string
  displayName: string
  role: string
  password: string
}

/** createUserPayload builds the CreateUser payload. An empty password means Google-only (no password). */
export function createUserPayload(v: Values) {
  return {
    username: v.username.trim(),
    email: v.email.trim(),
    displayName: v.displayName.trim(),
    role: Number(v.role) as UserRole,
    password: v.password === "" ? undefined : v.password,
  }
}

type Props = {
  /** User to edit, or null to create. */
  user: User | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** UserFormDialog creates a user or edits role, display name and email. */
export function UserFormDialog({ user, open, onOpenChange }: Props) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {user ? t("admin:users.editTitle") : t("admin:users.createTitle")}
          </DialogTitle>
          {user ? null : (
            <DialogDescription>{t("admin:users.createHint")}</DialogDescription>
          )}
        </DialogHeader>
        <UserForm
          key={user?.id ?? "new"}
          user={user}
          onCancel={() => onOpenChange(false)}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function UserForm({
  user,
  onCancel,
  onSaved,
}: {
  user: User | null
  onCancel: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const create = useRpcAction(AdminService.method.createUser, {
    invalidate: [AdminService],
    success: "admin:users.created",
  })
  const update = useRpcAction(AdminService.method.updateUser, {
    invalidate: [AdminService],
    success: "admin:users.updated",
  })

  const schema = useMemo(() => {
    const required = t("admin:validation.required")
    return z.object({
      username: z
        .string()
        .trim()
        .min(3, t("admin:validation.username"))
        .max(50, t("admin:validation.username"))
        .regex(/^[A-Za-z0-9._-]+$/, t("admin:validation.username")),
      email: z
        .string()
        .trim()
        .max(254)
        .pipe(z.email(t("admin:validation.email"))),
      displayName: z.string().trim().min(1, required).max(100),
      role: z.string().min(1, required),
      password: z
        .string()
        .refine(
          (s) => s === "" || s.length >= MIN_PASSWORD,
          t("admin:validation.password", { count: MIN_PASSWORD })
        ),
    })
  }, [t])

  const form = useForm({
    defaultValues: {
      username: user?.username ?? "",
      email: user?.email ?? "",
      displayName: user?.displayName ?? "",
      role: String(user?.role || UserRole.COORDINATOR),
      password: "",
    } as Values,
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      const res = user
        ? await update.run({
            id: user.id,
            role: Number(value.role) as UserRole,
            displayName: value.displayName.trim(),
            email: value.email.trim(),
          })
        : await create.run(createUserPayload(value))
      if (res) onSaved()
    },
  })

  return (
    <form
      noValidate
      data-testid="user-form"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <FieldGroup>
        <form.Field name="username">
          {(field) => (
            <TextField
              field={field}
              idPrefix="user"
              label={t("admin:users.fields.username")}
              autoComplete="off"
              disabled={user !== null}
            />
          )}
        </form.Field>
        <form.Field name="email">
          {(field) => (
            <TextField
              field={field}
              idPrefix="user"
              type="email"
              label={t("admin:users.fields.email")}
              autoComplete="off"
            />
          )}
        </form.Field>
        <FieldRow>
          <form.Field name="displayName">
            {(field) => (
              <TextField
                field={field}
                idPrefix="user"
                label={t("admin:users.fields.displayName")}
                autoComplete="off"
              />
            )}
          </form.Field>
          <form.Field name="role">
            {(field) => (
              <SelectField
                field={field}
                idPrefix="user"
                label={t("admin:users.fields.role")}
                options={[
                  {
                    value: String(UserRole.COORDINATOR),
                    label: t("common:enums.userRole.coordinator"),
                  },
                  {
                    value: String(UserRole.ADMIN),
                    label: t("common:enums.userRole.admin"),
                  },
                ]}
              />
            )}
          </form.Field>
        </FieldRow>
        {user ? null : (
          <form.Field name="password">
            {(field) => (
              <TextField
                field={field}
                idPrefix="user"
                type="password"
                autoComplete="new-password"
                label={t("admin:users.fields.password")}
                description={t("admin:users.fields.passwordHint")}
              />
            )}
          </form.Field>
        )}
      </FieldGroup>
      <DialogFooter className="mt-6">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("panel:common.cancel")}
        </Button>
        <Button
          type="submit"
          data-testid="user-submit"
          disabled={create.isPending || update.isPending}
        >
          {t("panel:common.save")}
        </Button>
      </DialogFooter>
    </form>
  )
}
