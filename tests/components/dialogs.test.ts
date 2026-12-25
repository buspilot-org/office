import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import LiveTripDialog from '~/components/LiveTripDialog.vue'
import PastTripPicker from '~/components/PastTripPicker.vue'
import DriverVehicleDialog from '~/components/DriverVehicleDialog.vue'
import BrandingImageUpload from '~/components/BrandingImageUpload.vue'
import PostDialog from '~/components/PostDialog.vue'
import SettingsPage from '~/pages/settings.vue'
import { fakeSupabase } from './fakeSupabase'

let fake = fakeSupabase()
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0])
const BUCKET_URL = 'https://project.supabase.co/storage/v1/object/public/operator-branding'

function operatorState(languages: string[], extra: Record<string, unknown> = {}) {
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages, branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00', ...extra } }]
}
mockNuxtImport('useSupabaseClient', () => () => fake.client)
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))

// Vuetify overlays read window.visualViewport, which happy-dom lacks.
if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

// UI texts are checked in English (the test environment's locale).
// Dialogs render into document.body (teleport).
const body = () => document.body
const byTestId = (id: string) => [...body().querySelectorAll(`[data-testid="${id}"]`)]

afterEach(() => {
  document.body.innerHTML = ''
  fake = fakeSupabase()
})

const vehicles = [{ id: 'v1', name: 'Bus 1' }, { id: 'v2', name: 'Bus 2' }]
const routes = [
  { id: 'r-eta', name: { ja: '朝便A' }, visibility: 'invited_eta' },
  { id: 'r-map', name: { ja: '遠足' }, visibility: 'invited_map' },
]
const stops = [{ id: 's1', name: { ja: '北野坂' } }, { id: 's2', name: { ja: '清水寺' } }]
const audiences = [{ id: 'a1', name: { ja: '保護者' } }]
const patterns = [
  { id: 'p1', name: '往路', route_id: 'r-map', shape_id: 'sh1', archived_at: null },
  { id: 'p-old', name: '旧', route_id: 'r-map', shape_id: 'sh1', archived_at: '2026-11-01T00:00:00+00:00' },
  { id: 'p-noline', name: '線なし', route_id: 'r-map', shape_id: null, archived_at: null },
]

describe('LiveTripDialog', () => {
  it('lets drivers pick only their vehicle and no audiences', async () => {
    await mountSuspended(LiveTripDialog, {
      props: { modelValue: true, trip: null, vehicles, routes, patterns, stops, audiences: null, ownVehicleIds: ['v2'] },
    })
    await flushPromises()
    expect(byTestId('live-vehicle')[0]!.textContent).toContain('Bus 2')
    expect(byTestId('live-audience')).toHaveLength(0)
    expect(byTestId('live-stop-row')).toHaveLength(2)
    expect(body().textContent).toContain('Drivers cannot choose audiences')
  })

  it('caps map permission at arrival times on an arrival-time-only route', async () => {
    const trip = { id: 't1', service_date: '2026-11-26', title: { ja: '遠足' }, vehicle_id: 'v1', route_id: 'r-eta', pattern_id: null, visible_until: null, not_before: null, planned_start: null, status: 'planned' as const }
    await mountSuspended(LiveTripDialog, {
      props: { modelValue: true, trip, vehicles, routes, patterns, stops, audiences, ownVehicleIds: null },
    })
    await flushPromises()
    expect(body().textContent).toContain('no audience gets the map')
    const mapSwitch = byTestId('live-audience')[0]!.querySelector('input[type="checkbox"][disabled]')
    expect(mapSwitch).not.toBeNull()
    // It loaded the saved plan of the trip.
    expect(fake.calls.filter(c => c.op === 'eq' && c.args[0] === 'trip_instance_id').map(c => c.table))
      .toEqual(['trip_instance_stop', 'stop_event', 'trip_instance_audience'])
  })
})

describe('LiveTripDialog save', () => {
  const trip = { id: 't1', service_date: '2026-11-26', title: { ja: '遠足' }, vehicle_id: 'v1', route_id: 'r-map', pattern_id: null, visible_until: null, not_before: null, planned_start: null, status: 'planned' as const }
  const savedStops = [
    { stop_sequence: 10, stop_id: 's1', planned_arrival: '2026-11-26T01:00:00+00:00', planned_departure: null },
    { stop_sequence: 20, stop_id: 's2', planned_arrival: '2026-11-26T02:00:00+00:00', planned_departure: null },
  ]
  const tables: Record<string, unknown> = {
    trip_instance_stop: savedStops,
    stop_event: [],
    trip_instance_audience: [{ audience_id: 'a1', can_see_map: true }],
  }

  async function saveTrip(props: { audiences: typeof audiences | null, ownVehicleIds: string[] | null }) {
    operatorState(['ja'])
    fake = fakeSupabase(table => tables[table] ?? [])
    const wrapper = await mountSuspended(LiveTripDialog, { props: { modelValue: true, trip, vehicles, routes, patterns, stops, ...props } })
    await flushPromises()
    ;(byTestId('live-save')[0] as HTMLButtonElement).click()
    await flushPromises()
    return wrapper
  }

  it('saves the whole form in one save_live_trip call', async () => {
    const wrapper = await saveTrip({ audiences, ownVehicleIds: null })
    expect(fake.client.rpc).toHaveBeenCalledTimes(1)
    expect(fake.client.rpc).toHaveBeenCalledWith('save_live_trip', {
      p_trip_id: 't1',
      p_operator_id: 'op1',
      p_title: { ja: '遠足' },
      p_vehicle_id: 'v1',
      p_route_id: 'r-map',
      // Empty in the form: two hours after the last stop.
      p_visible_until: '2026-11-26T04:00:00.000Z',
      // The date of a saved trip does not change.
      p_service_date: undefined,
      // No earliest start, none saved: nothing to send.
      p_not_before: undefined,
      // Unchanged stops keep their sequence (and their followers).
      p_stops: savedStops.map(s => ({ ...s, planned_arrival: new Date(s.planned_arrival).toISOString() })),
      p_audiences: [{ audience_id: 'a1', can_see_map: true }],
    })
    // No direct writes to the trip tables.
    expect(fake.calls.filter(c => ['insert', 'update', 'upsert', 'delete'].includes(c.op))).toEqual([])
    expect(wrapper.emitted('saved')).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  it('leaves the audiences alone for drivers', async () => {
    await saveTrip({ audiences: null, ownVehicleIds: ['v1'] })
    expect(fake.client.rpc).toHaveBeenCalledWith('save_live_trip', expect.objectContaining({ p_trip_id: 't1', p_audiences: undefined }))
  })

  it('warns before a save that re-creates a moved stop, then saves it at a new sequence', async () => {
    operatorState(['ja'])
    // Without times, so the new order is valid (a trip for staff only).
    const untimed = savedStops.map(s => ({ ...s, planned_arrival: null }))
    fake = fakeSupabase(table => (table === 'trip_instance_stop' ? untimed : []))
    await mountSuspended(LiveTripDialog, { props: { modelValue: true, trip: { ...trip, route_id: null }, vehicles, routes, patterns, stops, audiences, ownVehicleIds: null } })
    await flushPromises()
    // Move the second stop up: s2 keeps 20, s1 is re-created after it.
    ;(byTestId('live-stop-row')[1]!.querySelector('[aria-label="Move up"]') as HTMLButtonElement).click()
    await flushPromises()
    ;(byTestId('live-save')[0] as HTMLButtonElement).click()
    await flushPromises()
    expect(fake.client.rpc).not.toHaveBeenCalled()
    expect(byTestId('live-confirm-loss')[0]!.textContent).toContain('1 planned stop')
    ;(byTestId('live-confirm-save')[0] as HTMLButtonElement).click()
    await flushPromises()
    const args = fake.client.rpc.mock.calls[0]!.at(1) as { p_stops: { stop_sequence: number, stop_id: string }[] }
    expect(args.p_stops.map(s => [s.stop_sequence, s.stop_id])).toEqual([[20, 's2'], [30, 's1']])
  })

  it('does not save a trip whose saved plan could not be read', async () => {
    operatorState(['ja'])
    fake = fakeSupabase(table => tables[table] ?? [], { stop_event: { message: 'network' } })
    await mountSuspended(LiveTripDialog, { props: { modelValue: true, trip, vehicles, routes, patterns, stops, audiences, ownVehicleIds: null } })
    await flushPromises()
    // Saving the empty lists would delete the saved stops and audiences.
    expect((byTestId('live-save')[0] as HTMLButtonElement).disabled).toBe(true)
    ;(byTestId('live-save')[0] as HTMLButtonElement).click()
    await flushPromises()
    expect(fake.client.rpc).not.toHaveBeenCalled()
  })

  it('keeps the dialog open with the form when the save fails', async () => {
    operatorState(['ja'])
    fake = fakeSupabase(table => tables[table] ?? [])
    fake.client.rpc.mockResolvedValueOnce({ data: null, error: { message: 'live trip not found or not allowed', code: '42501' } } as never)
    const wrapper = await mountSuspended(LiveTripDialog, { props: { modelValue: true, trip, vehicles, routes, patterns, stops, audiences, ownVehicleIds: null } })
    await flushPromises()
    ;(byTestId('live-save')[0] as HTMLButtonElement).click()
    await flushPromises()
    expect(wrapper.emitted('saved')).toBeUndefined()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(useState<{ text: string }[]>('notices').value.at(-1)?.text).toContain('not allowed')
    expect(byTestId('live-stop-row')).toHaveLength(2)
  })
})

describe('LiveTripDialog earliest start', () => {
  // Stops at 10:00 and 11:00 JST.
  const savedStops = [
    { stop_sequence: 10, stop_id: 's1', planned_arrival: '2026-11-26T01:00:00+00:00', planned_departure: null },
    { stop_sequence: 20, stop_id: 's2', planned_arrival: '2026-11-26T02:00:00+00:00', planned_departure: null },
  ]
  const base = { id: 't1', service_date: '2026-11-26', title: { ja: '帰り' }, vehicle_id: 'v1', route_id: null, pattern_id: null, visible_until: null, status: 'planned' as const }

  async function open(notBefore: string | null, stopRows: unknown[] = savedStops) {
    operatorState(['ja'])
    fake = fakeSupabase(table => ({ trip_instance_stop: stopRows } as Record<string, unknown>)[table] ?? [])
    const wrapper = await mountSuspended(LiveTripDialog, {
      props: { modelValue: true, trip: { ...base, not_before: notBefore, planned_start: null }, vehicles, routes, patterns, stops, audiences, ownVehicleIds: null },
    })
    await flushPromises()
    return wrapper
  }
  const field = () => byTestId('live-not-before')[0]!.querySelector('input') as HTMLInputElement
  async function type(value: string) {
    field().value = value
    field().dispatchEvent(new Event('input'))
    await flushPromises()
  }
  async function save() {
    ;(byTestId('live-save')[0] as HTMLButtonElement).click()
    await flushPromises()
  }
  const sent = () => (fake.client.rpc.mock.calls[0]!.at(1) as { p_not_before?: string }).p_not_before

  it('shows the saved earliest start on the service date and keeps it on save', async () => {
    await open('2026-11-26T00:30:00+00:00')
    expect(field().value).toBe('09:30')
    expect(body().textContent).toContain('so the morning run doesn\'t start it')
    await save()
    expect(sent()).toBe('2026-11-26T00:30:00.000Z')
  })

  it('sets a typed time in the operator time zone', async () => {
    await open(null)
    await type('10:15')
    await save()
    expect(sent()).toBe('2026-11-26T01:15:00.000Z')
  })

  it('removes a saved earliest start when the field is cleared', async () => {
    await open('2026-11-26T00:30:00+00:00')
    await type('')
    await save()
    expect(sent()).toBe('-infinity')
  })

  it('does not save an earliest start after the last stop', async () => {
    await open(null)
    await type('11:30')
    expect(byTestId('live-not-before')[0]!.textContent).toContain('Must not be after the trip ends')
    expect((byTestId('live-save')[0] as HTMLButtonElement).disabled).toBe(true)
    await type('10.30')
    expect(byTestId('live-not-before')[0]!.textContent).toContain('Use HH:MM')
    expect((byTestId('live-save')[0] as HTMLButtonElement).disabled).toBe(true)
  })

  it('allows an evening start for a return trip without times, until the end of the day', async () => {
    const untimed = savedStops.map(s => ({ ...s, planned_arrival: null }))
    await open(null, untimed)
    await type('16:00')
    expect((byTestId('live-save')[0] as HTMLButtonElement).disabled).toBe(false)
    await type('24:30')
    expect((byTestId('live-save')[0] as HTMLButtonElement).disabled).toBe(true)
  })

  it('explains the server refusal in plain words', async () => {
    // Someone else saved a later earliest start meanwhile (an empty field keeps it).
    const wrapper = await open(null)
    fake.client.rpc.mockResolvedValueOnce({ data: null, error: { message: 'the earliest start is after the end of the trip', code: '22023' } } as never)
    await save()
    expect(sent()).toBeUndefined()
    expect(wrapper.emitted('saved')).toBeUndefined()
    const notice = useState<{ text: string }[]>('notices').value.at(-1)?.text
    expect(notice).toContain('the earliest start is after the trip ends')
    expect(notice).not.toContain('try again')
  })

  it('removes it when cleared with the clear button (null)', async () => {
    await open('2026-11-26T00:30:00+00:00')
    ;(byTestId('live-not-before')[0]!.querySelector('.v-field__clearable [role="button"], .v-field__clearable i') as HTMLElement).click()
    await flushPromises()
    expect(field().value).toBe('')
    await save()
    expect(sent()).toBe('-infinity')
  })

  it('keeps a saved earliest start it cannot show (before the service date)', async () => {
    await open('2026-11-25T10:00:00+00:00')
    expect(field().value).toBe('')
    await save()
    expect(sent()).toBeUndefined()
  })
})

describe('LiveTripDialog kinds (office#18)', () => {
  const saved = { id: 't1', service_date: '2026-11-26', title: { ja: '増便' }, vehicle_id: 'v1', route_id: 'r-map', pattern_id: 'p1', visible_until: null, not_before: null, planned_start: '2026-11-26T01:00:00+00:00' as string | null, status: 'planned' as const }
  const saveButton = () => byTestId('live-save')[0] as HTMLButtonElement
  const input = (id: string, n = 0) => byTestId(id)[n]!.querySelector('input') as HTMLInputElement
  async function type(el: HTMLInputElement, value: string) {
    el.value = value
    el.dispatchEvent(new Event('input'))
    await flushPromises()
  }
  async function kind(k: string) {
    ;(body().querySelector(`[data-testid="live-kind-${k}"] input, input[data-testid="live-kind-${k}"]`) as HTMLInputElement).click()
    await flushPromises()
  }
  const kindInput = (k: string) => body().querySelector(`[data-testid="live-kind-${k}"] input, input[data-testid="live-kind-${k}"]`) as HTMLInputElement
  async function open(trip: typeof saved | (Omit<typeof saved, 'pattern_id' | 'route_id'> & { pattern_id: null, route_id: null }) | null, tables: Record<string, unknown> = {}) {
    operatorState(['ja'])
    fake = fakeSupabase(table => tables[table] ?? [])
    const wrapper = await mountSuspended(LiveTripDialog, { props: { modelValue: true, trip, vehicles, routes, patterns, stops, audiences, ownVehicleIds: null } })
    await flushPromises()
    return wrapper
  }

  it('edits a trip along a route without sending stops or the pattern', async () => {
    await open(saved)
    expect(byTestId('live-stop-row')).toHaveLength(0)
    expect(kindInput('stops').disabled).toBe(true)
    expect(input('live-start').value).toBe('10:00')
    saveButton().click()
    await flushPromises()
    const args = fake.client.rpc.mock.calls[0]!.at(1) as Record<string, unknown>
    expect(args).toMatchObject({ p_trip_id: 't1', p_route_id: 'r-map', p_planned_start: '2026-11-26T01:00:00.000Z', p_not_before: undefined })
    expect(args).not.toHaveProperty('p_stops')
    expect(args).not.toHaveProperty('p_pattern_id')
  })

  it('turns the earliest start of a trip saved before (office#179) into its planned start', async () => {
    await open({ ...saved, planned_start: null, not_before: '2026-11-26T01:00:00+00:00' as unknown as null })
    expect(input('live-start').value).toBe('10:00')
    saveButton().click()
    await flushPromises()
    expect(fake.client.rpc.mock.calls[0]!.at(1)).toMatchObject({ p_planned_start: '2026-11-26T01:00:00.000Z', p_not_before: '-infinity' })
  })

  it('removes the planned start of a running trip when the field is cleared', async () => {
    await open({ ...saved, status: 'active' as unknown as 'planned' })
    await type(input('live-start'), '')
    saveButton().click()
    await flushPromises()
    expect(fake.client.rpc.mock.calls[0]!.at(1)).toMatchObject({ p_planned_start: '-infinity', p_not_before: undefined })
  })

  it('removes the old earliest start of a running trip too when the field is cleared', async () => {
    await open({ ...saved, planned_start: null, not_before: '2026-11-26T01:00:00+00:00' as unknown as null, status: 'active' as unknown as 'planned' })
    await type(input('live-start'), '')
    saveButton().click()
    await flushPromises()
    expect(fake.client.rpc.mock.calls[0]!.at(1)).toMatchObject({ p_planned_start: undefined, p_not_before: '-infinity' })
  })

  it('takes a departure time only on the service date', async () => {
    await open(saved)
    await type(input('live-start'), '25:10')
    expect(byTestId('live-start')[0]!.textContent).toContain('choose the next day')
    expect(saveButton().disabled).toBe(true)
  })

  it('needs the departure time of a trip along a route', async () => {
    await open(saved)
    await type(input('live-start'), '')
    expect(byTestId('live-times-needed')[0]!.textContent).toContain('departure time')
    expect(saveButton().disabled).toBe(true)
  })

  it('needs start and arrival times once riders see the trip; staff only, it needs none', async () => {
    const untimed = [
      { stop_sequence: 10, stop_id: 's1', planned_arrival: null, planned_departure: null },
      { stop_sequence: 20, stop_id: 's2', planned_arrival: null, planned_departure: null },
    ]
    await open({ ...saved, route_id: null, pattern_id: null }, { trip_instance_stop: untimed })
    expect(body().textContent).toContain('shown to staff only')
    expect(saveButton().disabled).toBe(false)
    ;(byTestId('live-audience')[0]!.querySelector('input') as HTMLInputElement).click()
    await flushPromises()
    expect(byTestId('live-times-needed')).toHaveLength(1)
    expect(saveButton().disabled).toBe(true)
    await kind('ends')
    // The start has a departure only, the destination an arrival only.
    expect(byTestId('live-departure')).toHaveLength(1)
    expect(byTestId('live-arrival')).toHaveLength(1)
    await type(input('live-departure'), '10:15')
    expect(saveButton().disabled).toBe(true)
    await type(input('live-arrival'), '11:30')
    expect(byTestId('live-times-needed')).toHaveLength(0)
    saveButton().click()
    await flushPromises()
    const args = fake.client.rpc.mock.calls[0]!.at(1) as { p_stops: unknown[] }
    expect(args.p_stops).toEqual([
      { stop_sequence: 10, stop_id: 's1', planned_arrival: null, planned_departure: '2026-11-26T01:15:00.000Z' },
      { stop_sequence: 20, stop_id: 's2', planned_arrival: '2026-11-26T02:30:00.000Z', planned_departure: null },
    ])
  })

  it('creates a trip along a route that can be followed, without stops or audiences', async () => {
    await open(null)
    await kind('route')
    expect(byTestId('live-audience')).toHaveLength(0)
    const title = byTestId('i18n-ja')[0]!.querySelector('input') as HTMLInputElement
    await type(title, '増便')
    await type(byTestId('live-date')[0]!.querySelector('input') as HTMLInputElement, '2099-05-10')
    ;(byTestId('live-pattern')[0]!.querySelector('.v-field') as HTMLElement).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()
    const options = [...body().querySelectorAll('[role="option"]')] as HTMLElement[]
    // Not the archived one or the one without a line.
    expect(options.map(o => o.textContent?.trim())).toEqual(['遠足 · 往路'])
    options[0]!.click()
    await flushPromises()
    // A late one runs past midnight.
    await type(input('live-start'), '23:30')
    saveButton().click()
    await flushPromises()
    const args = fake.client.rpc.mock.calls[0]!.at(1) as Record<string, unknown>
    expect(args).toMatchObject({ p_pattern_id: 'p1', p_route_id: 'r-map', p_audiences: [], p_planned_start: '2099-05-10T14:30:00.000Z', p_not_before: undefined, p_visible_until: '2099-05-10T20:30:00.000Z' })
    expect(args).not.toHaveProperty('p_stops')
  })

  it('says why a trip whose stops could not be read cannot be saved', async () => {
    operatorState(['ja'])
    fake = fakeSupabase([], { trip_instance_stop: { message: 'network' } })
    await mountSuspended(LiveTripDialog, { props: { modelValue: true, trip: { ...saved, pattern_id: null }, vehicles, routes, patterns, stops, audiences, ownVehicleIds: null } })
    await flushPromises()
    expect(byTestId('live-plan-failed')).toHaveLength(1)
    expect(byTestId('live-times-needed')).toHaveLength(0)
    expect(saveButton().disabled).toBe(true)
  })

  it('asks for a second stop once riders see the trip', async () => {
    await open({ ...saved, route_id: null, pattern_id: null }, {
      trip_instance_stop: [{ stop_sequence: 10, stop_id: 's1', planned_arrival: '2026-11-26T01:00:00+00:00', planned_departure: null }],
      trip_instance_audience: [{ audience_id: 'a1', can_see_map: false }],
    })
    expect(byTestId('live-times-needed')[0]!.textContent).toContain('at least two stops')
  })

  it('keeps the times when a driver edits a trip whose audiences they cannot see', async () => {
    operatorState(['ja'])
    fake = fakeSupabase(table => (table === 'trip_instance_stop'
      ? [
          { stop_sequence: 10, stop_id: 's1', planned_arrival: null, planned_departure: '2026-11-26T01:00:00+00:00' },
          { stop_sequence: 20, stop_id: 's2', planned_arrival: '2026-11-26T02:00:00+00:00', planned_departure: null },
        ]
      : []))
    await mountSuspended(LiveTripDialog, { props: { modelValue: true, trip: { ...saved, route_id: null, pattern_id: null, planned_start: null }, vehicles, routes, patterns, stops, audiences: null, ownVehicleIds: ['v1'] } })
    await flushPromises()
    expect(saveButton().disabled).toBe(false)
    await type(input('live-arrival'), '')
    expect(saveButton().disabled).toBe(true)
  })

  it('does not ask for times once the bus is on its way', async () => {
    await open({ ...saved, planned_start: null, status: 'active' as unknown as 'planned' })
    expect(byTestId('live-times-needed')).toHaveLength(0)
    expect(saveButton().disabled).toBe(false)
  })
})

describe('LiveTripDialog copy and way back (office#66)', () => {
  // A trip that already ran, its first stop reached.
  const trip = { id: 't1', service_date: '2026-11-26', title: { ja: '練習試合' }, vehicle_id: 'v1', route_id: null, pattern_id: null, visible_until: '2026-11-26T05:00:00+00:00', not_before: '2026-11-25T23:30:00+00:00', planned_start: null, status: 'completed' as const }
  const tables: Record<string, unknown> = {
    trip_instance_stop: [
      { stop_sequence: 10, stop_id: 's1', planned_arrival: null, planned_departure: '2026-11-26T00:00:00+00:00' },
      { stop_sequence: 20, stop_id: 's2', planned_arrival: '2026-11-26T02:30:00+00:00', planned_departure: null },
    ],
    stop_event: [{ stop_sequence: 10, state: 'departed' }],
    trip_instance_audience: [{ audience_id: 'a1', can_see_map: true }],
  }
  const button = (id: string) => byTestId(id)[0] as HTMLButtonElement
  async function type(id: string, value: string) {
    const el = byTestId(id)[0]!.querySelector('input') as HTMLInputElement
    el.value = value
    el.dispatchEvent(new Event('input'))
    await flushPromises()
  }
  const sent = (n: number) => fake.client.rpc.mock.calls[n]!.at(1) as Record<string, unknown>
  async function copy() {
    operatorState(['ja'])
    fake = fakeSupabase(table => tables[table] ?? [])
    const wrapper = await mountSuspended(LiveTripDialog, { props: { modelValue: true, copy: true, trip, vehicles, routes, patterns, stops, audiences, ownVehicleIds: null } })
    await flushPromises()
    return wrapper
  }

  it('saves a new trip on the chosen day with everything else as it was', async () => {
    await copy()
    // The day is the person's choice; nothing of the finished trip is locked.
    expect(button('live-save').disabled).toBe(true)
    expect(body().textContent).not.toContain('it cannot be changed')
    await type('live-date', '2099-05-10')
    button('live-save').click()
    await flushPromises()
    expect(fake.client.rpc).toHaveBeenCalledTimes(1)
    expect(sent(0)).toMatchObject({
      p_trip_id: undefined,
      p_title: { ja: '練習試合' },
      p_vehicle_id: 'v1',
      p_service_date: '2099-05-10',
      p_not_before: '2099-05-09T23:30:00.000Z',
      p_visible_until: '2099-05-10T04:30:00.000Z',
      p_stops: [
        { stop_sequence: 10, stop_id: 's1', planned_arrival: null, planned_departure: '2099-05-10T00:00:00.000Z' },
        { stop_sequence: 20, stop_id: 's2', planned_arrival: '2099-05-10T02:30:00.000Z', planned_departure: null },
      ],
      p_audiences: [{ audience_id: 'a1', can_see_map: true }],
    })
  })

  it('saves the way back too, and after a failure only that one again', async () => {
    const wrapper = await copy()
    await type('live-date', '2099-05-10')
    ;(byTestId('live-with-return')[0]!.querySelector('input') ?? byTestId('live-with-return')[0] as HTMLInputElement).click()
    await flushPromises()
    expect(button('live-save').disabled).toBe(true)
    await type('live-return-departure', '11:00')
    expect(byTestId('live-return-departure')[0]!.textContent).toContain('after the trip there arrives')
    await type('live-return-departure', '15:00')
    // Riders see it, so it needs its arrival too, and the dialog says so.
    expect(button('live-save').disabled).toBe(true)
    expect(byTestId('live-return-needed')[0]!.textContent).toContain('arrival time')
    await type('live-return-arrival', '17:30')
    fake.client.rpc.mockResolvedValueOnce({ data: {}, error: null } as never)
      .mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } } as never)
    button('live-save').click()
    await flushPromises()
    expect(fake.client.rpc).toHaveBeenCalledTimes(2)
    expect(sent(1)).toMatchObject({
      p_title: { ja: '練習試合（帰り）' },
      p_service_date: '2099-05-10',
      p_visible_until: '2099-05-10T10:30:00.000Z',
      p_stops: [
        { stop_sequence: 10, stop_id: 's2', planned_arrival: null, planned_departure: '2099-05-10T06:00:00.000Z' },
        { stop_sequence: 20, stop_id: 's1', planned_arrival: '2099-05-10T08:30:00.000Z', planned_departure: null },
      ],
      p_audiences: [{ audience_id: 'a1', can_see_map: true }],
    })
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    // Only the way back's times can still be changed.
    expect(byTestId('live-return-not-saved')).toHaveLength(1)
    expect(byTestId('live-date')).toHaveLength(0)
    expect(byTestId('live-kind-route')).toHaveLength(0)
    button('live-save').click()
    await flushPromises()
    expect(fake.client.rpc).toHaveBeenCalledTimes(3)
    expect(sent(2)).toEqual(sent(1))
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  it('sends the way back as it was when saving started, and cannot be closed meanwhile', async () => {
    await copy()
    await type('live-date', '2099-05-10')
    ;(byTestId('live-with-return')[0]!.querySelector('input') as HTMLInputElement).click()
    await flushPromises()
    await type('live-return-departure', '15:00')
    await type('live-return-arrival', '17:30')
    let answer!: (v: unknown) => void
    fake.client.rpc.mockReturnValueOnce(new Promise((resolve) => { answer = resolve }) as never)
    button('live-save').click()
    await flushPromises()
    const cancel = [...body().querySelectorAll('button')].find(b => b.textContent?.trim() === 'Cancel') as HTMLButtonElement
    expect(cancel.disabled).toBe(true)
    await type('live-return-departure', '16:00')
    answer({ data: {}, error: null })
    await flushPromises()
    expect(sent(1)).toMatchObject({ p_stops: [{ planned_departure: '2099-05-10T06:00:00.000Z' }, {}] })
  })

  it('tells a driver that audiences are not copied', async () => {
    operatorState(['ja'])
    fake = fakeSupabase(table => (table === 'trip_instance_audience' ? [] : tables[table] ?? []))
    await mountSuspended(LiveTripDialog, { props: { modelValue: true, copy: true, trip, vehicles, routes, patterns, stops, audiences: null, ownVehicleIds: ['v1'] } })
    await flushPromises()
    expect(byTestId('live-copy-hint')[0]!.textContent).toContain('Audiences are not copied')
  })

  it('starts clean when opened again to edit or for a new trip', async () => {
    const wrapper = await copy()
    await wrapper.setProps({ modelValue: false })
    await wrapper.setProps({ modelValue: true, copy: false, trip: { ...trip, status: 'planned' as const } })
    await flushPromises()
    expect(byTestId('live-copy-hint')).toHaveLength(0)
    expect(byTestId('live-with-return')).toHaveLength(0)
    button('live-save').click()
    await flushPromises()
    expect(sent(0)).toMatchObject({ p_trip_id: 't1' })
    await wrapper.setProps({ modelValue: false })
    await wrapper.setProps({ modelValue: true, trip: null })
    await flushPromises()
    expect(byTestId('live-with-return')).toHaveLength(1)
    expect((byTestId('live-departure')[0]!.querySelector('input') as HTMLInputElement).value).toBe('')
  })

  it('asks to choose again when the bus or route is out of use', async () => {
    operatorState(['ja'])
    fake = fakeSupabase(table => tables[table] ?? [])
    await mountSuspended(LiveTripDialog, { props: {
      modelValue: true, copy: true, trip: { ...trip, route_id: routes[0]!.id },
      vehicles: vehicles.map(v => ({ ...v, active: false })), routes: routes.map(r => ({ ...r, active: false })), patterns, stops, audiences, ownVehicleIds: null,
    } })
    await flushPromises()
    expect(byTestId('live-gone')).toHaveLength(2)
    await type('live-date', '2099-05-10')
    button('live-save').click()
    await flushPromises()
    expect(sent(0)).toMatchObject({ p_vehicle_id: undefined, p_route_id: undefined })
  })

  it('ignores the stops of a trip that was closed before they arrived', async () => {
    operatorState(['ja'])
    fake = fakeSupabase(table => tables[table] ?? [])
    const wrapper = await mountSuspended(LiveTripDialog, { props: { modelValue: true, copy: true, trip, vehicles, routes, patterns, stops, audiences, ownVehicleIds: null } })
    // No waiting: the answers are still on their way.
    await wrapper.setProps({ modelValue: false })
    await wrapper.setProps({ modelValue: true, copy: false, trip: null })
    await flushPromises()
    const departures = byTestId('live-departure').map(el => (el.querySelector('input') as HTMLInputElement).value)
    expect(departures).toEqual(['', ''])
  })
})

describe('PastTripPicker (office#66)', () => {
  const past = [
    { id: 'p1', title: { ja: '練習試合' }, service_date: '2026-11-20', vehicle_id: 'v1' },
    { id: 'p2', title: { ja: '遠足' }, service_date: '2026-10-02', vehicle_id: null },
  ]
  async function open(rows: unknown, errors = {}) {
    operatorState(['ja'])
    fake = fakeSupabase(rows, errors)
    const wrapper = await mountSuspended(PastTripPicker, { props: { modelValue: true, vehicles } })
    await flushPromises()
    return wrapper
  }

  it('finds a trip by name or date and hands it over to copy', async () => {
    const wrapper = await open(past)
    expect(byTestId('past-trip')).toHaveLength(2)
    const search = byTestId('past-search')[0]!.querySelector('input') as HTMLInputElement
    search.value = '2026-10'
    search.dispatchEvent(new Event('input'))
    await flushPromises()
    expect(byTestId('past-trip')).toHaveLength(1)
    byTestId('past-trip')[0]!.click()
    await flushPromises()
    expect(wrapper.emitted('copy')).toEqual([[past[1]]])
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  it('says when there are none, and when they could not be read', async () => {
    const wrapper = await open([])
    expect(body().textContent).toContain('No trips found')
    wrapper.unmount()
    await open([], { staff_trip_instance: { message: 'network' } })
    expect(body().textContent).toContain('could not be loaded')
    expect(body().textContent).not.toContain('No trips found')
  })
})

describe('DriverVehicleDialog', () => {
  it('inserts new assignments and deletes removed ones', async () => {
    operatorState(['ja'])
    await mountSuspended(DriverVehicleDialog, {
      props: { modelValue: true, vehicle: { id: 'v1', name: 'Bus 1' }, drivers: ['me', 'd2'], assigned: ['d2'] },
    })
    await flushPromises()
    const options = byTestId('driver-option')
    expect(options.map(o => o.textContent)).toEqual(['You', 'Driver d2'])
    // Assign "me", unassign d2.
    for (const option of options) {
      ;(option.querySelector('input') as HTMLInputElement).click()
      await flushPromises()
    }
    const save = [...body().querySelectorAll('button')].find(b => b.textContent?.includes('Save'))!
    save.click()
    await flushPromises()
    const insert = fake.calls.find(c => c.table === 'driver_vehicle' && c.op === 'insert')
    expect(insert?.args[0]).toEqual([{ operator_id: 'op1', user_id: 'me', vehicle_id: 'v1' }])
    expect(fake.calls.some(c => c.table === 'driver_vehicle' && c.op === 'in' && JSON.stringify(c.args) === JSON.stringify(['user_id', ['d2']]))).toBe(true)
  })
})

describe('BrandingImageUpload', () => {
  async function choose(file: File) {
    const wrapper = await mountSuspended(BrandingImageUpload, { props: { modelValue: null, kind: 'logo', operatorId: 'op1', label: 'Logo' } })
    const input = wrapper.find('[data-testid="branding-logo-file"]')
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    await flushPromises()
    return wrapper
  }

  it('rejects a file that is too large without uploading it', async () => {
    const wrapper = await choose(new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'logo.png', { type: 'image/png' }))
    expect(wrapper.text()).toContain('at most 2 MB')
    expect(fake.storageCalls).toEqual([])
  })

  it('rejects SVG', async () => {
    const wrapper = await choose(new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' }))
    expect(wrapper.text()).toContain('PNG, JPEG or WebP')
    expect(fake.storageCalls).toEqual([])
  })

  it('rejects a file whose content is not the claimed type', async () => {
    const wrapper = await choose(new File(['<svg/>'], 'logo.png', { type: 'image/png' }))
    expect(wrapper.text()).toContain('PNG, JPEG or WebP')
    expect(fake.storageCalls).toEqual([])
  })

  it('uploads to a new file under the operator and returns its public URL, without touching the saved file', async () => {
    const wrapper = await choose(new File([PNG_BYTES], 'logo.png', { type: 'image/png' }))
    expect(fake.storageCalls).toHaveLength(1)
    expect(fake.storageCalls[0]).toMatchObject({ table: 'operator-branding', op: 'upload', args: [expect.stringMatching(/^op1\/logo-\d+\.png$/), expect.any(File), { contentType: 'image/png', cacheControl: '31536000' }] })
    const url = wrapper.emitted('update:modelValue')!.at(-1)![0] as string
    expect(url).toMatch(/^https:\/\/project\.supabase\.co\/storage\/v1\/object\/public\/operator-branding\/op1\/logo-\d+\.png$/)
    expect(wrapper.emitted('uploaded')![0]![0]).toMatch(/^op1\/logo-\d+\.png$/)
  })
})

describe('Settings: branding save', () => {
  const saved = `${BUCKET_URL}/op1/logo-1.png`

  async function saveWithNewLogo() {
    operatorState(['ja'], { branding: { logo_url: saved, color: '1E6FD9' } })
    const wrapper = await mountSuspended(SettingsPage)
    await flushPromises()
    const input = wrapper.find('[data-testid="branding-logo-file"]')
    Object.defineProperty(input.element, 'files', { value: [new File([PNG_BYTES], 'new.png', { type: 'image/png' })], configurable: true })
    await input.trigger('change')
    await flushPromises()
    const save = wrapper.findAll('button').find(b => b.text() === 'Save')!
    await save.trigger('click')
    await flushPromises()
    return wrapper
  }

  it('saves only if nobody saved since loading, then deletes just the replaced logo', async () => {
    fake = fakeSupabase(table => (table === 'operator' ? { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T01:00:00+00:00' } : []))
    await saveWithNewLogo()
    const update = fake.calls.find(c => c.table === 'operator' && c.op === 'update')!
    expect((update.args[0] as { branding: { logo_url: string } }).branding.logo_url).toMatch(/\/op1\/logo-\d+\.png$/)
    expect(fake.calls).toContainEqual({ table: 'operator', op: 'eq', args: ['updated_at', '2026-11-26T00:00:00+00:00'] })
    const removes = fake.storageCalls.filter(c => c.op === 'remove')
    expect(removes).toEqual([{ table: 'operator-branding', op: 'remove', args: [['op1/logo-1.png']] }])
    // Never a sweep of the folder.
    expect(fake.storageCalls.some(c => c.op === 'list')).toBe(false)
  })

  it('on a conflict, deletes nothing and reloads', async () => {
    fake = fakeSupabase(table => (table === 'operator' ? null : []))
    await saveWithNewLogo()
    expect(fake.storageCalls.filter(c => c.op === 'remove')).toEqual([])
    expect(fake.calls.some(c => c.table === 'staff_role' && c.op === 'select')).toBe(true)
    expect(useState<{ text: string }[]>('notices').value.map(n => n.text).join()).toContain('changed elsewhere')
  })
})

describe('PostDialog', () => {
  it('fills a "no bus today" post as a cancellation in the operator languages', async () => {
    operatorState(['ja', 'en', 'ko'])
    await mountSuspended(PostDialog, { props: { modelValue: true, post: null, audiences: [], routes: [] } })
    await flushPromises()
    // Text typed in a language without template text stays.
    const ko = body().querySelector('[data-testid="i18n-ko"] input') as HTMLInputElement
    ko.value = '오늘 버스 없음'
    ko.dispatchEvent(new Event('input'))
    await flushPromises()
    const button = [...body().querySelectorAll('[data-testid="post-templates"] button')].find(b => b.textContent?.includes('No bus today'))!
    ;(button as HTMLButtonElement).click()
    await flushPromises()
    const values = [...body().querySelectorAll('input, textarea')].map(i => (i as HTMLInputElement).value)
    expect(values).toContain('本日の運行はありません')
    expect(values).toContain('No bus today')
    expect(values).toContain('오늘 버스 없음')
    expect(byTestId('post-category')[0]!.textContent).toContain('Cancellation')
  })

  const post = { id: 'p1', operator_id: 'op1', title: { en: 'Snow' }, body: { en: 'No bus' }, audience_id: null, route_id: null, published_at: '2026-12-01T00:00:00Z', expires_at: null, send_push: true, category: 'general', updated_at: 'v1' } as never

  it('says how many phones got the notification and locks the switch off once sent', async () => {
    operatorState(['en'])
    fake = fakeSupabase(table => (table === 'post_push' ? { recipients: 12 } : []))
    await mountSuspended(PostDialog, { props: { modelValue: true, post: { ...(post as object), send_push: false } as never, audiences: [], routes: [] } })
    await flushPromises()
    expect(fake.calls.some(c => c.table === 'post_push' && c.op === 'eq' && c.args[1] === 'p1')).toBe(true)
    expect(body().textContent).toContain('Sent to 12 phones. It won\'t be sent again.')
    expect((byTestId('post-send-push')[0]!.querySelector('input') as HTMLInputElement).disabled).toBe(true)
  })

  it('explains the notification and keeps the switch while the post is not sent', async () => {
    operatorState(['en'])
    fake = fakeSupabase(table => (table === 'post_push' ? null : []))
    await mountSuspended(PostDialog, { props: { modelValue: true, post, audiences: [], routes: [] } })
    await flushPromises()
    expect(body().textContent).toContain('Everyone who can see this post and allows notifications gets one notification')
    expect((byTestId('post-send-push')[0]!.querySelector('input') as HTMLInputElement).disabled).toBe(false)
  })

  it('names one phone, and posts published before pushes existed', async () => {
    operatorState(['en'])
    fake = fakeSupabase(table => (table === 'post_push' ? { recipients: 1 } : []))
    await mountSuspended(PostDialog, { props: { modelValue: true, post, audiences: [], routes: [] } })
    await flushPromises()
    expect(body().textContent).toContain('Sent to 1 phone.')
    document.body.innerHTML = ''
    fake = fakeSupabase(table => (table === 'post_push' ? { recipients: null } : []))
    await mountSuspended(PostDialog, { props: { modelValue: true, post, audiences: [], routes: [] } })
    await flushPromises()
    expect(body().textContent).toContain('published before news could send notifications')
  })

  it('lets staff turn off a pushed post\'s switch but not turn it on again', async () => {
    operatorState(['en'])
    fake = fakeSupabase(table => (table === 'post_push' ? { recipients: 3 } : []))
    await mountSuspended(PostDialog, { props: { modelValue: true, post: { ...(post as object), send_push: true } as never, audiences: [], routes: [] } })
    await flushPromises()
    expect((byTestId('post-send-push')[0]!.querySelector('input') as HTMLInputElement).disabled).toBe(false)
  })

  describe('publish now (office#124)', () => {
    const draft = { ...(post as object), published_at: null, send_push: false } as never
    const clickRadio = async (value: string) => {
      ;(body().querySelector(`input[type="radio"][value="${value}"]`) as HTMLInputElement).click()
      await flushPromises()
    }
    const saveButton = () => [...body().querySelectorAll('button')].find(b => b.textContent?.trim() === 'Save') as HTMLButtonElement
    const writes = () => fake.calls.filter(c => c.table === 'post' && (c.op === 'insert' || c.op === 'update'))
    const notices = () => useState<{ text: string, color: string }[]>('notices').value
    beforeEach(() => {
      useState('notices').value = []
      // The update answers with the post's new version.
      fake = fakeSupabase(table => (table === 'post' ? { ...(post as object), updated_at: 'v2' } : []))
    })
    const typeInto = async (el: Element, value: string) => {
      ;(el as HTMLInputElement).value = value
      el.dispatchEvent(new Event('input'))
      await flushPromises()
    }

    it('saves a new post as a draft, then lets the database publish it', async () => {
      operatorState(['en'])
      fake = fakeSupabase(table => (table === 'post' ? { id: 'new1', updated_at: 'v2', published_at: null } : []))
      const wrapper = await mountSuspended(PostDialog, { props: { modelValue: true, post: null, audiences: [], routes: [] } })
      await flushPromises()
      const fields = body().querySelectorAll('[data-testid="i18n-en"] input, [data-testid="i18n-en"] textarea')
      await typeInto(fields[0]!, 'Snow')
      await typeInto(fields[1]!, 'No bus today')
      await clickRadio('now')
      saveButton().click()
      await flushPromises()
      const insert = fake.calls.find(c => c.table === 'post' && c.op === 'insert')!
      expect((insert.args[0] as Record<string, unknown>).published_at).toBeNull()
      expect(fake.calls.some(c => c.table === 'post' && c.op === 'select')).toBe(true)
      expect(fake.client.rpc).toHaveBeenCalledWith('publish_post_now', { p_post: 'new1', p_updated_at: 'v2' })
      expect(notices().map(n => n.text)).toContain('Saved')
      expect(wrapper.emitted('saved')).toHaveLength(1)
      expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([false])
    })

    it('publishes an existing draft: update without a browser time, then the RPC', async () => {
      operatorState(['en'])
      await mountSuspended(PostDialog, { props: { modelValue: true, post: draft, audiences: [], routes: [] } })
      await flushPromises()
      await clickRadio('now')
      saveButton().click()
      await flushPromises()
      expect(writes().map(c => c.op)).toEqual(['update'])
      expect((writes()[0]!.args[0] as Record<string, unknown>).published_at).toBeNull()
      expect(fake.calls.some(c => c.table === 'post' && c.op === 'eq' && c.args[1] === 'p1')).toBe(true)
      expect(fake.client.rpc).toHaveBeenCalledWith('publish_post_now', { p_post: 'p1', p_updated_at: 'v2' })
    })

    it('keeps the time of a post that is already published', async () => {
      operatorState(['en'])
      await mountSuspended(PostDialog, { props: { modelValue: true, post, audiences: [], routes: [] } })
      await flushPromises()
      await clickRadio('now')
      saveButton().click()
      await flushPromises()
      expect('published_at' in (writes()[0]!.args[0] as Record<string, unknown>)).toBe(false)
      expect(fake.client.rpc).toHaveBeenCalledWith('publish_post_now', { p_post: 'p1', p_updated_at: 'v2' })
    })

    it('leaves the post a draft when publishing fails, and saving again updates the same post', async () => {
      operatorState(['en'])
      fake = fakeSupabase(table => (table === 'post' ? { id: 'new1', updated_at: 'v2', published_at: null } : []))
      fake.client.rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } } as never)
      const wrapper = await mountSuspended(PostDialog, { props: { modelValue: true, post: null, audiences: [], routes: [] } })
      await flushPromises()
      const fields = body().querySelectorAll('[data-testid="i18n-en"] input, [data-testid="i18n-en"] textarea')
      await typeInto(fields[0]!, 'Snow')
      await typeInto(fields[1]!, 'No bus today')
      await clickRadio('now')
      saveButton().click()
      await flushPromises()
      expect(notices().every(n => n.color === 'error')).toBe(true)
      expect(notices().map(n => n.text).join()).toContain('boom')
      expect(notices().map(n => n.text)).not.toContain('Saved')
      expect(notices().map(n => n.text)).toContain('Saved as a draft. Please publish again.')
      // The list reloads to show the draft; the dialog stays open.
      expect(wrapper.emitted('saved')).toHaveLength(1)
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      saveButton().click()
      await flushPromises()
      expect(writes().map(c => c.op)).toEqual(['insert', 'update'])
      expect(fake.calls.some(c => c.table === 'post' && c.op === 'eq' && c.args[1] === 'new1')).toBe(true)
      expect(fake.client.rpc).toHaveBeenLastCalledWith('publish_post_now', { p_post: 'new1', p_updated_at: 'v2' })
      expect(notices().map(n => n.text)).toContain('Saved')
    })

    const scheduled = (at: string, extra: Record<string, unknown> = {}) => ({ ...(post as object), published_at: at, send_push: false, ...extra }) as never

    it('keeps the time of a scheduled post switched to "now" (the database publishes it)', async () => {
      operatorState(['en'])
      await mountSuspended(PostDialog, { props: { modelValue: true, post: scheduled('2099-01-01T00:00:00Z'), audiences: [], routes: [] } })
      await flushPromises()
      await clickRadio('now')
      saveButton().click()
      await flushPromises()
      expect('published_at' in (writes()[0]!.args[0] as Record<string, unknown>)).toBe(false)
      expect(fake.client.rpc).toHaveBeenCalledWith('publish_post_now', { p_post: 'p1', p_updated_at: 'v2' })
    })

    it('never turns a just-published post into a draft, whatever the browser clock says', async () => {
      operatorState(['en'])
      // Published a moment ago by the database, but a minute ahead of a slow browser clock.
      const justNow = new Date(Date.now() + 60_000).toISOString()
      await mountSuspended(PostDialog, { props: { modelValue: true, post: scheduled(justNow), audiences: [], routes: [] } })
      await flushPromises()
      await clickRadio('now')
      saveButton().click()
      await flushPromises()
      expect('published_at' in (writes()[0]!.args[0] as Record<string, unknown>)).toBe(false)
    })

    it('saves as a draft first when the new expiry is before the stored time', async () => {
      operatorState(['en'])
      await mountSuspended(PostDialog, { props: { modelValue: true, post: scheduled('2099-01-05T00:00:00Z', { expires_at: '2099-01-02T00:00:00Z' }), audiences: [], routes: [] } })
      await flushPromises()
      await clickRadio('now')
      saveButton().click()
      await flushPromises()
      expect((writes()[0]!.args[0] as Record<string, unknown>).published_at).toBeNull()
      expect(fake.client.rpc).toHaveBeenCalledWith('publish_post_now', { p_post: 'p1', p_updated_at: 'v2' })
    })

    it('says nothing about a draft when a scheduled post could not be published (it keeps its time)', async () => {
      operatorState(['en'])
      fake.client.rpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } } as never)
      await mountSuspended(PostDialog, { props: { modelValue: true, post: scheduled('2099-01-01T00:00:00Z'), audiences: [], routes: [] } })
      await flushPromises()
      await clickRadio('now')
      saveButton().click()
      await flushPromises()
      expect(notices().map(n => n.text).join()).toContain('boom')
      expect(notices().map(n => n.text)).not.toContain('Saved as a draft. Please publish again.')
    })

    it('shows the expiry rule in plain words when the database refuses the times', async () => {
      operatorState(['en'])
      fake = fakeSupabase([], { post: { code: '23514', message: 'new row for relation "post" violates check constraint "post_check"' } as never })
      await mountSuspended(PostDialog, { props: { modelValue: true, post: draft, audiences: [], routes: [] } })
      await flushPromises()
      await clickRadio('now')
      saveButton().click()
      await flushPromises()
      expect(notices().map(n => n.text)).toEqual(['Must be after the publish time.'])
      expect(fake.client.rpc).not.toHaveBeenCalled()
    })

    it('checks the expiry again at save time, not only when it was typed', async () => {
      operatorState(['en'])
      vi.useFakeTimers({ toFake: ['Date'] })
      try {
        vi.setSystemTime(new Date('2098-12-31T23:58:00Z'))
        await mountSuspended(PostDialog, { props: { modelValue: true, post: { ...(draft as object), expires_at: '2098-12-31T23:59:00Z' } as never, audiences: [], routes: [] } })
        await flushPromises()
        await clickRadio('now')
        expect(saveButton().disabled).toBe(false)
        // Two minutes later the form still shows no error, but the expiry has passed.
        vi.setSystemTime(new Date('2099-01-01T00:00:00Z'))
        saveButton().click()
        await flushPromises()
        expect(notices().map(n => n.text)).toEqual(['Must be after the publish time.'])
        expect(writes()).toEqual([])
      }
      finally {
        vi.useRealTimers()
      }
    })

    it('saves once when Save is pressed twice', async () => {
      operatorState(['en'])
      await mountSuspended(PostDialog, { props: { modelValue: true, post: draft, audiences: [], routes: [] } })
      await flushPromises()
      await clickRadio('now')
      saveButton().click()
      saveButton().click()
      await flushPromises()
      expect(writes()).toHaveLength(1)
      expect(fake.client.rpc).toHaveBeenCalledTimes(1)
    })

    it('sends the chosen time for "at" and does not call the RPC', async () => {
      operatorState(['en'])
      await mountSuspended(PostDialog, { props: { modelValue: true, post: draft, audiences: [], routes: [] } })
      await flushPromises()
      await clickRadio('at')
      const at = body().querySelector('input[type="datetime-local"]')!
      await typeInto(at, '2099-01-02T09:30')
      saveButton().click()
      await flushPromises()
      expect((writes()[0]!.args[0] as Record<string, unknown>).published_at).toBe('2099-01-02T00:30:00.000Z')
      expect(fake.client.rpc).not.toHaveBeenCalled()
    })

    it('refuses an expiry that has already passed for "now"', async () => {
      operatorState(['en'])
      await mountSuspended(PostDialog, { props: { modelValue: true, post: { ...(draft as object), expires_at: '2020-01-01T00:00:00Z' } as never, audiences: [], routes: [] } })
      await flushPromises()
      await clickRadio('now')
      expect(body().textContent).toContain('Must be after the publish time.')
      expect(saveButton().disabled).toBe(true)
      expect(writes()).toEqual([])
    })
  })

  describe('only what was read goes out (office#209)', () => {
    const draft = { ...(post as object), published_at: null, send_push: false } as never
    const newer = { ...(post as object), title: { en: 'Snow and ice' }, body: { en: 'No bus until Friday' }, published_at: null, send_push: false, updated_at: 'v2' }
    const button = (text: string) => [...body().querySelectorAll('button')].find(b => b.textContent?.trim() === text) as HTMLButtonElement
    const press = async (text: string) => {
      button(text).click()
      await flushPromises()
    }
    const now = async () => {
      ;(body().querySelector('input[type="radio"][value="now"]') as HTMLInputElement).click()
      await flushPromises()
    }
    const values = () => [...body().querySelectorAll('[data-testid="i18n-en"] input, [data-testid="i18n-en"] textarea:not([aria-hidden])')].map(i => (i as HTMLInputElement).value).filter(Boolean)
    const notices = () => useState<{ text: string }[]>('notices').value.map(n => n.text)
    const isUpdate = (ops: { op: string }[]) => ops.some(o => o.op === 'update')
    const mount = (extra: object = {}) => mountSuspended(PostDialog, { props: { modelValue: true, post: draft, audiences: [], routes: [], ...extra } })
    beforeEach(() => {
      operatorState(['en'])
      useState('notices').value = []
    })

    it('saves only the version that was read', async () => {
      fake = fakeSupabase(table => (table === 'post' ? newer : null))
      await mount()
      await press('Save')
      expect(fake.calls.some(c => c.table === 'post' && c.op === 'eq' && c.args[0] === 'updated_at' && c.args[1] === 'v1')).toBe(true)
    })

    it('changed before the save: publishes nothing and shows the new text first', async () => {
      let changed = true
      fake = fakeSupabase((table, ops) => (table !== 'post' ? null : isUpdate(ops) && changed ? null : newer))
      const wrapper = await mount({ apiKeyName: 'Weather desk' })
      const title = body().querySelector('[data-testid="i18n-en"] input') as HTMLInputElement
      title.value = 'My title'
      title.dispatchEvent(new Event('input'))
      await now()
      await press('Save')
      expect(fake.client.rpc).not.toHaveBeenCalled()
      expect(byTestId('post-changed')[0]!.textContent).toContain('It has not been published.')
      expect(values()).toEqual(['Snow and ice', 'No bus until Friday'])
      // What was typed can still be copied.
      expect(byTestId('post-typed')[0]!.textContent).toContain('My title')
      // Publishing is a new decision, without the one-click button.
      expect((body().querySelector('input[type="radio"][value="draft"]') as HTMLInputElement).checked).toBe(true)
      expect(byTestId('post-release')).toHaveLength(0)
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      expect(notices()).toEqual([])
      changed = false
      await now()
      await press('Save')
      expect(fake.calls.filter(c => c.op === 'eq' && c.args[0] === 'updated_at').map(c => c.args[1])).toEqual(['v1', 'v2'])
      expect(fake.client.rpc).toHaveBeenCalledWith('publish_post_now', { p_post: 'p1', p_updated_at: 'v2' })
    })

    it('says nothing about typed text when nothing was typed, whatever order the languages come in', async () => {
      operatorState(['ja', 'en'])
      const two = { ...(draft as object), title: { en: 'Snow', ja: '雪' }, body: { en: 'No bus', ja: '運休' } } as never
      fake = fakeSupabase((table, ops) => (table !== 'post' || isUpdate(ops) ? null : newer))
      await mount({ post: two })
      await press('Save')
      expect(byTestId('post-changed')).toHaveLength(1)
      expect(byTestId('post-typed')).toHaveLength(0)
    })

    it('changed between the save and publishing: the same', async () => {
      const newest = { ...newer, title: { en: 'Newest' }, updated_at: 'v3' }
      fake = fakeSupabase((table, ops) => (table !== 'post' ? null : isUpdate(ops) ? newer : newest))
      fake.client.rpc.mockResolvedValueOnce({ data: null, error: { code: 'BP409', message: 'the post was changed meanwhile' } } as never)
      await mount({ apiKeyName: 'Weather desk' })
      ;(byTestId('post-release')[0] as HTMLButtonElement).click()
      await flushPromises()
      expect(fake.client.rpc).toHaveBeenCalledTimes(1)
      expect(byTestId('post-changed')).toHaveLength(1)
      expect(byTestId('post-typed')).toHaveLength(0)
      expect(values()[0]).toBe('Newest')
      expect(notices()).toEqual([])
    })

    it('a draft from the API names its key and goes out with one click', async () => {
      fake = fakeSupabase(table => (table === 'post' ? newer : null))
      await mount({ apiKeyName: 'Weather desk' })
      expect(byTestId('post-api')[0]!.textContent).toContain('API key “Weather desk”')
      expect(byTestId('post-api')[0]!.textContent).toContain('riders get exactly what is below')
      await press('Publish this')
      expect(fake.client.rpc).toHaveBeenCalledWith('publish_post_now', { p_post: 'p1', p_updated_at: 'v2' })
      expect(notices()).toEqual(['Saved'])
    })

    it('a post written in Office has neither', async () => {
      await mount()
      expect(byTestId('post-api')).toHaveLength(0)
      expect(byTestId('post-release')).toHaveLength(0)
    })

    it('gone: the form stays with its text, and nothing can be saved', async () => {
      fake = fakeSupabase(() => null)
      const wrapper = await mount()
      await press('Save')
      expect(byTestId('post-gone')).toHaveLength(1)
      expect(values()).toEqual(['Snow', 'No bus'])
      expect(button('Save').disabled).toBe(true)
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    })

    it('says when the person may no longer edit', async () => {
      fake = fakeSupabase((table, ops) => (table !== 'post' || isUpdate(ops) ? null : { ...(draft as object), title: { en: 'x' } }))
      await mount()
      await press('Save')
      expect(notices().join()).toContain('no longer be allowed')
    })

    it('the answer of an earlier save got lost: goes on, as the post is what was sent', async () => {
      fake = fakeSupabase((table, ops) => (table !== 'post' || isUpdate(ops) ? null : { ...(draft as object), updated_at: 'v2' }))
      await mount({ apiKeyName: 'Weather desk' })
      await press('Publish this')
      expect(byTestId('post-changed')).toHaveLength(0)
      expect(fake.client.rpc).toHaveBeenCalledWith('publish_post_now', { p_post: 'p1', p_updated_at: 'v2' })
    })

    it('a draft whose end has passed says so and stays as it is', async () => {
      fake = fakeSupabase(() => null)
      await mount({ apiKeyName: 'Weather desk', post: { ...(draft as object), expires_at: '2020-01-01T00:00:00Z' } })
      await press('Publish this')
      expect(notices()).toEqual(['Its “Hide after” time has passed. Change the time, then publish.'])
      expect(byTestId('post-release')).toHaveLength(1)
      expect(fake.calls.some(c => c.op === 'update')).toBe(false)
    })

    it('while a save runs the form is locked, and a slow answer never touches the next post', async () => {
      let answer!: () => void
      const slow = new Promise<void>((resolve) => { answer = resolve })
      const saved = { ...(draft as object), updated_at: 'v2' }
      fake = fakeSupabase(table => (table === 'post' ? saved : null))
      const from = fake.client.from
      fake.client.from = ((table: string) => {
        const chain = from(table) as Record<string, unknown> & { then: (r: (v: unknown) => unknown) => unknown }
        const then = chain.then
        if (table === 'post') chain.then = r => slow.then(() => then(r))
        return chain
      }) as typeof from
      const wrapper = await mount({ apiKeyName: 'Weather desk' })
      await press('Publish this')
      expect(button('Cancel').disabled).toBe(true)
      expect((body().querySelector('input[type="radio"][value="draft"]') as HTMLInputElement).disabled).toBe(true)
      // Closed from outside, and another draft opened, before the answer.
      await wrapper.setProps({ modelValue: false })
      const other = { ...(draft as object), id: 'p2', title: { en: 'Other' }, updated_at: 'w1' }
      await wrapper.setProps({ modelValue: true, post: other as never })
      await flushPromises()
      answer()
      await flushPromises()
      // The first one went out as decided; the second is still open, untouched.
      expect(fake.client.rpc).toHaveBeenCalledTimes(1)
      expect(fake.client.rpc).toHaveBeenCalledWith('publish_post_now', { p_post: 'p1', p_updated_at: 'v2' })
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      expect(values()[0]).toBe('Other')
      expect((body().querySelector('input[type="radio"][value="draft"]') as HTMLInputElement).checked).toBe(true)
      await press('Save')
      expect(fake.calls.filter(c => c.op === 'eq' && c.args[0] === 'updated_at').map(c => c.args[1])).toEqual(['v1', 'w1'])
    })
  })

  it('reads no push for a new post', async () => {
    operatorState(['en'])
    await mountSuspended(PostDialog, { props: { modelValue: true, post: null, audiences: [], routes: [] } })
    await flushPromises()
    expect(fake.calls.some(c => c.table === 'post_push')).toBe(false)
  })
})
