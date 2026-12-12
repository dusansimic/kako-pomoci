// Replacement of components/map/lazy-map for tests. MapLibre does not run in happy-dom.
// Use: vi.mock("@/components/map/lazy-map", () => import("@/test/mock-map"))

/** LazyMap stub. It does not render its children (markers need a real map). */
export function LazyMap() {
  return <div data-testid="lazy-map" />
}
