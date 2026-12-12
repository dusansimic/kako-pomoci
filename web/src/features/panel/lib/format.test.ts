import { describe, expect, it } from "vitest"

import {
  fromDateTimeLocal,
  generatePassword,
  isPositiveQuantity,
  isSignedQuantity,
  normalizeQuantity,
  parseCoordinate,
  slugify,
  toDateTimeLocal,
} from "@/features/panel/lib/format"

describe("slugify", () => {
  it.each([
    ["Poplave u Šapcu 2026", "poplave-u-sapcu-2026"],
    ["Požar – Đurđevdan", "pozar-djurdjevdan"],
    ["  --Čačak!  ", "cacak"],
    ["", ""],
  ])("%s -> %s", (input, expected) => {
    expect(slugify(input)).toBe(expected)
  })
})

describe("quantities", () => {
  it("accepts a decimal comma and up to 2 decimals", () => {
    expect(normalizeQuantity(" 12,5 ")).toBe("12.5")
    expect(isPositiveQuantity("12,5")).toBe(true)
    expect(isPositiveQuantity("0.25")).toBe(true)
    expect(isPositiveQuantity("1.234")).toBe(false)
    expect(isPositiveQuantity("0")).toBe(false)
    expect(isPositiveQuantity("0.00")).toBe(false)
    expect(isPositiveQuantity("-1")).toBe(false)
    expect(isPositiveQuantity("abc")).toBe(false)
  })

  it("allows a minus sign for adjustments but not zero", () => {
    expect(isSignedQuantity("-3")).toBe(true)
    expect(isSignedQuantity("5")).toBe(true)
    expect(isSignedQuantity("0")).toBe(false)
    expect(isSignedQuantity("-0.00")).toBe(false)
  })
})

describe("parseCoordinate", () => {
  it("parses dot and comma and returns NaN for empty or bad text", () => {
    expect(parseCoordinate("44.5")).toBe(44.5)
    expect(parseCoordinate("44,5")).toBe(44.5)
    expect(parseCoordinate("")).toBeNaN()
    expect(parseCoordinate("x")).toBeNaN()
  })
})

describe("datetime-local", () => {
  it("round-trips a date", () => {
    const date = new Date(2026, 11, 12, 14, 30)
    const text = toDateTimeLocal(date)
    expect(text).toBe("2026-12-12T14:30")
    expect(fromDateTimeLocal(text)?.getTime()).toBe(date.getTime())
    expect(fromDateTimeLocal("")).toBeNull()
    expect(toDateTimeLocal(null)).toBe("")
  })
})

describe("generatePassword", () => {
  it("makes a random password of the wanted length", () => {
    const a = generatePassword()
    expect(a).toHaveLength(14)
    expect(a).toMatch(/^[A-Za-z0-9]+$/)
    expect(generatePassword()).not.toBe(a)
  })
})
