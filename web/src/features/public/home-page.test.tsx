import { create } from "@bufbuild/protobuf"
import { Code, ConnectError, createRouterTransport } from "@connectrpc/connect"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import {
  LocationKind,
  PublicLocationSchema,
} from "@/gen/kakopomoci/v1/common_pb"
import { PublicService } from "@/gen/kakopomoci/v1/public_pb"
import { fakePublicBackend, makeEmergency } from "@/test/fake-public-backend"
import { renderApp } from "@/test/render"

vi.mock(
  "@/features/public/components/lazy-site-map",
  () => import("@/test/mock-site-map")
)

describe("home page", () => {
  it("goes straight to the emergency when exactly one is active", async () => {
    const { transport } = fakePublicBackend({
      emergencies: [makeEmergency({ title: "Poplave 2026" })],
    })
    const { router } = renderApp({ transport, route: "/" })
    expect(
      await screen.findByRole("heading", { name: "Poplave 2026" })
    ).toBeInTheDocument()
    expect(router.state.location.pathname).toBe("/v/poplave-2026")
    expect(screen.getByTestId("cta-help")).toHaveAttribute(
      "href",
      "/v/poplave-2026/pomoc"
    )
    expect(screen.getByTestId("cta-need-help")).toHaveAttribute(
      "href",
      "/v/poplave-2026/potrebna-pomoc"
    )
    expect(screen.getByText(/Ažurirano pre/)).toBeInTheDocument()
  })

  it("shows a card for each active emergency when there are several", async () => {
    const { transport } = fakePublicBackend({
      emergencies: [
        makeEmergency({ id: "e1", slug: "poplave", title: "Poplave" }),
        makeEmergency({ id: "e2", slug: "pozar", title: "Požar" }),
      ],
    })
    const { router } = renderApp({ transport, route: "/" })
    const cards = await screen.findAllByTestId("emergency-card")
    expect(cards).toHaveLength(2)
    expect(router.state.location.pathname).toBe("/")
    expect(
      within(cards[1]).getByRole("link", { name: "Požar" })
    ).toHaveAttribute("href", "/v/pozar")
  })

  it("shows an empty state and permanent locations when nothing is active", async () => {
    const { transport } = fakePublicBackend({
      emergencies: [],
      permanent: [
        create(PublicLocationSchema, {
          id: "p1",
          name: "Opšta bolnica",
          kind: LocationKind.HOSPITAL,
          phone: "+381 15 123 456",
        }),
      ],
    })
    renderApp({ transport, route: "/" })
    expect(
      await screen.findByText("Trenutno nema aktivnih vanrednih situacija")
    ).toBeInTheDocument()
    const permanent = await screen.findByTestId("permanent-location")
    expect(within(permanent).getByText("Opšta bolnica")).toBeInTheDocument()
    expect(within(permanent).getByRole("link")).toHaveAttribute(
      "href",
      "tel:+38115123456"
    )
  })

  it("shows a skeleton while loading", async () => {
    const transport = createRouterTransport(({ service }) => {
      service(PublicService, {
        listEmergencies: () => new Promise(() => {}),
        listPermanentLocations: () => new Promise(() => {}),
      })
    })
    renderApp({ transport, route: "/" })
    expect(await screen.findAllByTestId("list-skeleton")).not.toHaveLength(0)
  })

  it("shows an error with retry and recovers", async () => {
    const user = userEvent.setup()
    let fail = true
    const transport = createRouterTransport(({ service }) => {
      service(PublicService, {
        listEmergencies: () => {
          if (fail) throw new ConnectError("boom", Code.FailedPrecondition)
          return { emergencies: [] }
        },
        listPermanentLocations: () => ({ locations: [] }),
      })
    })
    renderApp({ transport, route: "/" })
    const alerts = await screen.findAllByTestId("error-state")
    expect(alerts.length).toBeGreaterThan(0)
    fail = false
    await user.click(
      within(alerts[0]).getByRole("button", { name: "Pokušaj ponovo" })
    )
    await waitFor(() =>
      expect(
        screen.getByText("Trenutno nema aktivnih vanrednih situacija")
      ).toBeInTheDocument()
    )
  })
})
