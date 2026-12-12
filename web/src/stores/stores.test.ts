import { describe, expect, it } from "vitest"

import { useGeo } from "./geo"
import { useIntake } from "./intake"
import { usePrefs } from "./prefs"

describe("usePrefs", () => {
  it("defaults to the Latin script", () => {
    expect(usePrefs.getState().script).toBe("sr-Latn")
  })

  it("sets <html lang> and saves the script", () => {
    usePrefs.getState().setScript("sr-Cyrl")
    expect(document.documentElement.lang).toBe("sr-Cyrl")
    expect(localStorage.getItem("kp-prefs")).toContain("sr-Cyrl")
  })

  it("toggles between scripts", () => {
    usePrefs.getState().toggleScript()
    expect(usePrefs.getState().script).toBe("sr-Cyrl")
    usePrefs.getState().toggleScript()
    expect(usePrefs.getState().script).toBe("sr-Latn")
  })
})

describe("useGeo", () => {
  it("stores and clears the position", () => {
    useGeo.getState().setPosition({ lat: 44.8, lng: 20.4 })
    expect(useGeo.getState().position).toEqual({ lat: 44.8, lng: 20.4 })
    useGeo.getState().clear()
    expect(useGeo.getState().position).toBeNull()
  })

  it("does not persist the position", () => {
    useGeo.getState().setPosition({ lat: 1, lng: 2 })
    expect(JSON.stringify(localStorage)).not.toContain('"lat"')
    useGeo.getState().clear()
  })
})

describe("useIntake", () => {
  it("remembers the last site in local storage", () => {
    useIntake.getState().setLastSiteId("site-1")
    expect(useIntake.getState().lastSiteId).toBe("site-1")
    expect(localStorage.getItem("kp-intake")).toContain("site-1")
    useIntake.getState().setLastSiteId(null)
  })
})
