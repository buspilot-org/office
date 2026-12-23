// Trip history (office#17): what the server kept of each finished trip
// (`trip_track`), with the times at its stops. For owners and editors, as
// proof of when a bus was where; riders never see it.
import type { Json } from '~/types/database.types'
import { formatDateTime, toCsv } from './shiftLog'

export interface HistoryStop {
  sequence: number
  stopId: string | null
  arrivedAt: string | null
  departedAt: string | null
  /**
   * The bus was seen beyond the stop, with no stop recorded. After a gap in
   * the positions several stops carry the time it was next seen, so it may
   * have stopped there earlier.
   */
  passedAt: string | null
}

/** What the record says about a stop. */
export type StopResult = 'stopped' | 'passed' | 'notReached' | 'noRecord'

/** A trip ended early did not serve the stops it had not reached; for a finished one, nothing is known. */
export function stopResult(stop: HistoryStop, tripStatus: string): StopResult {
  if (stop.arrivedAt || stop.departedAt) return 'stopped'
  if (stop.passedAt) return 'passed'
  return tripStatus === 'cancelled' ? 'notReached' : 'noRecord'
}

/**
 * Whether the bus was seen at (or beyond) the last stop. Else the end of a
 * finished trip is when the server closed it, not when the bus arrived.
 */
export function endRecorded(row: Pick<HistoryRow, 'status' | 'stops'>): boolean {
  const last = row.stops.at(-1)
  return row.status === 'cancelled' || !last || stopResult(last, row.status) !== 'noRecord'
}

export interface HistoryRow {
  id: string
  trip_instance_id: string | null
  kind: 'scheduled' | 'live'
  service_date: string
  status: string
  title: unknown
  route_id: string | null
  vehicle_id: string | null
  vehicle_name: string
  started_at: string
  ended_at: string
  route: { name: unknown, short_name: string | null } | null
  trip_pattern: { name: string } | null
  stops: HistoryStop[]
}

const time = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null)

/** The stops as the server keeps them, in order; anything unreadable is left out. */
export function readHistoryStops(value: Json | undefined): HistoryStop[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((s) => {
    if (!s || typeof s !== 'object' || Array.isArray(s) || typeof s.sequence !== 'number') return []
    return [{
      sequence: s.sequence,
      stopId: typeof s.stop_id === 'string' ? s.stop_id : null,
      arrivedAt: time(s.arrived_at),
      departedAt: time(s.departed_at),
      passedAt: time(s.passed_at),
    }]
  }).sort((a, b) => a.sequence - b.sequence)
}

/** A bus keeps its history under its name when it was deleted. */
export const vehicleKey = (row: Pick<HistoryRow, 'vehicle_id' | 'vehicle_name'>) => row.vehicle_id ?? `name:${row.vehicle_name}`

export interface HistoryFilter {
  routeId: string | null
  vehicle: string | null
  stopId: string | null
}

export function filterHistory(rows: readonly HistoryRow[], filter: HistoryFilter): HistoryRow[] {
  return rows.filter(r => (!filter.routeId || r.route_id === filter.routeId)
    && (!filter.vehicle || vehicleKey(r) === filter.vehicle)
    && (!filter.stopId || r.stops.some(s => s.stopId === filter.stopId)))
}

/** The rows by service date, in the order given. */
export function historyDays(rows: readonly HistoryRow[]): { date: string, rows: HistoryRow[] }[] {
  const days = new Map<string, HistoryRow[]>()
  for (const r of rows) {
    const day = days.get(r.service_date)
    if (day) day.push(r)
    else days.set(r.service_date, [r])
  }
  return [...days].map(([date, list]) => ({ date, rows: list }))
}

export interface HistoryCsvContext {
  timeZone: string
  t: (key: string) => string
  tripName: (row: HistoryRow) => string
  stopName: (id: string | null) => string
}

/** One line per stop (only `stopId`'s with a stop chosen), oldest trip first. */
export function historyCsv(rows: readonly HistoryRow[], stopId: string | null, ctx: HistoryCsvContext): string {
  const timed = (key: string) => `${ctx.t(key)} (${ctx.timeZone})`
  const at = (iso: string | null) => formatDateTime(iso, ctx.timeZone)
  const header = [
    ctx.t('history.date'), ctx.t('history.trip'), ctx.t('history.vehicle'), ctx.t('history.status'), timed('history.start'), timed('history.end'),
    ctx.t('history.stopNumber'), ctx.t('history.stop'), ctx.t('history.record'), timed('history.arrival'), timed('history.departure'), timed('history.passedAt'),
  ]
  const lines = [...rows].sort((a, b) => a.started_at.localeCompare(b.started_at)).flatMap((r) => {
    const trip = [r.service_date, ctx.tripName(r), r.vehicle_name, ctx.t(r.status === 'cancelled' ? 'history.cancelled' : endRecorded(r) ? 'history.completed' : 'history.endUnknown'), at(r.started_at), endRecorded(r) ? at(r.ended_at) : '']
    // Numbered along the trip, as on the page.
    const stops = r.stops.map((s, i) => ({ ...s, number: i + 1 })).filter(s => !stopId || s.stopId === stopId)
    if (stops.length === 0) return [[...trip, '', '', '', '', '', '']]
    return stops.map(s => [...trip, s.number, ctx.stopName(s.stopId), ctx.t(`history.results.${stopResult(s, r.status)}`), at(s.arrivedAt), at(s.departedAt), at(s.passedAt)])
  })
  return toCsv([header, ...lines])
}
