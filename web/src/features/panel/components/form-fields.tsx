import type { AnyFieldApi } from "@tanstack/react-form"
import type { ComponentProps, ReactNode } from "react"

import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
  SimpleSelect,
  type Option,
} from "@/features/panel/components/simple-select"

function isInvalid(field: AnyFieldApi) {
  return field.state.meta.isTouched && !field.state.meta.isValid
}

type BaseProps = {
  field: AnyFieldApi
  label: string
  description?: string
  /** Prefix of the element id and data-testid. */
  idPrefix: string
}

type TextFieldProps = BaseProps &
  Omit<
    ComponentProps<typeof Input>,
    "value" | "onChange" | "onBlur" | "id" | "name"
  >

/** TextField binds a TanStack Form field (string value) to an Input with label and error. */
export function TextField({
  field,
  label,
  description,
  idPrefix,
  ...inputProps
}: TextFieldProps) {
  const invalid = isInvalid(field)
  const id = `${idPrefix}-${field.name}`
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        data-testid={id}
        name={field.name}
        value={field.state.value as string}
        aria-invalid={invalid}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.value)}
        {...inputProps}
      />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
    </Field>
  )
}

/** TextareaField binds a string field to a Textarea. */
export function TextareaField({
  field,
  label,
  description,
  idPrefix,
  rows = 3,
}: BaseProps & { rows?: number }) {
  const invalid = isInvalid(field)
  const id = `${idPrefix}-${field.name}`
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        id={id}
        data-testid={id}
        name={field.name}
        rows={rows}
        value={field.state.value as string}
        aria-invalid={invalid}
        onBlur={field.handleBlur}
        onChange={(e) => field.handleChange(e.target.value)}
      />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
    </Field>
  )
}

/** SelectField binds a string field to a SimpleSelect. */
export function SelectField({
  field,
  label,
  description,
  idPrefix,
  options,
  placeholder,
}: BaseProps & { options: Option[]; placeholder?: string }) {
  const invalid = isInvalid(field)
  const id = `${idPrefix}-${field.name}`
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <SimpleSelect
        id={id}
        data-testid={id}
        value={field.state.value as string}
        onValueChange={(v) => field.handleChange(v)}
        options={options}
        placeholder={placeholder}
        aria-invalid={invalid}
      />
      {description ? <FieldDescription>{description}</FieldDescription> : null}
      {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
    </Field>
  )
}

/** CheckboxField binds a boolean field to a Checkbox. */
export function CheckboxField({
  field,
  label,
  idPrefix,
}: Omit<BaseProps, "description">) {
  const id = `${idPrefix}-${field.name}`
  return (
    <Field orientation="horizontal">
      <Checkbox
        id={id}
        data-testid={id}
        checked={field.state.value as boolean}
        onCheckedChange={(checked) => field.handleChange(checked)}
      />
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
    </Field>
  )
}

/** FieldRow puts fields side by side on wide screens. */
export function FieldRow({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>
}
