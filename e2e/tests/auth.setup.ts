import { mkdir } from "node:fs/promises"
import path from "node:path"

import { test as setup } from "@playwright/test"

import { PASSWORD } from "../support/api.ts"
import { USERS, storageStatePath, type Role } from "../support/fixtures.ts"
import { blockMapTiles } from "../support/map.ts"
import { loginViaUi } from "../support/ui.ts"

// Sign in once per role through the UI and save the session for the tests.
for (const role of Object.keys(USERS) as Role[]) {
  setup(`sign in as ${role}`, async ({ page }) => {
    await blockMapTiles(page)
    await mkdir(path.dirname(storageStatePath(role)), { recursive: true })
    await loginViaUi(page, USERS[role], PASSWORD)
    await page.context().storageState({ path: storageStatePath(role) })
  })
}
