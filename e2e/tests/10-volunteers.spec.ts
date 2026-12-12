import { expect, test } from "../support/fixtures.ts"

test("10. a volunteer need is visible on the public volunteers tab", async ({
  coordinatorPage: page,
  adminSetup,
  newContext,
  name,
  slug,
}) => {
  const emergency = await adminSetup.emergency(
    name("Volonteri"),
    slug("volonteri")
  )
  const title = name("Pakovanje")

  await page.goto(`/panel/v/${emergency.id}/volonteri`)
  await page.getByTestId("volunteer-create").click()
  await page.getByTestId("volunteer-title").fill(title)
  await page.getByTestId("volunteer-description").fill("Sortiranje donacija.")
  await page.getByTestId("volunteer-peopleNeeded").fill("5")
  await page.getByTestId("volunteer-contact").fill("021 000 000")
  await page.getByTestId("volunteer-submit").click()

  const row = page.getByTestId("row-volunteer").filter({ hasText: title })
  await expect(row).toBeVisible()

  const visitor = await (await newContext()).newPage()
  await visitor.goto(`/v/${emergency.slug}/pomoc`)
  await visitor.getByTestId("tab-volunteers").click()
  await expect(visitor).toHaveURL(/tab=volonteri/)
  const need = visitor
    .getByTestId("volunteer-needs")
    .getByTestId("volunteer-need-item")
    .filter({ hasText: title })
  await expect(need).toBeVisible()
  await expect(need).toContainText("021 000 000")
})
