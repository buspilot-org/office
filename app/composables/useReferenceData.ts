// Vehicles, routes and audiences of an operator, shared between pages (office#117,
// utils/referenceCache). Each is read with every column the apps may read, so
// one read serves every page; pages pick what they show. Do not change the
// arrays. Vehicles come without the device ID: a bus phone's ID is a credential, and the
// apps may not read it (server#52). See vehicle_trackers() on the Vehicles page.
import type { Database } from '~/types/database.types'
import { VEHICLE_COLUMNS, type VehicleData } from '~/utils/tracker'

type T = Database['public']['Tables']
type RouteRow = T['route']['Row']
type AudienceRow = T['audience']['Row']

export function useReferenceData() {
  const supabase = useSupabaseClient<Database>()

  /** The operator's vehicles, active and not, by name. */
  function vehicles(operatorId: string): Promise<readonly VehicleData[]> {
    return cachedReference(operatorId, 'vehicles', async () => {
      const { data, error } = await supabase.from('vehicle').select(VEHICLE_COLUMNS).eq('operator_id', operatorId).order('name')
      if (error) throw error
      return data ?? []
    })
  }

  /** The operator's routes in their order. */
  function routes(operatorId: string): Promise<readonly RouteRow[]> {
    return cachedReference(operatorId, 'routes', async () => {
      const { data, error } = await supabase.from('route').select('*').eq('operator_id', operatorId).order('sort_order').order('short_name').order('id')
      if (error) throw error
      return data ?? []
    })
  }

  /** The operator's audiences, oldest first. Not for drivers: they may not read them (RLS). */
  function audiences(operatorId: string): Promise<readonly AudienceRow[]> {
    return cachedReference(operatorId, 'audiences', async () => {
      const { data, error } = await supabase.from('audience').select('*').eq('operator_id', operatorId).order('created_at')
      if (error) throw error
      return data ?? []
    })
  }

  // vehiclesIncluding (office#143): the operator, and the buses a fresh read
  // was already done for.
  let triedFor: string | null = null
  const vehiclesTried = new Set<string>()

  /**
   * The vehicles, read fresh once when one of `ids` is not among the active
   * ones (Status: a bus on a shift that was added or turned back on in another
   * tab). A bus still missing after that read never causes another one.
   */
  async function vehiclesIncluding(operatorId: string, ids: readonly string[], isStale: () => boolean = () => false): Promise<readonly VehicleData[]> {
    if (triedFor !== operatorId) {
      vehiclesTried.clear()
      triedFor = operatorId
    }
    let list = await vehicles(operatorId)
    const missing = ids.filter(id => !list.some(v => v.id === id && v.active) && !vehiclesTried.has(id))
    if (missing.length === 0) return list
    forgetReferences(operatorId, ['vehicles'])
    list = await vehicles(operatorId)
    // A superseded run leaves them untried: the next run checks again.
    if (!isStale()) for (const id of missing) vehiclesTried.add(id)
    return list
  }

  return { vehicles, vehiclesIncluding, routes, audiences }
}
