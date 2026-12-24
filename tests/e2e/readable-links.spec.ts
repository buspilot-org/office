// Readable addresses (office#212, server#71) against the real database: an
// owner switches them on with a name, changes a route's address, and
// switches them off. A name stays with its operator for good and new ones are
// limited, so every run uses the same.
import { expect, test } from '@playwright/test'
import { OWNER_STATE } from './global-setup'
import { api, asUser, OPERATOR_ID, tokenOf } from './local-supabase'

const shots = process.env.SCREENSHOTS === '1'
test.use({ storageState: OWNER_STATE, permissions: ['clipboard-read', 'clipboard-write'] })

const link = async () => (await (await asUser(await tokenOf(OWNER_STATE), `/rest/v1/readable_link?operator_id=eq.${OPERATOR_ID}&select=enabled,name`)).json())[0]
async function patchRoute(id: string, body: object) {
  const res = await asUser(await tokenOf(OWNER_STATE), `/rest/v1/route?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`route: ${res.status} ${await res.text()}`)
}

test('an owner switches readable addresses on, changes one, and switches them off', async ({ page }) => {
  const [route] = await api(`/rest/v1/route?operator_id=eq.${OPERATOR_ID}&select=id,slug,visibility&order=sort_order&limit=1`)
  const name = 'e2e-hotel'
  await patchRoute(route.id, { visibility: 'public' })
  try {
    await page.goto('/settings')
    const card = page.getByTestId('readable-links')
    await expect(card).toContainText('短いアドレスは、これまでどおり使えます')
    const field = card.getByTestId('readable-link-name').locator('input')
    if (shots) await card.screenshot({ path: 'docs/screenshots/readable-links-off.png', animations: 'disabled' })

    await field.fill('buspilot-support')
    await card.getByTestId('readable-links-save').click()
    await expect(card).toContainText('この名前は使えません')
    await field.fill(` ${name.toUpperCase()} `)
    await card.getByTestId('readable-links-save').click()
    await expect(card.getByTestId('readable-links-state')).toContainText('使えます')
    expect(await link()).toEqual({ enabled: true, name })
    if (shots) await card.screenshot({ path: 'docs/screenshots/readable-links-on.png', animations: 'disabled' })

    await page.goto(`/routes/${route.id}`)
    const list = page.getByTestId('readable-addresses')
    const row = list.getByTestId(`readable-${route.id}`)
    await expect(row).toContainText(`buspilot.org/r/${name}/${route.slug}`)
    await row.getByTestId('readable-copy').click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(`https://buspilot.org/r/${name}/${route.slug}`)
    await row.getByTestId('readable-edit').click()
    await page.getByTestId('readable-slug').locator('input').fill('E2E-Airport')
    await page.getByTestId('readable-slug-save').click()
    await expect(row).toContainText(`buspilot.org/r/${name}/e2e-airport`)
    if (shots) await list.screenshot({ path: 'docs/screenshots/readable-addresses.png', animations: 'disabled' })

    await page.goto('/settings')
    await card.getByTestId('readable-links-off').click()
    await page.getByRole('dialog').getByRole('button', { name: '使うのをやめる' }).click()
    await expect(card.getByTestId('readable-links-state')).toHaveCount(0)
    expect(await link()).toEqual({ enabled: false, name })
  }
  finally {
    await asUser(await tokenOf(OWNER_STATE), '/rest/v1/rpc/set_readable_links', { method: 'POST', body: JSON.stringify({ p_operator_id: OPERATOR_ID, p_enabled: false }) })
    await patchRoute(route.id, { visibility: route.visibility, slug: route.slug })
  }
})
