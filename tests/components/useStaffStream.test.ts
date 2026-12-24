// buspilot-org/server#286: the staff stream's connect loop.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import type { StaffPart } from '../../app/utils/staffStream'

const refreshSession = vi.fn(async () => ({ data: {}, error: null }))
mockNuxtImport('useSupabaseClient', () => () => ({
  auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }), refreshSession },
}))
mockNuxtImport('useRuntimeConfig', () => () => ({ public: { engineUrl: 'https://engine.test', positionsUrl: '' }, app: { baseURL: '/' } }))

interface Open { url: string, auth: string | null, signal: AbortSignal, push: (text: string) => void, close: () => void }
let opened: Open[] = []
let answers: number[] = []

function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const status = answers.shift() ?? 200
  const signal = init?.signal as AbortSignal
  let ctrl!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({ start: (c) => { ctrl = c } })
  const enc = new TextEncoder()
  signal.addEventListener('abort', () => {
    try {
      ctrl.error(new DOMException('aborted', 'AbortError'))
    }
    catch { /* closed */ }
  })
  opened.push({
    url: String(input),
    auth: new Headers(init?.headers).get('Authorization'),
    signal,
    push: text => ctrl.enqueue(enc.encode(text)),
    close: () => ctrl.close(),
  })
  return Promise.resolve(new Response(status === 200 ? body : null, { status }))
}

let changes: [StaffPart[], boolean][] = []
const mounted: { unmount: () => void }[] = []
async function mountStream(role = 'owner') {
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = [{ role, operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00' } }]
  let live!: Ref<boolean>
  const wrapper = await mountSuspended(defineComponent({
    setup() {
      live = useStaffStream((parts, fresh) => changes.push([parts, fresh])).live
      return () => h('div')
    },
  }))
  mounted.push(wrapper)
  await flushPromises()
  return { wrapper, live: () => live.value }
}

const staff = (t: number, p: number, s: number) => `event: staff\ndata: {"topic":"staff:op1","v":1,"trips":${t},"positions":${p},"shifts":${s}}\n\n`

async function after(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await flushPromises()
}

describe('useStaffStream', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.stubGlobal('fetch', vi.fn(fakeFetch))
    opened = []
    answers = []
    changes = []
    refreshSession.mockClear()
  })
  afterEach(() => {
    // A stream left open would keep connecting in the next test.
    for (const w of mounted.splice(0)) w.unmount()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    useState<string | null>('operator-current').value = null
  })

  it('opens the operator\'s topic with the token; everything at first, then what moved; closes on unmount', async () => {
    const { wrapper, live } = await mountStream()
    expect(opened).toHaveLength(1)
    expect(opened[0]!.url).toBe('https://engine.test/v1/live/stream?topics=staff%3Aop1')
    expect(opened[0]!.auth).toBe('Bearer tok')
    // An event split over two chunks.
    opened[0]!.push(': ping\n\nretry: 5000\n\nevent: staff\ndata: {"topic":"staff:op1","v":1,')
    opened[0]!.push('"trips":0,"positions":0,"shifts":0}\n\n')
    await flushPromises()
    expect(changes).toEqual([[['trips', 'positions', 'shifts', 'feed', 'messages'], true]])
    expect(live()).toBe(true)
    opened[0]!.push(staff(0, 1, 0))
    await flushPromises()
    expect(changes.at(-1)).toEqual([['positions'], false])
    mounted.splice(mounted.indexOf(wrapper), 1)
    wrapper.unmount()
    await flushPromises()
    expect(opened[0]!.signal.aborted).toBe(true)
    await after(10 * 60_000)
    expect(opened).toHaveLength(1)
  })

  it('a dead connection (no ping for 45 s) is closed and opened again', async () => {
    const { live } = await mountStream()
    opened[0]!.push(staff(0, 0, 0))
    await flushPromises()
    await after(45_000)
    expect(opened[0]!.signal.aborted).toBe(true)
    expect(live()).toBe(false)
    await after(10_000)
    expect(opened).toHaveLength(2)
  })

  it('401: a fresh session, then again; 404 or 400: no more tries for this operator', async () => {
    answers = [401, 404]
    await mountStream()
    await after(7_000)
    expect(refreshSession).toHaveBeenCalledTimes(1)
    expect(opened).toHaveLength(2)
    await after(10 * 60_000)
    expect(opened).toHaveLength(2)
  })

  it('backs off when the engine cannot be reached, up to 3 minutes', async () => {
    answers = Array.from({ length: 9 }, () => 503)
    await mountStream()
    // 5, 10, 20, 40, 80, 160, 180 s (±20 %).
    await after(6_000)
    expect(opened).toHaveLength(2)
    await after(12_000)
    expect(opened).toHaveLength(3)
    await after(10 * 60_000)
    // 8 with the plain waits; up to 9 when they come out short.
    expect(opened.length).toBeLessThanOrEqual(9)
  })

  it('connects at once when the browser is back online (office#11)', async () => {
    answers = [503, 503, 503]
    await mountStream()
    await after(20_000)
    const tries = opened.length
    window.dispatchEvent(new Event('online'))
    await after(1_000)
    expect(opened).toHaveLength(tries + 1)
  })

  it('stays closed after a refusal when back online', async () => {
    answers = [404]
    await mountStream()
    window.dispatchEvent(new Event('online'))
    await after(10_000)
    expect(opened).toHaveLength(1)
  })

  it('not for drivers', async () => {
    await mountStream('driver')
    await after(60_000)
    expect(opened).toHaveLength(0)
  })
})
