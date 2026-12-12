import { expect, test } from "../support/fixtures.ts"

test("2. search 'voda': urgent first, site detail has a maps link with its coordinates", async ({
  adminSetup,
  page,
  name,
  slug,
}) => {
  // Own emergency, so the order of the results does not depend on other tests.
  const emergency = await adminSetup.emergency(
    name("Pretraga"),
    slug("pretraga")
  )
  const calm = await adminSetup.location(
    name("Punkt mirni"),
    "LOCATION_KIND_DONATION_POINT",
    { lat: 45.2401, lng: 19.8111 }
  )
  const busy = await adminSetup.location(
    name("Punkt hitni"),
    "LOCATION_KIND_DONATION_POINT",
    { lat: 45.2552, lng: 19.8451 }
  )
  await adminSetup.attach(emergency.id, calm.id)
  await adminSetup.attach(emergency.id, busy.id)
  const bottled = await adminSetup.item("Voda flaširana")
  const canisters = await adminSetup.item("Voda u kanisterima")
  // The low need is created first, so "urgent first" is not the insert order.
  await adminSetup.request(emergency.id, calm.id, bottled.id, "PRIORITY_LOW")
  await adminSetup.request(
    emergency.id,
    busy.id,
    canisters.id,
    "PRIORITY_URGENT",
    "500"
  )

  await page.goto(`/v/${emergency.slug}/pomoc`)
  await page.getByTestId("search-input").fill("voda")

  const results = page.getByTestId("search-results").getByTestId("need-item")
  await expect(results).toHaveCount(2)
  await expect(results.first()).toHaveAttribute("data-priority", "urgent")
  await expect(results.first()).toContainText("Voda u kanisterima")
  await expect(results.nth(1)).toHaveAttribute("data-priority", "low")

  // The first result links to the site that needs the water.
  await results.first().getByRole("link").click()
  await expect(page).toHaveURL(new RegExp(`/lokacija/${busy.id}$`))
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(busy.name)

  const maps = page.getByTestId("open-in-maps")
  await expect(maps).toHaveAttribute("href", /destination=45\.2552,19\.8451$/)
  await expect(maps).toHaveAttribute("target", "_blank")
})
