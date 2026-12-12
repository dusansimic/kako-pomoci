import { Code, ConnectError, createRouterTransport } from "@connectrpc/connect"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it } from "vitest"

import { panelErrorMessage } from "@/features/panel/lib/errors"
import { LocationService } from "@/gen/kakopomoci/v1/location_pb"
import { i18n } from "@/lib/i18n"
import { renderWithProviders } from "@/test/render"
import { useRpcAction } from "@/features/panel/lib/rpc"

const t = i18n.t.bind(i18n)

describe("panelErrorMessage", () => {
  it.each([
    [Code.AlreadyExists, "Takva stavka već postoji."],
    [
      Code.InvalidArgument,
      "Uneti podaci nisu ispravni. Proverite polja i pokušajte ponovo.",
    ],
    [Code.PermissionDenied, "Nemate dozvolu za ovu radnju."],
    [Code.NotFound, "Stavka nije pronađena. Možda je već obrisana."],
    [
      Code.FailedPrecondition,
      "Radnja trenutno nije moguća (na primer, nema dovoljno zaliha ili je stavka već u tom stanju).",
    ],
    [Code.Unauthenticated, "Sesija je istekla. Prijavite se ponovo."],
    [Code.Unavailable, "Nema veze sa serverom. Proverite internet vezu."],
    [Code.Internal, "Došlo je do greške. Pokušajte ponovo."],
  ])("maps code %s to a Serbian message", (code, message) => {
    expect(panelErrorMessage(new ConnectError("raw english", code), t)).toBe(
      message
    )
  })

  it("handles errors that are not ConnectError", () => {
    expect(panelErrorMessage(new Error("x"), t)).toBe(
      "Došlo je do greške. Pokušajte ponovo."
    )
  })
})

function Archive() {
  const archive = useRpcAction(LocationService.method.archive, {
    invalidate: [LocationService],
    success: "panel:locations.archived",
  })
  return <button onClick={() => void archive.run({ id: "x" })}>go</button>
}

describe("useRpcAction", () => {
  it("shows the mapped message as a toast when the call fails", async () => {
    const transport = createRouterTransport(({ service }) => {
      service(LocationService, {
        archive: () => {
          throw new ConnectError("already there", Code.AlreadyExists)
        },
      })
    })
    renderWithProviders(<Archive />, { transport })
    await userEvent.click(screen.getByText("go"))
    expect(
      await screen.findByText("Takva stavka već postoji.")
    ).toBeInTheDocument()
  })

  it("shows the success toast", async () => {
    const transport = createRouterTransport(({ service }) => {
      service(LocationService, { archive: () => ({}) })
    })
    renderWithProviders(<Archive />, { transport })
    await userEvent.click(screen.getByText("go"))
    await waitFor(() =>
      expect(screen.getByText("Lokacija je arhivirana.")).toBeInTheDocument()
    )
  })
})
