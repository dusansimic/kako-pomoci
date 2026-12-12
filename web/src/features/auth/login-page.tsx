import { useMutation } from "@connectrpc/connect-query"
import { useForm } from "@tanstack/react-form"
import { useQueryClient } from "@tanstack/react-query"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate, useSearchParams } from "react-router"
import { z } from "zod"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { safeNext } from "@/features/auth/api"
import { AuthService } from "@/gen/kakopomoci/v1/auth_pb"
import { errorMessage } from "@/lib/errors"

/** LoginPage: password login and the Google button. Route /prijava. */
export function LoginPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [params] = useSearchParams()
  const login = useMutation(AuthService.method.login)

  const schema = useMemo(
    () =>
      z.object({
        login: z
          .string()
          .trim()
          .min(1, t("auth:login.validation.loginRequired")),
        password: z
          .string()
          .min(1, t("auth:login.validation.passwordRequired")),
      }),
    [t]
  )

  const form = useForm({
    defaultValues: { login: "", password: "" },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      login.reset()
      try {
        await login.mutateAsync({
          login: value.login.trim(),
          password: value.password,
        })
      } catch {
        return // The error is shown from login.error.
      }
      queryClient.clear()
      await navigate(safeNext(params.get("next")), { replace: true })
    },
  })

  const accountError = params.get("greska")

  return (
    <div className="mx-auto w-full max-w-sm py-8">
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">{t("auth:login.title")}</CardTitle>
          <CardDescription>{t("auth:login.description")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {accountError === "nalog" ? (
            <Alert variant="destructive">
              <AlertDescription>
                {t("auth:login.errors.nalog")}
              </AlertDescription>
            </Alert>
          ) : null}
          {login.error ? (
            <Alert variant="destructive">
              <AlertDescription>
                {errorMessage(login.error, t) || t("auth:login.failed")}
              </AlertDescription>
            </Alert>
          ) : null}
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              e.stopPropagation()
              void form.handleSubmit()
            }}
          >
            <FieldGroup>
              <form.Field name="login">
                {(field) => {
                  const invalid =
                    field.state.meta.isTouched && !field.state.meta.isValid
                  return (
                    <Field data-invalid={invalid}>
                      <FieldLabel htmlFor={field.name}>
                        {t("auth:login.login")}
                      </FieldLabel>
                      <Input
                        id={field.name}
                        name={field.name}
                        autoComplete="username"
                        autoCapitalize="none"
                        value={field.state.value}
                        aria-invalid={invalid}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                      {invalid ? (
                        <FieldError errors={field.state.meta.errors} />
                      ) : null}
                    </Field>
                  )
                }}
              </form.Field>
              <form.Field name="password">
                {(field) => {
                  const invalid =
                    field.state.meta.isTouched && !field.state.meta.isValid
                  return (
                    <Field data-invalid={invalid}>
                      <FieldLabel htmlFor={field.name}>
                        {t("auth:login.password")}
                      </FieldLabel>
                      <Input
                        id={field.name}
                        name={field.name}
                        type="password"
                        autoComplete="current-password"
                        value={field.state.value}
                        aria-invalid={invalid}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                      {invalid ? (
                        <FieldError errors={field.state.meta.errors} />
                      ) : null}
                    </Field>
                  )
                }}
              </form.Field>
              <Button type="submit" disabled={login.isPending}>
                {login.isPending
                  ? t("auth:login.submitting")
                  : t("auth:login.submit")}
              </Button>
            </FieldGroup>
          </form>
          <FieldSeparator>{t("auth:login.or")}</FieldSeparator>
          {/* Full page navigation: the server starts the OAuth flow. */}
          <a
            href="/auth/google"
            className={buttonVariants({ variant: "outline" })}
          >
            {t("auth:login.google")}
          </a>
        </CardContent>
      </Card>
    </div>
  )
}
