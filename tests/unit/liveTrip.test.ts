import { describe, expect, it } from 'vitest'
import {
  anyOrderStart,
  effectiveMapPermission,
  fitsEnds,
  longestIncreasing,
  liveDelayMinutes,
  liveTripEnd,
  liveTripSaveError,
  notBeforeError,
  plannedStartError,
  timeParam,
  liveRowSummary,
  plannedInput,
  plannedInstant,
  planStops,
  returnStops,
  returnTimeErrors,
  returnTitle,
  riderTimesMissing,
  savedKind,
  stopTimeErrors,
} from '../../app/utils/liveTrip'
import type { PlannedStop, PlannedStopForm } from '../../app/utils/liveTrip'

const at = (hhmm: string) => `2026-11-26T${hhmm}:00.000Z`
const saved: PlannedStop[] = [
  { stop_sequence: 10, stop_id: 'a', planned_arrival: at('01:00'), planned_departure: at('01:30') },
  { stop_sequence: 20, stop_id: 'b', planned_arrival: at('02:00'), planned_departure: null },
  { stop_sequence: 30, stop_id: 'c', planned_arrival: at('03:00'), planned_departure: null },
]
const asForm = (s: PlannedStop): PlannedStopForm => ({ origin: s.stop_sequence, stop_id: s.stop_id, planned_arrival: s.planned_arrival, planned_departure: s.planned_departure })

// The sequence each form row is saved at, in form order.
const seqs = (plan: { stops: PlannedStop[] }) => plan.stops.map(s => [s.stop_sequence, s.stop_id])

describe('planStops', () => {
  it('numbers the stops of a new trip with gaps', () => {
    const rows = ['a', 'b'].map(stop_id => ({ origin: null, stop_id, planned_arrival: null, planned_departure: null }))
    expect(planStops([], rows)).toEqual({
      stops: [
        { stop_sequence: 10, stop_id: 'a', planned_arrival: null, planned_departure: null },
        { stop_sequence: 20, stop_id: 'b', planned_arrival: null, planned_departure: null },
      ],
      remove: [],
    })
  })

  it('keeps every sequence when nothing changed', () => {
    expect(planStops(saved, saved.map(asForm))).toEqual({ stops: saved, remove: [] })
  })

  it('keeps the sequence (and its followers) when only times change', () => {
    const rows = saved.map(asForm)
    rows[1] = { ...rows[1]!, planned_arrival: at('02:10') }
    expect(planStops(saved, rows)).toEqual({
      stops: [saved[0], { stop_sequence: 20, stop_id: 'b', planned_arrival: at('02:10'), planned_departure: null }, saved[2]],
      remove: [],
    })
  })

  it('gives a new stop between two kept ones a free sequence', () => {
    const rows = [asForm(saved[0]!), { origin: null, stop_id: 'x', planned_arrival: null, planned_departure: null }, asForm(saved[1]!), asForm(saved[2]!)]
    const plan = planStops(saved, rows)
    expect(plan.remove).toEqual([])
    expect(seqs(plan)).toEqual([[10, 'a'], [15, 'x'], [20, 'b'], [30, 'c']])
  })

  it('re-creates a stop that got another stop, so followers do not move to it', () => {
    const rows = saved.map(asForm)
    rows[1] = { ...rows[1]!, stop_id: 'z' }
    const plan = planStops(saved, rows)
    expect(plan.remove).toEqual([20])
    // Not 20 again: a removed sequence is never reused.
    expect(seqs(plan)).toEqual([[10, 'a'], [19, 'z'], [30, 'c']])
  })

  it('re-creates only the moved stop when the last one moves to the front', () => {
    const four: PlannedStop[] = [...saved, { stop_sequence: 40, stop_id: 'd', planned_arrival: null, planned_departure: null }]
    const plan = planStops(four, [asForm(four[3]!), ...saved.map(asForm)])
    expect(plan.remove).toEqual([40])
    expect(seqs(plan)).toEqual([[4, 'd'], [10, 'a'], [20, 'b'], [30, 'c']])
  })

  it('re-creates only the moved stop when the first one moves to the end', () => {
    const plan = planStops(saved, [asForm(saved[1]!), asForm(saved[2]!), asForm(saved[0]!)])
    expect(plan.remove).toEqual([10])
    expect(seqs(plan)).toEqual([[20, 'b'], [30, 'c'], [40, 'a']])
  })

  it('keeps two of three when two stops swap places', () => {
    const plan = planStops(saved, [asForm(saved[1]!), asForm(saved[0]!), asForm(saved[2]!)])
    expect(plan.remove).toHaveLength(1)
    expect(plan.stops.filter(s => [10, 20, 30].includes(s.stop_sequence))).toHaveLength(2)
  })

  it('removes deleted stops and re-creates moved ones', () => {
    // c moved before a, b removed: c keeps its place, a comes after it.
    const plan = planStops(saved, [asForm(saved[2]!), asForm(saved[0]!)])
    expect(plan.remove.sort()).toEqual([10, 20])
    expect(seqs(plan)).toEqual([[30, 'c'], [40, 'a']])
  })

  it('re-creates the following stop when there is no free sequence', () => {
    const tight: PlannedStop[] = [
      { stop_sequence: 0, stop_id: 'a', planned_arrival: null, planned_departure: null },
      { stop_sequence: 1, stop_id: 'b', planned_arrival: null, planned_departure: null },
    ]
    const rows = [asForm(tight[0]!), { origin: null, stop_id: 'x', planned_arrival: null, planned_departure: null }, asForm(tight[1]!)]
    const plan = planStops(tight, rows)
    expect(plan.remove).toEqual([1])
    expect(seqs(plan)).toEqual([[0, 'a'], [11, 'x'], [21, 'b']])
  })

  it('gives every row a distinct, increasing sequence', () => {
    const rows = [
      { origin: null, stop_id: 'p', planned_arrival: null, planned_departure: null },
      asForm(saved[0]!),
      { origin: null, stop_id: 'q', planned_arrival: null, planned_departure: null },
      { origin: null, stop_id: 'r', planned_arrival: null, planned_departure: null },
      asForm(saved[2]!),
    ]
    const plan = planStops(saved, rows)
    const sequences = plan.stops.map(s => s.stop_sequence)
    expect(sequences).toEqual([...sequences].sort((a, b) => a - b))
    expect(new Set(sequences).size).toBe(rows.length)
    expect(plan.stops.map(s => s.stop_id)).toEqual(['p', 'a', 'q', 'r', 'c'])
    expect(plan.remove).toEqual([20])
  })
})

describe('longestIncreasing', () => {
  it('finds a longest increasing run, skipping nulls', () => {
    expect(longestIncreasing([40, 10, 20, 30])).toEqual([1, 2, 3])
    expect(longestIncreasing([null, 5, null, 6])).toEqual([1, 3])
    expect(longestIncreasing([])).toEqual([])
    expect(longestIncreasing([null])).toEqual([])
  })
})

describe('stopTimeErrors', () => {
  it('accepts ordered times and empty ones', () => {
    expect(stopTimeErrors([
      { planned_arrival: null, planned_departure: at('01:00') },
      { planned_arrival: null, planned_departure: null },
      { planned_arrival: at('02:00'), planned_departure: at('02:30') },
    ])).toEqual([null, null, null])
  })

  it('flags a departure before the arrival, a stop before the previous one, and unreadable input', () => {
    expect(stopTimeErrors([
      { planned_arrival: at('01:00'), planned_departure: at('00:50') },
      { planned_arrival: at('03:00'), planned_departure: null },
      { planned_arrival: at('02:00'), planned_departure: null },
      { planned_arrival: null, planned_departure: null, invalid: true },
    ])).toEqual(['departure_before_arrival', null, 'before_previous_stop', 'invalid_time'])
  })
})

describe('map permission of live-trip audiences', () => {
  it('is capped at arrival times on arrival-time-only routes', () => {
    expect(effectiveMapPermission(true, null)).toBe(true)
    expect(effectiveMapPermission(true, 'invited_map')).toBe(true)
    expect(effectiveMapPermission(true, 'invited_eta')).toBe(false)
    expect(effectiveMapPermission(false, 'public')).toBe(false)
  })
})

describe('liveDelayMinutes', () => {
  it('compares the next ETA with the planned arrival', () => {
    const events = [
      { stop_sequence: 10, state: 'departed', eta: null },
      { stop_sequence: 20, state: 'approaching', eta: at('02:07') },
    ]
    expect(liveDelayMinutes(events, saved)).toBe(7)
    expect(liveDelayMinutes([{ stop_sequence: 20, state: 'upcoming', eta: null }], saved)).toBeNull()
    expect(liveDelayMinutes(events, [])).toBeNull()
  })
})

describe('planned times', () => {
  it('reads HH:MM on the service date in the time zone, also after midnight', () => {
    expect(plannedInstant('10:30', '2026-11-26', 'Asia/Tokyo')).toBe('2026-11-26T01:30:00.000Z')
    expect(plannedInstant('25:10', '2026-11-26', 'Asia/Tokyo')).toBe('2026-11-26T16:10:00.000Z')
    expect(plannedInstant('', '2026-11-26', 'Asia/Tokyo')).toBeNull()
    expect(plannedInstant('10.30', '2026-11-26', 'Asia/Tokyo')).toBeUndefined()
    expect(plannedInstant('10:30:15', '2026-11-26', 'Asia/Tokyo')).toBe('2026-11-26T01:30:15.000Z')
    expect(plannedInstant('10:30:75', '2026-11-26', 'Asia/Tokyo')).toBeUndefined()
    // Full-width input (Japanese IME).
    expect(plannedInstant('１０：３０', '2026-11-26', 'Asia/Tokyo')).toBe('2026-11-26T01:30:00.000Z')
  })

  it('writes them back the same way', () => {
    expect(plannedInput('2026-11-26T01:30:00.000Z', '2026-11-26', 'Asia/Tokyo')).toBe('10:30')
    expect(plannedInput('2026-11-26T16:10:00.000Z', '2026-11-26', 'Asia/Tokyo')).toBe('25:10')
    expect(plannedInput(null, '2026-11-26', 'Asia/Tokyo')).toBe('')
    // On daylight-saving change days the form shows the wall-clock time it
    // was entered as, so an untouched stop is not rewritten an hour off.
    for (const date of ['2026-03-29', '2026-10-25']) {
      const iso = plannedInstant('10:00', date, 'Europe/Berlin')!
      expect(plannedInput(iso, date, 'Europe/Berlin')).toBe('10:00')
      const late = plannedInstant('25:30', date, 'Europe/Berlin')!
      expect(plannedInput(late, date, 'Europe/Berlin')).toBe('25:30')
    }
    // Seconds survive, so an unchanged time is not rewritten.
    expect(plannedInput('2026-11-26T01:30:15.000Z', '2026-11-26', 'Asia/Tokyo')).toBe('10:30:15')
  })
})

describe('liveRowSummary', () => {
  const tz = 'Asia/Tokyo'
  // 2026-11-29 in Tokyo; 01:32:40Z is 10:32:40 JST.
  const base = { service_date: '2026-11-29', not_before: null, planned_start: null, started_at: null, ended_at: null, stop_events: [] }

  it('shows the pattern stop count and "shown once it leaves" for a route trip that has not left', () => {
    expect(liveRowSummary({ ...base, pattern_id: 'p', status: 'planned', not_before: '2026-11-29T06:00:00Z' }, [], 7, tz)).toMatchObject({ planned: null, earliest: '15:00' })
    expect(liveRowSummary({ ...base, pattern_id: 'p', status: 'planned', planned_start: '2026-11-29T06:00:00Z' }, [], 7, tz)).toMatchObject({ planned: '15:00' })
    expect(liveRowSummary({ ...base, pattern_id: 'p', status: 'planned' }, [], 7, tz))
      .toEqual({ followsRoute: true, stops: 7, planned: null, earliest: null, started: null, ended: null, next: null })
  })

  it('shows when a running route trip left and the ETA of its next stop, in whole minutes', () => {
    const inst = {
      ...base,
      pattern_id: 'p',
      status: 'active',
      started_at: '2026-11-29T01:32:40Z',
      stop_events: [
        { stop_sequence: 3, state: 'upcoming', eta: '2026-11-29T01:58:10Z' },
        { stop_sequence: 1, state: 'departed', eta: null },
        { stop_sequence: 2, state: 'approaching', eta: '2026-11-29T01:45:00Z' },
      ],
    }
    expect(liveRowSummary(inst, [], 3, tz)).toEqual({ followsRoute: true, stops: 3, planned: null, earliest: null, started: '10:32', ended: null, next: '10:45' })
  })

  it('shows start and end of a finished route trip, with no next stop', () => {
    const inst = {
      ...base,
      pattern_id: 'p',
      status: 'completed',
      started_at: '2026-11-29T01:32:00Z',
      ended_at: '2026-11-29T16:10:00Z',
      stop_events: [{ stop_sequence: 2, state: 'upcoming', eta: '2026-11-29T02:00:00Z' }],
    }
    // 16:10Z is 01:10 the next day in Tokyo: 25:10 on the service date.
    expect(liveRowSummary(inst, [], 3, tz)).toEqual({ followsRoute: true, stops: 3, planned: null, earliest: null, started: '10:32', ended: '25:10', next: null })
  })

  it('shows the wall-clock time of a route trip that left before its service date', () => {
    // Left at 23:55 on 2026-11-28 (14:55Z) for the trip of 2026-11-29.
    const inst = { ...base, pattern_id: 'p', status: 'active', started_at: '2026-11-28T14:55:00Z' }
    expect(liveRowSummary(inst, [], 3, tz)).toMatchObject({ started: '23:55' })
  })

  it('shows the first and last planned time of a trip with planned stops', () => {
    const planned = [
      { planned_arrival: null, planned_departure: '2026-11-29T00:00:00Z' },
      { planned_arrival: '2026-11-29T01:00:00Z', planned_departure: null },
      { planned_arrival: '2026-11-29T02:30:00Z', planned_departure: '2026-11-29T02:40:00Z' },
    ]
    expect(liveRowSummary({ ...base, pattern_id: null, status: 'planned' }, planned, 0, tz))
      .toEqual({ followsRoute: false, stops: 3, from: '09:00', to: '11:30' })
  })

  it('has no times for a trip with planned stops but no times', () => {
    const planned = [{ planned_arrival: null, planned_departure: null }]
    expect(liveRowSummary({ ...base, pattern_id: null, status: 'planned' }, planned, 0, tz))
      .toEqual({ followsRoute: false, stops: 1, from: null, to: null })
  })
})

describe('earliest start', () => {
  const tz = 'Asia/Tokyo'
  const row = (planned_arrival: string | null, planned_departure: string | null = null) => ({ planned_arrival, planned_departure })

  it('ends a trip at its last planned stop, else at the end of the service day', () => {
    expect(liveTripEnd([row(at('01:00')), row(at('03:00'))], '2026-11-26', tz, null)).toBe(at('03:00'))
    expect(liveTripEnd([row(null, at('02:30'))], '2026-11-26', tz, null)).toBe(at('02:30'))
    // Only the last stop counts, as on the server.
    expect(liveTripEnd([row(at('01:00')), row(null)], '2026-11-26', tz, null)).toBe('2026-11-26T15:00:00.000Z')
    expect(liveTripEnd([], '2026-11-26', tz, null)).toBe('2026-11-26T15:00:00.000Z')
    expect(liveTripEnd([], '', tz, null)).toBeNull()
  })

  it('ends it at visible_until when that comes first', () => {
    expect(liveTripEnd([], '2026-11-26', tz, at('05:00'))).toBe(at('05:00'))
    expect(liveTripEnd([row(at('03:00'))], '2026-11-26', tz, at('05:00'))).toBe(at('03:00'))
  })

  it('refuses an earliest start after the end and unreadable input', () => {
    expect(notBeforeError(at('03:00'), at('03:00'))).toBeNull()
    expect(notBeforeError(at('03:01'), at('03:00'))).toBe('not_before_after_end')
    expect(notBeforeError(null, at('03:00'))).toBeNull()
    expect(notBeforeError(undefined, at('03:00'))).toBe('invalid_time')
  })

  it('takes a planned start only on the service date', () => {
    expect(plannedStartError(at('00:00'), '2026-11-26', tz)).toBeNull()
    expect(plannedStartError('2026-11-26T15:00:00Z', '2026-11-26', tz)).toBe('start_other_day')
    expect(plannedStartError(null, '2026-11-26', tz)).toBeNull()
    expect(plannedStartError(undefined, '2026-11-26', tz)).toBe('invalid_time')
  })

  it('sends the time, -infinity to remove a saved one, or nothing', () => {
    expect(timeParam(at('06:00'), null, false)).toBe(at('06:00'))
    expect(timeParam(null, at('06:00'), true)).toBe('-infinity')
    // A saved value the form could not show is kept.
    expect(timeParam(null, at('06:00'), false)).toBeUndefined()
    expect(timeParam(null, null, false)).toBeUndefined()
    expect(timeParam(null, undefined, false)).toBeUndefined()
  })

  it('recognises the server refusal', () => {
    expect(liveTripSaveError({ code: '22023', message: 'the earliest start is after the end of the trip' })).toBe('not_before_refused')
    expect(liveTripSaveError({ code: '22023', message: 'something else' })).toBeNull()
    expect(liveTripSaveError({ code: '42501', message: 'the earliest start is after the end of the trip' })).toBeNull()
    expect(liveTripSaveError(null)).toBeNull()
  })
})

describe('kinds of live trips (office#18)', () => {
  const row = (arrival = '', departure = '') => ({ arrival, departure })
  it('opens a saved trip as what it is', () => {
    expect(savedKind('p1', [])).toBe('route')
    expect(savedKind(null, [row('', '9:00'), row('11:30')])).toBe('ends')
    // Times "start and destination" cannot show, or more stops.
    expect(savedKind(null, [row('9:00', '9:10'), row('11:30')])).toBe('stops')
    expect(savedKind(null, [row('', '9:00'), row('11:30', '12:00')])).toBe('stops')
    expect(savedKind(null, [row('', '9:00'), row(), row('11:30')])).toBe('stops')
    expect(savedKind(null, [])).toBe('stops')
  })

  it('asks for times only when riders see the trip', () => {
    const none = { planned_arrival: null, planned_departure: null }
    const timed = { planned_arrival: at('01:00'), planned_departure: null }
    expect(riderTimesMissing('stops', false, null, [none])).toBe(false)
    expect(riderTimesMissing('stops', true, null, [timed, none, timed])).toBe(false)
    expect(riderTimesMissing('stops', true, null, [none, timed])).toBe(true)
    expect(riderTimesMissing('ends', true, null, [timed, none])).toBe(true)
    expect(riderTimesMissing('stops', true, null, [timed])).toBe(true)
    expect(riderTimesMissing('route', true, null, [])).toBe(true)
    expect(riderTimesMissing('route', true, at('01:00'), [])).toBe(false)
  })

  it('offers start and destination only where nothing gets lost', () => {
    const stop = (arrival = '', departure = '', locked = false) => ({ stopId: 's', arrival, departure, locked })
    expect(fitsEnds([stop('9:00'), stop('', '11:30')])).toBe(true)
    expect(fitsEnds([stop('9:00', '9:10'), stop('11:30')])).toBe(false)
    expect(fitsEnds([stop('', '9:00', true), stop('11:30')])).toBe(false)
    expect(fitsEnds([stop(), stop(), stop()])).toBe(false)
    expect(fitsEnds([stop(), stop(), { ...stop(), stopId: null }])).toBe(true)
  })

  it('has no time without a date', () => {
    expect(plannedInstant('10:00', '', 'Asia/Tokyo')).toBeNull()
  })

  it('explains a route that changed meanwhile', () => {
    expect(liveTripSaveError({ code: '55000', message: 'pattern archived' })).toBe('route_not_ready')
    expect(liveTripSaveError({ code: '22023', message: 'the pattern has no shape' })).toBe('route_not_ready')
    expect(liveTripSaveError({ code: '22023', message: 'something else' })).toBeNull()
  })
})

describe('the way back (office#66)', () => {
  it('visits the stops in reverse with times at both ends', () => {
    expect(returnStops([{ stop_id: 'a' }, { stop_id: 'b' }, { stop_id: 'c' }], at('06:00'), at('08:00'))).toEqual([
      { stop_sequence: 10, stop_id: 'c', planned_arrival: null, planned_departure: at('06:00') },
      { stop_sequence: 20, stop_id: 'b', planned_arrival: null, planned_departure: null },
      { stop_sequence: 30, stop_id: 'a', planned_arrival: at('08:00'), planned_departure: null },
    ])
  })
  it('is named after the way there, within the limit', () => {
    expect(returnTitle({ ja: '練習試合', en: 'Away game' }, 80)).toEqual({ ja: '練習試合（帰り）', en: 'Away game (return)' })
    expect(returnTitle({ ja: 'あ'.repeat(80) }, 80).ja).toHaveLength(80)
    // A copied way back, and an emoji at the cut.
    expect(returnTitle({ ja: '遠足（帰り）' }, 80)).toEqual({ ja: '遠足（帰り）' })
    expect(returnTitle({ en: `${'a'.repeat(70)}🚌🚌🚌` }, 80).en).toBe(`${'a'.repeat(70)}🚌 (return)`)
  })
  it('leaves after the bus arrived, and arrives after it left', () => {
    expect(returnTimeErrors(at('06:00'), at('08:00'), at('02:30'))).toEqual({ departure: null, arrival: null })
    expect(returnTimeErrors(null, null, at('02:30'))).toEqual({ departure: null, arrival: null })
    expect(returnTimeErrors(at('02:00'), null, at('02:30'))).toEqual({ departure: 'return_before_arrival', arrival: null })
    expect(returnTimeErrors(at('06:00'), at('05:00'), null)).toEqual({ departure: null, arrival: 'arrival_before_departure' })
    expect(returnTimeErrors(undefined, undefined, null)).toEqual({ departure: 'invalid_time', arrival: 'invalid_time' })
  })
})

describe('stops in any order (server#120)', () => {
  const row = (planned_arrival: string | null, any_order = false, planned_departure: string | null = null) => ({ planned_arrival, planned_departure, any_order })
  const open = [row(at('01:00')), row(at('02:30'), true), row(at('02:10'), true)]

  it('counts only marks at the end, at least two, never the first stop', () => {
    const marks = (...m: (boolean | undefined)[]) => anyOrderStart(m.map(any_order => ({ any_order })))
    expect(marks(false, true, true)).toBe(1)
    expect(marks(true, true, true)).toBe(1)
    expect(marks(false, false, true)).toBe(3)
    expect(marks(true, true, false)).toBe(3)
    expect(marks(true, true)).toBe(2)
    expect(marks(undefined, undefined)).toBe(2)
    expect(marks()).toBe(0)
  })

  it('lets their times be in any order too, but not before the last stop in order', () => {
    expect(stopTimeErrors(open)).toEqual([null, null, null])
    expect(stopTimeErrors([row(at('01:00')), row(at('02:30'), true), row(at('00:10'), true)])).toEqual([null, null, 'before_previous_stop'])
    expect(stopTimeErrors(open.map(r => ({ ...r, any_order: false })))).toEqual([null, null, 'before_previous_stop'])
  })

  it('ends the trip at the latest of their times', () => {
    expect(liveTripEnd(open, '2026-11-26', 'Asia/Tokyo', null)).toBe(at('02:30'))
    expect(liveTripEnd(open.map(r => ({ ...r, any_order: false })), '2026-11-26', 'Asia/Tokyo', null)).toBe(at('02:10'))
  })

  it('needs a time at one of them only', () => {
    expect(riderTimesMissing('stops', true, null, [row(at('01:00')), row(at('02:00'), true), row(null, true)])).toBe(false)
    expect(riderTimesMissing('stops', true, null, [row(at('01:00')), row(null, true), row(null, true)])).toBe(true)
  })

  it('is late only after the latest of their times', () => {
    const planned = open.map((r, i) => ({ ...r, stop_sequence: (i + 1) * 10 }))
    const events = [
      { stop_sequence: 10, state: 'departed', eta: null },
      { stop_sequence: 20, state: 'upcoming', eta: null },
      { stop_sequence: 30, state: 'upcoming', eta: at('02:35') },
    ]
    expect(liveDelayMinutes(events, planned)).toBe(5)
  })

  it('says why the mark cannot be taken off any more', () => {
    expect(liveTripSaveError({ code: '23514', message: 'the bus has already reached one of the stops in any order; their order stays open' })).toBe('any_order_reached')
    expect(liveTripSaveError({ code: '23514', message: 'something else' })).toBeNull()
  })
})
