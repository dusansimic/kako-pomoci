import { Code, ConnectError, createRouterTransport } from "@connectrpc/connect"
import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import {
  LocationKind,
  Priority,
  SiteStatus,
} from "@/gen/kakopomoci/v1/common_pb"
import { PublicService } from "@/gen/kakopomoci/v1/public_pb"
import {
  fakePublicBackend,
  makeEmergency,
  makeNeed,
  makeSite,
  makeVolunteerNeed,
} from "@/test/fake-public-backend"
import { renderApp } from "@/test/render"

vi.mock(
  "@/features/public/components/lazy-site-map",
  () => import("@/test/mock-site-map")
)

const ROUTE = "/v/poplave-2026/lokacija/l1"

function backend() {
  return fakePublicBackend({
    sites: [
      makeSite({
        id: "l1",
        name: "Mesto za donacije Šabac",
        kind: LocationKind.DONATION_POINT,
        status: SiteStatus.OPEN,
        lat: 44.7541,
        lng: 19.2102,
        phone: "015 / 123-456",
        openingHours: "Svaki dan 08-20h",
        address: "Glavna 1",
      }),
    ],
    details: {
      l1: {
        needs: [
          makeNeed({
            id: "n1",
            item: "Čebad",
            priority: Priority.LOW,
            needed: "50",
            received: "10",
            progress: 0.2,
          }),
          makeNeed({
            id: "n2",
            item: "Voda",
            priority: Priority.URGENT,
            needed: "100.000",
            received: "75.000",
            progress: 0.75,
            unit: "l",
          }),
          makeNeed({ id: "n3", item: "Hleb", priority: Priority.URGENT }),
          makeNeed({
            id: "n4",
            item: "Ćebad",
            priority: Priority.HIGH,
            received: "5",
          }),
        ],
        volunteerNeeds: [
          makeVolunteerNeed({
            id: "v1",
            title: "Pomoć pri istovaru",
            locationId: "l1",
            people: 3,
          }),
        ],
      },
    },
  })
}

describe("location page", () => {
  it("shows status, contact data and the maps link", async () => {
    renderApp({ transport: backend().transport, route: ROUTE })
    expect(
      await screen.findByRole("heading", { name: "Mesto za donacije Šabac" })
    ).toBeInTheDocument()
    expect(screen.getByTestId("site-status")).toHaveTextContent("Otvoreno")
    expect(screen.getByText(/Svaki dan 08-20h/)).toBeInTheDocument()
    expect(screen.getByTestId("location-phone")).toHaveAttribute(
      "href",
      "tel:015123456"
    )
    expect(screen.getByTestId("open-in-maps")).toHaveAttribute(
      "href",
      "https://www.google.com/maps/dir/?api=1&destination=44.7541,19.2102"
    )
  })

  it("groups needs by priority, urgent first, with progress bars", async () => {
    renderApp({ transport: backend().transport, route: ROUTE })
    await screen.findByTestId("open-in-maps")
    const groups = screen.getAllByTestId("need-group")
    expect(groups.map((g) => g.dataset.priority)).toEqual([
      "urgent",
      "high",
      "low",
    ])
    const urgent = within(groups[0]).getAllByTestId("need-item")
    expect(urgent.map((n) => n.dataset.priority)).toEqual(["urgent", "urgent"])

    const water = urgent.find((n) => n.textContent?.includes("Voda"))!
    expect(water).toHaveTextContent("Primljeno 75 od 100 l")
    const bar = within(water).getByRole("progressbar")
    expect(bar).toHaveAttribute("aria-valuenow", "75")
    expect(within(water).getByTestId("priority-badge")).toHaveTextContent(
      "Hitno"
    )

    // Need without a target has no progress bar.
    const bread = urgent.find((n) => n.textContent?.includes("Hleb"))!
    expect(within(bread).queryByRole("progressbar")).toBeNull()

    expect(screen.getByTestId("volunteer-need-item")).toHaveTextContent(
      "Pomoć pri istovaru"
    )
  })

  it("switches user content to Cyrillic with the script toggle", async () => {
    const user = userEvent.setup()
    renderApp({ transport: backend().transport, route: ROUTE })
    await screen.findByRole("heading", { name: "Mesto za donacije Šabac" })
    await user.click(screen.getByRole("button", { name: "Ћирилица" }))
    expect(
      await screen.findByRole("heading", { name: "Место за донације Шабац" })
    ).toBeInTheDocument()
    expect(screen.getByText("Отвори у мапама")).toBeInTheDocument()
    expect(screen.getByText("Вода")).toBeInTheDocument()
  })

  it("shows a skeleton while loading", async () => {
    const transport = createRouterTransport(({ service }) => {
      service(PublicService, {
        getEmergency: () => ({ emergency: makeEmergency() }),
        getLocation: () => new Promise(() => {}),
      })
    })
    renderApp({ transport, route: ROUTE })
    expect(await screen.findByTestId("page-skeleton")).toBeInTheDocument()
  })

  it("shows an error with retry", async () => {
    const user = userEvent.setup()
    let fail = true
    const transport = createRouterTransport(({ service }) => {
      service(PublicService, {
        getEmergency: () => ({ emergency: makeEmergency() }),
        getLocation: (req) => {
          if (fail)
            throw new ConnectError("greška servera", Code.FailedPrecondition)
          return { site: makeSite({ id: req.id, name: "Oporavljeno" }) }
        },
      })
    })
    renderApp({ transport, route: ROUTE })
    const alert = await screen.findByTestId("error-state")
    expect(alert).toHaveTextContent("greška servera")
    fail = false
    await user.click(
      within(alert).getByRole("button", { name: "Pokušaj ponovo" })
    )
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Oporavljeno" })
      ).toBeInTheDocument()
    )
  })

  it("shows not found for an unknown location", async () => {
    const transport = createRouterTransport(({ service }) => {
      service(PublicService, {
        getEmergency: () => ({ emergency: makeEmergency() }),
        getLocation: () => {
          throw new ConnectError("nema", Code.NotFound)
        },
        listPermanentLocations: () => ({ locations: [] }),
      })
    })
    renderApp({ transport, route: ROUTE })
    expect(
      await screen.findByText("Lokacija nije pronađena")
    ).toBeInTheDocument()
  })

  it("shows not found for an unknown emergency", async () => {
    const { transport } = backend()
    renderApp({ transport, route: "/v/nema/lokacija/l1" })
    expect(
      await screen.findByText("Vanredna situacija nije pronađena")
    ).toBeInTheDocument()
  })
})
