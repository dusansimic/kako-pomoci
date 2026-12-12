import { Plus } from "lucide-react"
import { useState, type Ref } from "react"
import { useTranslation } from "react-i18next"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"

type Entry<T> =
  { kind: "item"; key: string; item: T } | { kind: "create"; key: string }

type Props<T> = {
  /** Items for the current query (the server does the filtering). */
  items: T[]
  getId: (item: T) => string
  getLabel: (item: T) => string
  /** Optional second line of an option. */
  getHint?: (item: T) => string | undefined
  value: T | null
  onChange: (item: T | null) => void
  /** Called on every typed query (not when an item is picked). */
  onQueryChange: (query: string) => void
  /** Shows a "create new" option when the query is not empty. Called with the query. */
  onCreate?: (query: string) => void
  /** Text of the create option, for example "Add new item". */
  createLabel?: (query: string) => string
  placeholder?: string
  id?: string
  inputRef?: Ref<HTMLInputElement>
  autoFocus?: boolean
  disabled?: boolean
  "data-testid"?: string
  "aria-invalid"?: boolean
}

/**
 * RemoteCombobox is a searchable single select whose options come from the server.
 * It never filters in the browser. The parent debounces onQueryChange and passes the result as items.
 */
export function RemoteCombobox<T>({
  items,
  getId,
  getLabel,
  getHint,
  value,
  onChange,
  onQueryChange,
  onCreate,
  createLabel,
  placeholder,
  id,
  inputRef,
  autoFocus,
  disabled,
  "data-testid": testId,
  "aria-invalid": invalid,
}: Props<T>) {
  const { t } = useTranslation()
  const [query, setQuery] = useState("")
  const [input, setInput] = useState(value ? getLabel(value) : "")
  const [previous, setPrevious] = useState(value)

  // The parent can reset or set the value: keep the input text in step.
  if (previous !== value) {
    setPrevious(value)
    setInput(value ? getLabel(value) : "")
    if (!value) setQuery("")
  }

  const trimmed = query.trim()
  const hasExact = items.some(
    (item) => getLabel(item).toLowerCase() === trimmed.toLowerCase()
  )
  const entries: Entry<T>[] = items.map((item) => ({
    kind: "item",
    key: getId(item),
    item,
  }))
  if (onCreate && trimmed && !hasExact)
    entries.push({ kind: "create", key: "__create__" })

  const selected: Entry<T> | null = value
    ? { kind: "item", key: getId(value), item: value }
    : null

  return (
    <Combobox<Entry<T>>
      items={entries}
      value={selected}
      inputValue={input}
      filter={null}
      isItemEqualToValue={(a, b) => a.key === b.key}
      itemToStringLabel={(entry) =>
        entry.kind === "create" ? trimmed : getLabel(entry.item)
      }
      onInputValueChange={(text, details) => {
        setInput(text)
        if (details.reason === "input-change") {
          setQuery(text)
          onQueryChange(text)
        }
      }}
      onValueChange={(entry) => {
        if (!entry) {
          onChange(null)
          return
        }
        if (entry.kind === "create") {
          onCreate?.(trimmed)
          return
        }
        setPrevious(entry.item)
        onChange(entry.item)
      }}
      disabled={disabled}
    >
      <ComboboxInput
        id={id}
        ref={inputRef}
        autoFocus={autoFocus}
        placeholder={placeholder}
        className="w-full"
        data-testid={testId}
        aria-invalid={invalid}
        autoComplete="off"
      />
      <ComboboxContent>
        <ComboboxEmpty>{t("panel:common.noResults")}</ComboboxEmpty>
        <ComboboxList>
          {(entry: Entry<T>) => (
            <ComboboxItem key={entry.key} value={entry}>
              {entry.kind === "create" ? (
                <span className="flex items-center gap-2 font-medium text-primary">
                  <Plus />
                  {createLabel?.(trimmed) ?? trimmed}
                </span>
              ) : (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{getLabel(entry.item)}</span>
                  {getHint?.(entry.item) ? (
                    <span className="truncate text-xs text-muted-foreground">
                      {getHint(entry.item)}
                    </span>
                  ) : null}
                </span>
              )}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
