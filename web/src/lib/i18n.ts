import i18next, { type i18n as I18n, type Resource } from "i18next"
import { initReactI18next } from "react-i18next"

import { latToCyr, type Script } from "@/lib/translit"
import { usePrefs } from "@/stores/prefs"

import auth from "@/locales/sr-Latn/auth.json"
import admin from "@/locales/sr-Latn/admin.json"
import common from "@/locales/sr-Latn/common.json"
import panel from "@/locales/sr-Latn/panel.json"
import publicNs from "@/locales/sr-Latn/public.json"
import cyrOverrides from "@/locales/sr-Cyrl.overrides.json"

export const namespaces = [
  "common",
  "public",
  "panel",
  "admin",
  "auth",
] as const

type Json = { [key: string]: Json | string }

export const srLatn: Record<string, Json> = {
  common,
  public: publicNs,
  panel,
  admin,
  auth,
}

// Parts of a string that must not be transliterated: {{interpolation}}, $t(nesting)
// and <0>…</0> or <b> style tags.
const KEEP_RE = /(\{\{[^}]*\}\}|\$t\([^)]*\)|<\/?[0-9A-Za-z]+(?:\s[^>]*)?\/?>)/g

/** latToCyrKeepingPlaceholders transliterates text but keeps i18next placeholders and tags. */
export function latToCyrKeepingPlaceholders(text: string): string {
  return text
    .split(KEEP_RE)
    .map((part, i) => (i % 2 === 1 ? part : latToCyr(part)))
    .join("")
}

/** mapStrings deep-maps every string of a resource tree. */
export function mapStrings(value: Json, fn: (s: string) => string): Json {
  const out: Json = {}
  for (const [key, v] of Object.entries(value)) {
    out[key] = typeof v === "string" ? fn(v) : mapStrings(v, fn)
  }
  return out
}

/** deepMerge merges override over base. Returns a new tree. */
export function deepMerge(base: Json, override: Json): Json {
  const out: Json = { ...base }
  for (const [key, v] of Object.entries(override)) {
    const current = out[key]
    out[key] =
      typeof v === "object" && typeof current === "object"
        ? deepMerge(current, v)
        : v
  }
  return out
}

/** buildCyrillicResources generates the sr-Cyrl resources from the sr-Latn ones. */
export function buildCyrillicResources(
  latin: Record<string, Json>,
  overrides: Record<string, Json> = {}
): Record<string, Json> {
  const out: Record<string, Json> = {}
  for (const [ns, tree] of Object.entries(latin)) {
    const generated = mapStrings(tree, latToCyrKeepingPlaceholders)
    out[ns] = overrides[ns] ? deepMerge(generated, overrides[ns]) : generated
  }
  return out
}

export function createI18n(initial: Script = "sr-Latn"): I18n {
  const instance = i18next.createInstance()
  const resources: Resource = {
    "sr-Latn": srLatn,
    "sr-Cyrl": buildCyrillicResources(
      srLatn,
      cyrOverrides as Record<string, Json>
    ),
  }
  void instance.use(initReactI18next).init({
    resources,
    lng: initial,
    fallbackLng: "sr-Latn",
    supportedLngs: ["sr-Latn", "sr-Cyrl"],
    ns: [...namespaces],
    defaultNS: "common",
    interpolation: { escapeValue: false },
    initAsync: false,
  })
  return instance
}

export const i18n = createI18n(usePrefs.getState().script)

// Keep the i18next language in sync with the script preference.
usePrefs.subscribe((state) => {
  if (i18n.language !== state.script) void i18n.changeLanguage(state.script)
})
