import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { fakeAuthBackend } from "@/test/fake-backend"
import { renderApp } from "@/test/render"
import { usePrefs } from "@/stores/prefs"

describe("public layout", () => {
  it("renders the app name and the home placeholder", async () => {
    const { transport } = fakeAuthBackend({ user: null })
    renderApp({ transport, route: "/" })
    expect(
      await screen.findByRole("heading", { name: "Aktivne vanredne situacije" })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Kako pomoći" })
    ).toBeInTheDocument()
  })

  it("switches all UI text when the script toggle is used", async () => {
    const user = userEvent.setup()
    const { transport } = fakeAuthBackend({ user: null })
    renderApp({ transport, route: "/" })

    expect(
      await screen.findByRole("heading", { name: "Aktivne vanredne situacije" })
    ).toBeInTheDocument()

    await user.click(screen.getByRole("button", { name: "Ћирилица" }))

    expect(
      await screen.findByRole("heading", {
        name: "Активне ванредне ситуације",
      })
    ).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Како помоћи" })
    ).toBeInTheDocument()
    expect(document.documentElement.lang).toBe("sr-Cyrl")
    expect(usePrefs.getState().script).toBe("sr-Cyrl")

    await user.click(screen.getByRole("button", { name: "Latinica" }))
    expect(
      await screen.findByRole("heading", { name: "Aktivne vanredne situacije" })
    ).toBeInTheDocument()
    expect(document.documentElement.lang).toBe("sr-Latn")
  })

  it("saves the script choice in local storage", async () => {
    const user = userEvent.setup()
    const { transport } = fakeAuthBackend({ user: null })
    renderApp({ transport, route: "/" })
    await user.click(await screen.findByRole("button", { name: "Ћирилица" }))
    await waitFor(() =>
      expect(localStorage.getItem("kp-prefs")).toContain("sr-Cyrl")
    )
  })

  it("shows the 404 page for unknown paths", async () => {
    const { transport } = fakeAuthBackend({ user: null })
    renderApp({ transport, route: "/nema-ovoga" })
    expect(
      await screen.findByText("Stranica nije pronađena")
    ).toBeInTheDocument()
  })
})
