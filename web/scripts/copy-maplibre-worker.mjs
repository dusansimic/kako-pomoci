// Copies the MapLibre worker files to public/ so the app serves them itself (no unpkg).
import { copyFileSync, existsSync, mkdirSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const dist = resolve(root, "node_modules/maplibre-gl/dist")
const out = resolve(root, "public")
const files = ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]

if (!existsSync(dist)) {
  console.warn("maplibre-gl not installed, skip worker copy")
  process.exit(0)
}
mkdirSync(out, { recursive: true })
for (const f of files) copyFileSync(resolve(dist, f), resolve(out, f))
