import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it } from "vitest"

import { IntakePage } from "@/features/panel/pages/intake-page"
import { MovementKind } from "@/gen/kakopomoci/v1/common_pb"
import {
  EMERGENCY_ID,
  panelBackend,
  SITE_B,
  ITEM_WATER,
} from "@/test/panel-backend"
import { renderRoute } from "@/test/render-route"
import { useIntake } from "@/stores/intake"

function setup() {
  const backend = panelBackend()
  renderRoute(<IntakePage />, {
    transport: backend.transport,
    path: "/panel/v/:id/prijem",
    route: `/panel/v/${EMERGENCY_ID}/prijem`,
  })
  return backend
}

async function pickWater(user: ReturnType<typeof userEvent.setup>) {
  const item = await screen.findByTestId("intake-item")
  await user.click(item)
  await user.type(item, "vod")
  await user.click(await screen.findByRole("option", { name: /Voda/ }))
}

describe("intake page", () => {
  beforeEach(() => useIntake.setState({ lastSiteId: null }))

  it("validates item and quantity before sending", async () => {
    const user = userEvent.setup()
    const { movements } = setup()
    await user.click(await screen.findByTestId("intake-submit"))
    expect(await screen.findAllByText("Polje je obavezno.")).toHaveLength(1)
    expect(
      screen.getByText("Unesite količinu veću od nule (najviše 2 decimale).")
    ).toBeInTheDocument()
    expect(movements).toHaveLength(0)
  })

  it("saves a donation with Enter, keeps the site and focuses the item field", async () => {
    const user = userEvent.setup()
    // The site was remembered from an earlier intake.
    useIntake.setState({ lastSiteId: SITE_B })
    const { movements } = setup()

    await pickWater(user)
    // The unit of the item is shown next to the quantity.
    await waitFor(() =>
      expect(screen.getByTestId("intake-unit")).toHaveTextContent("l")
    )
    await user.type(screen.getByTestId("intake-donorName"), "Marko")
    await user.type(screen.getByTestId("intake-quantity"), "12,5{Enter}")

    await waitFor(() => expect(movements).toHaveLength(1))
    expect(movements[0]).toMatchObject({
      emergencyId: EMERGENCY_ID,
      locationId: SITE_B,
      itemId: ITEM_WATER,
      kind: MovementKind.DONATION_IN,
      quantity: "12.5",
      donorName: "Marko",
    })
    // Toast with the saved entry.
    expect(await screen.findByText(/Zabeleženo: 12,5 l/)).toBeInTheDocument()
    // Form is reset, but the site stays and the item field has the focus.
    await waitFor(() => expect(screen.getByTestId("intake-item")).toHaveFocus())
    expect(screen.getByTestId("intake-item")).toHaveValue("")
    expect(screen.getByTestId("intake-quantity")).toHaveValue("")
    expect(screen.getByTestId("intake-donorName")).toHaveValue("")
    expect(screen.getByTestId("intake-site")).toHaveTextContent("Sala B")
    expect(useIntake.getState().lastSiteId).toBe(SITE_B)
  })

  it("remembers the chosen site in the intake store", async () => {
    const user = userEvent.setup()
    setup()
    const site = await screen.findByTestId("intake-site")
    expect(site).toHaveTextContent("Sala A")
    await user.click(site)
    await user.click(await screen.findByRole("option", { name: "Sala B" }))
    await waitFor(() => expect(useIntake.getState().lastSiteId).toBe(SITE_B))
  })
})
