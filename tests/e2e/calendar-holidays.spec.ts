// A calendar that runs on national holidays whatever the weekday (土日祝,
// server#484) against the real database: make it, read it back, change it.
import { expect, test } from '@playwright/test'
import { OWNER_STATE } from './global-setup'
import { api, E2E_LABEL_PREFIX, OPERATOR_ID, select } from './local-supabase'

const shots = process.env.SCREENSHOTS_DIR
const NAME = `${E2E_LABEL_PREFIX}土日祝`
const query = `operator_id=eq.${OPERATOR_ID}&name=eq.${encodeURIComponent(NAME)}`
const row = async () => (await select<object>('service_calendar', `${query}&select=weekdays,skip_national_holidays,run_on_national_holidays`))[0]
const cleanUp = () => api(`/rest/v1/service_calendar?${query}`, { method: 'DELETE' })

test.use({ storageState: OWNER_STATE })
test.beforeEach(cleanUp)
test.afterEach(cleanUp)

test('an owner makes a weekend and holiday calendar, then takes the holidays out', async ({ page }) => {
  await page.goto('/schedule')
  await page.getByRole('tab', { name: 'カレンダー' }).click()
  await page.getByRole('button', { name: '新しいカレンダー' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('radio', { name: '運休する' })).toBeChecked()
  await dialog.getByLabel('名前').fill(NAME)
  for (const day of ['月', '火', '水', '木', '金', '土', '日']) await dialog.getByRole('button', { name: day, exact: true }).click()
  await dialog.getByLabel('開始日').fill('2026-11-01')
  await dialog.getByLabel('終了日').fill('2027-03-31')
  await dialog.getByRole('radio', { name: /曜日に関係なく運行する/ }).check()
  // A Monday and a Sunday.
  await expect(dialog.getByTestId('dialog-holidays')).toContainText('2027-01-11')
  await expect(dialog.getByTestId('dialog-holidays')).toContainText('2027-03-21')
  if (shots) await dialog.screenshot({ path: `${shots}/calendar-dialog.png`, animations: 'disabled' })
  await dialog.getByRole('button', { name: '保存' }).click()
  await expect.poll(row).toEqual({ weekdays: 96, skip_national_holidays: false, run_on_national_holidays: true })

  const card = page.getByTestId('calendar-card').filter({ hasText: NAME })
  await expect(card).toContainText('祝日も運行')
  await expect(card.getByTestId('calendar-holidays')).toContainText('2027-01-11')
  if (shots) await card.screenshot({ path: `${shots}/calendar-card.png`, animations: 'disabled' })

  // Without weekdays: only on holidays.
  await card.getByRole('button', { name: '編集' }).click()
  for (const day of ['土', '日']) await dialog.getByRole('button', { name: day, exact: true }).click()
  await dialog.getByRole('button', { name: '保存' }).click()
  await expect.poll(row).toEqual({ weekdays: 0, skip_national_holidays: false, run_on_national_holidays: true })
  await expect(card).toContainText('祝日のみ運行')
  await expect(card).not.toContainText('曜日なし')
  await card.getByRole('button', { name: '編集' }).click()
  for (const day of ['土', '日']) await dialog.getByRole('button', { name: day, exact: true }).click()
  await dialog.getByRole('button', { name: '保存' }).click()
  await expect.poll(row).toMatchObject({ weekdays: 96 })

  await card.getByRole('button', { name: '編集' }).click()
  await expect(dialog.getByRole('radio', { name: /曜日に関係なく運行する/ })).toBeChecked()
  await dialog.getByRole('radio', { name: '運休する' }).check()
  await dialog.getByRole('button', { name: '保存' }).click()
  await expect.poll(row).toEqual({ weekdays: 96, skip_national_holidays: true, run_on_national_holidays: false })
  await expect(card).toContainText('祝日運休')
  await expect(card.getByTestId('calendar-holidays')).not.toContainText('2027-01-11')
})
