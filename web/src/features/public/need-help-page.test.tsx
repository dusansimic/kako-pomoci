import { create } from "@bufbuild/protobuf"
import { screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import {
  LocationKind,
  PublicLocationSchema,
  SiteStatus,
} from "@/gen/kakopomoci/v1/common_pb"
import { fakePublicBackend, makeSite } from "@/test/fake-public-backend"
import { renderApp } from "@/test/render"

vi.mock(
  "@/features/public/components/lazy-site-map",
  () => import("@/test/mock-site-map")
)

const ROUTE = "/v/poplave-2026/potrebna-pomoc"

function backend() {
  return fakePublicBackend({
    sites: [
      makeSite({
        id: "s1",
        name: "Sklonište Sportska hala",
        kind: LocationKind.SHELTER,
        status: SiteStatus.FULL,
        capacity: 120,
        occupancy: 120,
      }),
      makeSite({
        id: "h1",
        name: "Bolnica Šabac",
        kind: LocationKind.HOSPITAL,
        status: SiteStatus.OPEN,
      }),
      makeSite({
        id: "d1",
        name: "Tačka za podelu",
        kind: LocationKind.DISTRIBUTION_POINT,
        status: SiteStatus.CLOSED,
      }),
      makeSite({
        id: "x1",
        name: "Mesto za donacije",
        kind: LocationKind.DONATION_POINT,
      }),
    ],
    permanent: [
      create(PublicLocationSchema, {
        id: "p1",
        name: "Klinički centar",
        kind: LocationKind.HOSPITAL,
      }),
    ],
  })
}

describe("need help page", () => {
  it("lists shelters, hospitals, medical and distribution points with status", async () => {
    renderApp({ transport: backend().transport, route: ROUTE })
    const items = await screen.findAllByTestId("site-list-item")
    const names = items.map((i) => i.textContent ?? "")
    expect(names.some((n) => n.includes("Sklonište Sportska hala"))).toBe(true)
    expect(names.some((n) => n.includes("Mesto za donacije"))).toBe(false)

    const shelter = items.find((i) => i.dataset.siteId === "s1")!
    expect(within(shelter).getByTestId("site-status")).toHaveTextContent(
      "Popunjeno"
    )
    expect(within(shelter).getByTestId("site-capacity")).toHaveTextContent(
      "Popunjenost: 120 / 120"
    )
    // Permanent location that is not attached is merged into the list.
    expect(items.some((i) => i.dataset.siteId === "p1")).toBe(true)
  })

  it("filters by kind with the chips", async () => {
    const user = userEvent.setup()
    renderApp({ transport: backend().transport, route: ROUTE })
    await screen.findAllByTestId("site-list-item")

    await user.click(screen.getByTestId("kind-filter-shelter"))
    let items = screen.getAllByTestId("site-list-item")
    expect(items).toHaveLength(1)
    expect(items[0].dataset.siteId).toBe("s1")
    expect(screen.getByTestId("kind-filter-shelter")).toHaveAttribute(
      "aria-pressed",
      "true"
    )
    // Map shows the same sites as the list.
    expect(screen.getAllByTestId("site-marker")).toHaveLength(1)

    await user.click(screen.getByTestId("kind-filter-hospital"))
    items = screen.getAllByTestId("site-list-item")
    expect(items.map((i) => i.dataset.siteId).sort()).toEqual([
      "h1",
      "p1",
      "s1",
    ])

    await user.click(screen.getByTestId("kind-filter-all"))
    expect(screen.getAllByTestId("site-list-item")).toHaveLength(4)
  })

  it("shows an empty state when a filter matches nothing", async () => {
    const user = userEvent.setup()
    renderApp({ transport: backend().transport, route: ROUTE })
    await screen.findAllByTestId("site-list-item")
    await user.click(screen.getByTestId("kind-filter-medical_point"))
    expect(screen.getByTestId("empty-state")).toBeInTheDocument()
    await user.click(screen.getByRole("button", { name: "Prikaži sve" }))
    expect(screen.getAllByTestId("site-list-item")).toHaveLength(4)
  })

  it("syncs the list and the map selection both ways", async () => {
    const user = userEvent.setup()
    renderApp({ transport: backend().transport, route: ROUTE })
    await screen.findAllByTestId("site-list-item")

    const marker = () =>
      screen
        .getAllByTestId("site-marker")
        .find((m) => m.dataset.siteId === "h1")!
    const item = () =>
      screen
        .getAllByTestId("site-list-item")
        .find((i) => i.dataset.siteId === "h1")!

    await user.click(
      within(item()).getByRole("button", { name: /Bolnica Šabac/ })
    )
    expect(marker().dataset.selected).toBe("true")
    expect(item().dataset.selected).toBe("true")

    await user.click(
      screen
        .getAllByTestId("site-marker")
        .find((m) => m.dataset.siteId === "s1")!
    )
    expect(item().dataset.selected).toBe("false")
    expect(
      screen
        .getAllByTestId("site-list-item")
        .find((i) => i.dataset.siteId === "s1")!.dataset.selected
    ).toBe("true")
  })

  it("passes the user position as near and shows distances", async () => {
    const user = userEvent.setup()
    const { transport, calls } = backend()
    const geolocation = {
      getCurrentPosition: (ok: PositionCallback) =>
        ok({
          coords: { latitude: 44.75, longitude: 19.7 },
        } as GeolocationPosition),
    }
    Object.defineProperty(navigator, "geolocation", {
      value: geolocation,
      configurable: true,
    })
    renderApp({ transport, route: ROUTE })
    await screen.findAllByTestId("site-list-item")
    await user.click(screen.getByTestId("near-me"))
    await screen.findByText("Sortirano po udaljenosti od vas")
    const last = calls.listLocations.at(-1) as { near?: { lat: number } }
    expect(last.near?.lat).toBeCloseTo(44.75)
  })
})
