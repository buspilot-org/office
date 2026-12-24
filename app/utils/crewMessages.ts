// Messages between the office and the crew (office#200, office#201; tables in
// buspilot-org/server#425–#427): notices to the crew, what the crew told a
// trip's riders about a delay, and the crew's notes to the office.
import type { Database } from '~/types/database.types'

type T = Database['public']['Tables']

export const NOTICE_MAX = 1000
export const NOTICE_COLUMNS = 'id, user_id, body, created_by, created_at, withdrawn_at, reads:crew_notice_read(user_id, read_at)'
export type CrewNotice = Pick<T['crew_notice']['Row'], 'id' | 'user_id' | 'body' | 'created_by' | 'created_at' | 'withdrawn_at'> & {
  reads: Pick<T['crew_notice_read']['Row'], 'user_id' | 'read_at'>[]
}

export const SHIFT_NOTE_COLUMNS = 'id, shift_id, user_id, body, written_at'
export type ShiftNote = Pick<T['shift_note']['Row'], 'id' | 'shift_id' | 'user_id' | 'body' | 'written_at'>
/** Today lists notes that arrived in this time: on Monday morning also Friday's. */
export const RECENT_NOTES_HOURS = 72

export type LateMessage = Pick<T['late_message']['Row'], 'id' | 'user_id' | 'minutes' | 'reason' | 'created_at' | 'goes_out_at' | 'sent_at' | 'ended_at' | 'ended_how'>

/**
 * Where a late message is: waiting for its 20 seconds, with riders, or over.
 * `notSent` is one that never reached riders.
 */
export type LateState = 'waiting' | 'sent' | 'notSent' | 'withdrawn' | 'replaced' | 'tripOver'
export function lateState(m: Pick<LateMessage, 'sent_at' | 'ended_at' | 'ended_how'>): LateState {
  if (!m.ended_at) return m.sent_at ? 'sent' : 'waiting'
  if (!m.sent_at) return 'notSent'
  return m.ended_how === 'replaced' ? 'replaced' : m.ended_how === 'trip_over' ? 'tripOver' : 'withdrawn'
}

/**
 * Whether Today lists it. One that was stopped or replaced within its 20
 * seconds never was a message: it concerns nobody.
 */
export const listedLate = (m: Pick<LateMessage, 'sent_at' | 'ended_how'>) =>
  !!m.sent_at || !(m.ended_how === 'undone' || m.ended_how === 'replaced')
