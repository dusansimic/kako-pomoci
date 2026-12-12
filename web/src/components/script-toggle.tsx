import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { usePrefs } from "@/stores/prefs"

/** ScriptToggle switches between Latin and Cyrillic. Choice is saved in the prefs store. */
export function ScriptToggle() {
  const { t } = useTranslation()
  const script = usePrefs((s) => s.script)
  const setScript = usePrefs((s) => s.setScript)

  return (
    <div
      role="group"
      aria-label={t("common:script.label")}
      className="inline-flex items-center gap-0.5 rounded-4xl border p-0.5"
    >
      <Button
        type="button"
        size="xs"
        variant={script === "sr-Latn" ? "default" : "ghost"}
        aria-pressed={script === "sr-Latn"}
        onClick={() => setScript("sr-Latn")}
      >
        {t("common:script.latin")}
      </Button>
      <Button
        type="button"
        size="xs"
        variant={script === "sr-Cyrl" ? "default" : "ghost"}
        aria-pressed={script === "sr-Cyrl"}
        onClick={() => setScript("sr-Cyrl")}
      >
        {t("common:script.cyrillic")}
      </Button>
    </div>
  )
}
