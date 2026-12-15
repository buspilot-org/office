// Vehicles and routes of an operator, shared between pages (office#117,
// utils/referenceCache). Each is read with all its columns, so one read
// serves every page; pages pick what they show. Do not change the arrays.
import type { Database } from '~/types/database.types'

type T = Database['public']['Tables']
type VehicleRow = T['vehicle']['Row']
type RouteRow = T['route']['Row']

export function useReferenceData() {
  const supabase = useSupabaseClient<Database>()

  /** The operator's vehicles, active and not, by name. */
  function vehicles(operatorId: string): Promise<readonly VehicleRow[]> {
    return cachedReference(operatorId, 'vehicles', async () => {
      const { data, error } = await supabase.from('vehicle').select('*').eq('operator_id', operatorId).order('name')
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

  return { vehicles, routes }
}
