// News that came through the public API (office#209, server#454) against the
// real database: drafts that wait are on top of the page, and only the text
// that was read goes out. The test writes the notices as the editor and marks them
// with the secret key, as the engine's database functions would leave them.
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { EDITOR_STATE } from './global-setup'
import { api, asUser, deleteTestPosts, E2E_LABEL_PREFIX, OPERATOR_ID, select, tokenOf } from './local-supabase'

const shots = process.env.SCREENSHOTS === '1'
const KEY_NAME = `${E2E_LABEL_PREFIX}天気の会社`
const OLD = `${E2E_LABEL_PREFIX}大雪のため一部運休`
const NEW = `${E2E_LABEL_PREFIX}大雪のため終日運休`

interface Post { id: string, title: Record<string, string>, published_at: string | null }
async function asEditor(path: string, init: RequestInit) {
  const res = await asUser(await tokenOf(EDITOR_STATE), path, init)
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`)
  const text = await res.text()
  return text ? JSON.parse(text) : null
}
async function draftFromApi(title: string): Promise<string> {
  const [post] = await asEditor('/rest/v1/post', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({
    operator_id: OPERATOR_ID, category: 'cancellation', title: { ja: title, en: 'Snow' }, body: { ja: '15時以降の便は運休します。', en: 'No service after 15:00.' },
  }) }) as Post[]
  await api('/rest/v1/api_notice', { method: 'POST', body: JSON.stringify({ post_id: post!.id, operator_id: OPERATOR_ID, key_name: KEY_NAME, key_family: randomUUID() }) })
  return post!.id
}
const read = async (id: string) => (await select<Post>('post', `id=eq.${id}&select=id,title,published_at`))[0]!
const shot = async (page: Page, name: string, fullPage = false) => {
  if (shots) await page.screenshot({ path: `docs/screenshots/${name}.png`, animations: 'disabled', fullPage, style: '.v-snackbar { display: none !important }' })
}

// Editors release news as owners do.
test.use({ storageState: EDITOR_STATE, viewport: { width: 1280, height: 1040 } })
test.beforeEach(deleteTestPosts)
test.afterEach(deleteTestPosts)

test('a waiting draft is on top, names its key, and goes out as it was read', async ({ page }) => {
  const id = await draftFromApi(OLD)
  await page.goto('/news')
  const waiting = page.getByTestId('posts-waiting').getByTestId('post-waiting').filter({ hasText: OLD })
  await expect(waiting).toContainText(`API：${KEY_NAME}`)
  await expect(page.getByTestId('posts-table').locator('tbody tr').filter({ hasText: OLD })).toContainText(`API：${KEY_NAME}`)
  await shot(page, 'news-api-waiting')
  if (shots) {
    // A phone, in English.
    await page.setViewportSize({ width: 375, height: 812 })
    await page.getByRole('button', { name: '言語' }).click()
    await page.getByRole('listitem').filter({ hasText: 'English' }).click()
    await expect(page.getByTestId('posts-waiting')).toContainText('waiting to be published')
    await shot(page, 'news-api-phone-en')
    await page.getByRole('button', { name: 'Language' }).click()
    await page.getByRole('listitem').filter({ hasText: '日本語' }).click()
    await page.setViewportSize({ width: 1280, height: 1040 })
  }
  await waiting.getByTestId('post-read').click()
  await expect(page.getByTestId('post-api')).toContainText(KEY_NAME)
  await shot(page, 'news-api-read')
  if (shots) {
    await page.setViewportSize({ width: 375, height: 812 })
    await shot(page, 'news-api-read-phone')
    await page.setViewportSize({ width: 1280, height: 1040 })
  }
  await page.getByTestId('post-release').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(waiting).toHaveCount(0)
  expect((await read(id)).published_at).not.toBeNull()
})

test('the draft changed while it was open: nothing goes out before the new text was shown', async ({ page }) => {
  const id = await draftFromApi(OLD)
  await page.goto('/news')
  await page.getByTestId('post-waiting').filter({ hasText: OLD }).getByTestId('post-read').click()
  await expect(page.getByTestId('i18n-ja').first().locator('input')).toHaveValue(OLD)
  await asEditor(`/rest/v1/post?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ title: { ja: NEW, en: 'Snow' } }) })

  await page.getByTestId('post-release').click()
  await expect(page.getByTestId('post-changed')).toBeVisible()
  await expect(page.getByTestId('i18n-ja').first().locator('input')).toHaveValue(NEW)
  await expect(page.getByTestId('post-release')).toHaveCount(0)
  // Nothing was typed.
  await expect(page.getByTestId('post-typed')).toHaveCount(0)
  await shot(page, 'news-api-changed')
  expect(await read(id)).toMatchObject({ title: { ja: NEW }, published_at: null })

  // Read again: now it goes out, as shown.
  await page.getByRole('dialog').getByLabel('今すぐ').check()
  await page.getByRole('dialog').getByRole('button', { name: '保存' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const out = await read(id)
  expect(out.title.ja).toBe(NEW)
  expect(out.published_at).not.toBeNull()
})
