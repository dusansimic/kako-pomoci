import { describe, expect, it } from "vitest"

import {
  buildCyrillicResources,
  createI18n,
  latToCyrKeepingPlaceholders,
} from "./i18n"
import { srLatn } from "./i18n-all"

describe("latToCyrKeepingPlaceholders", () => {
  it("keeps {{interpolation}} placeholders", () => {
    expect(latToCyrKeepingPlaceholders("Ažurirano {{when}} od {{name}}")).toBe(
      "Ажурирано {{when}} од {{name}}"
    )
  })

  it("keeps placeholders with format and flags", () => {
    expect(latToCyrKeepingPlaceholders("Cena {{- price, number}} dinara")).toBe(
      "Цена {{- price, number}} динара"
    )
  })

  it("keeps <0> style tags", () => {
    expect(latToCyrKeepingPlaceholders("Vidi <0>uslove</0> i <1/> to")).toBe(
      "Види <0>услове</0> и <1/> то"
    )
  })

  it("keeps html tags with attributes", () => {
    expect(latToCyrKeepingPlaceholders('<a href="x">link</a>')).toBe(
      '<a href="x">линк</a>'
    )
  })

  it("keeps $t() nesting", () => {
    expect(latToCyrKeepingPlaceholders("Vidi $t(common:soon) sada")).toBe(
      "Види $t(common:soon) сада"
    )
  })
})

describe("buildCyrillicResources", () => {
  it("maps strings deeply and keeps keys", () => {
    const out = buildCyrillicResources({
      ns: { a: { b: "voda", c: "ljubav" }, d: "hrana" },
    })
    expect(out).toEqual({ ns: { a: { b: "вода", c: "љубав" }, d: "храна" } })
  })

  it("applies overrides after generation", () => {
    const out = buildCyrillicResources(
      { ns: { a: "Latinica", b: "voda" } },
      { ns: { a: "Latinica" } }
    )
    expect(out.ns).toEqual({ a: "Latinica", b: "вода" })
  })

  it("does not change the source tree", () => {
    const source = { ns: { a: "voda" } }
    buildCyrillicResources(source)
    expect(source.ns.a).toBe("voda")
  })
})

describe("i18n instance", () => {
  it("has the five namespaces for the Latin script", () => {
    expect(Object.keys(srLatn).sort()).toEqual(
      ["admin", "auth", "common", "panel", "public"].sort()
    )
  })

  it("translates to Latin by default", () => {
    const i18n = createI18n("sr-Latn")
    expect(i18n.t("common:app.name")).toBe("Kako pomoći")
  })

  it("translates to Cyrillic", () => {
    const i18n = createI18n("sr-Cyrl")
    expect(i18n.t("common:app.name")).toBe("Како помоћи")
  })

  it("keeps interpolation values in Cyrillic output", () => {
    const i18n = createI18n("sr-Cyrl")
    expect(i18n.t("common:time.updated", { when: "pre 5 minuta" })).toBe(
      "Ажурирано pre 5 minuta"
    )
  })

  it("uses the override for the Latin script button in Cyrillic", () => {
    const i18n = createI18n("sr-Cyrl")
    expect(i18n.t("common:script.latin")).toBe("Latinica")
    expect(i18n.t("common:script.cyrillic")).toBe("Ћирилица")
  })

  it.each([
    [1, "1 stavka"],
    [2, "2 stavke"],
    [4, "4 stavke"],
    [5, "5 stavki"],
    [11, "11 stavki"],
    [21, "21 stavka"],
    [22, "22 stavke"],
  ])("picks the plural form for %i in Latin", (count, expected) => {
    const i18n = createI18n("sr-Latn")
    expect(i18n.t("common:count.items", { count })).toBe(expected)
  })

  it.each([
    [1, "1 ставка"],
    [3, "3 ставке"],
    [7, "7 ставки"],
  ])("picks the plural form for %i in Cyrillic", (count, expected) => {
    const i18n = createI18n("sr-Cyrl")
    expect(i18n.t("common:count.items", { count })).toBe(expected)
  })

  it("has _one, _few and _other for every plural group", () => {
    const keys = Object.keys(srLatn.common.count as Record<string, string>)
    for (const base of ["items", "people"]) {
      expect(keys).toEqual(
        expect.arrayContaining([`${base}_one`, `${base}_few`, `${base}_other`])
      )
    }
  })
})
