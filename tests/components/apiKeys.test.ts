// API keys (office#208, server#451): the owner's page. The key itself is
// shown once and must not land anywhere else.
import { inspect } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import ApiKeysPage from '~/pages/api-keys.vue'
import type { ApiKey } from '~/utils/apiKeys'
import { fakeSupabase } from './fakeSupabase'

// Vuetify overlays read window.visualViewport, which happy-dom lacks.
if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

const OP = 'd0000000-0000-4000-8000-000000000001'
const SECRET = `bpk_0a1b2c3d_${'5e'.repeat(24)}`
const ROUTES = [{ id: 'r1', name: { ja: '空港線', en: 'Airport' } }, { id: 'r2', name: { ja: '駅前線', en: 'Station' } }]
const { client } = fakeSupabase((table: string) => (table === 'route' ? ROUTES : table === 'post' ? [{ id: 'n1', title: { ja: '運休', en: 'No service' } }] : []))
const rpc = client.rpc as unknown as ReturnType<typeof vi.fn>
mockNuxtImport('useSupabaseClient', () => () => client)

// Within the ten years the server allows.
const END = `${new Date().getFullYear() + 5}-12-25`
const key = (o: Partial<ApiKey> = {}): ApiKey => ({
  id: 'k1', name: 'Lobby screen', prefix: 'bpk_11112222', state: 'active', permissions: ['trips:read'], all_routes: false, route_ids: ['r1'],
  expires_at: `${END}T14:59:59+00:00`, created_at: '2026-12-01T00:00:00+00:00', created_by: 'u1', created_by_name: 'Hanako', updated_at: '2026-12-01T00:00:00.123456+00:00',
  ended_at: null, replaced_by: null, last_used_on: null, ...o,
})
let keys: ApiKey[]
let plan: { limited: boolean, api: boolean }
let answers: Record<string, { data: unknown, error: unknown }>
const inBody = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const notices = () => useState<{ text: string }[]>('notices').value.map(n => n.text)
const callsOf = (fn: string) => rpc.mock.calls.filter(c => c[0] === fn).map(c => c[1])

let w: Awaited<ReturnType<typeof mountSuspended>>
beforeEach(() => {
  keys = [key()]
  plan = { limited: false, api: true }
  answers = {}
  rpc.mockReset()
  rpc.mockImplementation(async (fn: string) => {
    if (answers[fn]) return answers[fn]
    if (fn === 'list_api_keys') return { data: keys, error: null }
    if (fn === 'operator_plan_usage') return { data: { plan: 'x', limited: plan.limited, entitlements: { public_api: plan.api }, today: '2026-12-25', vehicles_counted_today: 0, days_used_this_month: 0 }, error: null }
    return { data: [], error: null }
  })
  forgetReferences()
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: OP, slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: 'v1' } }]
  useState<string | null>('operator-current').value = OP
  useState('notices').value = []
  useRuntimeConfig().public.publicApiUrl = ''
})
afterEach(() => {
  w.unmount()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
})

async function mount() {
  w = await mountSuspended(ApiKeysPage)
  await flushPromises()
}
async function press(id: string) {
  (w.find(`[data-testid="${id}"]`).exists() ? w.get(`[data-testid="${id}"]`).element as HTMLElement : inBody(id)!).click()
  await flushPromises()
}
async function type(id: string, value: string) {
  const input = inBody(id)!.querySelector('input')!
  input.value = value
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}
async function pick(id: string, n = 0) {
  inBody(id)!.querySelectorAll<HTMLInputElement>('input')[n]!.click()
  await flushPromises()
}
const saveOff = () => (inBody('api-key-save') as HTMLButtonElement).disabled

describe('the list', () => {
  it('shows what a key can do, for which routes, and until when; not the ones that ended', async () => {
    keys = [key(), key({ id: 'k2', name: 'Old', state: 'ended', ended_at: '2026-12-20T00:00:00Z' })]
    await mount()
    const cards = w.findAll('[data-testid="api-key"]')
    expect(cards).toHaveLength(1)
    const card = cards[0]!.text()
    for (const s of ['Lobby screen', 'Works', 'Read trips, stops, times and delays', 'Airport', END, 'Not used yet', 'By Hanako', 'bpk_11112222']) expect(card).toContain(s)
    expect(card).not.toContain('Station')
    await press('api-keys-past')
    expect(w.findAll('[data-testid="api-key"]')).toHaveLength(2)
    expect(w.findAll('[data-testid="api-key"]')[1]!.find('[data-testid="api-key-change"]').exists()).toBe(false)
  })

  it('without the API in the plan: one sentence, no new key, but changing and ending stay', async () => {
    plan = { limited: true, api: false }
    await mount()
    expect(w.get('[data-testid="api-no-plan"]').text()).toBe('Your plan does not include connecting other systems (API).')
    for (const id of ['api-key-new', 'api-key-replace', 'api-not-open']) expect(w.find(`[data-testid="${id}"]`).exists()).toBe(false)
    for (const id of ['api-key-change', 'api-key-end-now']) expect(w.find(`[data-testid="${id}"]`).exists()).toBe(true)
    expect(w.get('[data-testid="api-key"]').text()).toContain('Not in your plan')
  })

  it('says when the API is not open yet, else where to connect', async () => {
    await mount()
    expect(w.find('[data-testid="api-not-open"]').exists()).toBe(true)
    w.unmount()
    useRuntimeConfig().public.publicApiUrl = 'https://api.example.org/v1/'
    await mount()
    expect(w.get('[data-testid="api-address"]').text()).toContain('https://api.example.org/v1')
    expect(w.find('[data-testid="api-not-open"]').exists()).toBe(false)
  })

  it('a replaced key can only be ended', async () => {
    keys = [key({ state: 'replaced' })]
    await mount()
    expect(w.find('[data-testid="api-key-change"]').exists()).toBe(false)
    expect(w.find('[data-testid="api-key-replace"]').exists()).toBe(false)
    await press('api-key-end-now')
    expect(document.body.textContent).toContain('End “Lobby screen”?')
    expect(callsOf('end_api_key')).toEqual([])
    ;[...document.querySelectorAll<HTMLButtonElement>('.v-overlay--active .v-card-actions button')].at(-1)!.click()
    await flushPromises()
    expect(callsOf('end_api_key')).toEqual([{ p_key_id: 'k1' }])
    expect(notices()).toContain('The key has ended')
  })
})

describe('making a key', () => {
  it('only reading trips is ticked; for another company the routes are to be chosen', async () => {
    await mount()
    await press('api-key-new')
    expect(inBody('api-key-can-trips_read')!.querySelector('input')!.checked).toBe(true)
    expect(document.body.querySelectorAll('.permissions input:checked')).toHaveLength(1)
    expect(document.body.textContent).toContain('Keep drivers’ names and licence plates out of vehicle names.')
    expect(inBody('api-key-mail')!.textContent).toContain('all owners get an email')
    await type('api-key-name', 'Info boards')
    expect(saveOff()).toBe(true)
    await pick('api-key-user', 1)
    expect(inBody('api-key-other-hint')).not.toBeNull()
    expect(inBody('api-key-route-list')).not.toBeNull()
    expect(saveOff()).toBe(true)
    await pick('api-key-user', 0)
    expect(inBody('api-key-route-list')).toBeNull()
    expect(saveOff()).toBe(false)
  })

  it('shows the key once, copies it, and forgets it; it lands nowhere else', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map(m => vi.spyOn(console, m))
    await mount()
    answers.create_api_key = { data: { id: 'k9', key: SECRET }, error: null }
    await press('api-key-new')
    await type('api-key-name', '  Info   boards ')
    await pick('api-key-user', 0)
    await press('api-key-save')
    expect(callsOf('create_api_key')).toEqual([expect.objectContaining({ p_operator_id: OP, p_name: 'Info boards', p_all_routes: true, p_route_ids: [], p_permissions: ['trips:read'], p_expires_at: expect.stringMatching(/T14:59:59\.000Z$/) })])
    expect(inBody('api-key-secret')!.textContent).toBe(SECRET)
    // Not in a field: browsers keep those when a tab is restored.
    expect([...document.querySelectorAll('input, textarea')].some(i => (i as HTMLInputElement).value.includes(SECRET))).toBe(false)
    // Closing without a copy asks first.
    await press('api-key-done')
    expect(document.body.textContent).toContain('Close without copying the key?')
    ;[...document.querySelectorAll<HTMLButtonElement>('.v-overlay--active .v-card-actions button')].find(b => b.textContent === 'Cancel')!.click()
    await flushPromises()
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...globalThis.navigator, clipboard: { writeText } })
    await press('api-key-copy')
    expect(writeText).toHaveBeenCalledWith(SECRET)
    await press('api-key-done')
    // Gone at once, also while the dialog fades out.
    expect(inBody('api-key-secret')?.textContent ?? '').toBe('')
    const everywhere = [JSON.stringify(useNuxtApp().payload.state), JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }), location.href, logs.flatMap(l => l.mock.calls.map(c => inspect(c, { depth: 10 }))).join()]
    for (const place of everywhere) expect(place).not.toContain('5e5e5e')
    logs.forEach(l => l.mockRestore())
  })

  it('another operator was chosen while the server made the key: it is never shown', async () => {
    await mount()
    await press('api-key-new')
    await type('api-key-name', 'x')
    await pick('api-key-user', 0)
    let answer!: (v: unknown) => void
    rpc.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }))
    await press('api-key-save')
    useState<string | null>('operator-current').value = null
    await flushPromises()
    answer({ data: { id: 'k9', key: SECRET }, error: null })
    await flushPromises()
    expect(document.body.textContent).not.toContain(SECRET)
    expect(notices().join()).toContain('could not confirm whether the key was made')
  })

  it('says why the server refused', async () => {
    await mount()
    await press('api-key-new')
    await type('api-key-name', 'x')
    await pick('api-key-user', 0)
    answers.create_api_key = { data: null, error: { code: '54000', hint: 'limit:api_keys_per_operator:10', message: 'limit exceeded' } }
    await press('api-key-save')
    expect(notices().join()).toContain('You can have 10 working keys.')
    // Still open: nothing typed is lost.
    expect(inBody('api-key-save')).not.toBeNull()
    // The answer got lost: the key may exist, so the list is read again.
    answers.create_api_key = { data: null, error: { code: '', message: 'Failed to fetch' } }
    rpc.mockClear()
    await press('api-key-save')
    expect(notices().join()).toContain('could not confirm whether the key was made')
    expect(callsOf('list_api_keys')).toHaveLength(1)
  })
})

describe('changing a key', () => {
  it('says before saving that owners get an email, only when it gets more', async () => {
    await mount()
    await press('api-key-change')
    expect(inBody('api-key-mail')).toBeNull()
    await type('api-key-name', 'New name')
    expect(inBody('api-key-mail')).toBeNull()
    await pick('api-key-can-notices_draft')
    expect(inBody('api-key-mail')!.textContent).toContain('This lets the key do more. When you save, all owners get an email.')
    await pick('api-key-can-notices_draft')
    expect(inBody('api-key-mail')).toBeNull()
    await pick('api-key-routes', 0)
    expect(inBody('api-key-mail')).not.toBeNull()
    await press('api-key-save')
    // The version that was read, and the untouched end as it was stored.
    expect(callsOf('update_api_key')).toEqual([{ p_key_id: 'k1', p_updated_at: '2026-12-01T00:00:00.123456+00:00', p_name: 'New name', p_all_routes: true, p_route_ids: [], p_permissions: ['trips:read'], p_expires_at: `${END}T14:59:59+00:00` }])
  })

  it('someone else was first: nothing saved, the list is read again', async () => {
    await mount()
    await press('api-key-change')
    answers.update_api_key = { data: null, error: { code: 'BP409', message: 'someone else changed the key meanwhile' } }
    rpc.mockClear()
    await press('api-key-save')
    expect(notices().join()).toContain('Someone else changed this key first, so nothing was saved.')
    expect(callsOf('list_api_keys')).toHaveLength(1)
  })

  it('a key whose last route was deleted can still be renamed', async () => {
    keys = [key({ route_ids: [] })]
    await mount()
    expect(w.get('[data-testid="api-key-covers"]').text()).toBe('None (the chosen routes were deleted)')
    await press('api-key-change')
    expect(saveOff()).toBe(false)
  })
})

describe('replacing a key', () => {
  it('asks for a new end, not the old one, and when the old key ends', async () => {
    await mount()
    await press('api-key-replace')
    const end = inBody('api-key-end')!.querySelector('input')!
    expect(end.value).toBe(suggestedEnd(dateInTimeZone(new Date(), 'Asia/Tokyo')))
    expect(inBody('api-key-name')).toBeNull()
    await type('api-key-end', '2001-01-01')
    expect(saveOff()).toBe(true)
    await pick('api-key-no-end')
    await pick('api-key-old', 1)
    answers.replace_api_key = { data: { id: 'k9', key: SECRET }, error: null }
    await press('api-key-save')
    expect(callsOf('replace_api_key')).toEqual([{ p_key_id: 'k1', p_end_old_now: true, p_expires_at: undefined }])
    expect(inBody('api-key-secret')!.textContent).toBe(SECRET)
  })
})

describe('what a key did', () => {
  it('requests per day, and notices with their title', async () => {
    answers.api_key_usage = { data: [{ key_id: 'k1', day: '2026-12-25', requests: 5760 }, { key_id: 'other', day: '2026-12-24', requests: 1 }], error: null }
    const entry = { at: '2026-12-25T01:00:00Z', changes: null, key_id: 'k1', key_name: 'Lobby screen', notice_id: null, by_user_id: null, by_name: null }
    answers.api_key_log = { data: [
      { ...entry, id: 2, kind: 'notice_created', notice_id: 'n1' },
      { ...entry, id: 1, kind: 'changed', changes: ['permissions', 'expires_at'], by_name: 'Hanako' },
    ], error: null }
    await mount()
    await press('api-key-show-log')
    expect(inBody('api-key-usage')!.textContent).toContain('5,760')
    expect(inBody('api-key-usage')!.textContent).not.toContain('2026-12-24')
    const rows = [...document.querySelectorAll('[data-testid="api-key-event"]')].map(r => r.textContent)
    expect(rows[0]).toContain('Notice made with this key')
    expect(rows[0]).toContain('No service')
    expect(rows[1]).toContain('what it can do, end · By Hanako')
    expect(callsOf('api_key_log')).toEqual([expect.objectContaining({ p_operator_id: OP, p_key_id: 'k1' })])
  })
})
