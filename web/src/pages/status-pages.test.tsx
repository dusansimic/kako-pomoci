import { render, screen } from "@testing-library/react"
import { I18nextProvider } from "react-i18next"
import { createMemoryRouter, RouterProvider } from "react-router"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { createI18n } from "@/lib/i18n"

import { RouteError } from "./status-pages"

function renderError(error: Error) {
  const router = createMemoryRouter([
    {
      path: "/",
      loader: () => {
        throw error
      },
      Component: () => null,
      errorElement: <RouteError />,
    },
  ])
  render(
    <I18nextProvider i18n={createI18n()}>
      <RouterProvider router={router} />
    </I18nextProvider>
  )
}

describe("RouteError with chunk errors", () => {
  const reload = vi.fn()
  beforeEach(() => {
    sessionStorage.clear()
    reload.mockClear()
    vi.stubGlobal("location", { ...window.location, reload })
  })

  it("reloads and shows the reloading state", async () => {
    renderError(new TypeError("Failed to fetch dynamically imported module: x"))
    expect(await screen.findByText("Osvežavam stranicu…")).toBeTruthy()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it("shows a button when the guard blocks", async () => {
    sessionStorage.setItem("chunk-reload-at", String(Date.now()))
    renderError(new TypeError("Failed to fetch dynamically imported module: x"))
    const button = await screen.findByRole("button", {
      name: "Osveži stranicu",
    })
    expect(reload).not.toHaveBeenCalled()
    button.click()
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
