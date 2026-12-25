// office#225: tomorrow's timetable trips, and cancelling one that has not started.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import TomorrowTrips from '~/components/TomorrowTrips.vue'
import TripCancel from '~/components/TripCancel.vue'
import type { Call } from './fakeSupabase'
import { fakeSupabase } from './fakeSupabase'

let fake = fakeSupabase([])
mockNuxtImport('useSupabaseClient', () => () => fake.client)
// happy-dom has none; Vuetify's dialog reads it.
vi.stubGlobal('visualViewport', new EventTarget())

const trip = (start: number, status = 'planned', serviceDate = '2026-12-11') => ({
  id: `t${start}`, kind: 'scheduled' as const, status: status as 'planned', service_date: serviceDate, vehicle_id: null,
  trip: { start_time: start * 3600 }, usual: { vehicle_id: 'v1' }, route: { name: { ja: '朝便A', en: 'Morning A' }, short_name: 'A', color: null, text_color: null },
})
const dialog = () => document.querySelector('[data-testid="cancel-trip-dialog"]')?.textContent ?? ''
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.v-dialog button')].find(b => b.textContent?.trim() === label)!

async function ask(t: ReturnType<typeof trip>) {
  const w = await mountSuspended(TripCancel, { props: { modelValue: t, today: '2026-12-10', vehicleName: 'Bus 1' } })
  await flushPromises()
  return w
}

describe('TripCancel', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T09:00:00Z')) // 18:00 JST
    useState<string | null>('operator-current').value = 'op1'
    useState('operator-memberships').value = [{ role: 'editor', operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja', 'en'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00' } }]
    useState<unknown[]>('notices').value = []
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
    useState<string | null>('operator-current').value = null
  })

  it('says which bus, when riders are told, and that it cannot be taken back', async () => {
    await ask(trip(7.5))
    expect(dialog()).toContain('Morning A')
    expect(dialog()).toMatch(/Tomorrow, Fri,? 11 Dec/)
    expect(dialog()).toContain('07:30')
    expect(dialog()).toContain('Bus 1')
    expect(dialog()).toContain('are told that it is cancelled.')
    expect(dialog()).not.toContain('24 hours')
    expect(dialog()).toContain('can\'t be brought back')
  })

  it('more than 24 hours ahead: riders are not told right away', async () => {
    await ask(trip(20))
    expect(dialog()).toContain('not told right away')
  })

  it('a start after midnight is also said as a clock shows it', async () => {
    await ask(trip(24.5, 'planned', '2026-12-10'))
    expect(dialog()).toMatch(/Today, Thu,? 10 Dec/)
    expect(dialog()).toMatch(/24:30 \(Fri,? 11 Dec, 00:30\)/)
    expect(dialog()).not.toContain('24 hours')
  })

  it('after the planned start, only riders at stops still to come are told', async () => {
    await ask(trip(17, 'planned', '2026-12-10'))
    expect(dialog()).toContain('The start time has passed')
  })

  const notices = () => useState<{ text: string }[]>('notices').value.map(n => n.text)

  it('cancels only while the trip has not started', async () => {
    fake = fakeSupabase([{ id: 't7.5' }])
    const w = await ask(trip(7.5))
    button('Cancel trip').click()
    await flushPromises()
    expect(fake.calls).toEqual([
      { table: 'trip_instance', op: 'update', args: [{ status: 'cancelled' }] },
      { table: 'trip_instance', op: 'eq', args: ['id', 't7.5'] },
      { table: 'trip_instance', op: 'eq', args: ['status', 'planned'] },
      { table: 'trip_instance', op: 'select', args: ['id'] },
    ])
    expect(notices()).toEqual(['The 07:30 trip is cancelled'])
    expect(w.emitted('changed')).toHaveLength(1)
    expect(w.emitted('update:modelValue')).toEqual([[null]])
  })

  it.each([['cancelled', 'already cancelled'], ['active', 'was not cancelled']])('found %s meanwhile: says so and reads again', async (status, said) => {
    fake = fakeSupabase((_: string, ops: Call[]) => (ops.some(o => o.op === 'update') ? [] : [{ status }]))
    const w = await ask(trip(7.5))
    button('Cancel trip').click()
    await flushPromises()
    expect(notices()).toHaveLength(1)
    expect(notices()[0]).toContain(said)
    expect(w.emitted('changed')).toHaveLength(1)
  })

  it('cannot be left while the request runs, as that would not stop it', async () => {
    const w = await ask(trip(7.5))
    let answer!: () => void
    const from = fake.client.from
    fake.client.from = ((table: string) => {
      const b = from(table) as Record<string, unknown>
      b.then = (resolve: (v: unknown) => unknown) => new Promise<void>((r) => { answer = r }).then(() => resolve({ data: [{ id: 't7.5' }], error: null }))
      return b
    }) as typeof fake.client.from
    button('Cancel trip').click()
    await flushPromises()
    expect(button('Go back').disabled).toBe(true)
    // Another trip asked about meanwhile keeps its question.
    await w.setProps({ modelValue: trip(9) })
    answer()
    await flushPromises()
    expect(notices()).toEqual(['The 07:30 trip is cancelled'])
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('stays open when it fails', async () => {
    fake = fakeSupabase([], { trip_instance: { message: 'boom' } })
    const w = await ask(trip(7.5))
    button('Cancel trip').click()
    await flushPromises()
    expect(notices()[0]).toContain('boom')
    expect(w.emitted('changed')).toBeUndefined()
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })
})

describe('TomorrowTrips', () => {
  const mount = (canCancel: boolean, trips: ReturnType<typeof trip>[] | null = [trip(7.5), trip(8, 'cancelled'), trip(9, 'active')]) =>
    mountSuspended(TomorrowTrips, { props: { trips, vehicleName: () => 'Bus 1', canCancel } })

  it('keeps a cancelled trip in the list, and offers the action only for one not started', async () => {
    const w = await mount(true)
    const rows = w.findAll('[data-testid="tomorrow-trip"]')
    expect(rows.map(r => r.find('[data-testid="status-chip"]').text())).toEqual(['Planned', 'Cancelled', 'Running'])
    expect(rows.map(r => r.find('[data-testid="cancel-trip"]').exists())).toEqual([true, false, false])
    await rows[0]!.find('[data-testid="cancel-trip"]').trigger('click')
    expect(w.emitted('cancel')).toEqual([[trip(7.5)]])
  })

  it('shows the list without the action to others, and says when there are none', async () => {
    const w = await mount(false)
    expect(w.findAll('[data-testid="tomorrow-trip"]')).toHaveLength(3)
    expect(w.find('[data-testid="cancel-trip"]').exists()).toBe(false)
    expect((await mount(true, [])).text()).toContain('no trips for tomorrow at the moment')
    // Not known: nothing is said.
    expect((await mount(true, null)).text()).toBe('')
  })
})
