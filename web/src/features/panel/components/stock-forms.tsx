import { create } from "@bufbuild/protobuf"
import { useForm, type AnyFieldApi } from "@tanstack/react-form"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import {
  SupplyItemSchema,
  type SupplyItem,
} from "@/gen/kakopomoci/v1/common_pb"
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
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  FieldRow,
  SelectField,
  TextField,
} from "@/features/panel/components/form-fields"
import { ItemCombobox } from "@/features/panel/components/item-combobox"
import type { Option } from "@/features/panel/components/simple-select"
import {
  isPositiveQuantity,
  isSignedQuantity,
  normalizeQuantity,
} from "@/features/panel/lib/format"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { MovementKind } from "@/gen/kakopomoci/v1/common_pb"
import { SupplyService } from "@/gen/kakopomoci/v1/supply_pb"
import type { StockLine } from "@/gen/kakopomoci/v1/common_pb"

export type StockMode = "distribution" | "adjustment" | "transfer"

/** itemOfLine makes a catalog item from a stock line, to preselect it in a form. */
export function itemOfLine(line: StockLine): SupplyItem {
  return create(SupplyItemSchema, {
    id: line.itemId,
    name: line.itemName,
    unit: line.unit,
    categoryId: line.categoryId,
  })
}

type Props = {
  mode: StockMode | null
  emergencyId: string
  siteOptions: Option[]
  /** Preselected site and item (from a stock line). */
  initialSite?: string
  initialItem?: SupplyItem | null
  onClose: () => void
}

/** StockDialog is one dialog for distribution out, adjustment and transfer. */
export function StockDialog({ mode, onClose, ...rest }: Props) {
  const { t } = useTranslation()
  return (
    <Dialog open={mode !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        {mode ? (
          <>
            <DialogHeader>
              <DialogTitle>{t(`panel:stock.${mode}.title`)}</DialogTitle>
              <DialogDescription>
                {t(`panel:stock.${mode}.hint`)}
              </DialogDescription>
            </DialogHeader>
            {mode === "transfer" ? (
              <TransferForm {...rest} onClose={onClose} />
            ) : (
              <MovementForm mode={mode} {...rest} onClose={onClose} />
            )}
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function ItemField({ field, testId }: { field: AnyFieldApi; testId: string }) {
  const { t } = useTranslation()
  const invalid = field.state.meta.isTouched && !field.state.meta.isValid
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={testId}>{t("panel:stock.fields.item")}</FieldLabel>
      <ItemCombobox
        id={testId}
        data-testid={testId}
        allowCreate={false}
        value={field.state.value as SupplyItem | null}
        onChange={(item) => field.handleChange(item)}
        aria-invalid={invalid}
      />
      {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
    </Field>
  )
}

function Footer({
  onClose,
  pending,
  testId,
}: {
  onClose: () => void
  pending: boolean
  testId: string
}) {
  const { t } = useTranslation()
  return (
    <DialogFooter className="mt-6">
      <Button type="button" variant="outline" onClick={onClose}>
        {t("panel:common.cancel")}
      </Button>
      <Button type="submit" data-testid={testId} disabled={pending}>
        {t("panel:common.save")}
      </Button>
    </DialogFooter>
  )
}

/** movementPayload builds the RecordMovement payload of a distribution or adjustment. */
export function movementPayload(
  emergencyId: string,
  mode: "distribution" | "adjustment",
  v: {
    locationId: string
    item: SupplyItem | null
    quantity: string
    recipient: string
    note: string
  }
) {
  return {
    emergencyId,
    locationId: v.locationId,
    itemId: v.item?.id ?? "",
    kind:
      mode === "distribution"
        ? MovementKind.DISTRIBUTION_OUT
        : MovementKind.ADJUSTMENT,
    quantity: normalizeQuantity(v.quantity),
    recipient: mode === "distribution" ? v.recipient.trim() : "",
    note: v.note.trim(),
  }
}

function MovementForm({
  mode,
  emergencyId,
  siteOptions,
  initialSite,
  initialItem,
  onClose,
}: Omit<Props, "mode"> & { mode: "distribution" | "adjustment" }) {
  const { t } = useTranslation()
  const record = useRpcAction(SupplyService.method.recordMovement, {
    invalidate: [SupplyService],
    success: "panel:stock.saved",
  })
  const schema = useMemo(() => {
    const required = t("panel:validation.required")
    return z.object({
      locationId: z.string().min(1, required),
      item: z.custom<SupplyItem | null>().refine((v) => v !== null, required),
      quantity: z
        .string()
        .refine(
          mode === "adjustment" ? isSignedQuantity : isPositiveQuantity,
          mode === "adjustment"
            ? t("panel:validation.signedQuantity")
            : t("panel:validation.quantity")
        ),
      recipient: z.string().max(200),
      note: z.string().max(1000),
    })
  }, [t, mode])

  const form = useForm({
    defaultValues: {
      locationId: initialSite ?? siteOptions[0]?.value ?? "",
      item: initialItem ?? null,
      quantity: "",
      recipient: "",
      note: "",
    } as {
      locationId: string
      item: SupplyItem | null
      quantity: string
      recipient: string
      note: string
    },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      const res = await record.run(movementPayload(emergencyId, mode, value))
      if (res) onClose()
    },
  })

  return (
    <form
      noValidate
      data-testid={`${mode}-form`}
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
              idPrefix={mode}
              label={t("panel:stock.fields.site")}
              options={siteOptions}
            />
          )}
        </form.Field>
        <form.Field name="item">
          {(field) => <ItemField field={field} testId={`${mode}-item`} />}
        </form.Field>
        <form.Field name="quantity">
          {(field) => (
            <TextField
              field={field}
              idPrefix={mode}
              inputMode={mode === "adjustment" ? "text" : "decimal"}
              label={t("panel:stock.fields.quantity")}
              description={
                mode === "adjustment"
                  ? t("panel:stock.adjustment.quantityHint")
                  : undefined
              }
            />
          )}
        </form.Field>
        {mode === "distribution" ? (
          <form.Field name="recipient">
            {(field) => (
              <TextField
                field={field}
                idPrefix={mode}
                label={t("panel:stock.fields.recipient")}
              />
            )}
          </form.Field>
        ) : null}
        <form.Field name="note">
          {(field) => (
            <TextField
              field={field}
              idPrefix={mode}
              label={t("panel:stock.fields.note")}
            />
          )}
        </form.Field>
      </FieldGroup>
      <Footer
        onClose={onClose}
        pending={record.isPending}
        testId={`${mode}-submit`}
      />
    </form>
  )
}

/** transferPayload builds the Transfer payload. */
export function transferPayload(
  emergencyId: string,
  v: {
    fromLocationId: string
    toLocationId: string
    item: SupplyItem | null
    quantity: string
    note: string
  }
) {
  return {
    emergencyId,
    fromLocationId: v.fromLocationId,
    toLocationId: v.toLocationId,
    itemId: v.item?.id ?? "",
    quantity: normalizeQuantity(v.quantity),
    note: v.note.trim(),
  }
}

function TransferForm({
  emergencyId,
  siteOptions,
  initialSite,
  initialItem,
  onClose,
}: Omit<Props, "mode">) {
  const { t } = useTranslation()
  const transfer = useRpcAction(SupplyService.method.transfer, {
    invalidate: [SupplyService],
    success: "panel:stock.transfer.done",
  })
  const schema = useMemo(() => {
    const required = t("panel:validation.required")
    return z
      .object({
        fromLocationId: z.string().min(1, required),
        toLocationId: z.string().min(1, required),
        item: z.custom<SupplyItem | null>().refine((v) => v !== null, required),
        quantity: z
          .string()
          .refine(isPositiveQuantity, t("panel:validation.quantity")),
        note: z.string().max(1000),
      })
      .refine((v) => v.fromLocationId !== v.toLocationId, {
        path: ["toLocationId"],
        message: t("panel:validation.differentSites"),
      })
  }, [t])

  const form = useForm({
    defaultValues: {
      fromLocationId: initialSite ?? siteOptions[0]?.value ?? "",
      toLocationId: "",
      item: initialItem ?? null,
      quantity: "",
      note: "",
    } as {
      fromLocationId: string
      toLocationId: string
      item: SupplyItem | null
      quantity: string
      note: string
    },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      const res = await transfer.run(transferPayload(emergencyId, value))
      if (res) onClose()
    },
  })

  return (
    <form
      noValidate
      data-testid="transfer-form"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <FieldGroup>
        <FieldRow>
          <form.Field name="fromLocationId">
            {(field) => (
              <SelectField
                field={field}
                idPrefix="transfer"
                label={t("panel:stock.transfer.from")}
                options={siteOptions}
              />
            )}
          </form.Field>
          <form.Field name="toLocationId">
            {(field) => (
              <SelectField
                field={field}
                idPrefix="transfer"
                label={t("panel:stock.transfer.to")}
                options={siteOptions}
              />
            )}
          </form.Field>
        </FieldRow>
        <form.Field name="item">
          {(field) => <ItemField field={field} testId="transfer-item" />}
        </form.Field>
        <form.Field name="quantity">
          {(field) => (
            <TextField
              field={field}
              idPrefix="transfer"
              inputMode="decimal"
              label={t("panel:stock.fields.quantity")}
            />
          )}
        </form.Field>
        <form.Field name="note">
          {(field) => (
            <TextField
              field={field}
              idPrefix="transfer"
              label={t("panel:stock.fields.note")}
            />
          )}
        </form.Field>
      </FieldGroup>
      <Footer
        onClose={onClose}
        pending={transfer.isPending}
        testId="transfer-submit"
      />
    </form>
  )
}
