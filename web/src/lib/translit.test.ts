import { describe, expect, it } from "vitest"

import { cyrToLat, latToCyr, toScript } from "./translit"

describe("latToCyr", () => {
  const cases: [string, string][] = [
    ["a", "а"],
    ["zdravo", "здраво"],
    ["Beograd", "Београд"],
    ["čaj", "чај"],
    ["ćevapi", "ћевапи"],
    ["šuma", "шума"],
    ["žaba", "жаба"],
    ["đak", "ђак"],
    ["ŠUMA", "ШУМА"],
    ["ĐURĐEVDAN", "ЂУРЂЕВДАН"],
    ["ljubav", "љубав"],
    ["Ljubav", "Љубав"],
    ["LJUBAV", "ЉУБАВ"],
    ["njiva", "њива"],
    ["Njiva", "Њива"],
    ["NJIVA", "ЊИВА"],
    ["džep", "џеп"],
    ["Džep", "Џеп"],
    ["DŽEP", "ЏЕП"],
    ["konj", "коњ"],
    ["kolač", "колач"],
    ["Voda, hrana i lekovi.", "Вода, храна и лекови."],
    ["Pomoć 24/7", "Помоћ 24/7"],
    ["Novi Sad, Bulevar oslobođenja 12", "Нови Сад, Булевар ослобођења 12"],
    ["", ""],
    ["123 !?", "123 !?"],
    ["već", "већ"],
    ["ćebad i jastuci", "ћебад и јастуци"],
    ['"Dobrodošli"', '"Добродошли"'],
    ["već ćemo", "већ ћемо"],
  ]
  it.each(cases)("converts %j to %j", (input, expected) => {
    expect(latToCyr(input)).toBe(expected)
  })

  it("keeps URLs unchanged", () => {
    expect(latToCyr("Vidi https://example.com/pomoc?x=1 sada")).toBe(
      "Види https://example.com/pomoc?x=1 сада"
    )
  })

  it("keeps www links unchanged", () => {
    expect(latToCyr("sajt www.pomoc.rs je tu")).toBe("сајт www.pomoc.rs је ту")
  })

  it("keeps e-mail addresses unchanged", () => {
    expect(latToCyr("Piši na pomoc@primer.rs odmah")).toBe(
      "Пиши на pomoc@primer.rs одмах"
    )
  })

  it.each(["taxi", "Wi", "quad", "yoga", "WIFI", "Excel"])(
    "keeps the word %s unchanged",
    (word) => {
      expect(latToCyr(word)).toBe(word)
    }
  )

  it("converts the other words around foreign words", () => {
    expect(latToCyr("Wi-Fi je dostupan")).toBe("Wi-Фи је доступан")
  })

  it("does not change Cyrillic input", () => {
    expect(latToCyr("Здраво свете")).toBe("Здраво свете")
  })
})

describe("cyrToLat", () => {
  const cases: [string, string][] = [
    ["здраво", "zdravo"],
    ["Београд", "Beograd"],
    ["чај", "čaj"],
    ["ћевапи", "ćevapi"],
    ["ШУМА", "ŠUMA"],
    ["Ђурђевдан", "Đurđevdan"],
    ["љубав", "ljubav"],
    ["Љубав", "Ljubav"],
    ["ЉУБАВ", "LJUBAV"],
    ["Њива", "Njiva"],
    ["ЊИВА", "NJIVA"],
    ["џеп", "džep"],
    ["Џеп", "Džep"],
    ["ЏЕП", "DŽEP"],
    ["Нови Сад, 12", "Novi Sad, 12"],
    ["", ""],
  ]
  it.each(cases)("converts %j to %j", (input, expected) => {
    expect(cyrToLat(input)).toBe(expected)
  })

  it("leaves Latin text unchanged", () => {
    expect(cyrToLat("Hello svete, xyz")).toBe("Hello svete, xyz")
  })

  it("handles a single uppercase digraph letter", () => {
    expect(cyrToLat("Љ")).toBe("Lj")
  })

  it("handles uppercase digraph at the end of an uppercase word", () => {
    expect(cyrToLat("ТЕЊ")).toBe("TENJ")
  })
})

describe("round trip", () => {
  it.each([
    "Pomoć za poplavljena područja",
    "Ljudi i njihove želje",
    "Džemper, đubre, šljiva",
    "Hrana, voda i ćebad",
  ])("keeps %j after Latin -> Cyrillic -> Latin", (text) => {
    expect(cyrToLat(latToCyr(text))).toBe(text)
  })
})

describe("toScript", () => {
  it("converts to Cyrillic", () => {
    expect(toScript("voda", "sr-Cyrl")).toBe("вода")
  })
  it("converts to Latin", () => {
    expect(toScript("вода", "sr-Latn")).toBe("voda")
  })
  it("accepts mixed input for both scripts", () => {
    expect(toScript("voda и hrana", "sr-Cyrl")).toBe("вода и храна")
    expect(toScript("voda и hrana", "sr-Latn")).toBe("voda i hrana")
  })
})
