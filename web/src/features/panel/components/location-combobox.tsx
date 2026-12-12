import { useQuery } from "@connectrpc/connect-query"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { RemoteCombobox } from "@/features/panel/components/remote-combobox"
import { useDebounced } from "@/features/panel/lib/use-debounced"
import type { Location } from "@/gen/kakopomoci/v1/common_pb"
import { LocationService } from "@/gen/kakopomoci/v1/location_pb"
import { useTx } from "@/lib/tx"

type Props = {
  value: Location | null
  onChange: (location: Location | null) => void
  /** Location ids that must not be offered (already attached). */
  excludeIds?: string[]
  id?: string
  "data-testid"?: string
}

/** LocationCombobox searches locations on the server. */
export function LocationCombobox({
  value,
  onChange,
  excludeIds = [],
  id,
  "data-testid": testId = "location-combobox",
}: Props) {
  const { t } = useTranslation()
  const tx = useTx()
  const [query, setQuery] = useState("")
  const debounced = useDebounced(query, 200)
  const list = useQuery(LocationService.method.list, {
    query: debounced.trim(),
    pageSize: 20,
  })
  const items = (list.data?.locations ?? []).filter(
    (l) => !excludeIds.includes(l.id)
  )
  return (
    <RemoteCombobox<Location>
      items={items}
      getId={(l) => l.id}
      getLabel={(l) => tx(l.name)}
      getHint={(l) => tx([l.address, l.city].filter(Boolean).join(", "))}
      value={value}
      onChange={onChange}
      onQueryChange={setQuery}
      placeholder={t("panel:sites.searchLocation")}
      id={id}
      data-testid={testId}
    />
  )
}
