/** slugify makes a URL name from a title: lowercase ASCII, words joined by "-". */
export function slugify(text: string): string {
  const map: Record<string, string> = {
    đ: "dj",
    š: "s",
    č: "c",
    ć: "c",
    ž: "z",
  }
  return text
    .toLowerCase()
    .replace(/[đščćž]/g, (c) => map[c] ?? c)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100)
}

const QUANTITY_RE = /^[0-9]{1,10}(\.[0-9]{1,2})?$/

/** normalizeQuantity trims the text and turns a decimal comma into a dot. */
export function normalizeQuantity(text: string): string {
  return text.trim().replace(",", ".")
}

/** isPositiveQuantity checks the format of the server (up to 2 decimals) and that the value is above zero. */
export function isPositiveQuantity(text: string): boolean {
  const value = normalizeQuantity(text)
  return QUANTITY_RE.test(value) && Number(value) > 0
}

/** isSignedQuantity allows a leading minus (adjustments). Zero is not allowed. */
export function isSignedQuantity(text: string): boolean {
  const value = normalizeQuantity(text)
  return /^-?[0-9]{1,10}(\.[0-9]{1,2})?$/.test(value) && Number(value) !== 0
}

/** parseCoordinate parses a decimal number with a dot or a comma. Returns NaN for bad input. */
export function parseCoordinate(text: string): number {
  const value = text.trim().replace(",", ".")
  if (value === "") return Number.NaN
  return Number(value)
}

/** roundCoordinate keeps 6 decimals (about 10 cm). */
export function roundCoordinate(value: number): number {
  return Math.round(value * 1e6) / 1e6
}

/** Default map center when nothing else is known (Serbia). */
export const DEFAULT_CENTER = { lat: 44.0165, lng: 21.0059 }
export const DEFAULT_ZOOM = 7

/** toDateTimeLocal formats a Date for an <input type="datetime-local"> value. */
export function toDateTimeLocal(date: Date | null): string {
  if (!date) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** fromDateTimeLocal parses the value of a datetime-local input. Returns null for empty or bad text. */
export function fromDateTimeLocal(value: string): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** generatePassword makes a random temporary password (no look-alike characters). */
export function generatePassword(length = 14): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  const bytes = new Uint32Array(length)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")
}
