import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { create } from "@bufbuild/protobuf"
import { describe, expect, it, vi } from "vitest"

import { LocationKind, Priority } from "@/gen/kakopomoci/v1/common_pb"
import { NeedMatchSchema } from "@/gen/kakopomoci/v1/public_pb"
import {
  fakePublicBackend,
  makeNeed,
  makeSite,
  makeVolunteerNeed,
} from "@/test/fake-public-backend"
import { renderApp } from "@/test/render"

vi.mock(
  "@/features/public/components/lazy-site-map",
  () => import("@/test/mock-site-map")
)

const ROUTE = "/v/poplave-2026/pomoc"

function sites() {
  return [
    makeSite({ id: "a", name: "Tačka A", highestPriority: Priority.NORMAL }),
    makeSite({ id: "b", name: "Tačka B", highestPriority: Priority.URGENT }),
    makeSite({ id: "c", name: "Tačka C", highestPriority: Priority.HIGH }),
    makeSite({
      id: "hub",
      name: "Centar za volontere",
      kind: LocationKind.VOLUNTEER_HUB,
    }),
  ]
}

describe("help page", () => {
  it("lists donation points with the most urgent first and matching markers", async () => {
    const { transport } = fakePublicBackend({ sites: sites() })
    renderApp({ transport, route: ROUTE })
    const items = await screen.findAllByTestId("site-list-item")
    expect(items.map((i) => i.dataset.siteId)).toEqual(["b", "c", "a"])
    expect(within(items[0]).getByTestId("priority-badge")).toHaveTextContent(
      "Hitno"
    )
    expect(screen.getAllByTestId("site-marker")).toHaveLength(3)
  })

  it("search shows urgent needs first and sends the query", async () => {
    const user = userEvent.setup()
    const all = sites()
    const { transport, calls } = fakePublicBackend({
      sites: all,
      matches: [
        create(NeedMatchSchema, {
          need: makeNeed({
            id: "n1",
            item: "Flaširana voda",
            priority: Priority.LOW,
          }),
          site: all[0],
        }),
        create(NeedMatchSchema, {
          need: makeNeed({
            id: "n2",
            item: "Voda za piće",
            priority: Priority.URGENT,
          }),
          site: all[1],
        }),
        create(NeedMatchSchema, {
          need: makeNeed({
            id: "n3",
            item: "Mineralna voda",
            priority: Priority.HIGH,
          }),
          site: all[2],
        }),
      ],
    })
    renderApp({ transport, route: ROUTE })
    await screen.findAllByTestId("site-list-item")

    await user.type(screen.getByTestId("search-input"), "voda")
    const needs = await screen.findAllByTestId("need-item")
    expect(needs.map((n) => n.dataset.priority)).toEqual([
      "urgent",
      "high",
      "low",
    ])
    expect(
      within(needs[0]).getByRole("link", { name: /Tačka B/ })
    ).toHaveAttribute("href", "/v/poplave-2026/lokacija/b")
    expect((calls.searchNeeds.at(-1) as { query: string }).query).toBe("voda")
    // Map shows only matched sites.
    expect(screen.getAllByTestId("site-marker")).toHaveLength(3)
  })

  it("shows a message when nothing matches the search", async () => {
    const user = userEvent.setup()
    const { transport } = fakePublicBackend({ sites: sites(), matches: [] })
    renderApp({ transport, route: ROUTE })
    await screen.findAllByTestId("site-list-item")
    await user.type(screen.getByTestId("search-input"), "klavir")
    expect(
      await screen.findByText("Nijedno mesto trenutno ne traži „klavir“.")
    ).toBeInTheDocument()
  })

  it("volunteers tab lists volunteer needs", async () => {
    const user = userEvent.setup()
    const { transport, calls } = fakePublicBackend({
      sites: sites(),
      volunteerNeeds: [
        makeVolunteerNeed({
          id: "v1",
          title: "Pakovanje paketa",
          locationId: "hub",
          people: 5,
          contact: "064 123 4567",
        }),
        makeVolunteerNeed({
          id: "v2",
          title: "Dežurstvo na telefonu",
          contact: "Ana",
        }),
      ],
    })
    renderApp({ transport, route: ROUTE })
    await screen.findAllByTestId("site-list-item")
    await user.click(screen.getByTestId("tab-volunteers"))
    const needs = await screen.findAllByTestId("volunteer-need-item")
    // The needs come from one request; a need without a location is listed too.
    expect(needs).toHaveLength(2)
    expect(calls.listVolunteerNeeds).toHaveLength(1)
    expect(calls.getLocation).toHaveLength(0)
    expect(needs[1]).toHaveTextContent("Dežurstvo na telefonu")
    const need = needs[0]
    expect(need).toHaveTextContent("Pakovanje paketa")
    expect(need).toHaveTextContent("Potrebno: 5")
    expect(need).toHaveTextContent("Centar za volontere")
    expect(within(need).getByRole("link")).toHaveAttribute(
      "href",
      "tel:0641234567"
    )
    await waitFor(() =>
      expect(screen.getAllByTestId("site-marker")).toHaveLength(1)
    )
  })

  it("volunteers tab shows an empty state", async () => {
    const user = userEvent.setup()
    const { transport } = fakePublicBackend({ sites: sites() })
    renderApp({ transport, route: ROUTE })
    await screen.findAllByTestId("site-list-item")
    await user.click(screen.getByTestId("tab-volunteers"))
    expect(
      await screen.findByText("Trenutno nema otvorenih potreba za volonterima.")
    ).toBeInTheDocument()
  })
})
