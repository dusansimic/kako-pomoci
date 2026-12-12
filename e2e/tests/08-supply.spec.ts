import { expect, test } from "../support/fixtures.ts"
import { pickItem, selectOption } from "../support/ui.ts"

const URGENT = "1" // PRIORITY_URGENT
const ITEM = "Voda flaširana"

test("8. urgent supply request is public, donations move the progress, stock shows the sum", async ({
  coordinatorPage: page,
  adminSetup,
  newContext,
  name,
  slug,
}) => {
  const emergency = await adminSetup.emergency(name("Zalihe"), slug("zalihe"))
  const point = await adminSetup.location(
    name("Punkt zalihe"),
    "LOCATION_KIND_DONATION_POINT"
  )
  await adminSetup.attach(emergency.id, point.id)

  // Add an urgent request for 100 l of water.
  await page.goto(`/panel/v/${emergency.id}/potrebe`)
  await page.getByTestId("request-create").click()
  await pickItem(page, "request-item", ITEM)
  await page.getByTestId("request-quantity").fill("100")
  await selectOption(page, "request-priority", URGENT)
  await page.getByTestId("request-submit").click()

  const row = page.getByTestId("row-request").filter({ hasText: ITEM })
  await expect(row).toBeVisible()
  await expect(row.getByTestId("request-progress")).toContainText("0%")

  // Everybody sees it, with the urgent priority.
  const visitor = await (await newContext()).newPage()
  await visitor.goto(`/v/${emergency.slug}/pomoc`)
  const siteCard = visitor
    .getByTestId("site-list-item")
    .filter({ hasText: point.name })
  await expect(siteCard.getByTestId("priority-badge")).toHaveText("Hitno")
  await siteCard.getByRole("link", { name: /Detalji/ }).click()
  const need = visitor.getByTestId("need-item").filter({ hasText: ITEM })
  await expect(need).toHaveAttribute("data-priority", "urgent")
  await expect(need.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "0"
  )

  // Two donations of 40 l and 10 l are recorded with the intake form.
  await page.goto(`/panel/v/${emergency.id}/prijem`)
  for (const quantity of ["40", "10"]) {
    await pickItem(page, "intake-item", ITEM)
    await page.getByTestId("intake-quantity").fill(quantity)
    await expect(page.getByTestId("intake-unit")).toHaveText("l")
    await page.getByTestId("intake-submit").click()
    // The form resets after a save.
    await expect(page.getByTestId("intake-item")).toHaveValue("")
  }
  await expect(
    page.getByTestId("recent-donations").getByTestId("row-movement")
  ).toHaveCount(2)

  // Progress moved to 50 %, in the panel and in public.
  await page.goto(`/panel/v/${emergency.id}/potrebe`)
  await expect(
    page
      .getByTestId("row-request")
      .filter({ hasText: ITEM })
      .getByTestId("request-progress")
  ).toContainText("50%")
  await visitor.reload()
  await expect(need.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "50"
  )

  // The stock page shows the sum.
  await page.goto(`/panel/v/${emergency.id}/zalihe`)
  const stock = page.getByTestId("row-stock").filter({ hasText: point.name })
  await expect(stock).toHaveCount(1)
  await expect(stock.getByTestId("stock-quantity")).toHaveText(
    /^50(\.00?)?\s*l$/
  )
})
