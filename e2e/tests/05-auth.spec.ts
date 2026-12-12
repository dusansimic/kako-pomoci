import { PASSWORD } from "../support/api.ts"
import { USERS, expect, test } from "../support/fixtures.ts"
import { openSidebar } from "../support/ui.ts"

// These tests sign in through the form with an empty context. The shared
// sessions of the other tests are not touched, because logout revokes a session.
test("5. wrong password shows an error, right password opens the panel, logout returns to login", async ({
  page,
  isMobile,
}) => {
  await page.goto("/panel")
  // The panel needs a session: the app sends the visitor to the login page.
  await expect(page).toHaveURL(/\/prijava/)

  const login = page.getByLabel("Korisničko ime ili e-pošta")
  const password = page.getByLabel("Lozinka")
  const submit = page.getByRole("button", { name: "Prijavi se" })

  await login.fill(USERS.coordinator)
  await password.fill("wrong-password-123")
  await submit.click()
  await expect(page.getByRole("alert")).toBeVisible()
  await expect(page).toHaveURL(/\/prijava/)

  await password.fill(PASSWORD)
  await submit.click()
  await expect(page).toHaveURL(/\/panel/)
  await openSidebar(page, isMobile)
  await expect(page.getByTestId("user-menu")).toBeVisible()

  await page.getByTestId("user-menu").click()
  await page.getByRole("menuitem", { name: "Odjava" }).click()
  await expect(page).toHaveURL(/\/prijava/)

  // The session is gone: the panel redirects again.
  await page.goto("/panel")
  await expect(page).toHaveURL(/\/prijava/)
})
