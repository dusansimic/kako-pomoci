import { timestampDate, timestampFromDate } from "@bufbuild/protobuf/wkt"
import { useForm } from "@tanstack/react-form"
import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import { type Emergency } from "@/gen/kakopomoci/v1/common_pb"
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
  TextareaField,
  TextField,
} from "@/features/panel/components/form-fields"
import { MapPicker } from "@/features/panel/components/map-picker"
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  fromDateTimeLocal,
  parseCoordinate,
  roundCoordinate,
  slugify,
  toDateTimeLocal,
} from "@/features/panel/lib/format"
import {
  EMERGENCY_KINDS,
  EMERGENCY_STATUS_KEYS,
  EMERGENCY_STATUS_VALUES,
} from "@/features/panel/lib/labels"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { EmergencyStatus } from "@/gen/kakopomoci/v1/common_pb"
import { EmergencyService } from "@/gen/kakopomoci/v1/emergency_pb"

type Values = {
  title: string
  slug: string
  summary: string
  description: string
  kind: string
  lat: string
  lng: string
  zoom: string
  startedAt: string
  status: string
}

function initialValues(emergency: Emergency | null): Values {
  return {
    title: emergency?.title ?? "",
    slug: emergency?.slug ?? "",
    summary: emergency?.summary ?? "",
    description: emergency?.description ?? "",
    kind: emergency?.kind || "flood",
    lat: String(emergency?.center?.lat ?? DEFAULT_CENTER.lat),
    lng: String(emergency?.center?.lng ?? DEFAULT_CENTER.lng),
    zoom: String(emergency?.defaultZoom || DEFAULT_ZOOM),
    startedAt: toDateTimeLocal(
      emergency?.startedAt ? timestampDate(emergency.startedAt) : new Date()
    ),
    status: String(EmergencyStatus.DRAFT),
  }
}

/** emergencyInput builds the RPC payload from the form values. Values must pass the form schema. */
export function emergencyInput(v: Values) {
  const startedAt = fromDateTimeLocal(v.startedAt)
  return {
    slug: v.slug.trim(),
    title: v.title.trim(),
    summary: v.summary.trim(),
    description: v.description.trim(),
    kind: v.kind,
    center: {
      lat: roundCoordinate(parseCoordinate(v.lat)),
      lng: roundCoordinate(parseCoordinate(v.lng)),
    },
    defaultZoom: Number(v.zoom),
    startedAt: startedAt ? timestampFromDate(startedAt) : undefined,
  }
}

type Props = {
  /** The emergency to edit, or null to create one. */
  emergency: Emergency | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: (emergency: Emergency) => void
}

/** EmergencyFormDialog creates or edits an emergency. */
export function EmergencyFormDialog({
  emergency,
  open,
  onOpenChange,
  onSaved,
}: Props) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {emergency
              ? t("panel:emergencies.editTitle")
              : t("panel:emergencies.createTitle")}
          </DialogTitle>
          <DialogDescription>
            {t("panel:emergencies.formHint")}
          </DialogDescription>
        </DialogHeader>
        <EmergencyForm
          key={emergency?.id ?? "new"}
          emergency={emergency}
          onCancel={() => onOpenChange(false)}
          onSaved={(saved) => {
            onOpenChange(false)
            onSaved?.(saved)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function EmergencyForm({
  emergency,
  onCancel,
  onSaved,
}: {
  emergency: Emergency | null
  onCancel: () => void
  onSaved: (emergency: Emergency) => void
}) {
  const { t } = useTranslation()
  const [slugEdited, setSlugEdited] = useState(emergency !== null)
  const create = useRpcAction(EmergencyService.method.create, {
    invalidate: [EmergencyService],
    success: "panel:emergencies.created",
  })
  const update = useRpcAction(EmergencyService.method.update, {
    invalidate: [EmergencyService],
    success: "panel:emergencies.updated",
  })

  const schema = useMemo(() => {
    const required = t("panel:validation.required")
    const coordinate = (min: number, max: number, message: string) =>
      z.string().refine((s) => {
        const n = parseCoordinate(s)
        return Number.isFinite(n) && n >= min && n <= max
      }, message)
    return z.object({
      title: z.string().trim().min(1, required).max(200),
      slug: z
        .string()
        .trim()
        .min(1, required)
        .max(100)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, t("panel:validation.slug")),
      summary: z.string().max(500),
      description: z.string().max(20000),
      kind: z.string().min(1, required),
      lat: coordinate(-90, 90, t("panel:validation.lat")),
      lng: coordinate(-180, 180, t("panel:validation.lng")),
      zoom: z.string().refine((s) => {
        const n = Number(s)
        return Number.isInteger(n) && n >= 1 && n <= 22
      }, t("panel:validation.zoom")),
      startedAt: z.string().min(1, required),
      status: z.string(),
    })
  }, [t])

  const form = useForm({
    defaultValues: initialValues(emergency),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      const input = emergencyInput(value)
      const res = emergency
        ? await update.run({ id: emergency.id, emergency: input })
        : await create.run({
            emergency: input,
            status: Number(value.status) as EmergencyStatus,
          })
      if (res?.emergency) onSaved(res.emergency)
    },
  })

  const pending = create.isPending || update.isPending

  return (
    <form
      noValidate
      data-testid="emergency-form"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <FieldGroup>
        <form.Field
          name="title"
          listeners={{
            onChange: ({ value }) => {
              if (!slugEdited) form.setFieldValue("slug", slugify(value))
            },
          }}
        >
          {(field) => (
            <TextField
              field={field}
              idPrefix="emergency"
              label={t("panel:emergencies.fields.title")}
              autoComplete="off"
            />
          )}
        </form.Field>
        <FieldRow>
          <form.Field name="slug">
            {(field) => (
              <TextField
                field={field}
                idPrefix="emergency"
                label={t("panel:emergencies.fields.slug")}
                description={t("panel:emergencies.fields.slugHint")}
                autoComplete="off"
                onInput={() => setSlugEdited(true)}
              />
            )}
          </form.Field>
          <form.Field name="kind">
            {(field) => (
              <SelectField
                field={field}
                idPrefix="emergency"
                label={t("panel:emergencies.fields.kind")}
                options={EMERGENCY_KINDS.map((k) => ({
                  value: k,
                  label: t(`panel:enums.emergencyKind.${k}`),
                }))}
              />
            )}
          </form.Field>
        </FieldRow>
        <form.Field name="summary">
          {(field) => (
            <TextareaField
              field={field}
              idPrefix="emergency"
              rows={2}
              label={t("panel:emergencies.fields.summary")}
            />
          )}
        </form.Field>
        <form.Field name="description">
          {(field) => (
            <TextareaField
              field={field}
              idPrefix="emergency"
              rows={4}
              label={t("panel:emergencies.fields.description")}
            />
          )}
        </form.Field>
        <FieldRow>
          <form.Field name="startedAt">
            {(field) => (
              <TextField
                field={field}
                idPrefix="emergency"
                type="datetime-local"
                label={t("panel:emergencies.fields.startedAt")}
              />
            )}
          </form.Field>
          {emergency ? null : (
            <form.Field name="status">
              {(field) => (
                <SelectField
                  field={field}
                  idPrefix="emergency"
                  label={t("panel:emergencies.fields.status")}
                  options={EMERGENCY_STATUS_VALUES.map((s) => ({
                    value: String(s),
                    label: t(EMERGENCY_STATUS_KEYS[s]),
                  }))}
                />
              )}
            </form.Field>
          )}
        </FieldRow>
        <form.Subscribe selector={(s) => [s.values.lat, s.values.lng] as const}>
          {([lat, lng]) => {
            const point = {
              lat: parseCoordinate(lat),
              lng: parseCoordinate(lng),
            }
            const valid =
              Number.isFinite(point.lat) && Number.isFinite(point.lng)
            return (
              <MapPicker
                value={valid ? point : null}
                center={DEFAULT_CENTER}
                zoom={emergency?.defaultZoom || DEFAULT_ZOOM}
                onChange={(p) => {
                  form.setFieldValue("lat", String(p.lat))
                  form.setFieldValue("lng", String(p.lng))
                }}
              />
            )
          }}
        </form.Subscribe>
        <FieldRow>
          <form.Field name="lat">
            {(field) => (
              <TextField
                field={field}
                idPrefix="emergency"
                inputMode="decimal"
                label={t("panel:emergencies.fields.lat")}
              />
            )}
          </form.Field>
          <form.Field name="lng">
            {(field) => (
              <TextField
                field={field}
                idPrefix="emergency"
                inputMode="decimal"
                label={t("panel:emergencies.fields.lng")}
              />
            )}
          </form.Field>
        </FieldRow>
        <form.Field name="zoom">
          {(field) => (
            <TextField
              field={field}
              idPrefix="emergency"
              inputMode="numeric"
              label={t("panel:emergencies.fields.zoom")}
            />
          )}
        </form.Field>
      </FieldGroup>
      <DialogFooter className="mt-6">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("panel:common.cancel")}
        </Button>
        <Button type="submit" data-testid="emergency-submit" disabled={pending}>
          {t("panel:common.save")}
        </Button>
      </DialogFooter>
    </form>
  )
}
