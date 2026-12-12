import type { BrowserContext, Page } from "@playwright/test"

const TILE_HOST = "**/tiles.openfreemap.org/**"

// A style without tiles. MapLibre needs a style before it fires "load", and
// the app draws its markers only after that.
const EMPTY_STYLE = JSON.stringify({
  version: 8,
  sources: {},
  layers: [
    {
      id: "background",
      type: "background",
      paint: { "background-color": "#e5e7eb" },
    },
  ],
})

/**
 * blockMapTiles keeps tests independent from the internet. Every request to
 * the OpenFreeMap host is aborted, except the style document, which gets a
 * tile-less stand-in so the map still loads and its markers render.
 */
export async function blockMapTiles(target: Page | BrowserContext) {
  await target.route(TILE_HOST, (route) => {
    if (new URL(route.request().url()).pathname.startsWith("/styles/")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: EMPTY_STYLE,
      })
    }
    return route.abort()
  })
}
