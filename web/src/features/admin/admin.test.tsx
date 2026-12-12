import { create } from "@bufbuild/protobuf"
import { timestampFromDate } from "@bufbuild/protobuf/wkt"
import { createRouterTransport, type Transport } from "@connectrpc/connect"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import {
  AdminService,
  type CreateUserRequest,
  type ResetPasswordRequest,
} from "@/gen/kakopomoci/v1/admin_pb"
import { AuthService } from "@/gen/kakopomoci/v1/auth_pb"
import {
  SessionSchema,
  SupplyItemSchema,
  UserRole,
  UserSchema,
} from "@/gen/kakopomoci/v1/common_pb"
import { SupplyService } from "@/gen/kakopomoci/v1/supply_pb"
import { makeUser } from "@/test/fake-backend"
import { renderApp } from "@/test/render"

const LONG_ID = "55555555-5555-4555-8555-555555555555"

function backend(role: UserRole) {
  const created: CreateUserRequest[] = []
  const resets: ResetPasswordRequest[] = []
  const revoked: string[] = []
  const users = [
    create(UserSchema, {
      id: LONG_ID,
      username: "ana",
      email: "ana@example.org",
      displayName: "Ana",
      role: UserRole.COORDINATOR,
      hasPassword: true,
    }),
  ]
  const sessions = [
    create(SessionSchema, {
      id: "s1",
      userId: LONG_ID,
      username: "ana",
      ip: "10.0.0.7",
      userAgent: "Firefox",
      createdAt: timestampFromDate(new Date()),
      lastSeenAt: timestampFromDate(new Date()),
      expiresAt: timestampFromDate(new Date(Date.now() + 3_600_000)),
    }),
  ]
  const transport: Transport = createRouterTransport(({ service }) => {
    service(AuthService, { me: () => ({ user: makeUser(role) }) })
    service(AdminService, {
      listUsers: () => ({ users }),
      createUser: (req) => {
        created.push(req)
        return { user: { id: "new", username: req.username } }
      },
      resetPassword: (req) => {
        resets.push(req)
        return {}
      },
      listSessions: () => ({
        sessions: sessions.filter((s) => !revoked.includes(s.id)),
      }),
      revokeSession: (req) => {
        revoked.push(req.sessionId)
        return {}
      },
    })
    service(SupplyService, {
      listCategories: () => ({
        categories: [{ id: "c1", slug: "voda", name: "Voda" }],
      }),
      listItems: () => ({
        items: [
          create(SupplyItemSchema, {
            id: "i1",
            name: "Voda",
            unit: "l",
            categoryId: "c1",
          }),
        ],
      }),
    })
  })
  return { transport, created, resets, revoked }
}

describe("admin users page", () => {
  it("creates a Google-only user when the password is empty", async () => {
    const user = userEvent.setup()
    const { transport, created } = backend(UserRole.ADMIN)
    renderApp({ transport, route: "/panel/admin/korisnici" })

    await user.click(await screen.findByTestId("user-create"))
    await user.type(await screen.findByTestId("user-username"), "marko")
    await user.type(screen.getByTestId("user-email"), "marko@example.org")
    await user.type(screen.getByTestId("user-displayName"), "Marko Marković")
    await user.click(screen.getByTestId("user-submit"))

    await waitFor(() => expect(created).toHaveLength(1))
    expect(created[0]).toMatchObject({
      username: "marko",
      email: "marko@example.org",
      displayName: "Marko Marković",
      role: UserRole.COORDINATOR,
    })
    expect(created[0].password).toBeUndefined()
  })

  it("sends the password when it is filled in and checks its length", async () => {
    const user = userEvent.setup()
    const { transport, created } = backend(UserRole.ADMIN)
    renderApp({ transport, route: "/panel/admin/korisnici" })

    await user.click(await screen.findByTestId("user-create"))
    await user.type(await screen.findByTestId("user-username"), "iva")
    await user.type(screen.getByTestId("user-email"), "iva@example.org")
    await user.type(screen.getByTestId("user-displayName"), "Iva")
    await user.type(screen.getByTestId("user-password"), "kratka")
    await user.click(screen.getByTestId("user-submit"))
    expect(
      await screen.findByText("Lozinka mora imati najmanje 10 znakova.")
    ).toBeInTheDocument()
    expect(created).toHaveLength(0)

    await user.type(screen.getByTestId("user-password"), "-i-duza-lozinka")
    await user.click(screen.getByTestId("user-submit"))
    await waitFor(() => expect(created).toHaveLength(1))
    expect(created[0].password).toBe("kratka-i-duza-lozinka")
  })

  it("validates username and e-mail", async () => {
    const user = userEvent.setup()
    const { transport, created } = backend(UserRole.ADMIN)
    renderApp({ transport, route: "/panel/admin/korisnici" })
    await user.click(await screen.findByTestId("user-create"))
    await user.type(await screen.findByTestId("user-username"), "a b")
    await user.type(screen.getByTestId("user-email"), "nije")
    await user.click(screen.getByTestId("user-submit"))
    expect(
      await screen.findByText(/Korisničko ime: 3 do 50 znakova/)
    ).toBeInTheDocument()
    expect(screen.getByText("Unesite ispravnu e-adresu.")).toBeInTheDocument()
    expect(created).toHaveLength(0)
  })

  it("resets a password and shows the temporary password once", async () => {
    const user = userEvent.setup()
    const { transport, resets } = backend(UserRole.ADMIN)
    renderApp({ transport, route: "/panel/admin/korisnici" })

    await user.click(await screen.findByTestId("user-reset-password"))
    await user.click(await screen.findByTestId("confirm-accept"))
    const shown = await screen.findByTestId("temp-password")
    await waitFor(() => expect(resets).toHaveLength(1))
    expect(resets[0].id).toBe(LONG_ID)
    expect(shown.textContent).toBe(resets[0].newPassword)
    expect(shown.textContent?.length).toBeGreaterThanOrEqual(10)
  })
})

describe("admin sessions page", () => {
  it("revokes one session after a confirm", async () => {
    const user = userEvent.setup()
    const { transport, revoked } = backend(UserRole.ADMIN)
    renderApp({ transport, route: "/panel/admin/sesije" })

    const row = await screen.findByTestId("row-session")
    await user.click(within(row).getByTestId("session-revoke"))
    expect(revoked).toHaveLength(0)
    await user.click(await screen.findByTestId("confirm-accept"))
    await waitFor(() => expect(revoked).toEqual(["s1"]))
    await waitFor(() =>
      expect(screen.queryByTestId("row-session")).not.toBeInTheDocument()
    )
  })
})

describe("role based UI", () => {
  it("shows the admin navigation to an admin", async () => {
    const { transport } = backend(UserRole.ADMIN)
    renderApp({ transport, route: "/panel/artikli" })
    expect(
      await screen.findByRole("link", { name: "Korisnici" })
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Sesije" })).toBeInTheDocument()
    expect(
      screen.getByRole("link", { name: "Dnevnik izmena" })
    ).toBeInTheDocument()
  })

  it("hides the admin navigation from a coordinator", async () => {
    const { transport } = backend(UserRole.COORDINATOR)
    renderApp({ transport, route: "/panel/artikli" })
    expect(
      await screen.findByRole("heading", { name: "Artikli" })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole("link", { name: "Korisnici" })
    ).not.toBeInTheDocument()
    expect(screen.queryByText("Administracija")).not.toBeInTheDocument()
  })

  it("shows merge and archive for an admin only", async () => {
    const admin = backend(UserRole.ADMIN)
    const { unmount } = renderApp({
      transport: admin.transport,
      route: "/panel/artikli",
    })
    expect(await screen.findByTestId("item-merge")).toBeInTheDocument()
    expect(screen.getByTestId("item-archive")).toBeInTheDocument()
    unmount()

    const coordinator = backend(UserRole.COORDINATOR)
    renderApp({ transport: coordinator.transport, route: "/panel/artikli" })
    expect(await screen.findByTestId("item-edit")).toBeInTheDocument()
    expect(screen.queryByTestId("item-merge")).not.toBeInTheDocument()
    expect(screen.queryByTestId("item-archive")).not.toBeInTheDocument()
  })

  it("shows the 403 page when a coordinator opens an admin route", async () => {
    const { transport } = backend(UserRole.COORDINATOR)
    renderApp({ transport, route: "/panel/admin/korisnici" })
    expect(await screen.findByText("Nemate pristup")).toBeInTheDocument()
  })
})
