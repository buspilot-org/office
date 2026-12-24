// Two drivers' shifts on the same bus at the same time (office#189): a start
// or an end made without signal can reach the server late. Both shifts stay; the office gets a quiet note until someone puts it away. Owners and
// editors only (RLS on the view shift_overlap_note).
import type { Database } from '~/types/database.types'
import type { ShiftRow, VehicleChangeRow } from './shiftLog'
import { vehicleSegments } from './shiftLog'
import { dateInTimeZone, formatClock } from './time'

export const OVERLAP_COLUMNS = 'id, vehicle_name, overlap_from, overlap_to, shift_id, driver_user_id, other_shift_id, other_driver_user_id'

export type OverlapNote = Pick<
  Database['public']['Views']['shift_overlap_note']['Row'],
  'id' | 'vehicle_name' | 'overlap_from' | 'overlap_to' | 'shift_id' | 'driver_user_id' | 'other_shift_id' | 'other_driver_user_id'
>

/**
 * The buses more than one open shift's phone sends for. As the engine
 * (server, sharedVehicles): it cannot know which phone is in the bus, so it
 * uses neither position, and riders see the timetable only.
 */
export function sharedBuses(open: readonly { vehicle_id: string | null, tracking_device_id?: string | null }[]): Set<string> {
  const seen = new Set<string>()
  const shared = new Set<string>()
  for (const s of open) if (s.vehicle_id && s.tracking_device_id) (seen.has(s.vehicle_id) ? shared : seen).add(s.vehicle_id)
  return shared
}

type OnBus = Pick<ShiftRow, 'id' | 'vehicle_id' | 'vehicle_name' | 'started_at' | 'ended_at'>

/**
 * The note with the bus both shifts were on, and for how long. The server
 * names the bus the shift is on now and counts until one of them ends, which
 * is wrong once somebody used "Change bus". Unchanged when a shift is not known here.
 */
export function onSharedBus(note: OverlapNote, shifts: readonly OnBus[], changes: readonly VehicleChangeRow[]): OverlapNote {
  const a = shifts.find(s => s.id === note.shift_id)
  const b = shifts.find(s => s.id === note.other_shift_id)
  if (!a || !b) return note
  const ms = (iso: string | null) => (iso ? new Date(iso).getTime() : Infinity)
  for (const x of vehicleSegments(a, changes)) {
    for (const y of vehicleSegments(b, changes)) {
      if (!x.vehicle_id || x.vehicle_id !== y.vehicle_id) continue
      const from = ms(x.from) >= ms(y.from) ? x.from : y.from
      const to = ms(x.to) <= ms(y.to) ? x.to : y.to
      if (ms(to) > ms(from)) return { ...note, vehicle_name: x.vehicle_name, overlap_from: from, overlap_to: to }
    }
  }
  return note
}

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
