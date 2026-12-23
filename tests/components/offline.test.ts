// office#11: the bar while offline, and what happens when the connection is back.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { VLayout } from 'vuetify/components'
import OfflineBar from '~/components/OfflineBar.vue'

const api = vi.hoisted(() => ({ session: null as { user: { id: string } } | null, load: vi.fn() }))
mockNuxtImport('useSupabaseClient', () => () => ({ auth: { getSession: async () => ({ data: { session: api.session } }) } }))
mockNuxtImport('useOperator', () => () => ({ currentId: useState<string | null>('operator-current', () => null), load: api.load }))

let online = true
function go(state: boolean) {
  online = state
  window.dispatchEvent(new Event(state ? 'online' : 'offline'))
}

beforeEach(() => {
  online = true
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const InLayout = defineComponent({ render: () => h(VLayout, () => h(OfflineBar)) })
const BAR = '[role="status"] [data-testid="offline-bar"]'

describe('OfflineBar', () => {
  it('shows after two seconds offline and goes away when back online', async () => {
    const wrapper = await mountSuspended(InLayout)
    vi.useFakeTimers()
    go(false)
    await vi.advanceTimersByTimeAsync(1_900)
    expect(wrapper.find(BAR).exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(200)
    expect(wrapper.find(BAR).text()).toContain('No internet connection.')
    go(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(wrapper.find(BAR).exists()).toBe(false)
    wrapper.unmount()
  })

  it('stays away for a short drop', async () => {
    const wrapper = await mountSuspended(InLayout)
    vi.useFakeTimers()
    go(false)
    await vi.advanceTimersByTimeAsync(1_000)
    go(true)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(wrapper.find(BAR).exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('useOperatorLoader back online', () => {
  async function mountLoader(load: () => Promise<void>, options?: { backOnline?: 'reload' | 'ifEmpty' | 'own' }) {
    useState<string | null>('operator-current').value = 'op-a'
    const wrapper = await mountSuspended(defineComponent({
      setup() {
        useOperatorLoader(load, options)
        return () => h('div')
      },
    }))
    vi.useFakeTimers()
    return wrapper
  }
  const drop = () => {
    go(false)
    go(true)
  }
  const failed = () => Promise.reject(new Error('Failed to fetch'))
  afterEach(() => {
    useState<string | null>('operator-current').value = null
  })

  it('loads again once', async () => {
    const load = vi.fn(async () => {})
    const wrapper = await mountLoader(load)
    drop()
    await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS)
    expect(load).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(load).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('tries a few times while the load fails, then stops', async () => {
    const load = vi.fn(failed)
    const wrapper = await mountLoader(load)
    drop()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(load).toHaveBeenCalledTimes(1 + 4)
    wrapper.unmount()
  })

  it('leaves a page with filled form fields alone, but loads one that is still empty', async () => {
    const load = vi.fn(async () => {})
    load.mockImplementationOnce(failed)
    const wrapper = await mountLoader(load, { backOnline: 'ifEmpty' })
    drop()
    await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS)
    expect(load).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(60_000)
    drop()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(load).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('does nothing for pages that read by themselves, after unmount, or when the connection drops again', async () => {
    const own = vi.fn(failed)
    const ownPage = await mountLoader(own, { backOnline: 'own' })
    const load = vi.fn(async () => {})
    vi.useRealTimers()
    const page = await mountLoader(load)
    go(true)
    go(false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(load).toHaveBeenCalledTimes(1)
    go(true)
    page.unmount()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(load).toHaveBeenCalledTimes(1)
    expect(own).toHaveBeenCalledTimes(1)
    ownPage.unmount()
  })
})

describe('Office opened while offline', () => {
  it('reads the operators once the session and the connection are there, then stops', async () => {
    const current = useState<string | null>('operator-current')
    current.value = null
    api.session = null
    api.load.mockReset()
    api.load.mockRejectedValueOnce(new Error('Failed to fetch')).mockImplementation(async () => {
      current.value = 'op-a'
    })
    const wrapper = await mountSuspended(defineComponent({
      setup() {
        useOperatorBackOnline()
        return () => h('div')
      },
    }))
    vi.useFakeTimers()
    go(false)
    go(true)
    await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS)
    expect(api.load).not.toHaveBeenCalled()
    api.session = { user: { id: 'user-1' } }
    await vi.advanceTimersByTimeAsync(10_000)
    expect(api.load).toHaveBeenCalledTimes(2)
    expect(api.load).toHaveBeenLastCalledWith('user-1')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(api.load).toHaveBeenCalledTimes(2)
    current.value = null
    wrapper.unmount()
  })
})
