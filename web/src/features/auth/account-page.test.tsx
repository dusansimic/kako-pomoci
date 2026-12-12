import { create } from "@bufbuild/protobuf"
import { Code, ConnectError, createRouterTransport } from "@connectrpc/connect"
import { timestampFromDate } from "@bufbuild/protobuf/wkt"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { AuthService } from "@/gen/kakopomoci/v1/auth_pb"
import { SessionSchema } from "@/gen/kakopomoci/v1/common_pb"
import { makeUser } from "@/test/fake-backend"
import { renderApp } from "@/test/render"

function backend() {
  const revoked: string[] = []
  const passwordCalls: unknown[] = []
  const sessions = [
    create(SessionSchema, {
      id: "s1",
      current: true,
      ip: "10.0.0.1",
      userAgent: "Firefox",
      lastSeenAt: timestampFromDate(new Date()),
      createdAt: timestampFromDate(new Date()),
    }),
    create(SessionSchema, {
      id: "s2",
      ip: "10.0.0.2",
      userAgent: "Chrome",
      lastSeenAt: timestampFromDate(new Date()),
      createdAt: timestampFromDate(new Date()),
    }),
  ]
  const transport = createRouterTransport(({ service }) => {
    service(AuthService, {
      me: () => ({ user: makeUser() }),
      listMySessions: () => ({
        sessions: sessions.filter((s) => !revoked.includes(s.id)),
      }),
      revokeMySession: (req) => {
        revoked.push(req.sessionId)
        return {}
      },
      changePassword: (req) => {
        passwordCalls.push(req)
        if (req.currentPassword !== "stara-lozinka")
          throw new ConnectError(
            "Pogrešna trenutna lozinka",
            Code.InvalidArgument
          )
        return {}
      },
    })
  })
  return { transport, revoked, passwordCalls }
}

describe("account page", () => {
  it("lists sessions and revokes another one", async () => {
    const user = userEvent.setup()
    const { transport, revoked } = backend()
    renderApp({ transport, route: "/panel/nalog" })

    expect(await screen.findByText("Chrome")).toBeInTheDocument()
    expect(screen.getByText("Ova sesija")).toBeInTheDocument()
    // The current session has no revoke button, only the other one.
    const buttons = screen.getAllByRole("button", { name: "Opozovi" })
    expect(buttons).toHaveLength(1)
    await user.click(buttons[0])

    await waitFor(() => expect(revoked).toEqual(["s2"]))
    await waitFor(() =>
      expect(screen.queryByText("Chrome")).not.toBeInTheDocument()
    )
  })

  it("validates the new password length and confirmation", async () => {
    const user = userEvent.setup()
    const { transport, passwordCalls } = backend()
    renderApp({ transport, route: "/panel/nalog" })

    await user.type(await screen.findByLabelText("Trenutna lozinka"), "x")
    await user.type(screen.getByLabelText("Nova lozinka"), "kratka")
    await user.type(screen.getByLabelText("Ponovite novu lozinku"), "druga")
    await user.click(screen.getByRole("button", { name: "Promeni lozinku" }))

    expect(
      await screen.findByText("Lozinka mora imati najmanje 10 znakova.")
    ).toBeInTheDocument()
    expect(screen.getByText("Lozinke se ne poklapaju.")).toBeInTheDocument()
    expect(passwordCalls).toHaveLength(0)
  })

  it("shows the server error when the current password is wrong", async () => {
    const user = userEvent.setup()
    const { transport, passwordCalls } = backend()
    renderApp({ transport, route: "/panel/nalog" })

    await user.type(
      await screen.findByLabelText("Trenutna lozinka"),
      "pogresna"
    )
    await user.type(
      screen.getByLabelText("Nova lozinka"),
      "nova-dugacka-lozinka"
    )
    await user.type(
      screen.getByLabelText("Ponovite novu lozinku"),
      "nova-dugacka-lozinka"
    )
    await user.click(screen.getByRole("button", { name: "Promeni lozinku" }))

    expect(
      await screen.findByText("Pogrešna trenutna lozinka")
    ).toBeInTheDocument()
    expect(passwordCalls).toHaveLength(1)
  })

  it("sends the change when the form is valid", async () => {
    const user = userEvent.setup()
    const { transport, passwordCalls } = backend()
    renderApp({ transport, route: "/panel/nalog" })

    await user.type(
      await screen.findByLabelText("Trenutna lozinka"),
      "stara-lozinka"
    )
    await user.type(
      screen.getByLabelText("Nova lozinka"),
      "nova-dugacka-lozinka"
    )
    await user.type(
      screen.getByLabelText("Ponovite novu lozinku"),
      "nova-dugacka-lozinka"
    )
    await user.click(screen.getByRole("button", { name: "Promeni lozinku" }))

    await waitFor(() => expect(passwordCalls).toHaveLength(1))
    expect(passwordCalls[0]).toMatchObject({
      currentPassword: "stara-lozinka",
      newPassword: "nova-dugacka-lozinka",
    })
  })
})
