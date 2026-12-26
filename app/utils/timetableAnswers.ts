// Answering what is open in a new timetable (office#216): each answer is a
// change of the document, or a mark that it is right as it is. The server
// checks the result again (timetable_checks).
import type { Json } from '~/types/database.types'
import type { DocStop, DocStopTime, TimetableCheck, TimetableDoc } from './newTimetable'
import type { DayRule } from './timetableFile'
import type { I18nText } from './i18nText'
import type { LngLat } from './wkb'
import { i18nNameKey } from './timetableFile'
import { daysQuestion } from './timetableOwn'

export type Answers = Record<string, Json>
export interface DocChange { content?: TimetableDoc, answers?: Answers }

const answersOf = (a: Json | null | undefined): Answers => (a && typeof a === 'object' && !Array.isArray(a) ? { ...a } as Answers : {})
/** "This is right as it is." */
export const withAnswer = (answers: Json | null, id: string): DocChange => ({ answers: { ...answersOf(answers), [id]: true } })

type OwnStop = { id: string, name: unknown }
/**
 * Entries one after the other that are now the same place become one, from the
 * first arrival to the last departure. A stop served twice with others between stays.
 */
function joined(doc: TimetableDoc, own: readonly OwnStop[], changed: string): TimetableDoc {
  const place = new Map(doc.stops.map(s => [s.key, ownStopOf(s, own)?.id ?? `key:${s.key}`]))
  const mine = place.get(changed)
  return {
    ...doc,
    trips: doc.trips.map(t => ({
      ...t,
      stops: t.stops.reduce<DocStopTime[]>((list, s) => {
        const before = list.at(-1)
        if (!before || place.get(s[0]) !== mine || place.get(before[0]) !== mine) return [...list, s]
        const leaves = s[2] ?? s[1]
        return [...list.slice(0, -1), leaves === before[1] ? [before[0], before[1]] : [before[0], before[1], leaves]]
      }, []),
    })),
  }
}

/** The existing stop, or a new one at a place, for a stop of the timetable. `candidates`: existing ones it might have been. */
export type StopChoice = { id: string, name: unknown } | { name: I18nText, point: LngLat }
export function withStop(doc: TimetableDoc, key: string, choice: StopChoice, own: readonly OwnStop[], candidates: readonly string[] = []): DocChange {
  // "New" for good only where somebody has seen the existing one: another timetable may add this stop first.
  const seen = !('id' in choice) && (candidates.length > 0 || own.some(s => i18nNameKey(s.name) === i18nNameKey(choice.name)))
  const stop: DocStop = 'id' in choice
    ? { key, name: choice.name, stop_id: choice.id }
    : { key, name: choice.name, lat: choice.point[1], lng: choice.point[0], ...(seen && { new: true }) }
  return { content: joined({ ...doc, stops: doc.stops.map(s => (s.key === key ? stop : s)) }, own, key) }
}

/** Stops of the timetable that are one place: all become the one that exists already, or the first. */
export function withOneStop(doc: TimetableDoc, keys: readonly string[], own: readonly OwnStop[]): DocChange {
  const kept = keys.find(k => ownStopOf(doc.stops.find(s => s.key === k), own)) ?? keys[0]!
  const others = keys.filter(k => k !== kept)
  return {
    content: joined({
      ...doc,
      stops: doc.stops.filter(s => !others.includes(s.key)),
      trips: doc.trips.map(t => ({ ...t, stops: t.stops.map(([k, ...x]) => [others.includes(k) ? kept : k, ...x] as DocStopTime) })),
    }, own, kept),
  }
}

/** The days a kind of day runs on; said by a person, so its name is no question any more. */
export function withDays(doc: TimetableDoc, answers: Json | null, key: string, rule: DayRule): DocChange {
  const days = doc.days.map(d => (d.key === key ? { ...d, ...rule } : d))
  return { content: { ...doc, days }, answers: { ...answersOf(answers), [daysQuestion(days.find(d => d.key === key)!)]: true } }
}

export function withTripTimes(doc: TimetableDoc, trip: number, stops: DocStopTime[]): DocChange {
  return { content: { ...doc, trips: doc.trips.map((t, i) => (i === trip ? { ...t, stops } : t)) } }
}

/** Without these trips. "Which trip takes over" names trips by their place, so those answers move along. */
export function withoutTrips(doc: TimetableDoc, answers: Json | null, trips: readonly number[]): DocChange {
  const gone = new Set(trips)
  const kept = Object.entries(answersOf(answers)).flatMap(([id, v]): [string, Json][] => {
    if (!id.startsWith('pair:') || typeof v !== 'number') return [[id, v]]
    return gone.has(v) ? [] : [[id, v - trips.filter(t => t < v).length]]
  })
  return { content: { ...doc, trips: doc.trips.filter((_, i) => !gone.has(i)) }, answers: Object.fromEntries(kept) }
}

/** The route's timetable replaces that of an existing route; null: it is a new route. */
export function withRoute(doc: TimetableDoc, answers: Json | null, key: string, route: { id: string, name: unknown } | null): DocChange {
  return route
    ? { content: { ...doc, routes: doc.routes.map(r => (r.key === key ? { key, name: route.name, route_id: route.id } : r)) } }
    : withAnswer(answers, `route_same_name:${key}`)
}
/** A route without trips in it stays as it is. */
export const withoutRoute = (doc: TimetableDoc, key: string): DocChange => ({ content: { ...doc, routes: doc.routes.filter(r => r.key !== key) } })

// ---------------------------------------------------------------------------

/** The existing stop that a stop of the timetable means, as the server finds it; null: none or not certain. */
export function ownStopOf<S extends { id: string, name: unknown }>(stop: DocStop | undefined, own: readonly S[]): S | null {
  if (!stop) return null
  if (stop.stop_id) return own.find(s => s.id === stop.stop_id) ?? null
  if (stop.new) return null
  const same = own.filter(s => i18nNameKey(s.name) === i18nNameKey(stop.name))
  return same.length === 1 ? same[0]! : null
}

/** Where a stop stands in the timetable: the stops before and after it, the nearest first. */
export function neighbours(doc: TimetableDoc, key: string): { route: string, direction: 0 | 1 | null, before: string | null, after: string | null, near: string[] } | null {
  for (const t of doc.trips) {
    const at = t.stops.findIndex(s => s[0] === key)
    if (at < 0) continue
    const keys = t.stops.map(s => s[0])
    const near = keys.map((k, i) => ({ k, d: Math.abs(i - at) })).filter(x => x.k !== key).sort((a, b) => a.d - b.d).map(x => x.k)
    return { route: t.route, direction: t.direction ?? null, before: keys[at - 1] ?? null, after: keys[at + 1] ?? null, near }
  }
  return null
}

/** One thing to look at: what is open about a stop, a kind of day, a route or a trip. */
export interface Place { key: string, about: 'stop' | 'days' | 'route' | 'trip' | 'other', check: TimetableCheck, codes: string[] }

/** Open checks about places in the timetable, one entry per stop: a stop with a similar name often has no place yet, too. */
export function placesToCheck(checks: readonly TimetableCheck[], general: readonly TimetableCheck[]): Place[] {
  const skip = new Set(general)
  const out = new Map<string, Place>()
  for (const c of checks) {
    if (skip.has(c) || c.level === 'hint' || (c.level === 'question' && c.answered)) continue
    const about = typeof c.stop === 'string' || Array.isArray(c.stops) ? 'stop' : typeof c.days === 'string' ? 'days' : typeof c.trip === 'number' || Array.isArray(c.trips) ? 'trip' : typeof c.route === 'string' ? 'route' : 'other'
    const key = about === 'stop' && typeof c.stop === 'string' ? `stop:${c.stop}` : c.id
    const known = out.get(key)
    if (!known) out.set(key, { key, about, check: c, codes: [c.code] })
    else {
      known.codes.push(c.code)
      // The one that names existing stops says more.
      if (Array.isArray(c.stop_ids)) known.check = c
    }
  }
  return [...out.values()]
}
