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
  CheckboxField,
  FieldRow,
  SelectField,
  TextareaField,
  TextField,
} from "@/features/panel/components/form-fields"
import { MapPicker } from "@/features/panel/components/map-picker"
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  parseCoordinate,
  roundCoordinate,
} from "@/features/panel/lib/format"
import { LOCATION_KIND_VALUES } from "@/features/panel/lib/labels"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { LocationKind } from "@/gen/kakopomoci/v1/common_pb"
import {
  LocationService,
  type LocationInput,
} from "@/gen/kakopomoci/v1/location_pb"
import type { Location } from "@/gen/kakopomoci/v1/common_pb"
import { locationKindInfo } from "@/lib/domain"

type Values = {
  name: string
  kind: string
  address: string
  city: string
  lat: string
  lng: string
  phone: string
  email: string
  website: string
  openingHours: string
  description: string
  isPermanent: boolean
}

function initialValues(location: Location | null, center: Point): Values {
  return {
    name: location?.name ?? "",
    kind: String(location?.kind || LocationKind.DONATION_POINT),
    address: location?.address ?? "",
    city: location?.city ?? "",
    lat: String(location?.position?.lat ?? center.lat),
    lng: String(location?.position?.lng ?? center.lng),
    phone: location?.phone ?? "",
    email: location?.email ?? "",
    website: location?.website ?? "",
    openingHours: location?.openingHours ?? "",
    description: location?.description ?? "",
    isPermanent: location?.isPermanent ?? false,
  }
}

type Point = { lat: number; lng: number }

/** locationInput builds the RPC payload from the form values. Values must pass the form schema. */
export function locationInput(
  v: Values
): Pick<
  LocationInput,
  | "name"
  | "kind"
  | "address"
  | "city"
  | "phone"
  | "email"
  | "website"
  | "openingHours"
  | "description"
  | "isPermanent"
> & { position: Point } {
  return {
    name: v.name.trim(),
    kind: Number(v.kind) as LocationKind,
    address: v.address.trim(),
    city: v.city.trim(),
    position: {
      lat: roundCoordinate(parseCoordinate(v.lat)),
      lng: roundCoordinate(parseCoordinate(v.lng)),
    },
    phone: v.phone.trim(),
    email: v.email.trim(),
    website: v.website.trim(),
    openingHours: v.openingHours.trim(),
    description: v.description.trim(),
    isPermanent: v.isPermanent,
  }
}

type Props = {
  /** Location to edit, or null to create. */
  location: Location | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Initial map view for a new location (center of the emergency). */
  center?: Point
  zoom?: number
  onSaved?: (location: Location) => void
}

/** LocationFormDialog creates or edits a location. It has a map picker synced with lat/lng inputs. */
export function LocationFormDialog({
  location,
  open,
  onOpenChange,
  center,
  zoom,
  onSaved,
}: Props) {
  const { t } = useTranslation()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {location
              ? t("panel:locations.editTitle")
              : t("panel:locations.createTitle")}
          </DialogTitle>
          <DialogDescription>{t("panel:locations.formHint")}</DialogDescription>
        </DialogHeader>
        <LocationForm
          key={location?.id ?? "new"}
          location={location}
          center={center ?? DEFAULT_CENTER}
          zoom={zoom ?? DEFAULT_ZOOM}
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

function LocationForm({
  location,
  center,
  zoom,
  onCancel,
  onSaved,
}: {
  location: Location | null
  center: Point
  zoom: number
  onCancel: () => void
  onSaved: (location: Location) => void
}) {
  const { t } = useTranslation()
  const create = useRpcAction(LocationService.method.create, {
    invalidate: [LocationService],
    success: "panel:locations.created",
  })
  const update = useRpcAction(LocationService.method.update, {
    invalidate: [LocationService],
    success: "panel:locations.updated",
  })

  const schema = useMemo(() => {
    const required = t("panel:validation.required")
    const coordinate = (min: number, max: number, message: string) =>
      z.string().refine((s) => {
        const n = parseCoordinate(s)
        return Number.isFinite(n) && n >= min && n <= max
      }, message)
    return z.object({
      name: z.string().trim().min(1, required).max(200),
      kind: z.string().min(1, required),
      address: z.string().max(300),
      city: z.string().max(100),
      lat: coordinate(-90, 90, t("panel:validation.lat")),
      lng: coordinate(-180, 180, t("panel:validation.lng")),
      phone: z.string().max(50),
      email: z
        .string()
        .trim()
        .max(254)
        .refine(
          (s) => s === "" || z.email().safeParse(s).success,
          t("panel:validation.email")
        ),
      website: z
        .string()
        .trim()
        .max(500)
        .refine(
          (s) => s === "" || /^https?:\/\//.test(s),
          t("panel:validation.url")
        ),
      openingHours: z.string().max(500),
      description: z.string().max(5000),
      isPermanent: z.boolean(),
    })
  }, [t])

  const form = useForm({
    defaultValues: initialValues(location, center),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      const input = locationInput(value)
      const res = location
        ? await update.run({ id: location.id, location: input })
        : await create.run({ location: input })
      if (res?.location) onSaved(res.location)
    },
  })

  return (
    <form
      noValidate
      data-testid="location-form"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <FieldGroup>
        <FieldRow>
          <form.Field name="name">
            {(field) => (
              <TextField
                field={field}
                idPrefix="location"
                label={t("panel:locations.fields.name")}
                autoComplete="off"
              />
            )}
          </form.Field>
          <form.Field name="kind">
            {(field) => (
              <SelectField
                field={field}
                idPrefix="location"
                label={t("panel:locations.fields.kind")}
                options={LOCATION_KIND_VALUES.map((k) => ({
                  value: String(k),
                  label: t(`common:${locationKindInfo(k).labelKey}`),
                }))}
              />
            )}
          </form.Field>
        </FieldRow>
        <FieldRow>
          <form.Field name="address">
            {(field) => (
              <TextField
                field={field}
                idPrefix="location"
                label={t("panel:locations.fields.address")}
              />
            )}
          </form.Field>
          <form.Field name="city">
            {(field) => (
              <TextField
                field={field}
                idPrefix="location"
                label={t("panel:locations.fields.city")}
              />
            )}
          </form.Field>
        </FieldRow>
        <form.Subscribe
          selector={(s) => [s.values.lat, s.values.lng, s.values.kind] as const}
        >
          {([lat, lng, kind]) => {
            const point = {
              lat: parseCoordinate(lat),
              lng: parseCoordinate(lng),
            }
            const valid =
              Number.isFinite(point.lat) && Number.isFinite(point.lng)
            return (
              <MapPicker
                value={valid ? point : null}
                center={center}
                zoom={zoom}
                kind={Number(kind) as LocationKind}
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
                idPrefix="location"
                inputMode="decimal"
                label={t("panel:locations.fields.lat")}
              />
            )}
          </form.Field>
          <form.Field name="lng">
            {(field) => (
              <TextField
                field={field}
                idPrefix="location"
                inputMode="decimal"
                label={t("panel:locations.fields.lng")}
              />
            )}
          </form.Field>
        </FieldRow>
        <FieldRow>
          <form.Field name="phone">
            {(field) => (
              <TextField
                field={field}
                idPrefix="location"
                type="tel"
                label={t("panel:locations.fields.phone")}
              />
            )}
          </form.Field>
          <form.Field name="email">
            {(field) => (
              <TextField
                field={field}
                idPrefix="location"
                type="email"
                label={t("panel:locations.fields.email")}
              />
            )}
          </form.Field>
        </FieldRow>
        <FieldRow>
          <form.Field name="website">
            {(field) => (
              <TextField
                field={field}
                idPrefix="location"
                inputMode="url"
                label={t("panel:locations.fields.website")}
              />
            )}
          </form.Field>
          <form.Field name="openingHours">
            {(field) => (
              <TextField
                field={field}
                idPrefix="location"
                label={t("panel:locations.fields.openingHours")}
              />
            )}
          </form.Field>
        </FieldRow>
        <form.Field name="description">
          {(field) => (
            <TextareaField
              field={field}
              idPrefix="location"
              label={t("panel:locations.fields.description")}
            />
          )}
        </form.Field>
        <form.Field name="isPermanent">
          {(field) => (
            <CheckboxField
              field={field}
              idPrefix="location"
              label={t("panel:locations.fields.isPermanent")}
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
          data-testid="location-submit"
          disabled={create.isPending || update.isPending}
        >
          {t("panel:common.save")}
        </Button>
      </DialogFooter>
    </form>
  )
}
