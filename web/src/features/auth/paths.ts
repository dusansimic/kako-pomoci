// Small constants and helpers of the auth feature. Kept apart from api.ts so the
// router shell does not load the generated protobuf code.

export const LOGIN_PATH = "/prijava"

/** Route id of the panel route. Its loader data is the signed-in user. */
export const PANEL_ROUTE_ID = "panel"

/** safeNext returns a same-origin path, or "/panel" when the value is not safe. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return "/panel"
  if (next.startsWith("/\\")) return "/panel"
  return next
}

export function loginUrl(next?: string): string {
  if (!next || next === "/panel") return LOGIN_PATH
  return `${LOGIN_PATH}?next=${encodeURIComponent(next)}`
}
