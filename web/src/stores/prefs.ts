import { create } from "zustand"
import { persist } from "zustand/middleware"

import type { Script } from "@/lib/translit"

type PrefsState = {
  script: Script
  setScript: (script: Script) => void
  toggleScript: () => void
}

function applyHtmlLang(script: Script) {
  if (typeof document !== "undefined") {
    document.documentElement.lang = script
  }
}

export const usePrefs = create<PrefsState>()(
  persist(
    (set, get) => ({
      script: "sr-Latn",
      setScript: (script) => {
        applyHtmlLang(script)
        set({ script })
      },
      toggleScript: () =>
        get().setScript(get().script === "sr-Latn" ? "sr-Cyrl" : "sr-Latn"),
    }),
    {
      name: "kp-prefs",
      partialize: (state) => ({ script: state.script }),
      onRehydrateStorage: () => (state) => {
        applyHtmlLang(state?.script ?? "sr-Latn")
      },
    }
  )
)

applyHtmlLang(usePrefs.getState().script)
