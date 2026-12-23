// Vehicles as the apps may read them, and which have an installed tracker.
import type { Database } from '~/types/database.types'

/** A vehicle without its device ID, which the apps may not read (server#52). */
export type VehicleData = Omit<Database['public']['Tables']['vehicle']['Row'], 'traccar_device_id'>

export const VEHICLE_COLUMNS = 'id, operator_id, name, capacity, active, sign_in_required, created_at, updated_at'

/**
 * A row of vehicle_trackers(): the vehicle has a bus phone (its ID is never
 * told), or another tracker with this ID. Vehicles with neither have no row.
 */
export interface VehicleTracker {
  vehicle_id: string
  is_bus_phone: boolean
  tracker_id: string | null
}

/**
 * A vehicle has an installed tracker (a device kept in the bus: a dedicated
 * phone or a built-in tracker) when it needs no sign-in, or when its device is
 * already set. Only then does Office show the tracker ID.
 */
export function hasTracker(v: { sign_in_required: boolean }, tracker: VehicleTracker | null): boolean {
  return !v.sign_in_required || !!tracker
}
