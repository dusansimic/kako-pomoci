import { create } from "@bufbuild/protobuf"
import { createRouterTransport } from "@connectrpc/connect"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { RequestFormDialog } from "@/features/panel/components/request-form"
import { StockDialog } from "@/features/panel/components/stock-forms"
import { Priority } from "@/gen/kakopomoci/v1/common_pb"
import {
  SupplyService,
  type CreateRequestRequest,
} from "@/gen/kakopomoci/v1/supply_pb"
import {
  EMERGENCY_ID,
  ITEM_WATER,
  panelBackend,
  SITE_A,
  SITE_B,
  water,
} from "@/test/panel-backend"
import { renderWithProviders } from "@/test/render"
import { SupplyItemSchema } from "@/gen/kakopomoci/v1/common_pb"

vi.mock("@/components/map/lazy-map", () => import("@/test/mock-map"))

const siteOptions = [
  { value: SITE_A, label: "Sala A" },
  { value: SITE_B, label: "Sala B" },
]

async function pickWater(user: ReturnType<typeof userEvent.setup>, id: string) {
  const input = await screen.findByTestId(id)
  await user.click(input)
  await user.type(input, "vod")
  await user.click(await screen.findByRole("option", { name: /Voda/ }))
}

describe("request form", () => {
  it("requires an item and a valid quantity", async () => {
    const user = userEvent.setup()
    const requests: CreateRequestRequest[] = []
    const transport = createRouterTransport(({ service }) => {
      service(SupplyService, {
        createRequest: (req) => {
          requests.push(req)
          return {}
        },
        listItems: () => ({ items: [] }),
        listCategories: () => ({ categories: [] }),
      })
    })
    renderWithProviders(
      <RequestFormDialog
        emergencyId={EMERGENCY_ID}
        siteOptions={siteOptions}
        open
        onOpenChange={() => {}}
      />,
      { transport }
    )
    await user.type(await screen.findByTestId("request-quantity"), "-5")
    await user.click(screen.getByTestId("request-submit"))
    expect(await screen.findByText("Polje je obavezno.")).toBeInTheDocument()
    expect(
      screen.getByText("Unesite količinu veću od nule (najviše 2 decimale).")
    ).toBeInTheDocument()
    expect(requests).toHaveLength(0)
  })

  it("sends the request payload", async () => {
    const user = userEvent.setup()
    const requests: CreateRequestRequest[] = []
    const backend = panelBackend()
    const transport = createRouterTransport(({ service }) => {
      service(SupplyService, {
        listItems: () => ({ items: [water] }),
        listCategories: () => ({ categories: [] }),
        createRequest: (req) => {
          requests.push(req)
          return {}
        },
      })
    })
    expect(backend).toBeDefined()
    renderWithProviders(
      <RequestFormDialog
        emergencyId={EMERGENCY_ID}
        siteOptions={siteOptions}
        defaultSiteId={SITE_B}
        open
        onOpenChange={() => {}}
      />,
      { transport }
    )
    await pickWater(user, "request-item")
    await user.type(screen.getByTestId("request-quantity"), "200,5")
    await user.type(screen.getByTestId("request-publicNote"), "Hitno do petka")
    await user.click(screen.getByTestId("request-submit"))

    await waitFor(() => expect(requests).toHaveLength(1))
    expect(requests[0]).toMatchObject({
      emergencyId: EMERGENCY_ID,
      locationId: SITE_B,
      itemId: ITEM_WATER,
      quantityNeeded: "200.5",
      priority: Priority.NORMAL,
      publicNote: "Hitno do petka",
    })
  })
})

describe("transfer form", () => {
  function setup() {
    const backend = panelBackend()
    renderWithProviders(
      <StockDialog
        mode="transfer"
        emergencyId={EMERGENCY_ID}
        siteOptions={siteOptions}
        initialSite={SITE_A}
        onClose={() => {}}
      />,
      { transport: backend.transport }
    )
    return backend
  }

  it("does not allow the same site on both sides", async () => {
    const user = userEvent.setup()
    const { transfers } = setup()
    await pickWater(user, "transfer-item")
    await user.type(screen.getByTestId("transfer-quantity"), "5")
    // The "to" site is empty: required. Choose the same site as the source.
    await user.click(screen.getByTestId("transfer-toLocationId"))
    await user.click(await screen.findByRole("option", { name: "Sala A" }))
    await user.click(screen.getByTestId("transfer-submit"))
    expect(
      await screen.findByText("Izaberite različite lokacije.")
    ).toBeInTheDocument()
    expect(transfers).toHaveLength(0)
  })

  it("sends the transfer payload", async () => {
    const user = userEvent.setup()
    const { transfers } = setup()
    await pickWater(user, "transfer-item")
    await user.type(screen.getByTestId("transfer-quantity"), "7.25")
    await user.click(screen.getByTestId("transfer-toLocationId"))
    await user.click(await screen.findByRole("option", { name: "Sala B" }))
    await user.click(screen.getByTestId("transfer-submit"))

    await waitFor(() => expect(transfers).toHaveLength(1))
    expect(transfers[0]).toMatchObject({
      emergencyId: EMERGENCY_ID,
      fromLocationId: SITE_A,
      toLocationId: SITE_B,
      itemId: ITEM_WATER,
      quantity: "7.25",
    })
  })

  it("preselects the item of a stock line", async () => {
    const backend = panelBackend()
    renderWithProviders(
      <StockDialog
        mode="distribution"
        emergencyId={EMERGENCY_ID}
        siteOptions={siteOptions}
        initialSite={SITE_B}
        initialItem={create(SupplyItemSchema, water)}
        onClose={() => {}}
      />,
      { transport: backend.transport }
    )
    expect(await screen.findByTestId("distribution-item")).toHaveValue("Voda")
  })
})
