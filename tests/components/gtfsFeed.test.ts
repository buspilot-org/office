// The published timetable file on the "Timetable data" page (office#32).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import GtfsFeedCard from '~/components/GtfsFeedCard.vue'
import GtfsPage from '~/pages/gtfs.vue'
import type { StaffPart } from '~/utils/staffStream'
import { fakeSupabase } from './fakeSupabase'

let fake = fakeSupabase()
let announce: (parts: StaffPart[], fresh: boolean) => void = () => {}
const live = { value: true }
mockNuxtImport('useSupabaseClient', () => () => fake.client)
mockNuxtImport('useStaffStream', () => (onChange: typeof announce) => {
  announce = onChange
  return { live }
})

const NOW = Date.parse('2026-12-24T05:00:00Z')
const row = { status: 'ok', checked_at: '2026-12-24T04:12:49Z', problems: [], findings: [], version: 'v1', published_at: '2026-12-24T04:12:49Z', ends_on: '2027-03-24' }
const publication = { enabled: true, feed_code: 'abcd234', updated_at: '2026-12-24T04:07:00Z' }
let feed: Record<string, unknown> | null = null
let settings: typeof publication | null = publication
let usage: { data: unknown, error: { message: string } | null } = { data: null, error: null }
const noPlan = { data: { plan: 'free', limited: true, entitlements: { gtfs_publishing: false }, vehicles_counted_today: 0, days_used_this_month: 0, today: '2026-12-24' }, error: null }

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  live.value = true
  feed = row
  settings = publication
  usage = { data: null, error: null }
  fake = fakeSupabase(table => (table === 'gtfs_feed' ? feed : table === 'gtfs_publication' ? settings : table === 'trip_pattern' ? [{ id: 'p1', route_id: 'r1' }] : []))
  fake.client.rpc = vi.fn(async () => usage) as never
  useState<unknown[]>('notices').value = []
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja', 'en'], branding: {}, default_visibility: 'public', updated_at: 'x' } }]
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

async function card(props: Record<string, unknown> = {}) {
  const w = await mountSuspended(GtfsFeedCard, { props: { base: 'https://feeds.example.org', savedAt: null, ...props } as never })
  await flushPromises()
  return w
}
type Card = Awaited<ReturnType<typeof card>>
const state = (w: Card) => w.find('[data-testid="gtfs-feed-state"]').text()
const has = (w: Card, id: string) => w.find(`[data-testid="gtfs-feed-${id}"]`).exists()
// The test router renders no href.
const links = (w: Card) => w.findComponent('[data-testid="gtfs-feed-errors"]').findAllComponents({ name: 'VListItem' }).map(i => i.props('to')).filter(Boolean)
const reads = () => fake.calls.filter(c => c.table === 'gtfs_feed' && c.op === 'select').length

describe('the file', () => {
  it('online: since when, until when, and the address to copy', async () => {
    const w = await card()
    expect(state(w)).toBe('Your file is online. Last updated 2026-12-24 13:12, with the timetable up to 2027-03-24.')
    expect((w.find('[data-testid="gtfs-feed-address"] input').element as HTMLInputElement).value).toBe('https://feeds.example.org/abcd234/gtfs.zip')
    const writeText = vi.fn(async () => {})
    const clipboard = vi.spyOn(navigator, 'clipboard', 'get').mockReturnValue({ writeText } as never)
    await w.find('[data-testid="gtfs-feed-copy"]').trigger('click')
    await flushPromises()
    clipboard.mockRestore()
    expect(writeText).toHaveBeenCalledWith('https://feeds.example.org/abcd234/gtfs.zip')
    expect(JSON.stringify(useState('notices').value)).toContain('Address copied')
    // Only the columns staff may read.
    expect(fake.calls.find(c => c.table === 'gtfs_feed' && c.op === 'select')?.args[0]).toBe('status, checked_at, problems, findings, version, published_at, ends_on')
  })

  it('no address while there is no file', async () => {
    feed = null
    const w = await card()
    expect([state(w).startsWith('The file is being prepared'), has(w, 'address')]).toEqual([true, false])
    settings = null
    const off = await card()
    expect([state(off), has(off, 'address')]).toEqual(['Publishing is off. No file is online.', false])
  })

  it('switched off, or no longer in the plan: no address, also while the file is still there', async () => {
    settings = { ...publication, enabled: false, updated_at: '2026-12-24T04:55:00Z' }
    const off = await card()
    expect([state(off).startsWith('The file is being removed'), has(off, 'address')]).toEqual([true, false])
    settings = publication
    usage = noPlan
    const ended = await card()
    expect([state(ended).startsWith('The file is being removed'), has(ended, 'address')]).toEqual([true, false])
    feed = null
    expect(state(await card())).toContain('Your plan does not include publishing')
  })

  it('a removal that takes too long is not called a matter of seconds', async () => {
    settings = { ...publication, enabled: false }
    expect(state(await card())).toContain('may still be online')
  })

  it('the plan could not be read: no state', async () => {
    usage = { data: null, error: { message: 'no plan' } }
    const w = await card()
    expect([w.text().includes('no plan'), has(w, 'state')]).toEqual([true, false])
  })

  it('blocked: what to fix, with links, and whether the earlier file is online', async () => {
    feed = { ...row, status: 'blocked', problems: [
      { code: 'stop-no-reading', severity: 'error', id: 's1', name: '駅前' },
      { code: 'pattern-time-backwards', severity: 'error', id: 'p1', name: '朝' },
      { code: 'pattern-too-short', severity: 'warning', id: 'p9', name: '夕' },
    ] }
    const w = await card()
    expect(state(w)).toContain('The earlier file of 2026-12-24 13:12 is still online.')
    expect(has(w, 'address')).toBe(true)
    const errors = w.find('[data-testid="gtfs-feed-errors"]')
    expect(errors.text()).toContain('Names, readings or fares are missing')
    expect(errors.text()).not.toContain('夕')
    expect(links(w)).toEqual(['/routes/r1'])
    expect(w.find('[data-testid="gtfs-feed-hints"]').text()).toContain('Worth improving (1)')
    feed = { ...feed, version: null, published_at: null }
    const first = await card()
    expect(state(first)).toContain('No file is online at the moment.')
    expect(has(first, 'address')).toBe(false)
  })

  it('an error only the validators found is for the Buspilot team', async () => {
    feed = { ...row, status: 'blocked', findings: [{ code: 'x', severity: 'error', count: 1 }] }
    const w = await card()
    expect(links(w)).toEqual([])
    expect(w.find('[data-testid="gtfs-feed-errors"]').text()).toContain('let the Buspilot team know')
    expect(has(w, 'details')).toBe(true)
  })

  it('says when the file is no longer checked', async () => {
    feed = { ...row, checked_at: '2026-12-23T02:59:00Z' }
    expect(has(await card(), 'stale')).toBe(true)
    feed = row
    expect(has(await card(), 'stale')).toBe(false)
  })

  it('not loaded: says so, and never that nothing is online', async () => {
    fake.client.from = (() => {
      throw new Error('boom')
    }) as never
    const w = await card()
    expect(w.text()).toContain('boom')
    expect(has(w, 'state')).toBe(false)
  })
})

describe('updates by itself', () => {
  const pass = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms)
    await flushPromises()
  }
  it('reads when a new build is announced, not for other changes', async () => {
    feed = null
    const w = await card()
    expect(reads()).toBe(1)
    announce(['trips', 'positions'], false)
    await pass(10_000)
    expect(reads()).toBe(1)
    feed = row
    announce(['feed'], false)
    announce(['feed'], false)
    await pass(2_000)
    expect(reads()).toBe(2)
    expect(state(w)).toContain('Your file is online')
    w.unmount()
  })
  it('without the stream every minute, with it every five, as while off', async () => {
    const w = await card()
    await pass(4 * 60_000)
    expect(reads()).toBe(1)
    await pass(60_000)
    expect(reads()).toBe(2)
    live.value = false
    await pass(3 * 60_000)
    expect(reads()).toBe(5)
    w.unmount()
    feed = null
    settings = null
    const off = await card()
    const before = reads()
    await pass(10 * 60_000)
    expect(reads()).toBe(before + 2)
    off.unmount()
  })
  it('saved, but not read: the error, not what was true before', async () => {
    const w = await card()
    usage = { data: null, error: { message: 'no plan' } }
    await w.setProps({ savedAt: '2026-12-24T05:00:00Z' } as never)
    await flushPromises()
    expect([w.text().includes('no plan'), has(w, 'state'), has(w, 'address')]).toEqual([true, false, false])
    w.unmount()
  })
  it('a colleague switched it off, or on: the announced change shows it', async () => {
    const w = await card()
    feed = null
    settings = { ...publication, enabled: false }
    announce(['feed'], false)
    await pass(2_000)
    expect(state(w)).toBe('Publishing is off. No file is online.')
    feed = row
    settings = publication
    announce(['feed'], false)
    await pass(2_000)
    expect([state(w).startsWith('Your file is online'), has(w, 'address')]).toEqual([true, true])
    w.unmount()
  })
  it('while a file is being prepared every minute, also with the stream; not offline or hidden, nor after leaving', async () => {
    feed = null
    const w = await card()
    await pass(60_000)
    expect(reads()).toBe(2)
    const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await pass(2 * 60_000)
    offline.mockRestore()
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    await pass(2 * 60_000)
    expect(reads()).toBe(2)
    hidden.mockRestore()
    announce(['feed'], false)
    w.unmount()
    await pass(5 * 60_000)
    expect(reads()).toBe(2)
  })
  it('reads at once when the stream is back, unless it just did', async () => {
    const w = await card()
    announce([], true)
    await pass(0)
    expect(reads()).toBe(1)
    await pass(10_000)
    announce([], true)
    await pass(0)
    expect(reads()).toBe(2)
    w.unmount()
  })
  it('reads soon after the settings were saved', async () => {
    const w = await card()
    settings = { ...publication, enabled: false, updated_at: '2026-12-24T05:00:00Z' }
    await w.setProps({ savedAt: '2026-12-24T05:00:00Z' } as never)
    await flushPromises()
    expect(state(w)).toContain('being removed')
    feed = null
    await pass(2_000)
    expect(state(w)).toBe('Publishing is off. No file is online.')
    w.unmount()
  })
})

describe('the page', () => {
  afterEach(() => {
    useRuntimeConfig().public.feedsUrl = ''
  })
  it('shows the file only with an address configured, and the old notice otherwise', async () => {
    fake.client.rpc = vi.fn((name: string) => {
      const page = { order: () => page, range: async () => ({ data: [], error: null }) }
      return name === 'gtfs_export_preview' ? page : Promise.resolve({ data: null, error: null })
    }) as never
    const without = await mountSuspended(GtfsPage)
    await flushPromises()
    expect([without.find('[data-testid="gtfs-feed"]').exists(), without.find('[data-testid="gtfs-not-yet"]').exists()]).toEqual([false, true])
    useRuntimeConfig().public.feedsUrl = 'https://feeds.example.org/'
    const w = await mountSuspended(GtfsPage)
    await flushPromises()
    expect([w.find('[data-testid="gtfs-feed"]').exists(), w.find('[data-testid="gtfs-not-yet"]').exists()]).toEqual([true, false])
    expect(w.text()).toContain('cannot be taken back')
  })
})
