import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { isChunkLoadError, reloadOnceForChunkError } from "./chunk-reload"

describe("isChunkLoadError", () => {
  it.each([
    "Failed to fetch dynamically imported module: https://x/assets/a.js",
    "error loading dynamically imported module: https://x/a.js",
    "Importing a module script failed.",
    "Unable to preload CSS for /assets/a.css",
  ])("detects %s", (message) => {
    expect(isChunkLoadError(new TypeError(message))).toBe(true)
  })

  it("ignores other values", () => {
    expect(isChunkLoadError(new Error("boom"))).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
    expect(
      isChunkLoadError("Failed to fetch dynamically imported module")
    ).toBe(false)
  })
})

describe("reloadOnceForChunkError", () => {
  const reload = vi.fn()
  beforeEach(() => {
    vi.useFakeTimers()
    sessionStorage.clear()
    reload.mockClear()
    vi.stubGlobal("location", { ...window.location, reload })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("reloads once per window", () => {
    expect(reloadOnceForChunkError()).toBe(true)
    expect(reloadOnceForChunkError()).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(11_000)
    expect(reloadOnceForChunkError()).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
  })
})
