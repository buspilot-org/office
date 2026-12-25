// office#225: tomorrow's timetable trips, and cancelling one that has not started.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import TomorrowTrips from '~/components/TomorrowTrips.vue'
import TripCancel from '~/components/TripCancel.vue'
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
    fake = fakeSupabase([])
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

  // Who of the crew is told (server#513); the rule itself: cancelCrew.test.ts.
  const crew = () => document.querySelector('[data-testid="cancel-crew"]')?.textContent ?? ''
  const staff = (...people: [string, string][]) => {
    fake.client.rpc.mockResolvedValue({ data: people.map(([user_id, display_name]) => ({ user_id, display_name, role: 'driver', email: null, is_me: false })), error: null } as never)
    forgetReferences()
  }

  it('names the planned driver', async () => {
    fake = fakeSupabase((table: string) => table === 'planned_shift_trip' ? [{ planned_shift: { id: 'p1', user_id: 'u1' } }] : [])
    staff(['u1', '田中'])
    await ask(trip(7.5))
    expect(crew()).toBe('田中 is told in Buspilot Crew. If the trip leaves soon, please also let them know another way, for example by phone.')
  })

  it('names everyone on the bus today, without those who have left', async () => {
    fake = fakeSupabase((table: string) => table === 'shift'
      ? [{ vehicle_id: 'v1', planned_shift_id: null, started_at: '2026-12-10T08:00:00Z', shift_crew: [{ user_id: 'u1', left_at: null }, { user_id: 'u2', left_at: null }, { user_id: 'u3', left_at: '2026-12-10T08:30:00Z' }] }]
      : [])
    staff(['u1', '田中'], ['u2', '佐藤'], ['u3', '鈴木'])
    await ask(trip(20, 'planned', '2026-12-10'))
    expect(crew()).toContain('田中 and 佐藤 are told')
    expect(crew()).not.toContain('鈴木')
  })

  const planned = (user_id: string) => (table: string) => table === 'planned_shift_trip' ? [{ planned_shift: { id: 'p1', user_id } }] : []
  it('a name that is not known: no ID, but the crew of the trip', async () => {
    fake = fakeSupabase(planned('u1'))
    fake.client.rpc.mockResolvedValue({ data: [{ user_id: 'u1', display_name: null, role: 'driver', email: null, is_me: false }], error: null } as never)
    await ask(trip(7.5))
    expect(crew()).toContain('The crew of this trip is told')
  })

  it('support may not read the staff list: no names', async () => {
    fake = fakeSupabase(planned('u1'))
    fake.client.rpc.mockResolvedValue({ data: null, error: { message: 'not allowed' } } as never)
    await ask(trip(7.5))
    expect(crew()).toContain('The crew of this trip is told')
  })

  it('somebody no longer on the staff is not told', async () => {
    fake = fakeSupabase(planned('u9'))
    staff(['u1', '田中'])
    await ask(trip(7.5))
    expect(crew()).toContain('No driver is planned')
  })

  it('says when you are on the crew yourself', async () => {
    useState<unknown>('supabase_user').value = { sub: 'me' }
    fake = fakeSupabase(planned('me'))
    await ask(trip(7.5))
    useState<unknown>('supabase_user').value = null
    expect(crew()).toBe('You are on the crew of this trip, so nobody else in the crew is told.')
  })

  it('says when no driver is planned', async () => {
    await ask(trip(7.5))
    expect(crew()).toBe('No driver is planned for this trip, so no driver is told.')
  })

  it('after the last stop nobody is told; before it, a late trip still counts', async () => {
    let offset = 1800
    const read = (table: string) => table === 'staff_trip_instance' ? { pattern_id: 'pt1' } : table === 'pattern_stop' ? [{ pattern_id: 'pt1', arrival_offset: offset }] : []
    fake = fakeSupabase(read)
    await ask(trip(17, 'planned', '2026-12-10')) // 17:00–17:30, now 18:00
    expect(crew()).toContain('is over')
    document.body.innerHTML = ''
    offset = 7200
    await ask(trip(17, 'planned', '2026-12-10'))
    expect(crew()).toContain('No driver is planned')
  })

  it.each(['planned_shift_trip', 'shift'])('when %s cannot be read: asks to tell the driver, and the trip can still be cancelled', async (table) => {
    fake = fakeSupabase([], { [table]: { message: 'boom' } })
    await ask(trip(7.5))
    expect(crew()).toContain('Please let them know yourself')
    expect(button('Cancel trip').disabled).toBe(false)
  })

  it('an answer for the trip asked about before is not shown', async () => {
    let first!: (v: unknown) => void
    const slow = new Promise((r) => { first = r })
    let reads = 0
    const from = fake.client.from
    fake.client.from = ((table: string) => {
      const chain = from(table) as Record<string, unknown>
      if (table === 'planned_shift_trip' && ++reads === 1) chain.then = (resolve: (v: unknown) => unknown) => slow.then(resolve)
      return chain
    }) as never
    const w = await ask(trip(7.5))
    expect(crew()).toBe('Checking who in the crew will be told…')
    await w.setProps({ modelValue: trip(9) })
    await flushPromises()
    first({ data: null, error: { message: 'boom' } })
    await flushPromises()
    expect(crew()).toContain('No driver is planned')
  })

  const notices = () => useState<{ text: string }[]>('notices').value.map(n => n.text)

  /** The next answer of end_trip_early. */
  const answers = (answer: { data?: unknown, error?: { message: string, code?: string } }) => {
    fake.client.rpc.mockResolvedValue({ data: null, error: null, ...answer } as never)
  }

  // Every answer of the server (server#512); an unknown one must not say "cancelled".
  it.each([
    [{ status: 'cancelled' }, 'The 07:30 trip is cancelled'],
    [{ status: 'already_ended', trip_status: 'cancelled' }, 'This trip is already cancelled.'],
    [{ status: 'already_ended', trip_status: 'completed' }, 'was not cancelled'],
    [{ status: 'already_started', trip_status: 'active' }, 'was not cancelled'],
    [{ status: 'something_new' }, 'was not cancelled'],
  ])('asks the server to cancel only a trip that has not started: %o', async (data, said) => {
    answers({ data })
    const w = await ask(trip(7.5))
    button('Cancel trip').click()
    await flushPromises()
    expect(fake.client.rpc.mock.calls).toEqual([['end_trip_early', { p_trip_instance_id: 't7.5', p_only_planned: true }]])
    // Nothing is written past the function: it records who cancelled.
    expect(fake.calls.filter(c => ['insert', 'update', 'upsert', 'delete'].includes(c.op))).toEqual([])
    expect(notices()).toHaveLength(1)
    expect(notices()[0]).toContain(said)
    expect(w.emitted('changed')).toHaveLength(1)
    expect(w.emitted('update:modelValue')).toEqual([[null]])
  })

  it('a trip that is gone was not cancelled: says so in plain words and reads again', async () => {
    answers({ error: { code: '42501', message: 'not allowed to end this trip' } })
    const w = await ask(trip(7.5))
    button('Cancel trip').click()
    await flushPromises()
    expect(notices()).toEqual(['This trip has changed in the meantime, so it was not cancelled. Please check the list.'])
    expect(w.emitted('changed')).toHaveLength(1)
    expect(w.emitted('update:modelValue')).toEqual([[null]])
  })

  it('cannot be left while the request runs, as that would not stop it', async () => {
    const w = await ask(trip(7.5))
    let answer!: () => void
    fake.client.rpc.mockImplementation((() => new Promise<void>((r) => { answer = r }).then(() => ({ data: { status: 'cancelled' }, error: null }))) as never)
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

  it.each([{ message: 'boom' }, { code: '42501', message: 'permission denied: boom' }])('stays open when it fails: %o', async (error) => {
    answers({ error })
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
