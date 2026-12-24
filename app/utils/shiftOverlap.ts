// Two drivers' shifts on the same bus at the same time (office#189): a
// driver may start without signal, and the start arrives later. Both shifts
// stay; the office gets a quiet note until someone puts it away. Owners and
// editors only (RLS on the view shift_overlap_note).
import type { Database } from '~/types/database.types'
import type { ShiftRow } from './shiftLog'
import { dateInTimeZone, formatClock } from './time'

export const OVERLAP_COLUMNS = 'id, vehicle_name, overlap_from, overlap_to, shift_id, driver_user_id, other_shift_id, other_driver_user_id'

export type OverlapNote = Pick<
  Database['public']['Views']['shift_overlap_note']['Row'],
  'id' | 'vehicle_name' | 'overlap_from' | 'overlap_to' | 'shift_id' | 'driver_user_id' | 'other_shift_id' | 'other_driver_user_id'
>

/** The day and the times of the overlap; `to` is null while both shifts are open. */
export function overlapTimes(note: Pick<OverlapNote, 'overlap_from' | 'overlap_to'>, timeZone: string): { from: string, to: string | null } {
  const day = (iso: string) => dateInTimeZone(new Date(iso), timeZone)
  const { overlap_from: from, overlap_to: to } = note
  return {
    from: from ? `${day(from)} ${formatClock(from, timeZone)}` : '',
    to: to ? `${from && day(from) === day(to) ? '' : `${day(to)} `}${formatClock(to, timeZone)}` : null,
  }
}

/**
 * Riders see no live position of the bus: both shifts are open, on the same
 * bus now (one may have changed buses since), and both phones send, as the
 * engine decides (server, sharedVehicles).
 */
export function hidesPosition(note: Pick<OverlapNote, 'overlap_to' | 'shift_id' | 'other_shift_id'>, shifts: readonly Pick<ShiftRow, 'id' | 'vehicle_id' | 'ended_at' | 'tracking_device_id'>[]): boolean {
  if (note.overlap_to) return false
  const a = shifts.find(s => s.id === note.shift_id)
  const b = shifts.find(s => s.id === note.other_shift_id)
  return !!a && !!b && !a.ended_at && !b.ended_at && !!a.vehicle_id && a.vehicle_id === b.vehicle_id && !!a.tracking_device_id && !!b.tracking_device_id
}

/** The other driver in each note about this shift. */
export function overlapsOf<T extends Pick<OverlapNote, 'shift_id' | 'driver_user_id' | 'other_shift_id' | 'other_driver_user_id'>>(shiftId: string, notes: readonly T[]): { note: T, otherUserId: string | null }[] {
  return notes
    .filter(n => n.shift_id === shiftId || n.other_shift_id === shiftId)
    .map(note => ({ note, otherUserId: note.shift_id === shiftId ? note.other_driver_user_id : note.driver_user_id }))
}
