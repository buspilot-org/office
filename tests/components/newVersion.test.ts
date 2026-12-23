// office#80: the bar that offers a reload once a newer build is deployed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { VLayout } from 'vuetify/components'
import NewVersionBar from '~/components/NewVersionBar.vue'
import { watchForNewVersion } from '~/plugins/new-version.client'

const { reload } = vi.hoisted(() => ({ reload: vi.fn() }))
mockNuxtImport('reloadNuxtApp', () => reload)

afterEach(() => {
  useNewVersion().value = false
  reload.mockReset()
  vi.unstubAllGlobals()
})

// The plugin with its own hook registry, so the test app's Nuxt hooks (and
// Nuxt's reload-on-navigation) are untouched. Fake timers drive its checks.
const started: Array<Record<string, (arg?: unknown) => unknown>> = []
async function startPlugin() {
  const nuxtApp = useNuxtApp()
  const hooks: Record<string, (arg?: unknown) => unknown> = {}
  const called: unknown[] = []
  const fake = {
    ...nuxtApp,
    hook: (name: string, fn: (arg?: unknown) => unknown) => (hooks[name] = fn),
    callHook: async (name: string, arg: unknown) => {
      called.push(arg)
      await hooks[name]?.(arg)
    },
  }
  watchForNewVersion(fake as never)
  started.push(hooks)
  return { hooks, called }
}

function latestJson(body: unknown) {
  const fetch = vi.fn(async () => ({ ok: true, json: async () => body }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

const current = () => useRuntimeConfig().app.buildId
const TEN_MINUTES = 600_000

describe('new-version plugin', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(async () => {
    // The hook ends each plugin's interval and listener.
    for (const hooks of started.splice(0)) await hooks['app:manifest:update']?.()
    useNewVersion().value = false
    vi.useRealTimers()
  })

  it('marks a new version when Nuxt finds a newer build', async () => {
    latestJson({ id: current() })
    const { hooks } = await startPlugin()
    expect(useNewVersion().value).toBe(false)
    await hooks['app:manifest:update']?.({ id: 'next', timestamp: 1 })
    expect(useNewVersion().value).toBe(true)
  })

  it('checks latest.json every 10 minutes and stops once a newer build is there', async () => {
    const fetch = latestJson({ id: current(), timestamp: 1 })
    const { called } = await startPlugin()
    await vi.advanceTimersByTimeAsync(TEN_MINUTES - 1)
    expect(fetch).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(fetch).toHaveBeenCalledOnce()
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toMatch(/\/_nuxt\/builds\/latest\.json\?\d+$/)
    expect(useNewVersion().value).toBe(false)

    // A deploy: no builds/meta file needed, only the id.
    fetch.mockImplementation(async () => ({ ok: true, json: async () => ({ id: 'next-build', timestamp: 5 }) }))
    await vi.advanceTimersByTimeAsync(TEN_MINUTES)
    expect(called).toEqual([{ id: 'next-build', timestamp: 5 }])
    expect(useNewVersion().value).toBe(true)

    await vi.advanceTimersByTimeAsync(3 * TEN_MINUTES)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('checks when the tab comes back into view, at most once a minute', async () => {
    const fetch = latestJson({ id: current() })
    await startPlugin()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(fetch).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(61_000)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(0)
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('checks latest.json at once after a chunk fails to load', async () => {
    const fetch = latestJson({ id: 'next-build', timestamp: 5 })
    const { hooks, called } = await startPlugin()
    hooks['app:chunkError']?.({ error: new TypeError('Failed to fetch dynamically imported module') })
    await vi.advanceTimersByTimeAsync(0)
    expect(fetch).toHaveBeenCalledOnce()
    expect(called).toEqual([{ id: 'next-build', timestamp: 5 }])
    expect(useNewVersion().value).toBe(true)

    // Already showing: no more requests.
    hooks['app:chunkError']?.({ error: new Error('again') })
    await vi.advanceTimersByTimeAsync(0)
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('does not claim a new version when the chunk failed for another reason', async () => {
    // Same build still deployed (a network hiccup).
    latestJson({ id: current(), timestamp: 5 })
    let { hooks } = await startPlugin()
    hooks['app:chunkError']?.({ error: new Error('x') })
    await vi.advanceTimersByTimeAsync(0)
    expect(useNewVersion().value).toBe(false)

    // Offline.
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    }))
    ;({ hooks } = await startPlugin())
    hooks['app:chunkError']?.({ error: new Error('x') })
    await vi.advanceTimersByTimeAsync(0)
    expect(useNewVersion().value).toBe(false)

    // The single-page fallback's index.html instead of JSON.
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => {
      throw new SyntaxError('Unexpected token <')
    } })))
    ;({ hooks } = await startPlugin())
    hooks['app:chunkError']?.({ error: new Error('x') })
    await vi.advanceTimersByTimeAsync(0)
    expect(useNewVersion().value).toBe(false)
  })
})

// A system bar needs a Vuetify layout around it, as in the app's layouts.
const InLayout = defineComponent({ render: () => h(VLayout, () => h(NewVersionBar)) })

describe('NewVersionBar', () => {
  it('is hidden while the running build is the latest', async () => {
    const wrapper = await mountSuspended(InLayout)
    expect(wrapper.find('[data-testid="new-version-bar"]').exists()).toBe(false)
  })

  it('does not offer the reload while offline (office#11)', async () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const wrapper = await mountSuspended(InLayout)
    useNewVersion().value = true
    await nextTick()
    expect(wrapper.find('[data-testid="new-version-reload"]').attributes('disabled')).toBeDefined()
    onLine.mockRestore()
    window.dispatchEvent(new Event('online'))
    await nextTick()
    expect(wrapper.find('[data-testid="new-version-reload"]').attributes('disabled')).toBeUndefined()
  })

  it('offers a reload and reloads only when asked', async () => {
    const wrapper = await mountSuspended(InLayout)
    useNewVersion().value = true
    await nextTick()
    const bar = wrapper.find('[data-testid="new-version-bar"]')
    expect(bar.exists()).toBe(true)
    expect(wrapper.find('[role="status"] [data-testid="new-version-bar"]').exists()).toBe(true)
    expect(bar.text()).toContain('A new version of Office is available.')
    expect(reload).not.toHaveBeenCalled()
    await wrapper.find('[data-testid="new-version-reload"]').trigger('click')
    expect(reload).toHaveBeenCalledWith({ force: true })
  })
})
