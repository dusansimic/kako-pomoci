import { Code, ConnectError, createRouterTransport } from "@connectrpc/connect"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { AuthService } from "@/gen/kakopomoci/v1/auth_pb"
import { UserRole } from "@/gen/kakopomoci/v1/common_pb"
import { fakeAuthBackend, makeUser } from "@/test/fake-backend"
import { renderApp } from "@/test/render"

describe("panel guard", () => {
  it("redirects to the login page with ?next when Me is Unauthenticated", async () => {
    const { transport } = fakeAuthBackend({ user: null })
    const { router } = renderApp({ transport, route: "/panel/lokacije" })
    expect(await screen.findByText("Prijava")).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/prijava")
    expect(router.state.location.search).toBe(
      "?next=" + encodeURIComponent("/panel/lokacije")
    )
  })

  it("shows the panel for a signed-in user", async () => {
    const { transport } = fakeAuthBackend({ user: makeUser() })
    renderApp({ transport, route: "/panel" })
    expect(
      await screen.findByRole("heading", { name: "Pregled" })
    ).toBeInTheDocument()
  })

  it("does not hide other errors behind a redirect", async () => {
    const transport = createRouterTransport(({ service }) => {
      service(AuthService, {
        me: () => {
          throw new ConnectError("boom", Code.Internal)
        },
      })
    })
    const { router } = renderApp({ transport, route: "/panel" })
    expect(await screen.findByText("Nešto nije u redu")).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/panel")
  })

  it("redirects to login when a panel query fails with Unauthenticated", async () => {
    let signedIn = true
    const transport = createRouterTransport(({ service }) => {
      service(AuthService, {
        me: () => ({ user: makeUser() }),
        listMySessions: () => {
          if (!signedIn) throw new ConnectError("expired", Code.Unauthenticated)
          return { sessions: [] }
        },
        logout: () => ({}),
      })
    })
    const { router, queryClient } = renderApp({
      transport,
      route: "/panel/nalog",
    })
    expect(
      await screen.findByRole("heading", { name: "Moj nalog" })
    ).toBeInTheDocument()

    signedIn = false
    await queryClient.invalidateQueries()

    await waitFor(() => expect(router.state.location.pathname).toBe("/prijava"))
    expect(router.state.location.search).toContain("next=")
  })

  it("logs out from the user menu and opens the login page", async () => {
    const user = userEvent.setup()
    const { transport, calls } = fakeAuthBackend({ user: makeUser() })
    const { router } = renderApp({ transport, route: "/panel" })
    await user.click(await screen.findByTestId("user-menu"))
    await user.click(await screen.findByRole("menuitem", { name: /Odjava/ }))
    await waitFor(() => expect(router.state.location.pathname).toBe("/prijava"))
    expect(calls.logout).toBe(1)
  })
})

describe("admin guard", () => {
  it("shows the 403 page to a coordinator", async () => {
    const { transport } = fakeAuthBackend({
      user: makeUser(UserRole.COORDINATOR),
    })
    renderApp({ transport, route: "/panel/admin/korisnici" })
    expect(await screen.findByText("Nemate pristup")).toBeInTheDocument()
    expect(screen.getByText("403")).toBeInTheDocument()
  })

  it("shows the admin page to an admin", async () => {
    const { transport } = fakeAuthBackend({ user: makeUser(UserRole.ADMIN) })
    renderApp({ transport, route: "/panel/admin/korisnici" })
    expect(
      await screen.findByRole("heading", { name: "Korisnici" })
    ).toBeInTheDocument()
  })

  it("shows the admin menu group only to admins", async () => {
    const coordinator = fakeAuthBackend({
      user: makeUser(UserRole.COORDINATOR),
    })
    const first = renderApp({
      transport: coordinator.transport,
      route: "/panel",
    })
    await screen.findByRole("heading", { name: "Pregled" })
    expect(screen.queryByText("Administracija")).not.toBeInTheDocument()
    first.unmount()

    const admin = fakeAuthBackend({ user: makeUser(UserRole.ADMIN) })
    renderApp({ transport: admin.transport, route: "/panel" })
    await screen.findByRole("heading", { name: "Pregled" })
    expect(screen.getByText("Administracija")).toBeInTheDocument()
  })
})
