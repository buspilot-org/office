import { describe, expect, it } from 'vitest'
import type { TimetableCheck, TimetableDoc } from '../../app/utils/newTimetable'
import { neighbours, ownStopOf, placesToCheck, withDays, withoutTrips, withOneStop, withRoute, withStop } from '../../app/utils/timetableAnswers'

const doc: TimetableDoc = {
  version: 1,
  stops: [{ key: 'a', name: { ja: '駅' } }, { key: 'b', name: { ja: '港' }, lat: 1, lng: 2 }, { key: 'c', name: { ja: '駅' } }],
  routes: [{ key: 'r', name: { ja: '本線' } }],
  days: [{ key: 'd', name: 'A', weekdays: null, holidays: 'skip', closed: [{ from: '2027-08-13', to: '2027-08-15' }] }],
  trips: ['8:00', '9:00', '10:00', '11:00'].map(t => ({ route: 'r', days: 'd', direction: 0 as const, stops: [['a', t], ['b', t], ['c', t, t]] })),
}

describe('answers to what is open', () => {
  it('a stop: an existing one, or a new one at a place', () => {
    expect(withStop(doc, 'b', { id: 'B', name: { ja: '港' } }, []).content!.stops[1]).toEqual({ key: 'b', name: { ja: '港' }, stop_id: 'B' })
    expect(withStop(doc, 'a', { name: { ja: '駅前' }, point: [135, 35] }, []).content!.stops[0]).toEqual({ key: 'a', name: { ja: '駅前' }, lat: 35, lng: 135 })
  })
  it('a new stop is new for good only where an existing one was seen', () => {
    const fresh = { name: { ja: '駅前' }, point: [135, 35] as [number, number] }
    expect(withStop(doc, 'a', fresh, [{ id: 'X', name: { ja: '駅前' } }]).content!.stops[0]).toMatchObject({ new: true })
    expect(withStop(doc, 'a', fresh, [], ['Y']).content!.stops[0]).toMatchObject({ new: true })
  })
  it('two entries in a row that are now one stop become one; a loop stays', () => {
    const d: TimetableDoc = { ...doc, stops: [{ key: 'a', name: { ja: '三宮' } }, { key: 'b', name: { ja: '三宮駅' } }, { key: 'c', name: { ja: '港' } }],
      trips: [{ route: 'r', days: 'd', stops: [['a', '8:00'], ['b', '8:05'], ['c', '8:20'], ['a', '8:40']] }] }
    const own = [{ id: 'S', name: { ja: '三宮' } }]
    expect(withStop(d, 'b', own[0]!, own).content!.trips[0]!.stops).toEqual([['a', '8:00', '8:05'], ['c', '8:20'], ['a', '8:40']])
    expect(withOneStop(d, ['a', 'b'], []).content!.trips[0]!.stops).toEqual([['a', '8:00', '8:05'], ['c', '8:20'], ['a', '8:40']])
  })
  it('of two stops that are one, the existing one stays', () => {
    const d: TimetableDoc = { ...doc, stops: [{ key: 's10', name: { ja: '駅' }, new: true }, { key: 's2', name: { ja: '駅' } }], trips: [] }
    expect(withOneStop(d, ['s10', 's2'], [{ id: 'S', name: { ja: '駅' } }]).content!.stops.map(s => s.key)).toEqual(['s2'])
  })
  it('two stops that are one', () => {
    const { content } = withOneStop(doc, ['a', 'c'], [])
    expect(content!.stops.map(s => s.key)).toEqual(['a', 'b'])
    expect(content!.trips[0]!.stops).toEqual([['a', '8:00'], ['b', '8:00'], ['a', '8:00', '8:00']])
  })
  it('days: kept dates, and the name is no question any more', () => {
    const c = withDays(doc, { kept: 1 }, 'd', { weekdays: 3, holidays: 'also' })
    expect(c.content!.days[0]).toMatchObject({ weekdays: 3, holidays: 'also', closed: [{ from: '2027-08-13' }] })
    expect(c.answers).toEqual({ 'kept': 1, 'days_unknown:d:3:also': true })
  })
  it('without trips: the answers that name a trip by its place move along', () => {
    const c = withoutTrips(doc, { 'pair:x': 0, 'pair:y': 1, 'pair:z': 3, 'pair:n': null, 'long_wait:1': true }, [1, 2])
    expect(c.content!.trips.map(t => t.stops[0]![1])).toEqual(['8:00', '11:00'])
    expect(c.answers).toEqual({ 'pair:x': 0, 'pair:z': 1, 'pair:n': null, 'long_wait:1': true })
  })
  it('a route: an existing one, or a new one of the same name', () => {
    expect(withRoute(doc, {}, 'r', { id: 'R', name: { en: 'Main' } }).content!.routes).toEqual([{ key: 'r', name: { en: 'Main' }, route_id: 'R' }])
    expect(withRoute(doc, {}, 'r', null)).toEqual({ answers: { 'route_same_name:r': true } })
  })
  it('the existing stop, only when it is certain', () => {
    const own = [{ id: '1', name: { ja: '港' } }, { id: '2', name: { ja: '駅' } }, { id: '3', name: { ja: '駅' } }]
    expect(ownStopOf(doc.stops[1], own)?.id).toBe('1')
    expect(ownStopOf(doc.stops[0], own)).toBeNull()
    expect(ownStopOf({ ...doc.stops[0]!, stop_id: '3' }, own)?.id).toBe('3')
    expect(ownStopOf({ ...doc.stops[1]!, new: true }, own)).toBeNull()
  })
  it('where a stop stands', () => {
    expect(neighbours(doc, 'b')).toEqual({ route: 'r', direction: 0, before: 'a', after: 'c', near: ['a', 'c'] })
    expect(neighbours(doc, 'x')).toBeNull()
  })
  it('one entry per stop, without hints, answered questions and general points', () => {
    const check = (code: string, more: object, level = 'must_fix') => ({ level, code, id: `${code}:${JSON.stringify(more)}`, ...more }) as unknown as TimetableCheck
    const dates = check('no_dates', {})
    const list = placesToCheck([dates, check('stop_without_place', { stop: 'a' }), check('time_backwards', { trip: 1 }), check('stop_similar', { stop: 'a', stop_ids: ['1'] }, 'question'),
      check('days_unknown', { days: 'd', answered: true }, 'question'), check('too_fast', { stop: 'a', trip: 1 }, 'hint'), check('trips_twice', { trips: [1, 2] }, 'question')], [dates])
    expect(list.map(p => [p.about, p.check.code, p.codes])).toEqual([
      ['stop', 'stop_similar', ['stop_without_place', 'stop_similar']], ['trip', 'time_backwards', ['time_backwards']], ['trip', 'trips_twice', ['trips_twice']],
    ])
  })
})
