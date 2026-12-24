import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { VSelect } from 'vuetify/components'
import LiveTripDialog from '~/components/LiveTripDialog.vue'
import { fakeSupabase } from './fakeSupabase'

// Stops in any order (server#120): the last planned stops of a live trip.
let fake = fakeSupabase()
mockNuxtImport('useSupabaseClient', () => () => fake.client)
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))

// Vuetify overlays read window.visualViewport, which happy-dom lacks.
if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

const byTestId = (id: string) => [...document.body.querySelectorAll(`[data-testid="${id}"]`)] as HTMLElement[]
const saveButton = () => byTestId('live-save')[0] as HTMLButtonElement
afterEach(() => {
  document.body.innerHTML = ''
})

const trip = { id: 't1', service_date: '2026-11-26', title: { ja: '練習試合' }, vehicle_id: 'v1', route_id: null, pattern_id: null, visible_until: null, not_before: null, planned_start: null, status: 'planned' as const }
const names = ['会場', '駅', 'グラウンド', '学校']
/** Saved stops an hour apart; `marks`: the any_order column, undefined on a server without it. */
const saved = (marks: (boolean | undefined)[]) => marks.map((any_order, i) => ({
  stop_sequence: (i + 1) * 10, stop_id: `s${i + 1}`, planned_arrival: `2026-11-26T0${i + 1}:00:00.000Z`, planned_departure: null,
  ...(any_order === undefined ? {} : { any_order }),
}))

async function open(marks: (boolean | undefined)[] | null, options: { reached?: number[], copy?: boolean, errors?: Record<string, { message: string }> } = {}) {
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00' } }]
  const tables: Record<string, unknown> = {
    trip_instance_stop: marks ? saved(marks) : [],
    stop_event: (options.reached ?? []).map(stop_sequence => ({ stop_sequence, state: 'departed' })),
  }
  fake = fakeSupabase(table => tables[table] ?? [], options.errors)
  const wrapper = await mountSuspended(LiveTripDialog, {
    props: {
      modelValue: true, trip: marks ? trip : null, copy: options.copy, vehicles: [{ id: 'v1', name: 'Bus 1' }], routes: [], patterns: [],
      stops: names.map((name, i) => ({ id: `s${i + 1}`, name: { ja: name } })), audiences: [], ownVehicleIds: null,
    },
  })
  await flushPromises()
  const field = () => wrapper.findAllComponents(VSelect).find(s => s.attributes('data-testid') === 'live-any-order')
  return { wrapper, field, choose: async (v: number | null) => {
    field()!.vm.$emit('update:modelValue', v)
    await flushPromises()
  } }
}
async function save() {
  saveButton().click()
  await flushPromises()
  // Stops that are moved or removed are asked about first.
  byTestId('live-confirm-save')[0]?.click()
  await flushPromises()
  return (fake.client.rpc.mock.calls[0]!.at(1) as { p_stops: { stop_id: string, any_order?: boolean }[] }).p_stops
}
const click = async (row: number, label: string) => {
  (byTestId('live-stop-row')[row]!.querySelector(`[aria-label="${label}"]`) as HTMLButtonElement).click()
  await flushPromises()
}
const marked = () => byTestId('live-stop-row').map(r => !!r.querySelector('[data-testid="live-any-order-row"]'))
const marksOf = (stops: { stop_id: string, any_order?: boolean }[]) => stops.map(s => [s.stop_id, s.any_order])

describe('LiveTripDialog stops in any order', () => {
  it('offers the last two stops or more, never the first, and saves the choice', async () => {
    const { field, choose } = await open([false, false, false, false])
    expect(field()!.props('items')!.map((i: { value: number | null, title: string }) => [i.value, i.title])).toEqual([
      [null, 'In the order above'],
      [2, 'Last 2 stops in any order'],
      [1, 'Last 3 stops in any order'],
    ])
    expect(marked()).toEqual([false, false, false, false])
    await choose(2)
    expect(marked()).toEqual([false, false, true, true])
    expect(marksOf(await save())).toEqual([['s1', false], ['s2', false], ['s3', true], ['s4', true]])
  })

  it('shows the saved choice and takes it back', async () => {
    const { field, choose } = await open([false, true, true])
    expect(field()!.props('modelValue')).toBe(1)
    await choose(null)
    expect(marksOf(await save())).toEqual([['s1', false], ['s2', false], ['s3', false]])
  })

  it('keeps the choice in a copy', async () => {
    const { field } = await open([false, true, true], { copy: true, reached: [10, 20, 30] })
    expect(field()!.props('modelValue')).toBe(1)
    expect(field()!.props('disabled')).toBe(false)
  })

  it('follows added and removed stops', async () => {
    const { field } = await open([false, false, true, true])
    byTestId('live-add-stop')[0]!.click()
    await flushPromises()
    expect(marked()).toEqual([false, false, true, true, true])
    await click(4, 'Delete')
    await click(1, 'Delete')
    expect(marked()).toEqual([false, true, true])
    // One stop alone has an order, also when another is added later.
    await click(2, 'Delete')
    expect(marked()).toEqual([false, false])
    expect(field()).toBeUndefined()
    byTestId('live-add-stop')[0]!.click()
    await flushPromises()
    expect(marked()).toEqual([false, false, false])
  })

  it('cannot be changed once the bus came to one of them', async () => {
    const { field } = await open([false, false, true, true], { reached: [10, 40] })
    expect(field()!.props('disabled')).toBe(true)
    expect(field()!.text()).toContain('already reached one of these stops')
    // Nor by moving a stop across the line.
    const button = (row: number, label: string) => byTestId('live-stop-row')[row]!.querySelector(`[aria-label="${label}"]`) as HTMLButtonElement
    expect(button(1, 'Move down').disabled).toBe(true)
    expect(button(2, 'Move up').disabled).toBe(true)
    // Taking out the other one leaves the mark on the one the bus came to.
    await click(2, 'Delete')
    // One alone: nothing to choose or say any more.
    expect(field()).toBeUndefined()
    expect(marked()).toEqual([false, false, false])
    expect(marksOf(await save())).toEqual([['s1', false], ['s2', false], ['s4', true]])
  })

  it('sends the mark of the last one left back, once the bus came to it', async () => {
    const { field } = await open([false, false, true], { reached: [10, 30] })
    expect(field()).toBeUndefined()
    expect(marksOf(await save())).toEqual([['s1', false], ['s2', false], ['s3', true]])
  })

  it('a new stop at the end is in any order too, once the bus came to one of them', async () => {
    await open([false, true, true], { reached: [10, 20] })
    byTestId('live-add-stop')[0]!.click()
    await flushPromises()
    expect(marked()).toEqual([false, true, true, true])
  })

  it('leaves the way back in order', async () => {
    const { wrapper } = await open([false, true, true], { copy: true })
    const type = async (id: string, value: string) => {
      const el = byTestId(id)[0]!.querySelector('input') as HTMLInputElement
      el.value = value
      el.dispatchEvent(new Event('input'))
      await flushPromises()
    }
    await type('live-date', '2099-05-10')
    ;(byTestId('live-with-return')[0]!.querySelector('input') as HTMLInputElement).click()
    await flushPromises()
    await type('live-return-departure', '20:00')
    await type('live-return-arrival', '22:00')
    expect(marksOf(await save())).toEqual([['s1', false], ['s2', true], ['s3', true]])
    const back = (fake.client.rpc.mock.calls[1]!.at(1) as { p_stops: object[] }).p_stops
    expect(back).toHaveLength(3)
    for (const stop of back) expect(stop).not.toHaveProperty('any_order')
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  it('does not offer stops the bus came to in order', async () => {
    const { field } = await open([false, false, false, false], { reached: [10, 20] })
    expect(field()!.props('items')!.map((i: { value: number | null }) => i.value)).toEqual([null, 2])
  })

  it('is not there on a server without it, and sends nothing about it', async () => {
    const { field } = await open([undefined, undefined, undefined])
    expect(field()).toBeUndefined()
    for (const stop of await save()) expect(stop).not.toHaveProperty('any_order')
  })

  it('asks the server for a new trip, and offers it from three stops on', async () => {
    const { field } = await open(null)
    expect(fake.calls.filter(c => c.table === 'trip_instance_stop' && c.op === 'select').map(c => c.args)).toEqual([['any_order']])
    expect(field()).toBeUndefined()
    byTestId('live-add-stop')[0]!.click()
    await flushPromises()
    expect(field()).toBeDefined()
  })

  it('does not offer it for a new trip when the server does not know it', async () => {
    const { field } = await open(null, { errors: { trip_instance_stop: { message: 'column trip_instance_stop.any_order does not exist' } } })
    byTestId('live-add-stop')[0]!.click()
    await flushPromises()
    expect(field()).toBeUndefined()
    // Nothing is wrong, so no message.
    expect((useState<{ color: string }[]>('notices').value ?? []).filter(n => n.color !== 'success')).toEqual([])
  })
})
