import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { fakeAuthBackend } from "@/test/fake-backend"
import { renderApp } from "@/test/render"

async function fillAndSubmit(login: string, password: string) {
  const user = userEvent.setup()
  await user.type(
    await screen.findByLabelText("Korisničko ime ili e-pošta"),
    login
  )
  await user.type(screen.getByLabelText("Lozinka"), password)
  await user.click(screen.getByRole("button", { name: "Prijavi se" }))
}

describe("login page", () => {
  it("opens the panel after a successful login", async () => {
    const backend = fakeAuthBackend({ user: null })
    renderApp({ transport: backend.transport, route: "/prijava" })
    await fillAndSubmit("koordinator", "tajna-lozinka")

    expect(
      await screen.findByRole("heading", { name: "Pregled" })
    ).toBeInTheDocument()
    expect(backend.calls.login).toBe(1)
  })

  it("goes to the page from ?next after login", async () => {
    const { transport } = fakeAuthBackend({ user: null })
    renderApp({
      transport,
      route: "/prijava?next=" + encodeURIComponent("/panel/lokacije"),
    })
    await fillAndSubmit("koordinator", "tajna-lozinka")
    expect(
      await screen.findByRole("heading", { name: "Lokacije" })
    ).toBeInTheDocument()
  })

  it("ignores an unsafe ?next value", async () => {
    const { transport } = fakeAuthBackend({ user: null })
    const { router } = renderApp({
      transport,
      route: "/prijava?next=" + encodeURIComponent("//evil.example"),
    })
    await fillAndSubmit("koordinator", "tajna-lozinka")
    await waitFor(() => expect(router.state.location.pathname).toBe("/panel"))
  })

  it("shows the server error for a wrong password and stays on the page", async () => {
    const { transport } = fakeAuthBackend({ user: null })
    const { router } = renderApp({ transport, route: "/prijava" })
    await fillAndSubmit("koordinator", "pogresna")

    expect(
      await screen.findByText("Pogrešno korisničko ime ili lozinka")
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/prijava")
  })

  it("validates empty fields before calling the server", async () => {
    const user = userEvent.setup()
    const { transport, calls } = fakeAuthBackend({ user: null })
    renderApp({ transport, route: "/prijava" })
    await user.click(await screen.findByRole("button", { name: "Prijavi se" }))
    expect(
      await screen.findByText("Unesite korisničko ime ili e-poštu.")
    ).toBeInTheDocument()
    expect(screen.getByText("Unesite lozinku.")).toBeInTheDocument()
    expect(calls.login).toBe(0)
  })

  it("has a Google button that links to /auth/google", async () => {
    const { transport } = fakeAuthBackend({ user: null })
    renderApp({ transport, route: "/prijava" })
    const link = await screen.findByRole("link", {
      name: "Prijava preko Google naloga",
    })
    expect(link).toHaveAttribute("href", "/auth/google")
  })

  it("shows the account error from ?greska=nalog", async () => {
    const { transport } = fakeAuthBackend({ user: null })
    renderApp({ transport, route: "/prijava?greska=nalog" })
    expect(
      await screen.findByText(/nije povezan ni sa jednim korisnikom/)
    ).toBeInTheDocument()
  })
})
