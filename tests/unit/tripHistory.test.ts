import { describe, expect, it } from 'vitest'
import { endRecorded, filterHistory, historyCsv, historyDays, readHistoryStops, stopResult } from '../../app/utils/tripHistory'
import type { HistoryRow } from '../../app/utils/tripHistory'

const stop = (sequence: number, stopId: string | null, at: Partial<HistoryRow['stops'][number]> = {}) => ({ sequence, stopId, arrivedAt: null, departedAt: null, passedAt: null, ...at })
const row = (over: Partial<HistoryRow>): HistoryRow => ({
  id: 'x', trip_instance_id: 't', kind: 'scheduled', service_date: '2026-11-26', status: 'completed', title: null,
  route_id: 'r1', vehicle_id: 'v1', vehicle_name: 'Bus 1', started_at: '2026-11-25T22:20:00+00:00', ended_at: '2026-11-25T23:05:00+00:00',
  route: { name: { ja: '北' }, short_name: 'A' }, trip_pattern: { name: '往路' }, stops: [], ...over,
})

describe('readHistoryStops', () => {
  it('reads the stops in order and leaves out what it cannot read', () => {
    expect(readHistoryStops([
      { sequence: 20, stop_id: 's2', state: 'passed', arrived_at: null, departed_at: null, passed_at: '2026-11-25T22:52:00+00:00' },
      { sequence: 10, stop_id: null, state: 'departed', arrived_at: '2026-11-25T22:20:00+00:00', departed_at: 'soon', passed_at: null },
      null, 'x', { stop_id: 's3' },
    ])).toEqual([
      stop(10, null, { arrivedAt: '2026-11-25T22:20:00+00:00' }),
      stop(20, 's2', { passedAt: '2026-11-25T22:52:00+00:00' }),
    ])
    expect(readHistoryStops(null)).toEqual([])
    expect(readHistoryStops({})).toEqual([])
  })
})

describe('what the record says', () => {
  const at = '2026-11-25T22:52:00+00:00'
  it('tells a stop not served from one without a record', () => {
    expect(stopResult(stop(1, 's', { arrivedAt: at }), 'completed')).toBe('stopped')
    expect(stopResult(stop(1, 's', { passedAt: at }), 'completed')).toBe('passed')
    expect(stopResult(stop(1, 's'), 'completed')).toBe('noRecord')
    expect(stopResult(stop(1, 's'), 'cancelled')).toBe('notReached')
  })
  it('knows the end only when the bus was seen at the last stop, or the crew ended the trip', () => {
    expect(endRecorded(row({ stops: [stop(1, 's'), stop(2, 't', { arrivedAt: at })] }))).toBe(true)
    expect(endRecorded(row({ stops: [stop(1, 's', { arrivedAt: at }), stop(2, 't')] }))).toBe(false)
    expect(endRecorded(row({ status: 'cancelled', stops: [stop(1, 's')] }))).toBe(true)
    expect(endRecorded(row({ stops: [] }))).toBe(true)
  })
})

describe('filterHistory', () => {
  const rows = [
    row({ id: 'a', stops: [stop(1, 's1')] }),
    row({ id: 'b', route_id: 'r2', vehicle_id: null, vehicle_name: 'Old', stops: [stop(1, 's2')] }),
  ]
  const ids = (f: Partial<Parameters<typeof filterHistory>[1]>) => filterHistory(rows, { routeId: null, vehicle: null, stopId: null, ...f }).map(r => r.id)
  it('filters by route, vehicle (a deleted one by its name) and stop', () => {
    expect(ids({})).toEqual(['a', 'b'])
    expect(ids({ routeId: 'r2' })).toEqual(['b'])
    expect(ids({ vehicle: 'v1' })).toEqual(['a'])
    expect(ids({ vehicle: 'name:Old' })).toEqual(['b'])
    expect(ids({ stopId: 's1' })).toEqual(['a'])
    expect(ids({ stopId: 's1', routeId: 'r2' })).toEqual([])
  })
})

it('historyDays groups by service date and keeps the order', () => {
  expect(historyDays([row({ id: 'a' }), row({ id: 'b' }), row({ id: 'c', service_date: '2026-11-25' })]).map(d => [d.date, d.rows.map(r => r.id)]))
    .toEqual([['2026-11-26', ['a', 'b']], ['2026-11-25', ['c']]])
})

describe('historyCsv', () => {
  const ctx = { timeZone: 'Asia/Tokyo', t: (k: string) => k, tripName: (r: HistoryRow) => `trip ${r.id}`, stopName: (id: string | null) => (id === 's1' ? '=Gate' : '?') }
  const rows = [
    row({ id: 'late', started_at: '2026-11-26T06:00:00+00:00', status: 'cancelled' }),
    row({ id: 'early', stops: [stop(10, 's1', { arrivedAt: '2026-11-25T22:52:10+00:00', departedAt: '2026-11-25T22:53:00+00:00' }), stop(20, 's2')] }),
  ]
  const lines = (stopId: string | null) => historyCsv(rows, stopId, ctx).trim().split('\r\n')
  it('has a line per stop, oldest trip first, in the operator\'s time', () => {
    const [header, first, second, third] = lines(null)
    expect(header).toContain('history.arrival (Asia/Tokyo)')
    // A name that looks like a formula stays text in Excel.
    expect(first).toMatch(/^2026-11-26,trip early,Bus 1,history\.endUnknown,2026-11-26 07:20[^,]*,,1,'=Gate,history\.results\.stopped,2026-11-26 07:52/)
    expect(second).toMatch(/,2,\?,history\.results\.noRecord,,,$/)
    expect(third).toMatch(/^2026-11-26,trip late,Bus 1,history\.cancelled,.*,,,,,,$/)
  })
  it('has only the chosen stop', () => {
    expect(lines('s2').filter(l => l.includes('early'))).toEqual([expect.stringMatching(/,2,\?,history\.results\.noRecord,,,$/)])
  })
})
