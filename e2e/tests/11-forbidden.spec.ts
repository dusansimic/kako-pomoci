import { Api } from "../support/api.ts"
import { expect, test } from "../support/fixtures.ts"

test("11. a coordinator gets the 403 page on admin routes", async ({
  coordinatorPage: page,
}) => {
  for (const route of ["korisnici", "sesije", "dnevnik"]) {
    await page.goto(`/panel/admin/${route}`)
    await expect(
      page.getByRole("heading", { name: "Nemate pristup" })
    ).toBeVisible()
  }
  // The panel itself still works for the coordinator, and shows no admin menu.
  await page.goto("/panel")
  await expect(page).toHaveURL(/\/panel$/)
  await expect(page.getByRole("link", { name: "Korisnici" })).toHaveCount(0)

  // The server refuses the admin calls too, not only the UI.
  const res = await page.request.post(
    "/api/kakopomoci.v1.AdminService/ListUsers",
    { data: {} }
  )
  expect(res.status()).toBe(403)
  expect(await new Api(page.request).me()).toBe(200)
})
