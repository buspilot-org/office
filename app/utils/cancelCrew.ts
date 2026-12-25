// Who the server tells when a planned timetable trip is cancelled
// (server#513, private.cancelled_trip_crew), so the question before it can say
// so. Keep the two in step.

/** An open shift: its bus, the planned shift it was started from, and who is on it now. */
export interface OpenShift {
  vehicle_id: string | null
  planned_shift_id: string | null
  started_at: string
  crew: string[]
}
export interface CancelCrewInput {
  /** The planned shift that has the trip; its person may be open. `started`: some shift was started from it, also one that has ended. */
  plan: { id: string, user_id: string | null, started: boolean } | null
  /** The open shifts of the trip's bus and of the plan. */
  open: OpenShift[]
  vehicleId: string | null
  /** The trip is of today (or yesterday, past midnight). */
  today: boolean
  /** Its planned end is over. */
  over: boolean
  me: string | null
}
export type CancelCrew = { kind: 'told', userIds: string[] } | { kind: 'nobody' | 'you' | 'over' }

export function cancelCrew({ plan, open, vehicleId, today, over, me }: CancelCrewInput): CancelCrew {
  if (over) return { kind: 'over' }
  const fromPlan = (s: OpenShift) => !!plan && s.planned_shift_id === plan.id
  // On its bus today, unless the trip is planned for somebody who has yet to
  // come.
  const onBus = (s: OpenShift) => today && !!vehicleId && s.vehicle_id === vehicleId
    && (!plan?.user_id || plan.started || s.crew.includes(plan.user_id))
  // The plan's own shift first; without a plan, one started without a plan.
  const first = (s: OpenShift) => Number(s.planned_shift_id === (plan?.id ?? null))
  const shift = open.filter(s => fromPlan(s) || onBus(s))
    .sort((a, b) => first(b) - first(a) || b.started_at.localeCompare(a.started_at))[0]
  const people = shift?.crew.length ? shift.crew : plan?.user_id ? [plan.user_id] : []
  if (people.length === 0) return { kind: 'nobody' }
  // Whoever is on the bus themselves is taken as the crew cancelling its own trip.
  const mine = !!me && people.includes(me)
  if (mine && today && open.some(s => s.vehicle_id === vehicleId && s.crew.includes(me))) return { kind: 'you' }
  const userIds = people.filter(id => id !== me)
  return userIds.length > 0 ? { kind: 'told', userIds } : { kind: 'you' }
}
