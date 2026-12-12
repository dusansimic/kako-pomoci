import { timestampFromDate } from "@bufbuild/protobuf/wkt"
import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { usePrefs } from "@/stores/prefs"

import { dateLocale, formatDateTime, formatRelative, toDate } from "./dates"
import { Tx, useTx } from "./tx"

describe("dates", () => {
  it("picks the date-fns locale by script", () => {
    expect(dateLocale("sr-Latn").code).toBe("sr-Latn")
    expect(dateLocale("sr-Cyrl").code).toBe("sr")
  })

  it("formats date and time", () => {
    const d = new Date(2026, 11, 12, 14, 30)
    expect(formatDateTime(d, "sr-Latn")).toBe("12.12.2026. 14:30")
  })

  it("accepts protobuf timestamps", () => {
    const d = new Date(2026, 0, 5, 8, 5)
    expect(formatDateTime(timestampFromDate(d), "sr-Latn")).toBe(
      "05.01.2026. 08:05"
    )
  })

  it("returns an empty string for empty input", () => {
    expect(formatDateTime(undefined, "sr-Latn")).toBe("")
    expect(formatRelative(null, "sr-Cyrl")).toBe("")
    expect(toDate("not a date")).toBeNull()
  })

  it("formats relative time in Latin and in Cyrillic", () => {
    const d = new Date(Date.now() - 5 * 60 * 1000)
    const latin = formatRelative(d, "sr-Latn")
    const cyrillic = formatRelative(d, "sr-Cyrl")
    expect(latin).toMatch(/[a-z]/)
    expect(cyrillic).toMatch(/[Ѐ-ӿ]/)
  })
})

describe("Tx and useTx", () => {
  function Probe() {
    const tx = useTx()
    return <p>{tx("Ljubav i džemper")}</p>
  }

  it("keeps Latin text in the Latin script", () => {
    render(<Tx>Voda i hrana</Tx>)
    expect(screen.getByText("Voda i hrana")).toBeInTheDocument()
  })

  it("converts Cyrillic user content to Latin", () => {
    render(<Tx>Вода и храна</Tx>)
    expect(screen.getByText("Voda i hrana")).toBeInTheDocument()
  })

  it("converts to Cyrillic when the script is Cyrillic", () => {
    usePrefs.getState().setScript("sr-Cyrl")
    render(<Tx>Voda i hrana</Tx>)
    expect(screen.getByText("Вода и храна")).toBeInTheDocument()
  })

  it("useTx follows the script and handles empty input", () => {
    usePrefs.getState().setScript("sr-Cyrl")
    render(<Probe />)
    expect(screen.getByText("Љубав и џемпер")).toBeInTheDocument()
    render(<Tx>{null}</Tx>)
  })
})
