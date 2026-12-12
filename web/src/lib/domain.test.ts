import { describe, expect, it } from "vitest"

import {
  LocationKind,
  Priority,
  SiteStatus,
} from "@/gen/kakopomoci/v1/common_pb"

import { srLatn } from "./i18n-all"
import {
  comparePriority,
  locationKindInfo,
  priorityInfo,
  siteStatusInfo,
} from "./domain"

function hasKey(key: string): boolean {
  const value = key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === "object"
          ? (node as Record<string, unknown>)[part]
          : undefined,
      srLatn.common
    )
  return typeof value === "string"
}

describe("domain helpers", () => {
  it("has a label, an icon and a color for every location kind", () => {
    for (const kind of Object.values(LocationKind).filter(
      (v): v is LocationKind => typeof v === "number"
    )) {
      const info = locationKindInfo(kind)
      expect(info.icon).toBeTruthy()
      expect(info.color).toMatch(/^#[0-9a-f]{6}$/)
      expect(hasKey(info.labelKey)).toBe(true)
    }
  })

  it("has a label and a color for every site status", () => {
    for (const status of Object.values(SiteStatus).filter(
      (v): v is SiteStatus => typeof v === "number"
    )) {
      const info = siteStatusInfo(status)
      expect(info.color).toMatch(/^#[0-9a-f]{6}$/)
      expect(hasKey(info.labelKey)).toBe(true)
    }
  })

  it("has a label for every priority", () => {
    for (const p of Object.values(Priority).filter(
      (v): v is Priority => typeof v === "number"
    )) {
      expect(hasKey(priorityInfo(p).labelKey)).toBe(true)
    }
  })

  it("uses different colors for open, full and closed", () => {
    const colors = new Set([
      siteStatusInfo(SiteStatus.OPEN).color,
      siteStatusInfo(SiteStatus.FULL).color,
      siteStatusInfo(SiteStatus.CLOSED).color,
    ])
    expect(colors.size).toBe(3)
  })

  it("maps shelter to the shelter label key", () => {
    expect(locationKindInfo(LocationKind.SHELTER).labelKey).toBe(
      "enums.locationKind.shelter"
    )
  })

  it("sorts urgent first and unspecified last", () => {
    const sorted = [
      Priority.LOW,
      Priority.UNSPECIFIED,
      Priority.URGENT,
      Priority.NORMAL,
      Priority.HIGH,
    ].sort(comparePriority)
    expect(sorted).toEqual([
      Priority.URGENT,
      Priority.HIGH,
      Priority.NORMAL,
      Priority.LOW,
      Priority.UNSPECIFIED,
    ])
  })

  it("falls back to the unspecified info for unknown values", () => {
    expect(locationKindInfo(99 as LocationKind).labelKey).toBe(
      "enums.locationKind.unspecified"
    )
    expect(priorityInfo(99 as Priority).rank).toBe(4)
  })
})
