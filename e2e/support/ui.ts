import { expect, type Locator, type Page } from "@playwright/test"

/** selectOption picks a value in the app's SimpleSelect (a shadcn Select). */
export async function selectOption(page: Page, testId: string, value: string) {
  await page.getByTestId(testId).click()
  await page.getByTestId(`${testId}-${value}`).click()
}

/**
 * pickItem types in an item combobox and picks the catalog item with this
 * name. The option text starts with the name; the "add new item" option does
 * not, so a result list that is still loading cannot lead to a new item.
 */
export async function pickItem(page: Page, testId: string, name: string) {
  const input = page.getByTestId(testId)
  await input.click()
  await input.fill(name)
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  await page.getByRole("option", { name: new RegExp(`^${escaped}`) }).click()
  await expect(input).toHaveValue(name)
}

/** confirm accepts the confirmation dialog of the panel. */
export async function confirm(page: Page) {
  await page.getByTestId("confirm-accept").click()
}

/** loginViaUi signs in on the login page and waits for the panel. */
export async function loginViaUi(
  page: Page,
  login: string,
  password: string
): Promise<void> {
  await page.goto("/prijava")
  await page.getByLabel("Korisničko ime ili e-pošta").fill(login)
  await page.getByLabel("Lozinka").fill(password)
  await page.getByRole("button", { name: "Prijavi se" }).click()
  await expect(page).toHaveURL(/\/panel/)
}

/** The enum values of the proto (numbers are used by the selects). */
export const EMERGENCY_STATUS = { draft: "1", active: "2" } as const
export const SITE_STATUS = { open: "1", full: "2", closed: "3" } as const

/** showMap switches a phone from the list view to the map. A wide screen shows both. */
export async function showMap(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByTestId("view-map").click()
}

/** openSidebar opens the panel menu on a phone. On a wide screen it is always open. */
export async function openSidebar(page: Page, isMobile: boolean) {
  if (isMobile)
    await page.getByRole("button", { name: "Prikaži ili sakrij meni" }).click()
}

/** dataId returns the data-id attribute (the entity id) of a table row. */
export async function dataId(row: Locator): Promise<string> {
  await expect(row).toHaveAttribute("data-id", /.+/)
  return (await row.getAttribute("data-id")) ?? ""
}
