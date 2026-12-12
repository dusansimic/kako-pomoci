import { createRouterTransport } from "@connectrpc/connect"
import { screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { LocationFormDialog } from "@/features/panel/components/location-form"
import { LocationKind } from "@/gen/kakopomoci/v1/common_pb"
import {
  LocationService,
  type LocationServiceCreateRequest,
} from "@/gen/kakopomoci/v1/location_pb"
import { renderWithProviders } from "@/test/render"

vi.mock("@/components/map/lazy-map", () => import("@/test/mock-map"))

function setup() {
  const created: LocationServiceCreateRequest[] = []
  const transport = createRouterTransport(({ service }) => {
    service(LocationService, {
      create: (req) => {
        created.push(req)
        return { location: { id: "l1", name: req.location?.name } }
      },
    })
  })
  const onSaved = vi.fn()
  renderWithProviders(
    <LocationFormDialog
      location={null}
      open
      onOpenChange={() => {}}
      center={{ lat: 44, lng: 21 }}
      onSaved={onSaved}
    />,
    { transport }
  )
  return { created, onSaved }
}

describe("location form", () => {
  it("renders the map picker with lat/lng inputs set to the map center", async () => {
    setup()
    expect(await screen.findByTestId("map-picker")).toBeInTheDocument()
    expect(screen.getByTestId("location-lat")).toHaveValue("44")
    expect(screen.getByTestId("location-lng")).toHaveValue("21")
  })

  it("requires a name and checks lat, lng, e-mail and website", async () => {
    const user = userEvent.setup()
    const { created } = setup()
    await user.clear(await screen.findByTestId("location-lat"))
    await user.type(screen.getByTestId("location-lat"), "abc")
    await user.clear(screen.getByTestId("location-lng"))
    await user.type(screen.getByTestId("location-lng"), "181")
    await user.type(screen.getByTestId("location-email"), "nije-adresa")
    await user.type(screen.getByTestId("location-website"), "ftp://x")
    await user.click(screen.getByTestId("location-submit"))

    expect(await screen.findByText("Polje je obavezno.")).toBeInTheDocument()
    expect(
      screen.getByText("Geografska širina mora biti broj od -90 do 90.")
    ).toBeInTheDocument()
    expect(
      screen.getByText("Geografska dužina mora biti broj od -180 do 180.")
    ).toBeInTheDocument()
    expect(screen.getByText("Unesite ispravnu e-adresu.")).toBeInTheDocument()
    expect(
      screen.getByText("Adresa mora počinjati sa http:// ili https://.")
    ).toBeInTheDocument()
    expect(created).toHaveLength(0)
  })

  it("sends the payload with the position from the inputs", async () => {
    const user = userEvent.setup()
    const { created, onSaved } = setup()
    await user.type(await screen.findByTestId("location-name"), "Sala Sportova")
    await user.clear(screen.getByTestId("location-lat"))
    await user.type(screen.getByTestId("location-lat"), "44.8125")
    await user.clear(screen.getByTestId("location-lng"))
    await user.type(screen.getByTestId("location-lng"), "20,4612")
    await user.type(screen.getByTestId("location-city"), "Beograd")
    await user.click(screen.getByTestId("location-submit"))

    await waitFor(() => expect(created).toHaveLength(1))
    const input = created[0].location
    expect(input).toMatchObject({
      name: "Sala Sportova",
      city: "Beograd",
      kind: LocationKind.DONATION_POINT,
    })
    expect(input?.position?.lat).toBeCloseTo(44.8125)
    expect(input?.position?.lng).toBeCloseTo(20.4612)
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
  })
})
