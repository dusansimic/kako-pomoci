import { createRouterTransport } from "@connectrpc/connect"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { EmergencyFormDialog } from "@/features/panel/components/emergency-form"
import { EmergencyStatus } from "@/gen/kakopomoci/v1/common_pb"
import {
  EmergencyService,
  type EmergencyServiceCreateRequest,
} from "@/gen/kakopomoci/v1/emergency_pb"
import { renderWithProviders } from "@/test/render"

vi.mock("@/components/map/lazy-map", () => import("@/test/mock-map"))

function setup() {
  const created: EmergencyServiceCreateRequest[] = []
  const transport = createRouterTransport(({ service }) => {
    service(EmergencyService, {
      create: (req) => {
        created.push(req)
        return { emergency: { id: "e1", title: req.emergency?.title } }
      },
    })
  })
  renderWithProviders(
    <EmergencyFormDialog emergency={null} open onOpenChange={() => {}} />,
    { transport }
  )
  return { created }
}

describe("emergency form", () => {
  it("shows validation errors and does not send an empty form", async () => {
    const user = userEvent.setup()
    const { created } = setup()
    await user.click(await screen.findByTestId("emergency-submit"))
    expect((await screen.findAllByText("Polje je obavezno.")).length).toBe(2)
    expect(created).toHaveLength(0)
  })

  it("validates coordinates and zoom", async () => {
    const user = userEvent.setup()
    const { created } = setup()
    await user.type(await screen.findByTestId("emergency-title"), "Poplava")
    await user.clear(screen.getByTestId("emergency-lat"))
    await user.type(screen.getByTestId("emergency-lat"), "95")
    await user.clear(screen.getByTestId("emergency-zoom"))
    await user.type(screen.getByTestId("emergency-zoom"), "40")
    await user.click(screen.getByTestId("emergency-submit"))
    expect(
      await screen.findByText("Geografska širina mora biti broj od -90 do 90.")
    ).toBeInTheDocument()
    expect(
      screen.getByText("Zumiranje mora biti ceo broj od 1 do 22.")
    ).toBeInTheDocument()
    expect(created).toHaveLength(0)
  })

  it("sends the payload with a slug made from the title", async () => {
    const user = userEvent.setup()
    const { created } = setup()
    await user.type(
      await screen.findByTestId("emergency-title"),
      "Poplave u Šapcu 2026"
    )
    expect(screen.getByTestId("emergency-slug")).toHaveValue(
      "poplave-u-sapcu-2026"
    )
    await user.clear(screen.getByTestId("emergency-lat"))
    await user.type(screen.getByTestId("emergency-lat"), "44,7")
    await user.clear(screen.getByTestId("emergency-lng"))
    await user.type(screen.getByTestId("emergency-lng"), "19.7")
    await user.clear(screen.getByTestId("emergency-zoom"))
    await user.type(screen.getByTestId("emergency-zoom"), "10")
    await user.click(screen.getByTestId("emergency-submit"))

    await waitFor(() => expect(created).toHaveLength(1))
    const req = created[0]
    expect(req.status).toBe(EmergencyStatus.DRAFT)
    expect(req.emergency).toMatchObject({
      slug: "poplave-u-sapcu-2026",
      title: "Poplave u Šapcu 2026",
      kind: "flood",
      defaultZoom: 10,
    })
    expect(req.emergency?.center?.lat).toBeCloseTo(44.7)
    expect(req.emergency?.center?.lng).toBeCloseTo(19.7)
    expect(req.emergency?.startedAt).toBeDefined()
  })
})
