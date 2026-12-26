// The operator's stops with their positions and the routes that serve them
// (office#50). Staff read every stop of their operator and its location
// (server: stop_access is 3 for staff).
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '~/types/database.types'
import type { LngLat } from './wkb'
import { tryParseWkb } from './wkb'
import { fetchAllPages } from './paging'
import { cachedReference } from './referenceCache'
import { inUse } from './patternDates'

type RouteRow = Database['public']['Tables']['route']['Row']
export type StopRoute = Pick<RouteRow, 'id' | 'name' | 'short_name' | 'color' | 'text_color' | 'visibility' | 'active'>

export interface StopItem {
  id: string
  name: unknown
  notes: unknown
  gtfs_id: string | null
  coordinates: LngLat | null
  /** Routes with a pattern that stops here, each once. */
  routes: StopRoute[]
}

const ROUTE_COLUMNS = 'id, name, short_name, color, text_color, visibility, active'

interface StopRow {
  id: string
  name: unknown
  notes: unknown
  gtfs_id: string | null
}

interface PatternRow {
  route_id: string
  valid_until?: string | null
  pattern_stop: { stop_id: string }[]
}

/**
 * The stops of an operator with their positions and, unless `routes` is
 * false, the routes that serve them on `today` or later. Each route is read once and the
 * patterns bring only stop ids (office#118), instead of every stop
 * repeating its routes once per pattern.
 */
export async function loadStops(
  supabase: SupabaseClient<Database>,
  operatorId: string,
  { routes: withRoutes = true, today }: { routes?: boolean, today?: string } = {},
): Promise<{ stops: StopItem[], truncated: boolean }> {
  const [s, l, p, r] = await Promise.all([
    fetchAllPages<StopRow>((from, to) => supabase
      .from('stop')
      .select('id, name, notes, gtfs_id')
      .eq('operator_id', operatorId)
      .order('id')
      .range(from, to)),
    fetchAllPages<{ id: string | null, location: unknown }>((from, to) => supabase
      .from('stop_location')
      .select('id, location')
      .eq('operator_id', operatorId)
      .order('id')
      .range(from, to)),
    // Patterns no longer used (archived, office#55) serve no stop: riders
    // and public pages do not see them either (server#78).
    withRoutes
      ? fetchAllPages<PatternRow>((from, to) => supabase
          .from('trip_pattern')
          .select('route_id, valid_until, pattern_stop(stop_id)')
          .eq('operator_id', operatorId)
          .is('archived_at', null)
          .order('id')
          .range(from, to) as unknown as PromiseLike<{ data: PatternRow[] | null, error: unknown }>)
      : { rows: [] as PatternRow[], truncated: false },
    withRoutes
      ? fetchAllPages<StopRoute>((from, to) => supabase
          .from('route')
          .select(ROUTE_COLUMNS)
          .eq('operator_id', operatorId)
          .order('sort_order')
          .order('id')
          .range(from, to))
      : { rows: [] as StopRoute[], truncated: false },
  ])
  const where = new Map<string, LngLat>()
  for (const row of l.rows) {
    const g = tryParseWkb(row.location)
    if (row.id && g?.type === 'Point') where.set(row.id, g.coordinates)
  }
  const routesAt = stopRoutes(today ? p.rows.filter(pt => inUse(pt, today)) : p.rows, r.rows)
  const stops = s.rows.map((row): StopItem => ({
    id: row.id,
    name: row.name,
    notes: row.notes,
    gtfs_id: row.gtfs_id,
    coordinates: where.get(row.id) ?? null,
    routes: routesAt.get(row.id) ?? [],
  }))
  return { stops, truncated: s.truncated || l.truncated || p.truncated || r.truncated }
}

/** Stop id → the routes with a pattern that stops there, each once, in the order of `routes`. */
export function stopRoutes(patterns: readonly PatternRow[], routes: readonly StopRoute[]): Map<string, StopRoute[]> {
  const routeIds = new Map<string, Set<string>>()
  for (const pattern of patterns) {
    for (const ps of pattern.pattern_stop) {
      const set = routeIds.get(ps.stop_id)
      if (set) set.add(pattern.route_id)
      else routeIds.set(ps.stop_id, new Set([pattern.route_id]))
    }
  }
  const out = new Map<string, StopRoute[]>()
  for (const [stopId, ids] of routeIds) {
    const list = routes.filter(r => ids.has(r.id))
    if (list.length > 0) out.set(stopId, list)
  }
  return out
}

/** A stop's page and QR sheet work while an active public route serves it (server: public_routes_of_stop). */
export function isPublicStop(stop: Pick<StopItem, 'routes'>, defaultVisibility: string | null | undefined): boolean {
  return stop.routes.some(r => r.active && (r.visibility ?? defaultVisibility ?? 'invited_eta') === 'public')
}

/**
 * loadStops through the reference cache (office#143): kept between pages
 * like the routes (utils/referenceCache). The stops page and the pattern
 * dialog share it; changes to stops, routes or patterns forget it (reload()).
 * Do not change what it gives.
 */
export function cachedStops(
  supabase: SupabaseClient<Database>,
  operatorId: string,
  { routes: withRoutes = true, today }: { routes?: boolean, today?: string } = {},
): Promise<{ stops: StopItem[], truncated: boolean }> {
  return cachedReference(operatorId, withRoutes ? 'stops' : 'stopsBare', () => loadStops(supabase, operatorId, { routes: withRoutes, today }))
}
