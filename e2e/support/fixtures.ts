import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  test as base,
  expect,
  type BrowserContext,
  type Page,
} from "@playwright/test"

import { Api, Setup } from "./api.ts"
import { blockMapTiles } from "./map.ts"

export { expect }

const here = path.dirname(fileURLToPath(import.meta.url))

export type Role = "admin" | "coordinator"

export const USERS: Record<Role, string> = {
  admin: "e2e-admin",
  coordinator: "e2e-coordinator",
}

/** storageStatePath is the file the setup project writes for a role. */
export function storageStatePath(role: Role): string {
  return path.join(here, "..", ".auth", `${role}.json`)
}

type NewContext = (options?: { role?: Role }) => Promise<BrowserContext>

type Fixtures = {
  /** newContext opens a context like the default one, optionally signed in as a role. */
  newContext: NewContext
  /** adminPage is a page of a context that is signed in as the e2e admin. */
  adminPage: Page
  /** coordinatorPage is a page of a context signed in as the e2e coordinator. */
  coordinatorPage: Page
  /** adminSetup prepares data through the API with the admin session. */
  adminSetup: Setup
  /** name makes a unique name for entities this test creates. */
  name: (prefix: string) => string
  /** slug makes a unique, URL-safe name. */
  slug: (prefix: string) => string
}

export const test = base.extend<Fixtures>({
  // Map tiles are blocked in every test, also in pages of the default context.
  context: async ({ context }, use) => {
    await blockMapTiles(context)
    await use(context)
  },

  newContext: async (
    {
      browser,
      baseURL,
      viewport,
      isMobile,
      hasTouch,
      deviceScaleFactor,
      userAgent,
      locale,
    },
    use
  ) => {
    const opened: BrowserContext[] = []
    await use(async ({ role } = {}) => {
      const context = await browser.newContext({
        baseURL,
        viewport,
        isMobile,
        hasTouch,
        deviceScaleFactor,
        userAgent,
        locale,
        storageState: role ? storageStatePath(role) : undefined,
      })
      await blockMapTiles(context)
      opened.push(context)
      return context
    })
    for (const context of opened) await context.close()
  },

  adminPage: async ({ newContext }, use) => {
    const context = await newContext({ role: "admin" })
    await use(await context.newPage())
  },

  coordinatorPage: async ({ newContext }, use) => {
    const context = await newContext({ role: "coordinator" })
    await use(await context.newPage())
  },

  adminSetup: async ({ adminPage }, use) => {
    await use(new Setup(new Api(adminPage.request)))
  },

  // eslint-disable-next-line no-empty-pattern
  name: async ({}, use, testInfo) => {
    const run = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
    await use((prefix) => `${prefix} ${testInfo.project.name} ${run}`)
  },

  // eslint-disable-next-line no-empty-pattern
  slug: async ({}, use, testInfo) => {
    const run = Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
    await use((prefix) => `${prefix}-${testInfo.project.name}-${run}`)
  },
})
