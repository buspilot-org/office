// Who the server tells about a cancelled trip (server#513): the same cases as
// its own test, 98_cancelled_trip_notice_test.sql.
import { describe, expect, it } from 'vitest'
import { cancelCrew, type CancelCrewInput, type OpenShift } from '../../app/utils/cancelCrew'

const shift = (over: Partial<OpenShift> = {}): OpenShift => ({ vehicle_id: 'bus1', planned_shift_id: null, started_at: '2026-12-25T00:00:00Z', crew: ['a'], ...over })
const plan = (user_id: string | null, started = false) => ({ id: 'p1', user_id, started })
const ask = (over: Partial<CancelCrewInput>) => cancelCrew({ plan: null, open: [], vehicleId: 'bus1', today: true, over: false, me: 'office', ...over })
const told = (...userIds: string[]) => ({ kind: 'told', userIds })

describe('cancelCrew', () => {
  it.each<[string, Partial<CancelCrewInput>, unknown]>([
    ['nobody planned, no shift', {}, { kind: 'nobody' }],
    ['planned, nobody on duty', { plan: plan('a') }, told('a')],
    ['planned without a person', { plan: plan(null) }, { kind: 'nobody' }],
    ['the shift started from the plan, by somebody else, with an assistant', { plan: plan('a', true), open: [shift({ planned_shift_id: 'p1', crew: ['b', 'c'] })] }, told('b', 'c')],
    ['… also on another bus', { plan: plan('a', true), open: [shift({ planned_shift_id: 'p1', vehicle_id: 'bus2', crew: ['b'] })] }, told('b')],
    ['the plan\'s shift goes before a newer one on the bus', { plan: plan('a', true), open: [shift({ crew: ['z'], started_at: '2026-12-25T09:00:00Z' }), shift({ planned_shift_id: 'p1', crew: ['a'] })] }, told('a')],
    ['no plan: the crew on its bus today', { open: [shift()] }, told('a')],
    ['… the newer of two shifts', { open: [shift({ crew: ['a'] }), shift({ crew: ['b'], started_at: '2026-12-25T01:00:00Z' })] }, told('b')],
    ['… but first one started without a plan, as the server does', { open: [shift({ crew: ['a'] }), shift({ crew: ['b'], started_at: '2026-12-25T01:00:00Z', planned_shift_id: 'p2' })] }, told('a')],
    ['… not for tomorrow', { open: [shift()], today: false }, { kind: 'nobody' }],
    ['… not without a bus', { open: [shift({ vehicle_id: null })], vehicleId: null }, { kind: 'nobody' }],
    ['a colleague has yet to come: not the crew on the bus now', { plan: plan('b'), open: [shift()] }, told('b')],
    ['the planned person is on the bus, in a shift without the plan', { plan: plan('a'), open: [shift({ crew: ['a', 'c'] })] }, told('a', 'c')],
    ['the planned shift is over: the crew on the bus now', { plan: plan('b', true), open: [shift()] }, told('a')],
    ['a shift nobody is on any more: the planned person', { plan: plan('b', true), open: [shift({ planned_shift_id: 'p1', crew: [] })] }, told('b')],
    ['planned for whoever cancels', { plan: plan('office') }, { kind: 'you' }],
    ['whoever cancels is on the bus: the crew knows', { open: [shift({ crew: ['office', 'c'] })] }, { kind: 'you' }],
    ['… but a colleague\'s later trip is told', { plan: plan('b'), open: [shift({ crew: ['office'] })] }, told('b')],
    ['the planned end is over', { plan: plan('a'), over: true }, { kind: 'over' }],
  ])('%s', (_, input, expected) => {
    expect(ask(input)).toEqual(expected)
  })
})
