import { expect, test } from "../support/fixtures.ts"
import { pickItem, selectOption } from "../support/ui.ts"

const ITEM = "Voda flaširana"

test("9. transfer between two sites changes both stocks", async ({
  coordinatorPage: page,
  adminSetup,
  name,
  slug,
}) => {
  const emergency = await adminSetup.emergency(name("Prenos"), slug("prenos"))
  const from = await adminSetup.location(
    name("Izvor"),
    "LOCATION_KIND_DONATION_POINT"
  )
  const to = await adminSetup.location(
    name("Odredište"),
    "LOCATION_KIND_DISTRIBUTION_POINT",
    { lat: 45.26, lng: 19.83 }
  )
  await adminSetup.attach(emergency.id, from.id)
  await adminSetup.attach(emergency.id, to.id)
  const item = await adminSetup.item(ITEM)
  await adminSetup.donate(emergency.id, from.id, item.id, "100")

  await page.goto(`/panel/v/${emergency.id}/zalihe`)
  const rowFrom = page.getByTestId("row-stock").filter({ hasText: from.name })
  await expect(rowFrom.getByTestId("stock-quantity")).toContainText("100")

  await page.getByTestId("stock-transfer").click()
  await selectOption(page, "transfer-fromLocationId", from.id)
  await selectOption(page, "transfer-toLocationId", to.id)
  await pickItem(page, "transfer-item", ITEM)
  await page.getByTestId("transfer-quantity").fill("30")
  await page.getByTestId("transfer-submit").click()

  // The source lost 30, the target gained 30.
  await expect(rowFrom.getByTestId("stock-quantity")).toContainText("70")
  const rowTo = page.getByTestId("row-stock").filter({ hasText: to.name })
  await expect(rowTo.getByTestId("stock-quantity")).toContainText("30")
  await expect(page.getByTestId("row-stock")).toHaveCount(2)
})
