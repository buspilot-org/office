import type { Database } from '~/types/database.types'

/**
 * What became of the trip: `changed` = nothing was done, because it had
 * started or ended meanwhile, is gone, or is no longer theirs to end.
 */
export type EndTripOutcome = 'cancelled' | 'ended' | 'alreadyCancelled' | 'alreadyEnded' | 'changed'

/**
 * Ends or cancels a trip through end_trip_early, which decides in one step and
 * records who did it (server#237). `onlyPlanned`: cancelled only while it has
 * not started, so a bus that left meanwhile keeps running (server#512).
 */
export function useEndTrip() {
  const supabase = useSupabaseClient<Database>()
  return async (id: string, onlyPlanned: boolean): Promise<{ outcome: EndTripOutcome, error?: undefined } | { outcome?: undefined, error: { message: string } }> => {
    const { data, error } = await supabase.rpc('end_trip_early', { p_trip_instance_id: id, ...(onlyPlanned ? { p_only_planned: true } : {}) })
    // Gone meanwhile, or no longer theirs to end: nothing was changed.
    if (error?.code === '42501' && error.message.includes('not allowed to end this trip')) return { outcome: 'changed' }
    if (error) return { error }
    const answer = data as { status?: string, trip_status?: string } | null
    switch (answer?.status) {
      case 'cancelled': return { outcome: 'cancelled' }
      // On the way, or at its last stop.
      case 'ended':
      case 'completed': return { outcome: 'ended' }
      case 'already_ended': return { outcome: answer.trip_status === 'cancelled' ? 'alreadyCancelled' : 'alreadyEnded' }
      default: return { outcome: 'changed' }
    }
  }
}
