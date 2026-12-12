import {
  EMERGENCY_STATUS,
  confirm,
  dataId,
  selectOption,
} from "../support/ui.ts"
import { expect, test } from "../support/fixtures.ts"

test("6. a draft emergency is not public, an active one is visible on the portal", async ({
  coordinatorPage: page,
  newContext,
  name,
  slug,
}) => {
  const title = name("Nevreme")
  const emergencySlug = slug("nevreme")

  await page.goto("/panel/vanredne-situacije")
  await page.getByTestId("emergency-create").click()
  await page.getByTestId("emergency-title").fill(title)
  await page.getByTestId("emergency-slug").fill(emergencySlug)
  // The first status in the form is "draft".
  await page.getByTestId("emergency-submit").click()

  const row = page.getByTestId("row-emergency").filter({ hasText: title })
  await expect(row).toBeVisible()
  await expect(row).toContainText("Nacrt")
  const id = await dataId(row)

  // A visitor without a session does not see the draft.
  const visitor = await (await newContext()).newPage()
  await visitor.goto(`/v/${emergencySlug}`)
  await expect(visitor.getByTestId("empty-state")).toContainText(
    "Vanredna situacija nije pronađena"
  )

  // The coordinator sets the status to active and confirms.
  await selectOption(page, `emergency-status-${id}`, EMERGENCY_STATUS.active)
  await confirm(page)
  await expect(row).toContainText("Aktivna")

  await visitor.reload()
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(title)

  // The portal lists it among the active emergencies.
  await visitor.goto("/")
  await expect(
    visitor.locator(
      `[data-testid="emergency-card"][data-slug="${emergencySlug}"]`
    )
  ).toContainText(title)
})
