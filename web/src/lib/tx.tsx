import { useCallback } from "react"

import { toScript } from "@/lib/translit"
import { usePrefs } from "@/stores/prefs"

/** useTx returns a function that converts user content to the selected script. */
export function useTx(): (text: string | null | undefined) => string {
  const script = usePrefs((s) => s.script)
  return useCallback((text) => toScript(text ?? "", script), [script])
}

/** Tx renders user content (data from the database) in the selected script. */
export function Tx({ children }: { children?: string | null }) {
  const tx = useTx()
  return <>{tx(children)}</>
}
