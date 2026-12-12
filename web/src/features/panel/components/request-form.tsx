import { useForm } from "@tanstack/react-form"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import { type SupplyItem } from "@/gen/kakopomoci/v1/common_pb"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  FieldRow,
  SelectField,
  TextareaField,
  TextField,
} from "@/features/panel/components/form-fields"
import { ItemCombobox } from "@/features/panel/components/item-combobox"
import type { Option } from "@/features/panel/components/simple-select"
import {
  isPositiveQuantity,
  normalizeQuantity,
} from "@/features/panel/lib/format"
import { PRIORITY_VALUES } from "@/features/panel/lib/labels"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { Priority } from "@/gen/kakopomoci/v1/common_pb"
import { EmergencyService } from "@/gen/kakopomoci/v1/emergency_pb"
import { SupplyService } from "@/gen/kakopomoci/v1/supply_pb"
import { priorityInfo } from "@/lib/domain"

type Values = {
  locationId: string
  item: SupplyItem | null
  quantity: string
  priority: string
  publicNote: string
}

/** requestInput builds the CreateRequest payload. An empty quantity means "any amount". */
export function createRequestPayload(emergencyId: string, v: Values) {
  const quantity = normalizeQuantity(v.quantity)
  return {
    emergencyId,
    locationId: v.locationId,
    itemId: v.item?.id ?? "",
    quantityNeeded: quantity === "" ? undefined : quantity,
    priority: Number(v.priority) as Priority,
    publicNote: v.publicNote.trim(),
  }
}

type Props = {
  emergencyId: string
  siteOptions: Option[]
  /** Site preselected in the form (for example the current filter). */
  defaultSiteId?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** RequestFormDialog adds a supply request for a site. */
export function RequestFormDialog({
  emergencyId,
  siteOptions,
  defaultSiteId,
  open,
  onOpenChange,
}: Props) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("panel:requests.createTitle")}</DialogTitle>
          <DialogDescription>{t("panel:requests.formHint")}</DialogDescription>
        </DialogHeader>
        <RequestForm
          emergencyId={emergencyId}
          siteOptions={siteOptions}
          defaultSiteId={defaultSiteId}
          onCancel={() => onOpenChange(false)}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function RequestForm({
  emergencyId,
  siteOptions,
  defaultSiteId,
  onCancel,
  onSaved,
}: {
  emergencyId: string
  siteOptions: Option[]
  defaultSiteId?: string
  onCancel: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const create = useRpcAction(SupplyService.method.createRequest, {
    invalidate: [SupplyService, EmergencyService],
    success: "panel:requests.created",
  })

  const schema = useMemo(() => {
    const required = t("panel:validation.required")
    return z.object({
      locationId: z.string().min(1, required),
      item: z.custom<SupplyItem | null>().refine((v) => v !== null, required),
      quantity: z
        .string()
        .refine(
          (s) => s.trim() === "" || isPositiveQuantity(s),
          t("panel:validation.quantity")
        ),
      priority: z.string().min(1, required),
      publicNote: z.string().max(1000),
    })
  }, [t])

  const form = useForm({
    defaultValues: {
      locationId: defaultSiteId ?? siteOptions[0]?.value ?? "",
      item: null,
      quantity: "",
      priority: String(Priority.NORMAL),
      publicNote: "",
    } as Values,
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      const res = await create.run(createRequestPayload(emergencyId, value))
      if (res) onSaved()
    },
  })

  return (
    <form
      noValidate
      data-testid="request-form"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <FieldGroup>
        <form.Field name="locationId">
          {(field) => (
            <SelectField
              field={field}
              idPrefix="request"
              label={t("panel:requests.fields.site")}
              options={siteOptions}
            />
          )}
        </form.Field>
        <form.Field name="item">
          {(field) => {
            const invalid =
              field.state.meta.isTouched && !field.state.meta.isValid
            return (
              <Field data-invalid={invalid}>
                <FieldLabel htmlFor="request-item">
                  {t("panel:requests.fields.item")}
                </FieldLabel>
                <ItemCombobox
                  id="request-item"
                  data-testid="request-item"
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
        <FieldRow>
          <form.Subscribe selector={(s) => s.values.item}>
            {(item) => (
              <form.Field name="quantity">
                {(field) => (
                  <TextField
                    field={field}
                    idPrefix="request"
                    inputMode="decimal"
                    label={
                      item
                        ? `${t("panel:requests.fields.quantity")} (${item.unit})`
                        : t("panel:requests.fields.quantity")
                    }
                    description={t("panel:requests.fields.quantityHint")}
                  />
                )}
              </form.Field>
            )}
          </form.Subscribe>
          <form.Field name="priority">
            {(field) => (
              <SelectField
                field={field}
                idPrefix="request"
                label={t("panel:requests.fields.priority")}
                options={PRIORITY_VALUES.map((p) => ({
                  value: String(p),
                  label: t(`common:${priorityInfo(p).labelKey}`),
                }))}
              />
            )}
          </form.Field>
        </FieldRow>
        <form.Field name="publicNote">
          {(field) => (
            <TextareaField
              field={field}
              idPrefix="request"
              rows={2}
              label={t("panel:requests.fields.note")}
            />
          )}
        </form.Field>
        <FieldDescription>{t("panel:requests.publicHint")}</FieldDescription>
      </FieldGroup>
      <DialogFooter className="mt-6">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("panel:common.cancel")}
        </Button>
        <Button
          type="submit"
          data-testid="request-submit"
          disabled={create.isPending}
        >
          {t("panel:common.save")}
        </Button>
      </DialogFooter>
    </form>
  )
}
