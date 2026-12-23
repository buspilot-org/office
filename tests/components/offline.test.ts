// office#11: the bar while offline, and what happens when the connection is back.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { VLayout } from 'vuetify/components'
import OfflineBar from '~/components/OfflineBar.vue'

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
  async function mountLoader(load: () => Promise<void>, options?: { retryOnline?: boolean }) {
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
  afterEach(() => {
    useState<string | null>('operator-current').value = null
  })

  it('loads again when the last load failed, and only then', async () => {
    const load = vi.fn(async () => {})
    load.mockRejectedValueOnce(new Error('Failed to fetch'))
    const wrapper = await mountLoader(load)
    expect(load).toHaveBeenCalledTimes(1)
    go(false)
    go(true)
    await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS)
    expect(load).toHaveBeenCalledTimes(2)
    // It worked: another drop reads nothing (a form may be filled in).
    go(false)
    go(true)
    await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS)
    expect(load).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('leaves it to pages that read by themselves', async () => {
    const load = vi.fn(async () => {
      throw new Error('Failed to fetch')
    })
    const wrapper = await mountLoader(load, { retryOnline: false })
    go(true)
    await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS)
    expect(load).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })
})
