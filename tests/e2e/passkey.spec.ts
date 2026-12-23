// Passkeys (office#12) with Chromium's virtual authenticator: add one in the
// account menu, sign in with it, remove it. Needs a local stack of a server
// checkout with [auth.passkey] on, and Office opened as localhost on an
// address in rp_origins; skipped while passkeys are off.
import { expect, test } from '@playwright/test'
import type { CDPSession, Page } from '@playwright/test'
import { api, E2E_LOGIN_EMAIL, ensureStaff, PUBLISHABLE_KEY, SUPABASE_URL } from './local-supabase'
import { signIn } from './sign-in'

test.use({ storageState: { cookies: [], origins: [] } })

async function removePasskeys() {
  const id = await ensureStaff(E2E_LOGIN_EMAIL, 'owner')
  const list = await api(`/auth/v1/admin/users/${id}/passkeys`) as { id: string }[]
  for (const p of list) await api(`/auth/v1/admin/users/${id}/passkeys/${p.id}`, { method: 'DELETE' })
  return id
}

async function authenticator(page: Page): Promise<{ cdp: CDPSession, id: string }> {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  })
  return { cdp, id: authenticatorId }
}

async function openPasskeys(page: Page) {
  await page.getByTestId('account-menu').click()
  await page.getByTestId('my-passkeys').click()
  await expect(page.getByTestId('passkey-dialog')).toBeVisible()
}

async function signOut(page: Page) {
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('passkey-dialog')).toBeHidden()
  await page.getByTestId('account-menu').click()
  await page.getByText('ログアウト').click()
  await expect(page).toHaveURL(/\/login/)
}

test.beforeAll(async () => {
  const settings = await (await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: PUBLISHABLE_KEY } })).json()
  test.skip(!settings.passkeys_enabled, 'passkeys are off in this local stack')
  await removePasskeys()
})
test.afterAll(async () => {
  await removePasskeys()
})

test('add a passkey, sign in with it, remove it', async ({ page }) => {
  await signIn(page, E2E_LOGIN_EMAIL)
  const { cdp, id } = await authenticator(page)

  await openPasskeys(page)
  await expect(page.getByTestId('passkey-none')).toBeVisible()
  await page.getByTestId('passkey-add').click()
  await expect(page.getByTestId('passkey-message')).toContainText('パスキーを追加しました')
  await expect(page.getByTestId('passkey-row')).toHaveCount(1)
  if (process.env.SCREENSHOTS) await page.screenshot({ path: 'docs/screenshots/passkeys-ja.png' })
  // The same device again: said calmly, not twice in the list.
  await page.getByTestId('passkey-add').click()
  await expect(page.getByTestId('passkey-message')).toContainText('もう追加されています')
  await expect(page.getByTestId('passkey-row')).toHaveCount(1)

  // Sign in with it: no email address, no code.
  await signOut(page)
  await expect(page.getByTestId('passkey-sign-in')).toBeEnabled()
  if (process.env.SCREENSHOTS) await page.screenshot({ path: 'docs/screenshots/sign-in-passkey-ja.png' })
  await page.getByTestId('passkey-sign-in').click()
  const today = page.getByRole('heading', { name: '今日の運行' })
  await expect(today).toBeVisible()
  // Still signed in after a reload (the session is a normal one).
  await page.reload()
  await expect(today).toBeVisible()

  // It shows when it was last used; remove it.
  await openPasskeys(page)
  await expect(page.getByTestId('passkey-row')).toContainText('最後に使った日')
  await page.getByTestId('passkey-remove').click()
  await page.getByTestId('passkey-remove-confirm').click()
  await expect(page.getByTestId('passkey-message')).toContainText('削除しました')
  await expect(page.getByTestId('passkey-none')).toBeVisible()

  // The device still has it: Office says what to do instead.
  await signOut(page)
  await page.getByTestId('passkey-sign-in').click()
  await expect(page.getByTestId('passkey-note')).toContainText('このパスキーは使えません')

  // No passkey on this device (or the window closed): the email code is the way.
  await cdp.send('WebAuthn.clearCredentials', { authenticatorId: id })
  await page.getByTestId('passkey-sign-in').click()
  await expect(page.getByTestId('passkey-note')).toContainText('この端末にパスキーがない場合', { timeout: 30_000 })
  await expect(page).toHaveURL(/\/login/)
})
