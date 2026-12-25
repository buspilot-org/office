// The Today page's own wiring for cancelling a timetable trip (office#225):
// who gets the action on today's and tomorrow's trips, and for which trips.
// And for extra trips: cancel one not started, end a running one (office#228).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import TodayPage from '~/pages/index.vue'
import { forgetReferences } from '../../app/utils/referenceCache'
import { fakeSupabase } from './fakeSupabase'

const trip = (id: string, status: string, kind = 'scheduled', date = '2026-12-10') => ({
  id, kind, status, service_date: date, trip_id: null, pattern_id: null, route_id: null, vehicle_id: null, title: null, visible_until: null,
  not_before: null, planned_start: null, started_at: null, ended_at: null, off_route_since: null, last_confirmed_stop_sequence: null,
  trip: kind === 'scheduled' ? { start_time: 13 * 3600 } : null, usual: { vehicle_id: 'v1' }, route: null, stop_events: [],
})
const { client } = fakeSupabase((table, ops) => {
  if (table === 'vehicle') return [{ id: 'v1', name: 'Bus 1', active: true }]
  if (table !== 'staff_trip_instance' || ops.some(o => o.op === 'gt')) return []
  return ops.some(o => o.op === 'range')
    ? [trip('tomorrow', 'planned', 'scheduled', '2026-12-11')]
    : [trip('planned', 'planned'), trip('running', 'active'), trip('gone', 'cancelled'), trip('extra', 'planned', 'live'), trip('extra-running', 'active', 'live'), { ...trip('extra-ended', 'cancelled', 'live'), started_at: '2026-12-10T00:30:00Z' }]
})
mockNuxtImport('useSupabaseClient', () => () => client)
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))
mockNuxtImport('useStaffStream', () => () => ({ live: ref(true) }))
const messages = { template: '<div />', methods: { changed() {}, refresh() {} } }
const stubs = { FirstSteps: true, LinesToCheck: messages, CrewToday: messages, LiveTripDialog: true, PastTripPicker: true, TripCancel: true, LiveTripEnd: true }

async function mount(role: string) {
  forgetReferences()
  useState('national-holidays').value = []
  useState('operator-memberships').value = [{ role, operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '' } }]
  useState<string | null>('operator-current').value = 'op1'
  const w = await mountSuspended(TodayPage, { global: { stubs } })
  await flushPromises()
  return w
}

describe('Today: cancelling a timetable trip', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-10T01:00:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
    useState<string | null>('operator-current').value = null
  })

  it('an editor can cancel the planned timetable trip of today and of tomorrow, nothing else', async () => {
    const w = await mount('editor')
    expect(w.get('[data-testid="vehicle-card"]').findAll('tbody tr')).toHaveLength(6)
    expect(w.get('[data-testid="vehicle-card"]').findAll('[data-testid="cancel-trip"]')).toHaveLength(1)
    expect(w.findAll('[data-testid="cancel-trip"]')).toHaveLength(2)
    await w.get('[data-testid="vehicle-card"] [data-testid="cancel-trip"]').trigger('click')
    const dialog = w.findComponent({ name: 'TripCancel' })
    expect(dialog.props('modelValue')).toMatchObject({ id: 'planned' })
    expect(dialog.props('vehicleName')).toBe('Bus 1 (usual vehicle)')
    w.unmount()
  })

  it('a driver sees both days without the action', async () => {
    const w = await mount('driver')
    expect(w.findAll('[data-testid="vehicle-card"] tbody tr')).toHaveLength(6)
    expect(w.findAll('[data-testid="tomorrow-trip"]')).toHaveLength(1)
    expect(w.find('[data-testid="cancel-trip"]').exists()).toBe(false)
    w.unmount()
  })

  it('an extra trip is cancelled before it starts, and ended by owners and editors while it runs', async () => {
    const w = await mount('editor')
    const extra = w.get('[data-testid="live-trips"]')
    const dialog = w.findComponent({ name: 'LiveTripEnd' })
    expect(extra.findAll('[data-testid="cancel-live-trip"]')).toHaveLength(1)
    await extra.get('[data-testid="cancel-live-trip"]').trigger('click')
    expect(dialog.props('modelValue')).toMatchObject({ id: 'extra' })
    expect(extra.findAll('[data-testid="end-live-trip"]')).toHaveLength(1)
    await extra.get('[data-testid="end-live-trip"]').trigger('click')
    expect(dialog.props('modelValue')).toMatchObject({ id: 'extra-running' })
    // One that was ended on the way did run: not "Cancelled".
    expect(extra.findAll('[data-testid="status-chip"]').map(c => c.text())).toContain('Stopped midway')
    expect(w.get('[data-testid="vehicle-card"]').text()).toContain('Cancelled')
    w.unmount()
  })

  it('a driver can cancel an extra trip, but not end a running one', async () => {
    const w = await mount('driver')
    expect(w.findAll('[data-testid="cancel-live-trip"]')).toHaveLength(1)
    expect(w.find('[data-testid="end-live-trip"]').exists()).toBe(false)
    w.unmount()
  })
})
