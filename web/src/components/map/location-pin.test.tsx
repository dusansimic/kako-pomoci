import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { LocationKind, SiteStatus } from "@/gen/kakopomoci/v1/common_pb"
import { locationKindInfo, siteStatusInfo } from "@/lib/domain"

import { LocationPin } from "./location-marker"

describe("LocationPin", () => {
  it("colors the pin by kind and the ring by status", () => {
    render(<LocationPin kind={LocationKind.SHELTER} status={SiteStatus.FULL} />)
    const pin = screen.getByTestId("location-pin")
    expect(pin.style.backgroundColor).not.toBe("")
    expect(pin.style.boxShadow).toContain("#ea580c") // FULL ring #ea580c
    expect(locationKindInfo(LocationKind.SHELTER).color).toBe("#7c3aed")
    expect(siteStatusInfo(SiteStatus.FULL).color).toBe("#ea580c")
  })

  it("renders an icon", () => {
    render(<LocationPin kind={LocationKind.HOSPITAL} />)
    expect(screen.getByTestId("location-pin").querySelector("svg")).toBeTruthy()
  })

  it("scales a selected pin", () => {
    render(<LocationPin kind={LocationKind.OTHER} selected />)
    expect(screen.getByTestId("location-pin").className).toContain("scale-125")
  })
})
