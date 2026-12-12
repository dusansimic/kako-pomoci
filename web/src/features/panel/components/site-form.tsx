import { useForm } from "@tanstack/react-form"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import { type Site } from "@/gen/kakopomoci/v1/common_pb"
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
import { SITE_STATUS_VALUES } from "@/features/panel/lib/labels"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { SiteStatus } from "@/gen/kakopomoci/v1/common_pb"
import { EmergencyService } from "@/gen/kakopomoci/v1/emergency_pb"
import { siteStatusInfo } from "@/lib/domain"
import { Tx } from "@/lib/tx"

type Values = {
  status: string
  publicNote: string
  internalNote: string
  capacity: string
  occupancy: string
}

function initialValues(site: Site): Values {
  return {
    status: String(site.status || SiteStatus.OPEN),
    publicNote: site.publicNote,
    internalNote: site.internalNote,
    capacity: site.capacity === undefined ? "" : String(site.capacity),
    occupancy: site.occupancy === undefined ? "" : String(site.occupancy),
  }
}

/** siteInput builds the SiteInput payload. Empty capacity or occupancy means "not set". */
export function siteInput(v: Values) {
  return {
    status: Number(v.status) as SiteStatus,
    publicNote: v.publicNote.trim(),
    internalNote: v.internalNote.trim(),
    capacity: v.capacity.trim() === "" ? undefined : Number(v.capacity),
    occupancy: v.occupancy.trim() === "" ? undefined : Number(v.occupancy),
  }
}

/** siteInputOf copies a site into a SiteInput (used to change one field, for example the status). */
export function siteInputOf(site: Site, status: SiteStatus = site.status) {
  return {
    status,
    publicNote: site.publicNote,
    internalNote: site.internalNote,
    capacity: site.capacity,
    occupancy: site.occupancy,
  }
}

/** SiteFormDialog edits status, notes, capacity and occupancy of a site. */
export function SiteFormDialog({
  site,
  onClose,
}: {
  site: Site | null
  onClose: () => void
}) {
  return (
    <Dialog open={site !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        {site ? <SiteForm site={site} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function SiteForm({ site, onClose }: { site: Site; onClose: () => void }) {
  const { t } = useTranslation()
  const update = useRpcAction(EmergencyService.method.updateSite, {
    invalidate: [EmergencyService],
    success: "panel:sites.updated",
  })

  const schema = useMemo(() => {
    const count = z
      .string()
      .refine(
        (s) =>
          s.trim() === "" ||
          (Number.isInteger(Number(s)) &&
            Number(s) >= 0 &&
            Number(s) <= 1_000_000),
        t("panel:validation.count")
      )
    return z.object({
      status: z.string().min(1),
      publicNote: z.string().max(1000),
      internalNote: z.string().max(2000),
      capacity: count,
      occupancy: count,
    })
  }, [t])

  const form = useForm({
    defaultValues: initialValues(site),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      const res = await update.run({
        emergencyId: site.emergencyId,
        locationId: site.location?.id ?? "",
        site: siteInput(value),
      })
      if (res) onClose()
    },
  })

  return (
    <form
      noValidate
      data-testid="site-form"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {t("panel:sites.editTitle")}: <Tx>{site.location?.name}</Tx>
        </DialogTitle>
      </DialogHeader>
      <FieldGroup className="my-4">
        <form.Field name="status">
          {(field) => (
            <SelectField
              field={field}
              idPrefix="site"
              label={t("panel:sites.fields.status")}
              options={SITE_STATUS_VALUES.map((s) => ({
                value: String(s),
                label: t(`common:${siteStatusInfo(s).labelKey}`),
              }))}
            />
          )}
        </form.Field>
        <FieldRow>
          <form.Field name="capacity">
            {(field) => (
              <TextField
                field={field}
                idPrefix="site"
                inputMode="numeric"
                label={t("panel:sites.fields.capacity")}
              />
            )}
          </form.Field>
          <form.Field name="occupancy">
            {(field) => (
              <TextField
                field={field}
                idPrefix="site"
                inputMode="numeric"
                label={t("panel:sites.fields.occupancy")}
              />
            )}
          </form.Field>
        </FieldRow>
        <form.Field name="publicNote">
          {(field) => (
            <TextareaField
              field={field}
              idPrefix="site"
              rows={2}
              label={t("panel:sites.fields.publicNote")}
              description={t("panel:sites.fields.publicNoteHint")}
            />
          )}
        </form.Field>
        <form.Field name="internalNote">
          {(field) => (
            <TextareaField
              field={field}
              idPrefix="site"
              rows={2}
              label={t("panel:sites.fields.internalNote")}
              description={t("panel:sites.fields.internalNoteHint")}
            />
          )}
        </form.Field>
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("panel:common.cancel")}
        </Button>
        <Button
          type="submit"
          data-testid="site-submit"
          disabled={update.isPending}
        >
          {t("panel:common.save")}
        </Button>
      </DialogFooter>
    </form>
  )
}
