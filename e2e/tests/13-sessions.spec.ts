import { Api } from "../support/api.ts"
import { expect, test } from "../support/fixtures.ts"
import { confirm, dataId, selectOption } from "../support/ui.ts"

test("13. admin revokes one session, the audit log shows the actions", async ({
  adminPage: admin,
  adminSetup,
  newContext,
}) => {
  // A user with one session of its own. The shared e2e sessions stay untouched.
  const username = `sesija-${Date.now().toString(36)}${test.info().project.name}`
  const user = await adminSetup.user(username)
  const colleague = new Api((await newContext()).request)
  await colleague.login(username)
  expect(await colleague.me()).toBe(200)

  await admin.goto("/panel/admin/sesije")
  await selectOption(admin, "session-filter-user", user.id)
  const rows = admin.getByTestId("row-session")
  await expect(rows).toHaveCount(1)
  const sessionId = await dataId(rows.first())
  await expect(rows.first()).toContainText(username)

  await rows.first().getByTestId("session-revoke").click()
  await confirm(admin)

  // The session is gone for the user at once ...
  await expect(rows).toHaveCount(0)
  expect(await colleague.me()).toBe(401)
  // ... and still listed when revoked sessions are shown.
  await admin.getByRole("switch", { name: "Prikaži opozvane" }).check()
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toHaveAttribute("data-revoked", "true")

  // The audit log has the user creation and the revoked session.
  await admin.goto("/panel/admin/dnevnik")
  const audit = admin.getByTestId("row-audit")

  await admin.getByTestId("audit-filter-entity").fill("session")
  const revoked = audit.filter({ hasText: sessionId })
  await expect(revoked).toHaveCount(1)
  await expect(revoked).toContainText("session.revoke")
  await expect(revoked).toContainText("e2e-admin")

  await admin.getByTestId("audit-filter-entity").fill("user")
  const created = audit.filter({ hasText: user.id })
  await expect(created).toContainText("user.create")
  await expect(created.first()).toContainText("e2e-admin")
})
