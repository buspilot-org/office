// The engine's staff topic (buspilot-org/server#286): instead of polling,
// the Today, Status and "Timetable data" pages hold one Server-Sent Events stream
// (`GET /v1/live/stream?topics=staff:<operator>`) whose events carry only
// counters of changes to the operator's trips, its buses' positions, its open
// shifts, the last build of its published timetable (server#44), and the
// messages with its crew (notices, notes, late messages; server#425). A page
// re-reads what moved, from the database as before. The
// counters start again at 0 when the engine restarts, so a page reads
// everything when the stream (re)connects. Owners and editors only.

export type StaffPart = 'trips' | 'positions' | 'shifts' | 'feed' | 'messages'
export const STAFF_PARTS: readonly StaffPart[] = ['trips', 'positions', 'shifts', 'feed', 'messages']
export type StaffCounters = Record<StaffPart, number>

/** While the stream is live, the pages still read this often, as a safety net. */
export const FALLBACK_MS = 5 * 60_000
/** A change is read this long after it is announced, so a burst is read once. */
export const SOON_MS = 2_000
/**
 * Reads for changes come at most this often: while buses run, `trips` moves
 * every few seconds (until server#284 also with the engine's own writes).
 */
export const MIN_GAP_MS = 10_000
/** A read this recent makes the read on (re)connecting unneeded. */
export const FRESH_ENOUGH_MS = 5_000
/** The engine pings every 20 s: this long without a byte is a dead connection. */
export const IDLE_MS = 45_000
export const MIN_BACKOFF_MS = 5_000
/** A connection open this long worked: its drop resets the back-off. */
export const LASTED_MS = 60_000
export const MAX_BACKOFF_MS = 3 * 60_000

export interface SseEvent { name: string, data: Record<string, unknown> | null }

/** Splits a stream's text into complete events with data; returns them and the rest. */
export function parseSse(text: string): { events: SseEvent[], rest: string } {
  const events: SseEvent[] = []
  let rest = text.replace(/\r\n/g, '\n')
  let end = rest.indexOf('\n\n')
  while (end >= 0) {
    const block = rest.slice(0, end)
    rest = rest.slice(end + 2)
    end = rest.indexOf('\n\n')
    let name = 'message'
    const data: string[] = []
    for (const line of block.split('\n')) {
      if (line.startsWith(':')) continue
      const colon = line.indexOf(':')
      const field = colon < 0 ? line : line.slice(0, colon)
      const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '')
      if (field === 'event') name = value
      else if (field === 'data') data.push(value)
    }
    if (data.length === 0) continue
    let json: Record<string, unknown> | null = null
    try {
      const v = JSON.parse(data.join('\n')) as unknown
      if (v !== null && typeof v === 'object' && !Array.isArray(v)) json = v as Record<string, unknown>
    }
    catch {
      json = null
    }
    events.push({ name, data: json })
  }
  return { events, rest }
}

/** The counters of a `staff` event, or null if it is not one this page knows. */
export function staffCounters(e: SseEvent): StaffCounters | null {
  if (e.name !== 'staff' || e.data?.v !== 1) return null
  const out: Partial<StaffCounters> = {}
  for (const p of STAFF_PARTS) {
    // An engine from before server#380 has no `feed`, one from before server#425 no `messages`.
    const n = e.data[p] ?? (p === 'feed' || p === 'messages' ? 0 : undefined)
    if (typeof n !== 'number') return null
    out[p] = n
  }
  return out as StaffCounters
}

/** The parts whose counter moved; all of them when there was nothing before. */
export function changedParts(before: StaffCounters | null, after: StaffCounters): StaffPart[] {
  if (before === null) return [...STAFF_PARTS]
  return STAFF_PARTS.filter(p => before[p] !== after[p])
}

/**
 * How long to wait before reading after a change of `parts`: soon when a part
 * the page shows at once moved (`urgent`), but no sooner than MIN_GAP_MS
 * after the last read; for positions alone, no sooner than `pollMs` after the
 * last read, so moving buses cost no more reads than the old polling did.
 * null: nothing this page shows moved.
 */
export function readDelay(parts: readonly StaffPart[], urgent: readonly StaffPart[], sinceLastReadMs: number, pollMs: number): number | null {
  if (parts.some(p => urgent.includes(p))) return Math.max(SOON_MS, MIN_GAP_MS - sinceLastReadMs)
  if (parts.includes('positions')) return Math.max(SOON_MS, pollMs - sinceLastReadMs)
  return null
}

/** The wait now (±20 %) after a failed connection, and the next back-off. */
export function backoff(current: number, random = Math.random()): { wait: number, next: number } {
  const wait = Math.round(current * (0.8 + random * 0.4))
  return { wait, next: Math.min(MAX_BACKOFF_MS, current * 2) }
}
