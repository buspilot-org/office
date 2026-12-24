// "Listed in search" (server#113) against the real database: the operator's
// switch and leaving a route out. Puts back what it changed.
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { OWNER_STATE } from './global-setup'
import { api, OPERATOR_ID, PUBLISHABLE_KEY, SUPABASE_URL } from './local-supabase'

const shots = process.env.SCREENSHOTS === '1'
test.use({ storageState: OWNER_STATE })

const listed = async () => (await api(`/rest/v1/operator?id=eq.${OPERATOR_ID}&select=listed_in_search`))[0].listed_in_search as boolean

/** As the owner: the secret key may not write these tables. */
async function patch(path: string, body: object) {
  const state = JSON.parse(await readFile(OWNER_STATE, 'utf8'))
  const token = JSON.parse(state.origins[0].localStorage[0].value).access_token as string
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'apikey': PUBLISHABLE_KEY, 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
  })
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`)
}

test('an owner lists the operator and leaves one route out', async ({ page }) => {
  const [route] = await api(`/rest/v1/route?operator_id=eq.${OPERATOR_ID}&select=id,visibility,hide_from_search&order=sort_order&limit=1`)
  const before = await listed()
  await patch(`operator?id=eq.${OPERATOR_ID}`, { listed_in_search: false })
  await patch(`route?id=eq.${route.id}`, { visibility: 'public', hide_from_search: false })
  try {
    await page.goto('/settings')
    const card = page.getByTestId('search-listing')
    await expect(card).toContainText('リンクを知らない人も')
    await card.getByRole('switch').or(card.getByRole('checkbox')).first().check()
    await expect.poll(listed).toBe(true)
    if (shots) await card.screenshot({ path: 'docs/screenshots/search-listing.png', animations: 'disabled' })

    await page.goto(`/routes/${route.id}`)
    await page.getByRole('button', { name: '編集' }).first().click()
    const dialog = page.getByRole('dialog')
    await dialog.getByTestId('route-hide-from-search').locator('input').check()
    if (shots) await dialog.screenshot({ path: 'docs/screenshots/route-hide-from-search.png', animations: 'disabled' })
    await dialog.getByRole('button', { name: '保存' }).click()
    await expect.poll(async () => (await api(`/rest/v1/route?id=eq.${route.id}&select=hide_from_search`))[0].hide_from_search).toBe(true)
  }
  finally {
    await patch(`route?id=eq.${route.id}`, { visibility: route.visibility, hide_from_search: route.hide_from_search })
    await patch(`operator?id=eq.${OPERATOR_ID}`, { listed_in_search: before })
  }
})
