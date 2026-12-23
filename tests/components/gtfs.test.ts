// Publishing the timetable (office#32): the page, and the route's fare.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import GtfsPage from '~/pages/gtfs.vue'
import RouteDialog from '~/components/RouteDialog.vue'
import { fakeSupabase } from './fakeSupabase'

let fake = fakeSupabase()
mockNuxtImport('useSupabaseClient', () => () => fake.client)
if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

const row = { operator_id: 'op1', enabled: false, feed_code: 'abcd2345', licence: 'CC0-1.0', corporate_number: null, website: 'https://example.org/', phone: '078-123-4567', contact_email: null, created_at: 'c', updated_at: 'u1' }
const route = (id: string, extra: Record<string, unknown>) => ({ id, name: { ja: `路線${id}`, en: id }, fare_kind: 'free', fare_yen: null, ...extra })
let publication: Record<string, unknown> | null = null
let written: unknown = undefined
let preview: { kind: string, id: string }[] = []
let gtfsInPlan = true

function mockServer() {
  fake = fakeSupabase((table, ops) => {
    if (table === 'gtfs_publication') return ops.some(o => o.op === 'insert' || o.op === 'update') ? written : publication
    if (table === 'route') return [route('r1', { fare_kind: null }), route('r2', { fare_kind: 'flat', fare_yen: 1200 }), route('school', {})]
    if (table === 'stop') return [{ id: 's1', name: { ja: '駅前' } }, { id: 's2', name: { 'ja': '役場', 'ja-Hrkt': 'やくば', 'en': 'Town hall' } }, { id: 's3', name: { ja: '園' } }]
    return []
  })
  fake.client.rpc = vi.fn(async (name: string) => (name === 'gtfs_export_preview'
    ? { data: preview, error: null }
    : { data: { plan: 'x', limited: true, today: '2026-12-24', vehicles_counted_today: 0, days_used_this_month: 0, entitlements: { gtfs_publishing: gtfsInPlan } }, error: null })) as never
}

beforeEach(() => {
  publication = null
  written = undefined
  gtfsInPlan = true
  preview = [{ kind: 'route', id: 'r1' }, { kind: 'route', id: 'r2' }, { kind: 'stop', id: 's1' }, { kind: 'stop', id: 's2' }]
  mockServer()
  forgetReferences()
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja', 'en'], branding: {}, default_visibility: 'invited_eta', updated_at: 'x' } }]
})
afterEach(() => {
  document.body.innerHTML = ''
})

async function page() {
  const w = await mountSuspended(GtfsPage)
  await flushPromises()
  return w
}
type Page = Awaited<ReturnType<typeof page>>
const saveButton = (w: Page) => w.find('[data-testid="gtfs-save"]')
const toggle = (w: Page) => w.find('[data-testid="gtfs-enabled"] input')
const writes = () => fake.calls.filter(c => c.table === 'gtfs_publication' && ['insert', 'update', 'upsert'].includes(c.op))

describe('the page', () => {
  it('lists only what the server would publish, and what is missing', async () => {
    const w = await page()
    expect(w.findAll('[data-testid="gtfs-route"]')).toHaveLength(2)
    expect(w.findAll('[data-testid="gtfs-stop"]')).toHaveLength(1)
    const content = w.find('[data-testid="gtfs-content"]').text()
    expect(content).toContain('No fare')
    expect(content).toContain('1,200 yen')
    expect(content).toContain('No reading in kana')
    expect(content).not.toContain('路線school')
    expect(content).not.toContain('園')
    expect(w.find('[data-testid="gtfs-blocked"]').exists()).toBe(true)
    expect(w.find('[data-testid="gtfs-not-yet"]').text()).toContain('No data is published yet')
  })

  it('says so when no route is public', async () => {
    preview = []
    const w = await page()
    expect(w.find('[data-testid="gtfs-empty"]').exists()).toBe(true)
    expect(w.find('[data-testid="gtfs-complete"]').exists()).toBe(false)
  })

  it('is off at first, and needs a website to be switched on', async () => {
    const w = await page()
    expect((toggle(w).element as HTMLInputElement).checked).toBe(false)
    await toggle(w).setValue(true)
    expect(saveButton(w).attributes('disabled')).toBeDefined()
    expect(w.text()).toContain('To publish, please enter your website.')
    await w.find('input[name="website"]').setValue('example.org')
    written = { ...row, enabled: true }
    await saveButton(w).trigger('click')
    await flushPromises()
    expect(writes()).toEqual([{ table: 'gtfs_publication', op: 'insert', args: [{ operator_id: 'op1', enabled: true, licence: 'CC-BY-4.0', website: 'https://example.org/', corporate_number: null, phone: null, contact_email: null }] }])
  })

  it('changes only the row it loaded', async () => {
    publication = row
    const w = await page()
    await w.find('input[name="phone"]').setValue('０７８ー９９９ー４５６７')
    written = { ...row, phone: '078-999-4567', updated_at: 'u2' }
    await saveButton(w).trigger('click')
    await flushPromises()
    expect(writes().map(c => c.op)).toEqual(['update'])
    expect(writes()[0]!.args[0]).toMatchObject({ phone: '078-999-4567', licence: 'CC0-1.0' })
    expect(writes()[0]!.args[0]).not.toHaveProperty('operator_id')
    expect(fake.calls).toContainEqual({ table: 'gtfs_publication', op: 'eq', args: ['updated_at', 'u1'] })
    expect((w.find('input[name="phone"]').element as HTMLInputElement).value).toBe('078-999-4567')
  })

  it('changed elsewhere: loads again instead of overwriting', async () => {
    publication = row
    const w = await page()
    written = null
    publication = { ...row, phone: '078-000-0000', updated_at: 'u9' }
    await saveButton(w).trigger('click')
    await flushPromises()
    expect((w.find('input[name="phone"]').element as HTMLInputElement).value).toBe('078-000-0000')
  })

  it('a plan without publishing: cannot be switched on, but off', async () => {
    gtfsInPlan = false
    const off = await page()
    expect(toggle(off).attributes('disabled')).toBeDefined()
    expect(off.text()).toContain('Your current plan does not include')
    publication = { ...row, enabled: true }
    const on = await page()
    expect(toggle(on).attributes('disabled')).toBeUndefined()
  })
})

describe('the fare in the route dialog', () => {
  const full = { id: 'r2', name: { ja: '病院線' }, short_name: '2', color: '1E6FD9', text_color: 'FFFFFF', visibility: 'public', active: true, fare_kind: 'flat', fare_yen: 200 }
  const saveIn = () => [...document.body.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Save')!
  const saved = () => fake.calls.find(c => c.table === 'route' && c.op === 'update')?.args[0]

  it('keeps and changes one fare', async () => {
    fake = fakeSupabase({ id: 'r2' })
    await mountSuspended(RouteDialog, { props: { modelValue: true, route: full as never } })
    await flushPromises()
    const input = document.body.querySelector<HTMLInputElement>('input[name="fare-yen"]')!
    expect(input.value).toBe('200')
    input.value = '0'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(saveIn().disabled).toBe(true)
    input.value = '２５０'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    saveIn().click()
    await flushPromises()
    expect(saved()).toMatchObject({ fare_kind: 'flat', fare_yen: 250 })
  })

  it('a route without a fare stays without one', async () => {
    fake = fakeSupabase({ id: 'r2' })
    await mountSuspended(RouteDialog, { props: { modelValue: true, route: { ...full, fare_kind: null, fare_yen: null } as never } })
    await flushPromises()
    expect(document.body.querySelector('input[name="fare-yen"]')).toBeNull()
    saveIn().click()
    await flushPromises()
    expect(saved()).toMatchObject({ fare_kind: null, fare_yen: null })
  })
})
