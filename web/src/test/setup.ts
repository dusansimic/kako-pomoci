import "@testing-library/jest-dom/vitest"
import { cleanup } from "@testing-library/react"
import { afterEach } from "vitest"

import { usePrefs } from "@/stores/prefs"

afterEach(() => {
  cleanup()
  localStorage.clear()
  usePrefs.setState({ script: "sr-Latn" })
})
