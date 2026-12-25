// API keys (office#208, server#451) against the real database: an owner
// makes a key, changes it, replaces it and ends it; an editor cannot open
// the page. The database allows 30 new keys a day per operator; a run makes
// three. Keys cannot be deleted, so the run ends its own.
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { EDITOR_STATE, OWNER_STATE } from './global-setup'
import { asUser, E2E_LABEL_PREFIX, OPERATOR_ID, tokenOf } from './local-supabase'

const shots = process.env.SCREENSHOTS === '1'
const NAME = `${E2E_LABEL_PREFIX}ロビーの案内画面`

interface Key { id: string, name: string, state: string, permissions: string[], all_routes: boolean, route_ids: string[], expires_at: string | null }
async function rpc(fn: string, body: object) {
  const res = await asUser(await tokenOf(OWNER_STATE), `/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`${fn}: ${res.status} ${await res.text()}`)
  return res.json()
}
const list = async (): Promise<Key[]> => (await rpc('list_api_keys', { p_operator_id: OPERATOR_ID }) as Key[]).filter(k => k.name.startsWith(E2E_LABEL_PREFIX))
async function endAll() {
  for (const k of await list()) if (k.state === 'active' || k.state === 'replaced') await rpc('end_api_key', { p_key_id: k.id })
}
const NO_SNACKBAR = '.v-snackbar { display: none !important }'
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `docs/screenshots/${name}.png`, animations: 'disabled', style: NO_SNACKBAR })
}

test.describe('as an owner', () => {
  test.use({ viewport: { width: 1280, height: 1040 }, storageState: OWNER_STATE, permissions: ['clipboard-read', 'clipboard-write'] })
  test.beforeEach(endAll)
  test.afterEach(endAll)

  test('makes, changes, replaces and ends a key', async ({ page }) => {
    const said: string[] = []
    page.on('console', m => said.push(m.text()))
    await page.goto('/api-keys')
    await expect(page.getByRole('heading', { name: '他のシステムとの連携' })).toBeVisible()

    // For another company: the routes are to be chosen.
    await page.getByTestId('api-key-new').click()
    const dialog = page.getByTestId('api-key-dialog')
    await dialog.getByTestId('api-key-name').locator('input').fill(NAME)
    await dialog.getByLabel('ほかの会社のシステム').check()
    await expect(dialog.getByTestId('api-key-save')).toBeDisabled()
    await dialog.getByTestId('api-key-route-list').locator('input').click()
    await page.getByRole('option').first().click()
    await page.keyboard.press('Escape')
    await expect(dialog.getByTestId('api-key-mail')).toContainText('オーナー全員にメール')
    await shot(page, 'api-key-new')
    await dialog.getByTestId('api-key-save').click()
    const secret = await dialog.getByTestId('api-key-secret').innerText()
    expect(secret).toMatch(/^bpk_[0-9a-f]{8}_[0-9a-f]{48}$/)
    await dialog.getByTestId('api-key-copy').click()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(secret)
    await dialog.getByTestId('api-key-done').click()
    await expect(dialog).toHaveCount(0)
    const kept = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.documentElement.outerHTML, location.href, history.state]))
    expect(kept).not.toContain(secret)
    expect(said.join('\n')).not.toContain(secret)

    const card = page.locator('[data-testid="api-key"][data-state="active"]').filter({ hasText: NAME })
    await expect(card).toContainText(secret.slice(0, 12))
    const made = (await list()).find(k => k.state === 'active')!
    expect(made).toMatchObject({ permissions: ['trips:read'], all_routes: false })
    expect(made.route_ids).toHaveLength(1)

    // More rights: said before saving.
    await card.getByTestId('api-key-change').click()
    await expect(dialog.getByTestId('api-key-mail')).toHaveCount(0)
    await dialog.getByLabel('お知らせの下書きを作る').check()
    await expect(dialog.getByTestId('api-key-mail')).toContainText('できることが増えます')
    await shot(page, 'api-key-change')
    await dialog.getByTestId('api-key-save').click()
    await expect(card).toContainText('お知らせの下書きを作る')
    await shot(page, 'api-keys')
    // The end was not touched by it.
    expect((await list()).find(k => k.id === made.id)!.expires_at).toBe(made.expires_at)

    await card.getByTestId('api-key-replace').click()
    await expect(dialog.getByTestId('api-key-end').locator('input')).not.toHaveValue('')
    await shot(page, 'api-key-replace')
    await dialog.getByTestId('api-key-save').click()
    await expect(dialog.getByTestId('api-key-secret')).not.toHaveText(secret)
    await dialog.getByTestId('api-key-copy').click()
    await dialog.getByTestId('api-key-done').click()
    await expect(page.locator('[data-testid="api-key"][data-state="replaced"]').filter({ hasText: NAME })).toHaveCount(1)

    if (shots) {
      // A phone, in English.
      await page.setViewportSize({ width: 375, height: 812 })
      await page.getByRole('button', { name: '言語' }).click()
      await page.getByRole('listitem').filter({ hasText: 'English' }).click()
      await expect(page.getByRole('heading', { name: 'Connect other systems' })).toBeVisible()
      await page.screenshot({ path: 'docs/screenshots/api-keys-phone-en.png', animations: 'disabled', fullPage: true, style: NO_SNACKBAR })
      await page.getByRole('button', { name: 'Language' }).click()
      await page.getByRole('listitem').filter({ hasText: '日本語' }).click()
      await page.setViewportSize({ width: 1280, height: 1040 })
    }

    await card.getByTestId('api-key-end-now').click()
    await page.getByRole('dialog').getByRole('button', { name: '無効にする' }).click()
    await expect(card).toHaveCount(0)

    await page.getByTestId('api-keys-log').click()
    await expect(page.getByTestId('api-key-event').first()).toContainText('キーを無効にしました')
  })

  test('someone else changes the key while the form is open', async ({ page }) => {
    const { id } = await rpc('create_api_key', { p_operator_id: OPERATOR_ID, p_name: NAME, p_all_routes: true })
    await page.goto('/api-keys')
    const card = page.locator('[data-testid="api-key"][data-state="active"]').filter({ hasText: NAME })
    await card.getByTestId('api-key-change').click()
    const [k] = (await rpc('list_api_keys', { p_operator_id: OPERATOR_ID }) as (Key & { updated_at: string })[]).filter(x => x.id === id)
    await rpc('update_api_key', { p_key_id: id, p_updated_at: k!.updated_at, p_name: `${NAME} 2`, p_all_routes: true, p_route_ids: [], p_permissions: ['notices:read'], p_expires_at: null })
    await page.getByTestId('api-key-save').click()
    await expect(page.getByText('ほかの人が先にこのキーを変更したため')).toBeVisible()
    await expect(card).toContainText(`${NAME} 2`)
    await expect(card).not.toContainText('遅れを読む')
  })
})

test.describe('as an editor', () => {
  test.use({ storageState: EDITOR_STATE })
  test('the page stays closed', async ({ page }) => {
    await page.goto('/api-keys')
    await expect(page.getByRole('heading', { name: '今日の運行' })).toBeVisible()
    await expect(page.getByRole('link', { name: '他のシステムとの連携' })).toHaveCount(0)
  })
})
