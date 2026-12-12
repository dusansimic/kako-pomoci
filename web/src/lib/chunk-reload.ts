const STORAGE_KEY = "chunk-reload-at"
const WINDOW_MS = 10_000

const PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /unable to preload css/i,
]

/** isChunkLoadError tells if an error comes from a lazy chunk that failed to download. */
export function isChunkLoadError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false
  const message = (err as { message?: unknown }).message
  return typeof message === "string" && PATTERNS.some((p) => p.test(message))
}

/** reloadedRecently tells if the guard blocks a new reload (no side effects). */
export function reloadedRecently(): boolean {
  try {
    const last = Number(sessionStorage.getItem(STORAGE_KEY))
    const age = Date.now() - last
    return last > 0 && age >= 0 && age < WINDOW_MS
  } catch {
    return true
  }
}

/**
 * reloadOnceForChunkError reloads the page, at most once per short window, so a broken
 * chunk can not cause a reload loop. Returns true if it started a reload.
 */
export function reloadOnceForChunkError(): boolean {
  if (reloadedRecently()) return false
  try {
    sessionStorage.setItem(STORAGE_KEY, String(Date.now()))
  } catch {
    return false
  }
  window.location.reload()
  return true
}
