import { useForm } from "@tanstack/react-form"
import { useMemo, useRef } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import { type SupplyItem } from "@/gen/kakopomoci/v1/common_pb"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { TextField } from "@/features/panel/components/form-fields"
import { ItemCombobox } from "@/features/panel/components/item-combobox"
import {
  SimpleSelect,
  type Option,
} from "@/features/panel/components/simple-select"
import {
  isPositiveQuantity,
  normalizeQuantity,
} from "@/features/panel/lib/format"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { MovementKind } from "@/gen/kakopomoci/v1/common_pb"
import { SupplyService } from "@/gen/kakopomoci/v1/supply_pb"
import { useTx } from "@/lib/tx"
import { useIntake } from "@/stores/intake"

type Values = {
  locationId: string
  item: SupplyItem | null
  quantity: string
  donorName: string
  note: string
}

/** intakePayload builds the RecordMovement payload of a donation. */
export function intakePayload(emergencyId: string, v: Values) {
  return {
    emergencyId,
    locationId: v.locationId,
    itemId: v.item?.id ?? "",
    kind: MovementKind.DONATION_IN,
    quantity: normalizeQuantity(v.quantity),
    donorName: v.donorName.trim(),
    note: v.note.trim(),
  }
}

/**
 * IntakeForm is the fast donation entry form. Enter submits. After a save the form
 * resets but keeps the site, and the focus goes back to the item field.
 */
export function IntakeForm({
  emergencyId,
  siteOptions,
}: {
  emergencyId: string
  siteOptions: Option[]
}) {
  const { t } = useTranslation()
  const tx = useTx()
  const itemInput = useRef<HTMLInputElement>(null)
  const lastSiteId = useIntake((s) => s.lastSiteId)
  const setLastSiteId = useIntake((s) => s.setLastSiteId)
  const record = useRpcAction(SupplyService.method.recordMovement, {
    invalidate: [SupplyService],
  })

  const initialSite = siteOptions.some((o) => o.value === lastSiteId)
    ? (lastSiteId ?? "")
    : (siteOptions[0]?.value ?? "")

  const schema = useMemo(() => {
    const required = t("panel:validation.required")
    return z.object({
      locationId: z.string().min(1, required),
      item: z.custom<SupplyItem | null>().refine((v) => v !== null, required),
      quantity: z
        .string()
        .refine(isPositiveQuantity, t("panel:validation.quantity")),
      donorName: z.string().max(200),
      note: z.string().max(1000),
    })
  }, [t])

  const emptyValues = (locationId: string): Values => ({
    locationId,
    item: null,
    quantity: "",
    donorName: "",
    note: "",
  })

  const form = useForm({
    defaultValues: emptyValues(initialSite),
    validators: { onSubmit: schema },
    onSubmit: async ({ value, formApi }) => {
      const res = await record.run(intakePayload(emergencyId, value))
      if (!res) return
      toast.success(
        t("panel:intake.saved", {
          quantity: value.quantity.trim(),
          unit: value.item?.unit ?? "",
          item: value.item ? tx(value.item.name) : "",
        })
      )
      formApi.reset(emptyValues(value.locationId))
      // Wait one tick: the combobox clears its text first, then the field gets the focus.
      setTimeout(() => itemInput.current?.focus(), 0)
    },
  })

  return (
    <form
      noValidate
      data-testid="intake-form"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <FieldGroup>
        <form.Field name="locationId">
          {(field) => {
            const invalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor="intake-site">
                  {t("panel:intake.fields.site")}
                </FieldLabel>
                <SimpleSelect
                  id="intake-site"
                  data-testid="intake-site"
                  value={field.state.value}
                  onValueChange={(v) => {
                    field.handleChange(v)
                    setLastSiteId(v)
                  }}
                  options={siteOptions}
                  aria-invalid={invalid}
                />
                {invalid ? (
                  <FieldError errors={field.state.meta.errors} />
                ) : null}
              </Field>
            )
          }}
        </form.Field>
        <form.Field name="item">
          {(field) => {
            const invalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor="intake-item">
                  {t("panel:intake.fields.item")}
                </FieldLabel>
                <ItemCombobox
                  id="intake-item"
                  data-testid="intake-item"
                  inputRef={itemInput}
                  autoFocus
                  value={field.state.value}
                  onChange={(item) => field.handleChange(item)}
                  aria-invalid={invalid}
                />
                {invalid ? (
                  <FieldError errors={field.state.meta.errors} />
                ) : null}
              </Field>
            )
          }}
        </form.Field>
        <form.Field name="quantity">
          {(field) => {
            const invalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor="intake-quantity">
                  {t("panel:intake.fields.quantity")}
                </FieldLabel>
                <div className="flex items-center gap-2">
                  <Input
                    id="intake-quantity"
                    data-testid="intake-quantity"
                    inputMode="decimal"
                    autoComplete="off"
                    className="text-lg"
                    value={field.state.value}
                    aria-invalid={invalid}
                    onBlur={field.handleBlur}
                    onChange={(e) => field.handleChange(e.target.value)}
                  />
                  <form.Subscribe selector={(s) => s.values.item}>
                    {(item) => (
                      <span
                        data-testid="intake-unit"
                        className="min-w-10 text-sm font-medium text-muted-foreground"
                      >
                        {item ? tx(item.unit) : ""}
                      </span>
                    )}
                  </form.Subscribe>
                </div>
                {invalid ? (
                  <FieldError errors={field.state.meta.errors} />
                ) : null}
              </Field>
            )
          }}
        </form.Field>
        <form.Field name="donorName">
          {(field) => (
            <TextField
              field={field}
              idPrefix="intake"
              label={t("panel:intake.fields.donor")}
              autoComplete="off"
            />
          )}
        </form.Field>
        <form.Field name="note">
          {(field) => (
            <TextField
              field={field}
              idPrefix="intake"
              label={t("panel:intake.fields.note")}
              autoComplete="off"
            />
          )}
        </form.Field>
        <Button
          type="submit"
          size="lg"
          data-testid="intake-submit"
          disabled={record.isPending}
        >
          {t("panel:intake.submit")}
        </Button>
      </FieldGroup>
    </form>
  )
}
