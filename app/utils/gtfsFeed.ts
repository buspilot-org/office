// The operator's published timetable file (office#32, server#44): what the
// gtfs service last built (gtfs_feed), as one state and a list of what to fix.
// Everything here is codes; the page turns them into plain words
// (i18n keys under gtfs.feed.*).
import type { Database } from '~/types/database.types'

/** What staff may read of it: `select('*')` is refused. */
export const FEED_COLUMNS = 'status, checked_at, problems, findings, version, published_at, ends_on'
export type FeedRow = Pick<Database['public']['Tables']['gtfs_feed']['Row'],
  'status' | 'checked_at' | 'problems' | 'findings' | 'version' | 'published_at' | 'ends_on'>
/** The saved switch, with the code in the address. */
export type FeedSwitch = Pick<Database['public']['Tables']['gtfs_publication']['Row'], 'enabled' | 'feed_code' | 'updated_at'>

/** While the staff stream is down, the page reads this often. */
export const FEED_POLL_MS = 60_000
/** A file is gone seconds after switching off; later than this, something is wrong. */
export const REMOVAL_MS = 10 * 60_000
/** Every file is checked at least once a day; later than this, something is wrong. */
export const STALE_MS = 26 * 3600_000

/** The configured base address without a slash at the end; '' if there is none. */
export function feedsBase(value: string): string {
  try {
    const url = new URL(value.trim())
    if (!['https:', 'http:'].includes(url.protocol) || url.search || url.hash) return ''
    return url.href.replace(/\/+$/, '')
  }
  catch {
    return ''
  }
}
export const feedUrl = (base: string, feedCode: string): string => `${base}/${encodeURIComponent(feedCode)}/gtfs.zip`

/**
 * - off: not published, and no file is there; not-in-plan: the same, because
 *   the plan does not include it although the switch is on;
 * - removing: a file may still be there; removing-long: since too long;
 * - preparing: no build yet; updating: the last file is there, a new build follows;
 * - online: the last build is there;
 * - blocked: the timetable has something to fix; error: our check could not
 *   run and is repeated. With both, an earlier file may still be online.
 */
export type FeedState = 'off' | 'not-in-plan' | 'removing' | 'removing-long' | 'preparing' | 'updating' | 'online' | 'blocked' | 'error'

export function feedState(publication: FeedSwitch | null, inPlan: boolean, feed: FeedRow | null, nowMs: number): FeedState {
  if (!publication?.enabled) {
    if (!feed) return 'off'
    return publication && nowMs - Date.parse(publication.updated_at) > REMOVAL_MS ? 'removing-long' : 'removing'
  }
  if (!inPlan) return feed ? 'removing' : 'not-in-plan'
  if (feed?.status === 'blocked' || feed?.status === 'error') return feed.status
  if (!hasFile(feed)) return 'preparing'
  return feed?.status === 'ok' ? 'online' : 'updating'
}

/** Whether a file is at the address. */
export const hasFile = (feed: FeedRow | null): boolean => !!feed?.version

/** `on`: switched on and in the plan. The last check is too long ago. */
export function feedStale(on: boolean, feed: FeedRow | null, nowMs: number): boolean {
  const at = feed?.checked_at ?? null
  return on && at !== null && nowMs - Date.parse(at) > STALE_MS
}

const PROBLEMS = ['no-trips', 'no-trips-soon', 'holidays-missing', 'pattern-too-short', 'pattern-time-backwards', 'trip-no-japanese-destination', 'no-website'] as const
/** `missing`: names, readings or fares, which the page lists by itself; `other`: a code this page does not know. */
export type FeedProblemKind = typeof PROBLEMS[number] | 'missing' | 'other'
export interface FeedProblem {
  kind: FeedProblemKind
  name: string
  /** How many trips have it. */
  trips: number
  /** The row to open: a pattern or a trip. */
  id: string | null
}

/** The server's own checks that "What is published" shows row by row, always up to date. */
const LISTED = /^(operator-no-japanese-name|(stop|route)-no-.+)$/

function objects(list: unknown): Record<string, unknown>[] {
  return Array.isArray(list) ? list.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)) : []
}
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** What our own checks found: `errors` keep the file from being published, `hints` don't. */
export function feedProblems(feed: FeedRow | null): { errors: FeedProblem[], hints: FeedProblem[] } {
  const errors: FeedProblem[] = []
  const hints: FeedProblem[] = []
  for (const p of objects(feed?.problems)) {
    const code = str(p.code)
    const error = p.severity === 'error'
    if (LISTED.test(code)) {
      if (error && !errors.some(e => e.kind === 'missing')) errors.push({ kind: 'missing', name: '', trips: 0, id: null })
      continue
    }
    const kind = PROBLEMS.find(k => k === code) ?? 'other'
    ;(error ? errors : hints).push({ kind, name: str(p.name), trips: typeof p.trips === 'number' ? p.trips : 1, id: str(p.id) || null })
  }
  return { errors, hints }
}

export interface FeedFinding {
  error: boolean
  /** For support: what the validators call it. */
  text: string
}

/**
 * What the GTFS-JP validators found in the finished file. Our own checks come
 * before them, so an error here is rarely something staff can fix.
 */
export function feedFindings(feed: FeedRow | null): FeedFinding[] {
  return objects(feed?.findings).map((f) => {
    const count = typeof f.count === 'number' && f.count > 1 ? ` (${f.count})` : ''
    const head = [str(f.file), str(f.code)].filter(Boolean).join(' · ') + count
    return { error: f.severity === 'error', text: [head, str(f.sample)].filter(Boolean).join(': ') }
  })
}
