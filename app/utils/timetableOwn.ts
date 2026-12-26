// A timetable read from a file (utils/timetableFile) with what the operator
// already has (office#216): which route and stop is meant, and the document as
// it is saved.
import type { DocDay, DocRoute, DocStop, DocStopTime, DocTrip, TimetableDoc } from './newTimetable'
import type { FileProblem, TimetableFile } from './timetableFile'
import type { I18nText } from './i18nText'
import { KANA } from './gtfs'
import { pickText } from './i18nText'
import { tripTimes } from './newTimetable'
import { i18nNameKey, nameKey } from './timetableFile'

export interface OwnStop { id: string, name: unknown }
export interface OwnRoute { id: string, name: unknown, short_name?: string | null }

/** A label per item that no other has: its name, with the short name or a number where two are called the same (all of them, so the bare name means none). */
export function uniqueLabels<T extends { id: string }>(items: readonly T[], label: (x: T) => string, extra: (x: T) => string | null | undefined = () => null): Map<string, string> {
  const count = new Map<string, number>()
  for (const x of items) count.set(nameKey(label(x)), (count.get(nameKey(label(x))) ?? 0) + 1)
  const used = new Set<string>()
  const out = new Map<string, string>()
  // By ID, so that the numbers are the same when the file comes back.
  for (const x of [...items].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const base = label(x)
    const twice = count.get(nameKey(base))! > 1
    let name = twice ? `${base} (${extra(x) || 1})` : base
    for (let n = 1; used.has(nameKey(name)); n++) name = `${base} (${n})`
    used.add(nameKey(name))
    out.set(x.id, name)
  }
  return out
}

/** What the operator's routes are called in a file and on the page. */
export const routeLabels = (own: readonly OwnRoute[], lang: string) => uniqueLabels(own, r => pickText(r.name, lang) || r.short_name || '—', r => r.short_name)

const names = (name: unknown) => Object.entries((name ?? {}) as I18nText).filter(([lang]) => lang !== KANA).map(([, v]) => v ?? '')

/**
 * The operator's route each route of the file means, by its label or name in
 * any language. null: none is called so, it is a new one. undefined: several
 * may be meant, so a person has to choose.
 */
export function matchRoutes(doc: TimetableDoc, own: readonly OwnRoute[]): Record<string, string | null | undefined> {
  const langs = new Set(['ja', 'en', ...own.flatMap(r => Object.keys((r.name ?? {}) as I18nText).filter(l => l !== KANA))])
  const labels = [...langs].map(l => routeLabels(own, l))
  return Object.fromEntries(doc.routes.map((r) => {
    const key = i18nNameKey(r.name)
    const byLabel = own.filter(o => labels.some(l => nameKey(l.get(o.id)!) === key))
    const byName = own.filter(o => names(o.name).some(n => nameKey(n) === key))
    const found = new Set([...byLabel, ...byName].map(o => o.id))
    return [r.key, found.size === 0 ? null : found.size === 1 ? [...found][0]! : undefined]
  }))
}

/** Stops whose ID in the file belongs to a stop with another name: a new stop, or a new name? Nobody but the person knows. */
export function renamedStops(file: TimetableFile, own: readonly OwnStop[]): FileProblem[] {
  const byId = new Map(own.map(s => [s.id, s]))
  return file.doc.stops.flatMap((s): FileProblem[] => {
    const known = s.stop_id ? byId.get(s.stop_id) : undefined
    const said = pickText(s.name, 'ja')
    const same = !known || [said, said.replace(/\s*[(（]\d+[)）]$/, '')].some(n => names(known.name).some(k => nameKey(k) === nameKey(n)))
    return same ? [] : [{ code: 'stop_renamed', sheet: '', ...file.stopAt[s.key], value: said, other: pickText(known.name, 'ja') }]
  })
}

export interface OwnSign { route_id: string, direction: number | null, start: number, headsign: unknown }

/**
 * The document as it is saved: routes as chosen, stops by their ID, and the
 * names we already have. A stop name the operator has more than once becomes a
 * stop per direction, because each direction may use another one of them.
 * `signs`: those in use, so their translations stay; first that of the same trip,
 * then one of the same route and direction.
 */
export function withOwn(
  file: TimetableFile,
  chosen: Readonly<Record<string, string | null | undefined>>,
  own: { routes: readonly OwnRoute[], stops: readonly OwnStop[], signs: readonly OwnSign[] },
): { content: TimetableDoc, answers: Record<string, true> } {
  const { doc } = file
  const stopById = new Map(own.stops.map(s => [s.id, s]))
  const sameName = new Map<string, number>()
  for (const s of own.stops) sameName.set(i18nNameKey(s.name), (sameName.get(i18nNameKey(s.name)) ?? 0) + 1)
  const signs = new Map<string, unknown>()
  for (const s of own.signs) {
    for (const name of names(s.headsign)) {
      for (const at of [`${s.route_id}|${s.direction}|${s.start}`, `${s.route_id}|${s.direction}`, '']) {
        const key = JSON.stringify([at, nameKey(name)])
        if (!signs.has(key)) signs.set(key, s.headsign)
      }
    }
  }
  const signOf = (t: DocTrip) => {
    const way = `${chosen[t.route]}|${t.direction}`
    for (const at of [`${way}|${tripTimes(t)[0]?.departure}`, way, '']) {
      const known = signs.get(JSON.stringify([at, i18nNameKey(t.headsign)]))
      if (known) return known
    }
    return t.headsign
  }

  const stops: DocStop[] = []
  const several = new Set<string>()
  for (const s of doc.stops) {
    const known = s.stop_id ? stopById.get(s.stop_id) : undefined
    if (known) stops.push({ key: s.key, name: known.name, stop_id: known.id })
    // An ID of a stop that is gone, or of another operator: by its name.
    else if ((sameName.get(i18nNameKey(s.name)) ?? 0) > 1) several.add(s.key)
    else stops.push({ ...s, stop_id: undefined })
  }
  const byKey = new Map(doc.stops.map(s => [s.key, s]))
  const split = new Map<string, string>()
  const trips = doc.trips.map(t => ({
    ...t,
    headsign: t.headsign ? signOf(t) : null,
    stops: t.stops.map(([key, ...times]): DocStopTime => {
      if (!several.has(key)) return [key, ...times] as DocStopTime
      const way = `${key}|${t.route}|${t.direction}`
      let mine = split.get(way)
      if (!mine) {
        split.set(way, mine = `${key}-${split.size + 1}`)
        stops.push({ ...byKey.get(key)!, key: mine, stop_id: undefined })
      }
      return [mine, ...times] as DocStopTime
    }),
  }))
  const routeById = new Map(own.routes.map(r => [r.id, r]))
  const routes = doc.routes.map((r): DocRoute => {
    const mine = routeById.get(chosen[r.key] ?? '')
    return mine ? { key: r.key, name: mine.name, route_id: mine.id } : { key: r.key, name: r.name }
  })
  return {
    content: { ...doc, stops, routes, trips },
    // Said by a person already: the days in the file, and on the page "a new route" although one
    // has that name. Without such a route nobody was asked: there may be one by the time it starts.
    answers: Object.fromEntries([
      ...doc.days.filter(d => file.stated.includes(d.key)).map((d): [string, true] => [daysQuestion(d), true]),
      ...routes.filter(r => !r.route_id && own.routes.some(o => i18nNameKey(o.name) === i18nNameKey(r.name))).map((r): [string, true] => [`route_same_name:${r.key}`, true]),
    ]),
  }
}

/** The id of the server's question about a kind of day with an unknown name (server: days_unknown). */
export const daysQuestion = (d: DocDay) => `days_unknown:${d.key}:${d.weekdays ?? ''}:${d.holidays}`
