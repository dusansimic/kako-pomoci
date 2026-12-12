import { SITE_STATUS, dataId, selectOption } from "../support/ui.ts"
import { expect, test } from "../support/fixtures.ts"

const SHELTER = "2" // LOCATION_KIND_SHELTER

test("7. create a location with the map picker, attach it, set its status to full", async ({
  coordinatorPage: page,
  adminSetup,
  newContext,
  name,
  slug,
}) => {
  const emergency = await adminSetup.emergency(
    name("Lokacija"),
    slug("lokacija")
  )
  const locationName = name("Sklonište")

  await page.goto("/panel/lokacije")
  await page.getByTestId("location-create").click()
  await page.getByTestId("location-name").fill(locationName)
  await page.getByTestId("location-address").fill("Bulevar oslobođenja 1")
  await page.getByTestId("location-city").fill("Novi Sad")
  await selectOption(page, "location-kind", SHELTER)

  // A click on the map moves the marker and fills the coordinate inputs.
  const lat = page.getByTestId("location-lat")
  const lng = page.getByTestId("location-lng")
  const lat0 = await lat.inputValue()
  const lng0 = await lng.inputValue()
  await page.getByTestId("map-picker").click({ position: { x: 40, y: 40 } })
  await expect(lat).not.toHaveValue(lat0)
  await expect(lng).not.toHaveValue(lng0)
  const picked = { lat: await lat.inputValue(), lng: await lng.inputValue() }
  await expect(
    page.getByTestId("map-picker").getByTestId("location-pin")
  ).toBeVisible()

  await page.getByTestId("location-submit").click()

  await page.getByTestId("location-search").fill(locationName)
  const row = page.getByTestId("row-location").filter({ hasText: locationName })
  await expect(row).toBeVisible()
  const locationId = await dataId(row)

  // Attach it to the emergency.
  await page.goto(`/panel/v/${emergency.id}/lokacije`)
  await page.getByTestId("site-attach").click()
  const combobox = page.getByTestId("location-combobox")
  await combobox.fill(locationName)
  await page.getByRole("option", { name: locationName }).click()
  await page.getByTestId("site-attach-submit").click()

  const site = page.getByTestId("row-site").filter({ hasText: locationName })
  await expect(site).toBeVisible()
  await expect(site).toHaveAttribute("data-id", locationId)

  // Set the status to full.
  await selectOption(page, `site-status-${locationId}`, SITE_STATUS.full)
  await expect(page.getByTestId(`site-status-${locationId}`)).toContainText(
    "Popunjeno"
  )

  // The public page shows the full shelter with the picked coordinates.
  const visitor = await (await newContext()).newPage()
  await visitor.goto(`/v/${emergency.slug}/potrebna-pomoc`)
  const item = visitor
    .getByTestId("site-list-item")
    .filter({ hasText: locationName })
  await expect(item.getByTestId("site-status")).toHaveAttribute(
    "data-status",
    "full"
  )
  await item.getByRole("link", { name: /Detalji/ }).click()
  await expect(visitor.getByTestId("open-in-maps")).toHaveAttribute(
    "href",
    new RegExp(`destination=${picked.lat},${picked.lng}$`)
  )
})
