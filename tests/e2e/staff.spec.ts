// Staff invitations and names (buspilot-org/server#32): owners invite by
// email (invite-staff Edge Function), names show instead of "Staff 1a2b3c4d",
// each person sets their own name (server#202: asked on opening Office, later
// in the account menu), editors see names but no emails. Needs the server migration 20261201100000_staff.sql and the
// invite-staff function on the local stack (`npx supabase start` in the server
// clone serves it). Test accounts are e2e-…@demo.buspilot.test and removed
// afterwards.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import {
  deleteUser,
  E2E_EDITOR_EMAIL,
  E2E_EMAIL,
  E2E_LIVE_DRIVER_EMAIL,
  ensureStaff,
  clearGivenName,
  markOperatorSeen,
  select,
  sessionFor,
  setStaffName,
  tokenOf,
  userIdOf,
} from './local-supabase'
import { DRIVER_STATE, E2E_LIVE_DRIVER_NAME, E2E_OWNER_NAME, EDITOR_STATE, OWNER_STATE } from './global-setup'

test.describe.configure({ mode: 'serial' })
test.use({ storageState: OWNER_STATE })

const stamp = Date.now()

async function openDrivers(page: Page) {
  await page.goto('/drivers')
  await expect(page.getByRole('heading', { name: '運転手・添乗員', exact: true })).toBeVisible()
}

test('owners invite a new person, who shows as "not active here yet" until they use the operator', async ({ page }) => {
  const email = `e2e-invite-${stamp}@demo.buspilot.test`
  try {
    await openDrivers(page)
    await page.getByTestId('invite-staff').click()
    const dialog = page.getByRole('dialog')
    await dialog.getByTestId('invite-email').locator('input').fill(email)
    await dialog.getByTestId('invite-role').click()
    await page.getByRole('option', { name: /編集者/ }).click()
    await dialog.getByTestId('invite-name').locator('input').fill('e2e 招待 花子')
    await dialog.getByTestId('send-invite').click()
    await expect(dialog).toBeHidden()
    await expect(page.getByText(`${email} を追加しました`)).toBeVisible()

    const userId = await userIdOf(email)
    expect(userId).not.toBeNull()
    expect(await select('staff_role', `user_id=eq.${userId}&select=role`)).toEqual([{ role: 'editor' }])

    // The name typed is only a suggestion for the person (server#202): the
    // row shows the short ID as its label, not the suggestion.
    expect(await select('staff_role', `user_id=eq.${userId}&select=display_name`)).toEqual([{ display_name: 'e2e 招待 花子' }])
    const row = page.locator(`[data-testid="office-staff-row"][data-user-id="${userId}"]`)
    await expect(row).not.toContainText('e2e 招待 花子')
    await expect(row).toContainText(userId!.slice(0, 8))
    await expect(row.getByTestId('staff-email')).toHaveText(email)
    await expect(row.getByTestId('staff-not-signed-in')).toBeVisible()

    // Inviting the same address again changes nothing.
    await page.getByTestId('invite-staff').click()
    await dialog.getByTestId('invite-email').locator('input').fill(email.toUpperCase())
    await dialog.getByTestId('send-invite').click()
    await expect(page.getByText('すでにこの事業者のスタッフです')).toBeVisible()
    expect(await select('staff_role', `user_id=eq.${userId}&select=role`)).toEqual([{ role: 'editor' }])

    // After they sign in and open the operator, the hint goes away.
    const session = await sessionFor(email) as { access_token: string }
    await markOperatorSeen(session.access_token)
    await page.reload()
    await expect(row).toBeVisible()
    await expect(row.getByTestId('staff-not-signed-in')).toBeHidden()
  }
  finally {
    const userId = await userIdOf(email)
    if (userId) await deleteUser(userId)
  }
})

test('the invite form checks the address before sending', async ({ page }) => {
  await openDrivers(page)
  await page.getByTestId('invite-staff').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByTestId('invite-email').locator('input').fill('not-an-address')
  await expect(dialog.getByTestId('send-invite')).toBeDisabled()
  await expect(dialog).toContainText('メールアドレスを確認してください')
})

test('each person sets their own name; others see it and a short ID, never rename it (server#202)', async ({ page }) => {
  const driverId = await ensureStaff(E2E_LIVE_DRIVER_EMAIL, 'driver')
  await setStaffName(driverId, null)
  await clearGivenName(driverId)
  // The driver has used the demo operator (as when they open it in Office).
  await markOperatorSeen(await tokenOf(DRIVER_STATE))
  try {
    await openDrivers(page)
    const row = page.locator(`[data-testid="staff-row"][data-user-id="${driverId}"]`)
    // No name yet: the short ID as the label (not twice), and no rename
    // button for the owner.
    await expect(row).toContainText(`スタッフ ${driverId.slice(0, 8)}`)
    await expect(row.getByTestId('staff-id')).toHaveCount(0)
    await expect(row.getByTestId('rename-staff')).toHaveCount(0)

    // Once the person sets their own name, it shows; the ID stays the same.
    await setStaffName(driverId, 'e2e 自分で決めた名前')
    await page.reload()
    await expect(row).toContainText('e2e 自分で決めた名前')
    await expect(row.getByTestId('staff-id')).toHaveText(`ID ${driverId.slice(0, 8)}`)
    await expect(row.getByTestId('rename-staff')).toHaveCount(0)

    // The vehicles page shows the name too (drivers of a vehicle).
    await page.goto('/vehicles')
    await page.getByTestId('vehicles-table').locator('tbody tr').filter({ hasText: 'Bus 1' }).getByTestId('assign-drivers').click()
    await expect(page.getByRole('dialog').getByTestId('driver-option').filter({ hasText: 'e2e 自分で決めた名前' })).toBeVisible()
  }
  finally {
    await setStaffName(driverId, E2E_LIVE_DRIVER_NAME)
    await clearGivenName(driverId)
  }
})

test('without a name, Office asks for one on opening; later in the account menu (server#202)', async ({ page }) => {
  const ownerId = await ensureStaff(E2E_EMAIL, 'owner')
  await setStaffName(ownerId, null)
  try {
    await openDrivers(page)
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('あなたの名前を入力してください')
    await dialog.getByTestId('staff-name-input').locator('input').fill('  e2e   新しい名前 ')
    await dialog.getByTestId('save-staff-name').click()
    await expect(dialog).toBeHidden()
    expect(await select('staff_profile', `user_id=eq.${ownerId}&select=display_name`))
      .toEqual([{ display_name: 'e2e 新しい名前' }])

    // Changing it later: the account menu.
    await page.getByTestId('account-menu').click()
    await expect(page.getByTestId('my-name')).toContainText('e2e 新しい名前')
    await page.getByTestId('my-name').click()
    await expect(dialog).toContainText('あなたの名前')
    await dialog.getByTestId('staff-name-input').locator('input').fill(E2E_OWNER_NAME)
    await dialog.getByTestId('save-staff-name').click()
    await expect(dialog).toBeHidden()
    await page.getByTestId('account-menu').click()
    await expect(page.getByTestId('my-name')).toContainText(E2E_OWNER_NAME)
  }
  finally {
    await setStaffName(ownerId, E2E_OWNER_NAME)
  }
})

test('owners remove an editor, but not themselves', async ({ page }) => {
  const ownerId = await ensureStaff(E2E_EMAIL, 'owner')
  const email = `e2e-editor-leaver-${stamp}@demo.buspilot.test`
  const leaverId = await ensureStaff(email, 'editor')
  try {
    await openDrivers(page)
    await expect(page.locator(`[data-testid="office-staff-row"][data-user-id="${ownerId}"]`).getByTestId('remove-staff')).toHaveCount(0)
    const row = page.locator(`[data-testid="office-staff-row"][data-user-id="${leaverId}"]`)
    await expect(row.getByTestId('staff-role')).toHaveText('編集者')
    await row.getByTestId('remove-staff').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Buspilot Crew にログインできなくなります')
    await dialog.getByRole('button', { name: '削除' }).click()
    await expect(row).toBeHidden()
    expect(await select('staff_role', `user_id=eq.${leaverId}`)).toHaveLength(0)
  }
  finally {
    await deleteUser(leaverId)
  }
})

test.describe('as an editor', () => {
  test.use({ storageState: EDITOR_STATE })

  test('editors see names but no emails, and cannot invite', async ({ page }) => {
    await ensureStaff(E2E_EDITOR_EMAIL, 'editor')
    const driverId = await ensureStaff(E2E_LIVE_DRIVER_EMAIL, 'driver')
    await setStaffName(driverId, 'e2e 見える名前')
    try {
      await openDrivers(page)
      await expect(page.getByTestId('invite-staff')).toHaveCount(0)
      await expect(page.getByTestId('invite-info')).toBeVisible()
      await expect(page.locator(`[data-testid="staff-row"][data-user-id="${driverId}"]`)).toContainText('e2e 見える名前')
      await expect(page.getByTestId('staff-email')).toHaveCount(0)
      await expect(page.getByTestId('rename-staff')).toHaveCount(1) // only their own row
      await expect(page.getByTestId('remove-staff')).toHaveCount(0)
    }
    finally {
      await setStaffName(driverId, E2E_LIVE_DRIVER_NAME)
    }
  })
})
