import { PASSWORD } from "../support/api.ts"
import { expect, test } from "../support/fixtures.ts"
import { confirm, loginViaUi, openSidebar } from "../support/ui.ts"

test("12. admin creates a user, the user signs in, admin disables the user and the session ends", async ({
  adminPage: admin,
  newContext,
  isMobile,
}) => {
  const username = `kolega-${Date.now().toString(36)}${test.info().project.name}`

  // The admin creates a coordinator.
  await admin.goto("/panel/admin/korisnici")
  await admin.getByTestId("user-create").click()
  await admin.getByTestId("user-username").fill(username)
  await admin.getByTestId("user-email").fill(`${username}@example.org`)
  await admin.getByTestId("user-displayName").fill(`Kolega ${username}`)
  await admin.getByTestId("user-password").fill(PASSWORD)
  await admin.getByTestId("user-submit").click()

  await admin.getByTestId("user-search").fill(username)
  const row = admin.getByTestId("row-user").filter({ hasText: username })
  await expect(row).toBeVisible()
  await expect(row).toHaveAttribute("data-disabled", "false")

  // The new user signs in in a second browser context.
  const colleague = await (await newContext()).newPage()
  await loginViaUi(colleague, username, PASSWORD)
  await expect(colleague).toHaveURL(/\/panel/)
  await openSidebar(colleague, isMobile)
  await expect(colleague.getByTestId("user-menu")).toContainText(username)

  // The admin disables the user.
  await row.getByTestId("user-disable").click()
  await confirm(admin)
  await expect(row).toHaveAttribute("data-disabled", "true")

  // The next action of the colleague ends at the login page: a menu click
  // loads data that is not cached yet, and the server no longer accepts the
  // session. (The menu is still open on a phone.)
  await colleague.getByRole("link", { name: "Sve lokacije" }).click()
  await expect(colleague).toHaveURL(/\/prijava/)

  // A new sign in is refused too.
  await colleague.getByLabel("Korisničko ime ili e-pošta").fill(username)
  await colleague.getByLabel("Lozinka").fill(PASSWORD)
  await colleague.getByRole("button", { name: "Prijavi se" }).click()
  await expect(colleague.getByRole("alert")).toBeVisible()
  await expect(colleague).toHaveURL(/\/prijava/)
})
