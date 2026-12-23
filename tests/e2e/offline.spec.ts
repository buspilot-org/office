// office#11: what a person typed survives a drop, also when the first tries
// to load the page again fail.
import { expect, test } from '@playwright/test'
import { OWNER_STATE } from './global-setup'

test.use({ storageState: OWNER_STATE })

test('typed text stays while the page loads again after a drop', async ({ page, context }) => {
  test.setTimeout(60_000)
  await page.goto('/vehicles')
  await page.getByTestId('bus-count-edit').click()
  await page.getByTestId('bus-count-input').locator('input').fill('12')
  await context.setOffline(true)
  await expect(page.getByTestId('offline-bar')).toBeVisible()

  // Back online, but the first requests still fail.
  let failing = true
  let failed = 0
  await page.route('**/rest/v1/**', (route) => {
    if (!failing) return route.continue()
    failed++
    return route.abort()
  })
  await context.setOffline(false)
  await expect(page.getByTestId('offline-bar')).toBeHidden()
  // The Supabase client repeats a failed read a few times before it gives up.
  await expect(page.getByText('データを読み込めませんでした')).toBeVisible({ timeout: 20_000 })
  expect(failed).toBeGreaterThan(0)
  await expect(page.getByTestId('bus-count-input').locator('input')).toHaveValue('12')
  failing = false
  await expect(page.getByText('データを読み込めませんでした')).toBeHidden({ timeout: 15_000 })
  await expect(page.getByTestId('bus-count-input').locator('input')).toHaveValue('12')
})
