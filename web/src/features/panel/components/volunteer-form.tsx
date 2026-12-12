import { timestampDate, timestampFromDate } from "@bufbuild/protobuf/wkt"
import { useForm } from "@tanstack/react-form"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import { type VolunteerNeed } from "@/gen/kakopomoci/v1/common_pb"
import {
  Dialog,
  DialogContent,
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
import type { Option } from "@/features/panel/components/simple-select"
import { fromDateTimeLocal, toDateTimeLocal } from "@/features/panel/lib/format"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { EmergencyService } from "@/gen/kakopomoci/v1/emergency_pb"
import { VolunteerService } from "@/gen/kakopomoci/v1/volunteer_pb"

const NO_SITE = "none"

type Values = {
  title: string
  description: string
  locationId: string
  peopleNeeded: string
  skills: string
  startsAt: string
  endsAt: string
  contact: string
}

function initialValues(need: VolunteerNeed | null): Values {
  return {
    title: need?.title ?? "",
    description: need?.description ?? "",
    locationId: need?.locationId ?? NO_SITE,
    peopleNeeded:
      need?.peopleNeeded === undefined ? "" : String(need.peopleNeeded),
    skills: need?.skills.join(", ") ?? "",
    startsAt: toDateTimeLocal(
      need?.startsAt ? timestampDate(need.startsAt) : new Date()
    ),
    endsAt: need?.endsAt ? toDateTimeLocal(timestampDate(need.endsAt)) : "",
    contact: need?.contact ?? "",
  }
}

/** volunteerNeedInput builds the VolunteerNeedInput payload. */
export function volunteerNeedInput(v: Values) {
  const starts = fromDateTimeLocal(v.startsAt)
  const ends = fromDateTimeLocal(v.endsAt)
  return {
    locationId: v.locationId === NO_SITE ? undefined : v.locationId,
    title: v.title.trim(),
    description: v.description.trim(),
    peopleNeeded:
      v.peopleNeeded.trim() === "" ? undefined : Number(v.peopleNeeded),
    skills: v.skills
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    startsAt: starts ? timestampFromDate(starts) : undefined,
    endsAt: ends ? timestampFromDate(ends) : undefined,
    contact: v.contact.trim(),
  }
}

type Props = {
  emergencyId: string
  /** Need to edit, or null to create. */
  need: VolunteerNeed | null
  open: boolean
  siteOptions: Option[]
  onOpenChange: (open: boolean) => void
}

/** VolunteerFormDialog creates or edits a volunteer need. */
export function VolunteerFormDialog({
  emergencyId,
  need,
  open,
  siteOptions,
  onOpenChange,
}: Props) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {need
              ? t("panel:volunteers.editTitle")
              : t("panel:volunteers.createTitle")}
          </DialogTitle>
        </DialogHeader>
        <VolunteerForm
          key={need?.id ?? "new"}
          emergencyId={emergencyId}
          need={need}
          siteOptions={siteOptions}
          onCancel={() => onOpenChange(false)}
          onSaved={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function VolunteerForm({
  emergencyId,
  need,
  siteOptions,
  onCancel,
  onSaved,
}: {
  emergencyId: string
  need: VolunteerNeed | null
  siteOptions: Option[]
  onCancel: () => void
  onSaved: () => void
}) {
  const { t } = useTranslation()
  const create = useRpcAction(VolunteerService.method.createNeed, {
    invalidate: [VolunteerService, EmergencyService],
    success: "panel:volunteers.created",
  })
  const update = useRpcAction(VolunteerService.method.updateNeed, {
    invalidate: [VolunteerService, EmergencyService],
    success: "panel:volunteers.updated",
  })

  const schema = useMemo(() => {
    const required = t("panel:validation.required")
    return z
      .object({
        title: z.string().trim().min(1, required).max(200),
        description: z.string().max(5000),
        locationId: z.string(),
        peopleNeeded: z
          .string()
          .refine(
            (s) =>
              s.trim() === "" ||
              (Number.isInteger(Number(s)) &&
                Number(s) >= 1 &&
                Number(s) <= 100000),
            t("panel:validation.people")
          ),
        skills: z.string().refine(
          (s) =>
            s
              .split(",")
              .map((x) => x.trim())
              .filter(Boolean)
              .every((x) => x.length <= 50),
          t("panel:validation.skills")
        ),
        startsAt: z
          .string()
          .refine((s) => fromDateTimeLocal(s) !== null, required),
        endsAt: z.string(),
        contact: z.string().trim().min(1, required).max(300),
      })
      .refine(
        (v) => {
          const s = fromDateTimeLocal(v.startsAt)
          const e = fromDateTimeLocal(v.endsAt)
          return !e || !s || e > s
        },
        { path: ["endsAt"], message: t("panel:validation.endsAfterStart") }
      )
  }, [t])

  const form = useForm({
    defaultValues: initialValues(need),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      const input = volunteerNeedInput(value)
      const res = need
        ? await update.run({ id: need.id, need: input })
        : await create.run({ emergencyId, need: input })
      if (res) onSaved()
    },
  })

  return (
    <form
      noValidate
      data-testid="volunteer-form"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <FieldGroup>
        <form.Field name="title">
          {(field) => (
            <TextField
              field={field}
              idPrefix="volunteer"
              label={t("panel:volunteers.fields.title")}
            />
          )}
        </form.Field>
        <form.Field name="description">
          {(field) => (
            <TextareaField
              field={field}
              idPrefix="volunteer"
              label={t("panel:volunteers.fields.description")}
            />
          )}
        </form.Field>
        <FieldRow>
          <form.Field name="locationId">
            {(field) => (
              <SelectField
                field={field}
                idPrefix="volunteer"
                label={t("panel:volunteers.fields.site")}
                options={[
                  { value: NO_SITE, label: t("panel:volunteers.noSite") },
                  ...siteOptions,
                ]}
              />
            )}
          </form.Field>
          <form.Field name="peopleNeeded">
            {(field) => (
              <TextField
                field={field}
                idPrefix="volunteer"
                inputMode="numeric"
                label={t("panel:volunteers.fields.people")}
              />
            )}
          </form.Field>
        </FieldRow>
        <form.Field name="skills">
          {(field) => (
            <TextField
              field={field}
              idPrefix="volunteer"
              label={t("panel:volunteers.fields.skills")}
              description={t("panel:volunteers.fields.skillsHint")}
            />
          )}
        </form.Field>
        <FieldRow>
          <form.Field name="startsAt">
            {(field) => (
              <TextField
                field={field}
                idPrefix="volunteer"
                type="datetime-local"
                label={t("panel:volunteers.fields.startsAt")}
              />
            )}
          </form.Field>
          <form.Field name="endsAt">
            {(field) => (
              <TextField
                field={field}
                idPrefix="volunteer"
                type="datetime-local"
                label={t("panel:volunteers.fields.endsAt")}
              />
            )}
          </form.Field>
        </FieldRow>
        <form.Field name="contact">
          {(field) => (
            <TextField
              field={field}
              idPrefix="volunteer"
              label={t("panel:volunteers.fields.contact")}
              description={t("panel:volunteers.fields.contactHint")}
            />
          )}
        </form.Field>
      </FieldGroup>
      <DialogFooter className="mt-6">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("panel:common.cancel")}
        </Button>
        <Button
          type="submit"
          data-testid="volunteer-submit"
          disabled={create.isPending || update.isPending}
        >
          {t("panel:common.save")}
        </Button>
      </DialogFooter>
    </form>
  )
}
