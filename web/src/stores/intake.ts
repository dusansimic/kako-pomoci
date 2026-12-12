import { create } from "zustand"
import { persist } from "zustand/middleware"

type IntakeState = {
  lastSiteId: string | null
  setLastSiteId: (id: string | null) => void
}

/** Remembers the last site used in the donation intake form. */
export const useIntake = create<IntakeState>()(
  persist(
    (set) => ({
      lastSiteId: null,
      setLastSiteId: (lastSiteId) => set({ lastSiteId }),
    }),
    { name: "kp-intake" }
  )
)
