// The page that was asked for opens after signing in (office#175).
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { deleteUser, ensureStaff, oneTimeCode, setStaffName } from './local-supabase'

test.use({ storageState: { cookies: [], origins: [] } })

// One account per sign-in: Auth sends an address only one code a minute.
const EMAILS = [1, 2, 3].map(n => `e2e-next-${n}@demo.buspilot.test`)
const users: string[] = []
test.beforeAll(async () => {
  for (const email of EMAILS) {
    const id = await ensureStaff(email, 'owner')
    users.push(id)
    // Without a name Office asks for one first.
    await setStaffName(id, 'E2E Next')
  }
})
test.afterAll(async () => {
  for (const id of users) await deleteUser(id)
})

async function signInHere(page: Page, email: string) {
  await page.getByLabel('メールアドレス').fill(email)
  await page.getByRole('button', { name: 'コードを送信' }).click()
  // The code made here replaces the emailed one, so only after that is sent.
  await expect(page.getByLabel('ワンタイムコード')).toBeVisible()
  await page.getByLabel('ワンタイムコード').fill(await oneTimeCode(email))
  await page.getByRole('button', { name: 'ログイン' }).click()
}

const pathOf = (page: Page) => new URL(page.url()).pathname + new URL(page.url()).search

test('opens the page asked for with its query, once', async ({ page }) => {
  await page.goto('/settings?from=mail')
  await expect(page).toHaveURL(/\/login\?next=/)
  // A reload on the sign-in page keeps it.
  await page.reload()
  await signInHere(page, EMAILS[0]!)
  await expect.poll(() => pathOf(page)).toBe('/settings?from=mail')

  // In place of the sign-in page, so Back does not lead to it again.
  expect(await page.evaluate(() => history.state.replaced)).toBe(true)

  // Signing out and in again later: Today, not the old page.
  await page.getByTestId('account-menu').click()
  await page.getByText('ログアウト').click()
  await expect.poll(() => pathOf(page)).toBe('/login')
  await signInHere(page, EMAILS[1]!)
  await expect(page.getByRole('heading', { name: '今日の運行' })).toBeVisible()
  expect(pathOf(page)).toBe('/')

  // Already signed in: the same link opens the page at once.
  await page.goto('/login?next=%2Fsettings')
  await expect.poll(() => pathOf(page)).toBe('/settings')
})

test('a link to another site opens Today', async ({ page }) => {
  await page.goto(`/login?next=${encodeURIComponent('/\t/example.com/')}`)
  await signInHere(page, EMAILS[2]!)
  await expect(page.getByRole('heading', { name: '今日の運行' })).toBeVisible()
  expect(new URL(page.url()).origin).toBe(new URL(test.info().project.use.baseURL!).origin)
  expect(pathOf(page)).toBe('/')
})
