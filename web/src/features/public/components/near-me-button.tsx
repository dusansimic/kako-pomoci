import { LocateFixed, LocateOff } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"

import { Button } from "@/components/ui/button"
import { useGeo } from "@/stores/geo"

/** NearMeButton asks the browser for the position and stores it. Sites are then sorted by distance. */
export function NearMeButton() {
  const { t } = useTranslation()
  const position = useGeo((s) => s.position)
  const setPosition = useGeo((s) => s.setPosition)
  const clear = useGeo((s) => s.clear)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const locate = () => {
    setError(null)
    if (!("geolocation" in navigator)) {
      setError(t("public:sites.nearMeUnsupported"))
      return
    }
    setBusy(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy(false)
        setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude })
      },
      () => {
        setBusy(false)
        setError(t("public:sites.nearMeDenied"))
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 60_000 }
    )
  }

  return (
    <div className="flex flex-col gap-1">
      {position ? (
        <Button type="button" variant="outline" size="sm" onClick={clear}>
          <LocateOff aria-hidden data-icon="inline-start" />
          {t("public:sites.nearMeOff")}
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={locate}
          disabled={busy}
          data-testid="near-me"
        >
          <LocateFixed aria-hidden data-icon="inline-start" />
          {t("public:sites.nearMe")}
        </Button>
      )}
      <div aria-live="polite" className="text-xs text-muted-foreground">
        {error ? (
          <span role="alert" className="text-destructive">
            {error}
          </span>
        ) : position ? (
          t("public:sites.nearMeActive")
        ) : null}
      </div>
    </div>
  )
}
