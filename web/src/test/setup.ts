import "@testing-library/jest-dom/vitest"
import { cleanup, configure } from "@testing-library/react"
import { afterEach } from "vitest"

import { usePrefs } from "@/stores/prefs"

// Routes load their pages lazily. A cold dynamic import can take more than the default 1 s.
configure({ asyncUtilTimeout: 5000 })

afterEach(() => {
  cleanup()
  localStorage.clear()
  usePrefs.setState({ script: "sr-Latn" })
})
