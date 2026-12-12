import { useQuery } from "@connectrpc/connect-query"

import type { Option } from "@/features/panel/components/simple-select"
import { EmergencyService } from "@/gen/kakopomoci/v1/emergency_pb"
import { useTx } from "@/lib/tx"

/** useEmergencySites loads the emergency and its sites, and builds options for a site select. */
export function useEmergencySites(emergencyId: string) {
  const tx = useTx()
  const query = useQuery(EmergencyService.method.get, { id: emergencyId })
  const sites = query.data?.sites ?? []
  const options: Option[] = sites.flatMap((s) =>
    s.location ? [{ value: s.location.id, label: tx(s.location.name) }] : []
  )
  return { query, emergency: query.data?.emergency, sites, options }
}
