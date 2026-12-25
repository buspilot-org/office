// When the crew's phones tell them about their shifts (office#211,
// server#467) against the real database: the owner's settings, and that the
// day plan says so. Puts back what it changed.
import { expect, test } from '@playwright/test'
import { OWNER_STATE } from './global-setup'
import { api, OPERATOR_ID } from './local-supabase'

const shots = process.env.SCREENSHOTS === '1'
test.use({ storageState: OWNER_STATE })

const saved = async () => (await api(`/rest/v1/operator?id=eq.${OPERATOR_ID}&select=crew_reminder_minutes,crew_quiet_from,crew_quiet_to`))[0]

test('an owner sets the reminder and the quiet hours, and puts them back', async ({ page }) => {
  expect(await saved()).toEqual({ crew_reminder_minutes: 60, crew_quiet_from: '21:00:00', crew_quiet_to: '06:00:00' })
  await page.goto('/settings')
  const card = page.getByTestId('crew-push')
  await expect(card).toContainText('60 分前')
  if (shots) await card.screenshot({ path: 'docs/screenshots/crew-push.png', animations: 'disabled' })
  const save = card.getByTestId('crew-push-save')
  const quiet = card.getByTestId('crew-push-quiet').locator('input')
  const choose = async (label: string) => {
    await card.getByTestId('crew-push-reminder').click()
    await page.getByRole('option', { name: label }).click()
  }

  await choose('通知しない')
  await quiet.uncheck()
  await save.click()
  await expect.poll(saved).toEqual({ crew_reminder_minutes: null, crew_quiet_from: null, crew_quiet_to: null })
  // Saved on the version just saved: no conflict.
  await choose('60 分前')
  await quiet.check()
  await expect(save).toBeEnabled()
  await save.click()
  await expect.poll(saved).toEqual({ crew_reminder_minutes: 60, crew_quiet_from: '21:00:00', crew_quiet_to: '06:00:00' })
})

test('the day plan says that the crew is told', async ({ page }) => {
  await page.goto('/dispatch')
  await expect(page.getByTestId('plan-crew-is-told')).toContainText('約 10 分後')
})
