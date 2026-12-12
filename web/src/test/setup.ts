import "@testing-library/jest-dom/vitest"
import { cleanup, configure } from "@testing-library/react"
import { afterEach } from "vitest"

import { i18n, namespaces, loadNamespaces } from "@/lib/i18n"
import { usePrefs } from "@/stores/prefs"

// Panel, admin and auth texts load on demand in the app. Tests load them all up front.
await loadNamespaces(i18n, namespaces)

// Routes load their pages lazily. A cold dynamic import can take more than the default 1 s.
configure({ asyncUtilTimeout: 5000 })

afterEach(() => {
  cleanup()
  localStorage.clear()
  usePrefs.setState({ script: "sr-Latn" })
})
