// News: which posts came through the public API, and the drafts that wait
// for a person (office#209).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import NewsPage from '~/pages/news.vue'
import { type Call, fakeSupabase } from './fakeSupabase'

if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

const post = (id: string, title: string, extra: object = {}) => ({
  id, title: { en: title }, body: { en: `${title} body` }, category: 'general', audience_id: null, route_id: null, published_at: null, expires_at: null, send_push: false, created_at: '2026-12-25T01:00:00+00:00', updated_at: 'v1', api_notice: null, ...extra,
})
const fromApi = post('n1', 'Snow', { api_notice: { key_name: 'Weather desk' } })
let waiting: object[]
let fake: ReturnType<typeof fakeSupabase>
const has = (ops: Call[], op: string, first: string) => ops.some(o => o.op === op && String(o.args[0]).includes(first))
mockNuxtImport('useSupabaseClient', () => () => fake.client)

let w: Awaited<ReturnType<typeof mountSuspended>>
beforeEach(() => {
  waiting = [fromApi]
  fake = fakeSupabase((table, ops) => {
    if (table !== 'post') return []
    if (has(ops, 'single', '') || ops.some(o => o.op === 'single')) return fromApi
    return has(ops, 'select', 'api_notice!inner') ? waiting : [fromApi, post('n2', 'Written here')]
  })
  forgetReferences()
  useState('operator-memberships').value = [{ role: 'editor', operator: { id: 'op1', slug: 'demo', name: { en: 'Demo' }, timezone: 'Asia/Tokyo', languages: ['en'], branding: {}, default_visibility: 'invited_eta', updated_at: 'v1' } }]
  useState<string | null>('operator-current').value = 'op1'
})
afterEach(() => {
  w.unmount()
  document.body.innerHTML = ''
})

describe('posts from the API', () => {
  it('waiting drafts are on top, with the key that sent them, and open to be read', async () => {
    w = await mountSuspended(NewsPage)
    await flushPromises()
    const top = w.get('[data-testid="posts-waiting"]')
    expect(top.text()).toContain('1 draft is waiting to be published')
    expect(top.text()).toContain('API: Weather desk')
    // Only unpublished ones, whatever their age.
    const query = fake.calls.filter(c => c.table === 'post')
    expect(query.some(c => c.op === 'is' && c.args[0] === 'published_at' && c.args[1] === null)).toBe(true)
    // Never every column of api_notice: the server refuses that.
    expect(query.filter(c => c.op === 'select').every(c => !String(c.args[0]).includes('api_notice(*)'))).toBe(true)
    await w.get('[data-testid="post-read"]').trigger('click')
    await flushPromises()
    expect(document.querySelector('[data-testid="post-api"]')!.textContent).toContain('Weather desk')
    expect(document.querySelector('[data-testid="post-release"]')).not.toBeNull()
  })

  it('the list names the key only for posts that came through the API', async () => {
    waiting = []
    w = await mountSuspended(NewsPage)
    await flushPromises()
    expect(w.find('[data-testid="posts-waiting"]').exists()).toBe(false)
    const rows = w.get('[data-testid="posts-table"]').findAll('tbody tr')
    expect(rows[0]!.text()).toContain('API: Weather desk')
    expect(rows[1]!.find('[data-testid="post-from-api"]').exists()).toBe(false)
  })
})
