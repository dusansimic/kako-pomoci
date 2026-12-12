import { expect, test } from "../support/fixtures.ts"
import { showMap } from "../support/ui.ts"

// The demo emergency is created by "seed --demo". Public tests only read it.
const DEMO_SLUG = "poplave-demo"
const DEMO_TITLE = "Poplave — demo"

test.describe("public portal", () => {
  test("1. pick an emergency, see donation points in the list and on the map", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/")
    // With one active emergency the home page jumps to it. With more it lists
    // cards (other tests create emergencies). Both end at the demo emergency.
    const card = page.locator(
      `[data-testid="emergency-card"][data-slug="${DEMO_SLUG}"]`
    )
    const cta = page.getByTestId("cta-help")
    await expect(card.or(cta)).toBeVisible()
    // eslint-disable-next-line playwright/no-conditional-in-test
    if (await card.isVisible()) await card.getByRole("link").click()

    await expect(page).toHaveURL(new RegExp(`/v/${DEMO_SLUG}$`))
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(DEMO_TITLE)

    await cta.click()
    await expect(page).toHaveURL(new RegExp(`/v/${DEMO_SLUG}/pomoc$`))

    // Two donation points are attached to the demo emergency.
    const items = page.getByTestId("site-list-item")
    await expect(items).toHaveCount(2)
    await expect(items.first()).toContainText("Punkt za donacije")

    await showMap(page, isMobile)
    await expect(page.getByTestId("site-marker")).toHaveCount(2)
  })

  test("3. need help: shelter filter and the status badge of a full shelter", async ({
    page,
    isMobile,
  }) => {
    await page.goto(`/v/${DEMO_SLUG}/potrebna-pomoc`)
    await expect(page.getByTestId("site-list-item").first()).toBeVisible()

    await page.getByTestId("kind-filter-shelter").click()
    await expect(page.getByTestId("kind-filter-shelter")).toHaveAttribute(
      "aria-pressed",
      "true"
    )

    const items = page.getByTestId("site-list-item")
    await expect(items).toHaveCount(2)
    await expect(items.filter({ hasText: "Bolnica" })).toHaveCount(0)

    const full = items.filter({ hasText: "Osnovna škola Jovan Popović" })
    await expect(full.getByTestId("site-status")).toHaveAttribute(
      "data-status",
      "full"
    )
    await expect(full.getByTestId("site-status")).toHaveText("Popunjeno")
    await expect(full.getByTestId("site-capacity")).toHaveText(/80\s*\/\s*80/)

    const open = items.filter({ hasText: "Sportski centar Spens" })
    await expect(open.getByTestId("site-status")).toHaveAttribute(
      "data-status",
      "open"
    )

    await showMap(page, isMobile)
    await expect(page.getByTestId("site-marker")).toHaveCount(2)
  })

  test("4. script toggle switches to Cyrillic and survives a reload", async ({
    page,
  }) => {
    await page.goto(`/v/${DEMO_SLUG}`)
    const title = page.getByRole("heading", { level: 1 })
    await expect(title).toHaveText(DEMO_TITLE)

    await page.getByRole("button", { name: "Ћирилица" }).click()
    // The user content (from the database) and the UI both change.
    await expect(title).toHaveText("Поплаве — демо")
    await expect(page.getByTestId("cta-help")).toContainText("Желим")
    await expect(
      page.getByRole("button", { name: "Ћирилица" })
    ).toHaveAttribute("aria-pressed", "true")

    await page.reload()
    await expect(title).toHaveText("Поплаве — демо")
    await expect(
      page.getByRole("button", { name: "Ћирилица" })
    ).toHaveAttribute("aria-pressed", "true")

    // Back to Latin, so the setting does not leak (a new context is used per test anyway).
    await page.getByRole("button", { name: "Latinica" }).click()
    await expect(title).toHaveText(DEMO_TITLE)
  })
})
