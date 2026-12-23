// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { useDayPlan } from '../../app/composables/useDayPlan'
import { useOperator } from '../../app/composables/useOperator'
import { fakeSupabase } from './fakeSupabase'

const base = { status: 'planned', title: null, vehicle_id: null, pattern_id: null, not_before: null, planned_start: null, trip: null, route: null, trip_pattern: null }
const tables: Record<string, unknown> = {
  staff_trip_instance: [
    // The timetable's usual bus counts until the day has its own.
    { ...base, id: 'usual', kind: 'scheduled', pattern_id: 'p1', trip: { start_time: 7 * 3600, vehicle_id: 'v1' } },
    { ...base, id: 'changed', kind: 'scheduled', pattern_id: 'p1', vehicle_id: 'v2', trip: { start_time: 8 * 3600, vehicle_id: 'v1' } },
    { ...base, id: 'along', kind: 'live', pattern_id: 'p1', title: { ja: '臨時' }, not_before: '2026-11-26T00:00:00Z' },
    { ...base, id: 'extra', kind: 'live', pattern_id: 'p1', title: { ja: '増便' }, planned_start: '2026-11-26T03:00:00Z' },
    { ...base, id: 'stops', kind: 'live', title: { ja: '試合' } },
  ],
  pattern_stop: [{ pattern_id: 'p1', arrival_offset: 0 }, { pattern_id: 'p1', arrival_offset: 3600 }],
  trip_instance_stop: [
    { trip_instance_id: 'stops', planned_arrival: null, planned_departure: '2026-11-26T01:00:00+00:00' },
    { trip_instance_id: 'stops', planned_arrival: '2026-11-26T02:30:00+00:00', planned_departure: null },
  ],
}
mockNuxtImport('useSupabaseClient', () => () => fakeSupabase(table => tables[table] ?? []).client)

it('gives each trip its vehicle and its start and end', async () => {
  const { memberships, currentId } = useOperator()
  memberships.value = [{ operator: { id: 'op1', slug: 'op', name: { ja: '学校' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'public', updated_at: '' }, role: 'owner', can_book: true }] as never
  currentId.value = 'op1'
  let plan!: ReturnType<typeof useDayPlan>
  await mountSuspended(defineComponent({ setup() {
    plan = useDayPlan(ref('2026-11-26'))
    return () => h('div')
  } }))
  await flushPromises()
  expect(plan.error.value).toBeNull()
  const got = Object.fromEntries([...plan.trips.value.values()].map(t => [t.id, [t.vehicle_id, t.start && Date.parse(t.start), t.end && Date.parse(t.end)]]))
  const at = (iso: string) => Date.parse(iso)
  expect(got).toEqual({
    usual: ['v1', at('2026-11-25T22:00:00Z'), at('2026-11-25T23:00:00Z')],
    changed: ['v2', at('2026-11-25T23:00:00Z'), at('2026-11-26T00:00:00Z')],
    along: [null, at('2026-11-26T00:00:00Z'), at('2026-11-26T01:00:00Z')],
    extra: [null, at('2026-11-26T03:00:00Z'), at('2026-11-26T04:00:00Z')],
    stops: [null, at('2026-11-26T01:00:00Z'), at('2026-11-26T02:30:00Z')],
  })
})
