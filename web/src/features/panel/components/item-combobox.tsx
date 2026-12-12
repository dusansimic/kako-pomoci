import { useQuery } from "@connectrpc/connect-query"
import { useForm } from "@tanstack/react-form"
import { useMemo, useState, type Ref } from "react"
import { useTranslation } from "react-i18next"
import { z } from "zod"

import { Button } from "@/components/ui/button"
import { type SupplyItem } from "@/gen/kakopomoci/v1/common_pb"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FieldGroup } from "@/components/ui/field"
import { RemoteCombobox } from "@/features/panel/components/remote-combobox"
import {
  FieldRow,
  SelectField,
  TextField,
} from "@/features/panel/components/form-fields"
import { useRpcAction } from "@/features/panel/lib/rpc"
import { useDebounced } from "@/features/panel/lib/use-debounced"
import { SupplyService } from "@/gen/kakopomoci/v1/supply_pb"
import { useTx } from "@/lib/tx"

type Props = {
  value: SupplyItem | null
  onChange: (item: SupplyItem | null) => void
  /** Allow "add new item" inline. Default true. */
  allowCreate?: boolean
  id?: string
  inputRef?: Ref<HTMLInputElement>
  autoFocus?: boolean
  "aria-invalid"?: boolean
  "data-testid"?: string
}

/** ItemCombobox searches the supply catalog on the server and can create a new item inline. */
export function ItemCombobox({
  value,
  onChange,
  allowCreate = true,
  id,
  inputRef,
  autoFocus,
  "aria-invalid": invalid,
  "data-testid": testId = "item-combobox",
}: Props) {
  const { t } = useTranslation()
  const tx = useTx()
  const [query, setQuery] = useState("")
  const debounced = useDebounced(query, 200)
  const [creating, setCreating] = useState<string | null>(null)
  const items = useQuery(SupplyService.method.listItems, {
    query: debounced.trim(),
    limit: 20,
  })

  return (
    <>
      <RemoteCombobox<SupplyItem>
        items={items.data?.items ?? []}
        getId={(item) => item.id}
        getLabel={(item) => tx(item.name)}
        getHint={(item) => tx(item.unit)}
        value={value}
        onChange={onChange}
        onQueryChange={setQuery}
        onCreate={allowCreate ? setCreating : undefined}
        createLabel={(q) => t("panel:items.addNew", { name: q })}
        placeholder={t("panel:items.searchPlaceholder")}
        id={id}
        inputRef={inputRef}
        autoFocus={autoFocus}
        aria-invalid={invalid}
        data-testid={testId}
      />
      {allowCreate ? (
        <NewItemDialog
          name={creating}
          onClose={() => setCreating(null)}
          onCreated={(item) => {
            setCreating(null)
            onChange(item)
          }}
        />
      ) : null}
    </>
  )
}

function NewItemDialog({
  name,
  onClose,
  onCreated,
}: {
  name: string | null
  onClose: () => void
  onCreated: (item: SupplyItem) => void
}) {
  return (
    <Dialog open={name !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {name !== null ? (
          <NewItemForm
            initialName={name}
            onCreated={onCreated}
            onCancel={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

/** NewItemForm is the form to add a catalog item (name, unit, category). Used by the combobox and the items page. */
export function NewItemForm({
  initialName,
  item,
  onCreated,
  onCancel,
}: {
  initialName: string
  /** Item to edit. When set, the form renames or moves it instead of creating a new one. */
  item?: SupplyItem
  onCreated: (item: SupplyItem) => void
  onCancel: () => void
}) {
  const { t } = useTranslation()
  const tx = useTx()
  const categories = useQuery(SupplyService.method.listCategories, {})
  const create = useRpcAction(SupplyService.method.createItem, {
    invalidate: [SupplyService],
    success: "panel:items.created",
  })
  const update = useRpcAction(SupplyService.method.updateItem, {
    invalidate: [SupplyService],
    success: "panel:items.updated",
  })

  const schema = useMemo(
    () =>
      z.object({
        name: z.string().trim().min(1, t("panel:validation.required")).max(200),
        unit: z.string().trim().min(1, t("panel:validation.required")).max(20),
        categoryId: z.string(),
      }),
    [t]
  )

  const list = categories.data?.categories ?? []
  const form = useForm({
    defaultValues: {
      name: item?.name ?? initialName,
      unit: item?.unit ?? "kom",
      categoryId: item?.categoryId ?? "",
    },
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      const input = {
        categoryId: value.categoryId || list[0]?.id || "",
        name: value.name.trim(),
        unit: value.unit.trim(),
      }
      const res = item
        ? await update.run({ id: item.id, ...input })
        : await create.run(input)
      if (res?.item) onCreated(res.item)
    },
  })

  return (
    <form
      noValidate
      data-testid="item-form"
      onSubmit={(e) => {
        e.preventDefault()
        e.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {item ? t("panel:items.editTitle") : t("panel:items.newTitle")}
        </DialogTitle>
      </DialogHeader>
      <FieldGroup className="my-4">
        <form.Field name="name">
          {(field) => (
            <TextField
              field={field}
              idPrefix="item"
              label={t("panel:items.fields.name")}
              autoFocus
            />
          )}
        </form.Field>
        <FieldRow>
          <form.Field name="unit">
            {(field) => (
              <TextField
                field={field}
                idPrefix="item"
                label={t("panel:items.fields.unit")}
              />
            )}
          </form.Field>
          <form.Field name="categoryId">
            {(field) => (
              <SelectField
                field={field}
                idPrefix="item"
                label={t("panel:items.fields.category")}
                placeholder={tx(list[0]?.name)}
                options={list.map((c) => ({ value: c.id, label: tx(c.name) }))}
              />
            )}
          </form.Field>
        </FieldRow>
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("panel:common.cancel")}
        </Button>
        <Button
          type="submit"
          data-testid="item-submit"
          disabled={create.isPending || update.isPending}
        >
          {t("panel:common.save")}
        </Button>
      </DialogFooter>
    </form>
  )
}
