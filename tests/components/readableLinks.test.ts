// Readable links (office#212, server#71): the owner's switch and name in the
// settings, and the addresses on a public route's page.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import ReadableLinksCard from '~/components/ReadableLinksCard.vue'
import ReadableLinksSettings from '~/components/ReadableLinksSettings.vue'
import { fakeSupabase } from './fakeSupabase'

// Vuetify overlays read window.visualViewport, which happy-dom lacks.
if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

const OP = 'd0000000-0000-4000-8000-000000000001'
let rows: Record<string, unknown> = {}
const errors: Record<string, { message: string, code?: string }> = {}
const { client, calls } = fakeSupabase((table: string) => table in rows ? rows[table] : [], errors)
const rpc = client.rpc as unknown as ReturnType<typeof vi.fn>
mockNuxtImport('useSupabaseClient', () => () => client)

const name = (n: string, state = 'approved', day = 1) => ({ name: n, state, created_at: `2026-12-0${day}T00:00:00Z` })
const answer = (data: string) => rpc.mockResolvedValue({ data, error: null })
const inBody = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`)
const notices = () => useState<{ text: string }[]>('notices').value.map(n => n.text)

let w: Awaited<ReturnType<typeof mountSuspended>>
beforeEach(() => {
  rows = {}
  for (const k of Object.keys(errors)) Reflect.deleteProperty(errors, k)
  calls.length = 0
  rpc.mockReset()
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: OP, slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: 'v1' } }]
  useState<string | null>('operator-current').value = OP
  useState('notices').value = []
})
afterEach(() => {
  w.unmount()
  document.body.innerHTML = ''
})

describe('settings', () => {
  const mount = async (link: unknown, names: unknown[] = []) => {
    rows.readable_link = link
    rows.readable_link_name = names
    w = await mountSuspended(ReadableLinksSettings)
    await flushPromises()
  }
  const field = () => w.get<HTMLInputElement>('[data-testid="readable-link-name"] input')
  const save = () => w.get<HTMLButtonElement>('[data-testid="readable-links-save"]')

  it('is off to begin with, shows an example, and switches on with the name as the server reads it', async () => {
    await mount(null)
    expect(w.find('[data-testid="readable-links-state"]').exists()).toBe(false)
    expect(w.find('[data-testid="readable-links-off"]').exists()).toBe(false)
    expect(w.get('[data-testid="readable-link-example"]').text()).toBe('buspilot.org/s/hotel-sakura/lobby')
    expect(save().element.disabled).toBe(true)
    await field().setValue(' Kitano-Hotel ')
    expect(w.get('[data-testid="readable-link-example"]').text()).toBe('buspilot.org/s/kitano-hotel/lobby')
    answer('on')
    rows.readable_link = { enabled: true, name: 'kitano-hotel' }
    rows.readable_link_name = [name('kitano-hotel')]
    await save().trigger('click')
    await flushPromises()
    expect(rpc).toHaveBeenCalledWith('set_readable_links', { p_operator_id: OP, p_enabled: true, p_name: 'kitano-hotel' })
    expect(w.get('[data-testid="readable-links-state"]').text()).toContain('In use')
  })

  it('says what is wrong with a name before asking', async () => {
    await mount(null)
    await field().setValue('ホテル')
    expect(w.text()).toContain('Use 3 to 40 letters')
    expect(save().element.disabled).toBe(true)
  })

  it('a name that cannot be had: one plain sentence, nothing reloaded, gone when typing on', async () => {
    await mount({ enabled: true, name: 'first' }, [name('first')])
    await field().setValue('taken-name')
    answer('unavailable')
    calls.length = 0
    await save().trigger('click')
    await flushPromises()
    expect(w.text()).toContain('This name is not available. Please choose another one.')
    expect(calls).toEqual([])
    await field().setValue('taken-name2')
    expect(w.text()).not.toContain('not available')
    answer('no_public_route')
    await save().trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Make a route public first.')
    await field().setValue('taken-name3')
    answer('too_many')
    await save().trigger('click')
    await flushPromises()
    expect(w.text()).toContain('You cannot choose a new name at the moment.')
  })

  it('a name that waits, with an earlier one that works', async () => {
    await mount({ enabled: true, name: 'kobe' }, [name('kobe', 'waiting', 2), name('first')])
    const state = w.get('[data-testid="readable-links-state"]').text()
    expect(state).toContain('Buspilot is checking “kobe”')
    expect(state).toContain('Until then, addresses with your earlier name work.')
    expect(w.get('[data-testid="readable-links-earlier"]').text()).toContain('first')
  })

  it('a name the team took away', async () => {
    await mount({ enabled: true, name: 'gone' }, [name('gone', 'refused')])
    expect(w.get('[data-testid="readable-links-state"]').text()).toContain('“gone” can no longer be used')
  })

  it('asks before switching off and says what goes on working', async () => {
    await mount({ enabled: true, name: 'first' }, [name('first')])
    await w.get('[data-testid="readable-links-off"]').trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('QR codes for public places and the short addresses go on working.')
    expect(rpc).not.toHaveBeenCalled()
    answer('off')
    rows.readable_link = { enabled: false, name: 'first' }
    ;[...document.querySelectorAll<HTMLButtonElement>('.v-overlay--active .v-card-actions button')].at(-1)!.click()
    await flushPromises()
    expect(rpc).toHaveBeenCalledWith('set_readable_links', { p_operator_id: OP, p_enabled: false })
    expect(field().element.value).toBe('first')
    expect(save().text()).toBe('Start using this name')
    expect(save().element.disabled).toBe(false)
  })

  it('says so when it cannot be loaded', async () => {
    errors.readable_link = { message: 'no' }
    await mount(null)
    expect(w.find('[data-testid="readable-links-failed"]').exists()).toBe(true)
  })
})

describe('a route\'s addresses', () => {
  const stops = [{ id: 's1', name: { ja: 'ロビー', en: 'Lobby' } }, { id: 's2', name: { ja: '駅', en: 'Station' } }]
  const mount = async (visibility = 'public', active = true) => {
    w = await mountSuspended(ReadableLinksCard, { props: { routeId: 'r1', routeName: { ja: '空港線', en: 'Airport' }, stops, visibility, active } })
    await flushPromises()
  }
  beforeEach(() => {
    rows = {
      readable_link: { enabled: true, name: 'hotel-sakura' },
      readable_link_name: [name('hotel-sakura')],
      route: { slug: 'airport' },
      stop: [{ id: 's2', slug: 'station' }, { id: 's1', slug: 'lobby' }],
    }
  })

  it('lists the route and its stops in order, and copies the full address', async () => {
    await mount()
    const items = w.findAll('.v-list-item').map(i => i.text())
    expect(items[0]).toContain('buspilot.org/r/hotel-sakura/airport')
    expect(items[1]).toContain('buspilot.org/s/hotel-sakura/lobby')
    expect(items[2]).toContain('buspilot.org/s/hotel-sakura/station')
    const writeText = vi.fn(async () => {})
    vi.stubGlobal('navigator', { ...globalThis.navigator, clipboard: { writeText } })
    await w.get('[data-testid="readable-s1"] [data-testid="readable-copy"]').trigger('click')
    await flushPromises()
    vi.unstubAllGlobals()
    expect(writeText).toHaveBeenCalledWith('https://buspilot.org/s/hotel-sakura/lobby')
    expect(notices()).toContain('Address copied')
  })

  it('shows nothing for a route that is not public, or while the operator has them off', async () => {
    await mount('invited_map')
    expect(w.find('[data-testid="readable-addresses"]').exists()).toBe(false)
    expect(calls).toEqual([])
    w.unmount()
    await mount('public', false)
    expect(w.find('[data-testid="readable-addresses"]').exists()).toBe(false)
    w.unmount()
    rows.readable_link = { enabled: false, name: 'hotel-sakura' }
    await mount()
    expect(w.find('[data-testid="readable-addresses"]').exists()).toBe(false)
  })

  it('no address yet while the only name waits', async () => {
    rows.readable_link_name = [name('hotel-sakura', 'waiting')]
    await mount()
    expect(w.get('[data-testid="readable-addresses-waiting"]').text()).toContain('once your name has been checked')
    expect(w.find('[data-testid="readable-copy"]').exists()).toBe(false)
  })

  it('says so when the team took the only name away', async () => {
    rows.readable_link_name = [name('hotel-sakura', 'refused')]
    await mount()
    expect(w.get('[data-testid="readable-addresses-waiting"]').text()).toContain('once an owner has chosen another name')
  })

  it('a change that was not saved is said, and the address stays', async () => {
    await mount()
    await w.get('[data-testid="readable-s1"] [data-testid="readable-edit"]').trigger('click')
    await flushPromises()
    const input = inBody('readable-slug')!.querySelector('input')!
    input.value = 'main'
    input.dispatchEvent(new Event('input'))
    // Row-level security lets no row through: no error, no row.
    rows.stop = null
    // The Enter that ends a Japanese conversion saves nothing.
    input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', isComposing: true }))
    await flushPromises()
    expect(calls.some(c => c.op === 'update')).toBe(false)
    input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }))
    input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }))
    await flushPromises()
    expect(calls.filter(c => c.op === 'update')).toHaveLength(1)
    expect(notices().join()).toContain('This could not be saved')
    expect(inBody('readable-slug')).not.toBeNull()
  })

  it('changes the last part, and explains one that is taken', async () => {
    await mount()
    await w.get('[data-testid="readable-s1"] [data-testid="readable-edit"]').trigger('click')
    await flushPromises()
    const input = inBody('readable-slug')!.querySelector('input')!
    expect(input.value).toBe('lobby')
    expect(document.body.textContent).toContain('The current address still opens too.')
    input.value = 'Main-Lobby'
    input.dispatchEvent(new Event('input'))
    await flushPromises()
    errors.stop = { message: 'duplicate key', code: '23505' }
    inBody('readable-slug-save')!.click()
    await flushPromises()
    expect(calls.filter(c => c.op === 'update')).toEqual([{ table: 'stop', op: 'update', args: [{ slug: 'main-lobby' }] }])
    expect(document.body.textContent).toContain('Another of your routes or stops uses this')
    Reflect.deleteProperty(errors, 'stop')
    inBody('readable-slug-save')!.click()
    await flushPromises()
    expect(notices()).toContain('Saved')
  })
})
