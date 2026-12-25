import type { Database } from '~/types/database.types'
import type { TomorrowTripRow } from '~/composables/useTodayData'
import type { CancelCrew } from '~/utils/cancelCrew'

interface ShiftRow {
  vehicle_id: string | null
  planned_shift_id: string | null
  started_at: string
  shift_crew: { user_id: string, left_at: string | null }[]
}

/**
 * Who would be told that this timetable trip is cancelled (server#513), with
 * their names (`names` null: somebody's is not known). `null` while it is
 * read, `failed` when that did not work.
 */
export function useCancelCrew(trip: Ref<TomorrowTripRow | null>, today: () => string) {
  const supabase = useSupabaseClient<Database>()
  const user = useSupabaseUser()
  const op = useOperator()
  const staffNames = useStaffNames()
  const crew = shallowRef<{ kind: Exclude<CancelCrew['kind'], 'told'> | 'failed' } | { kind: 'told', names: string[] | null } | null>(null)

  async function read(i: TomorrowTripRow, operatorId: string, isStale: () => boolean): Promise<void> {
    const vehicleId = i.vehicle_id ?? i.usual?.vehicle_id ?? null
    const plans = await supabase.from('planned_shift_trip').select('planned_shift(id, user_id)').eq('trip_instance_id', i.id).limit(1)
    if (plans.error) throw plans.error
    const plan = (plans.data as unknown as { planned_shift: { id: string, user_id: string | null } | null }[])[0]?.planned_shift ?? null
    const of = [plan && `planned_shift_id.eq.${plan.id}`, vehicleId && `vehicle_id.eq.${vehicleId}`].filter(Boolean).join(',')
    const [open, started, over] = await Promise.all([
      of
        ? supabase.from('shift').select('vehicle_id, planned_shift_id, started_at, shift_crew(user_id, left_at)')
            .eq('operator_id', operatorId).is('ended_at', null).or(of)
        : { data: [], error: null },
      plan ? supabase.from('shift').select('id').eq('planned_shift_id', plan.id).limit(1) : { data: [], error: null },
      isOver(i),
    ])
    if (open.error) throw open.error
    if (started.error) throw started.error
    const answer = cancelCrew({
      plan: plan && { ...plan, started: (started.data ?? []).length > 0 },
      open: (open.data as unknown as ShiftRow[]).map(s => ({ ...s, crew: s.shift_crew.filter(c => !c.left_at).map(c => c.user_id) })),
      vehicleId,
      today: i.service_date <= today(),
      over,
      me: user.value?.sub ?? null,
    })
    if (isStale()) return
    if (answer.kind !== 'told') {
      crew.value = answer
      return
    }
    // Read fresh: the server leaves out people who are no longer staff.
    // Support may not read the list, and gets no names.
    const known = await staffNames.load(operatorId, isStale, { fresh: true, pastStaff: false })
    if (isStale()) return
    const people = known ? answer.userIds.filter(id => staffNames.staff.value.some(s => s.user_id === id)) : answer.userIds
    if (people.length === 0) crew.value = { kind: 'nobody' }
    else crew.value = { kind: 'told', names: known && people.every(id => staffNames.names.value.has(id)) ? people.map(id => staffNames.label(id)) : null }
  }

  // Only a trip whose start has passed can be over; its last stop says when.
  async function isOver(i: TomorrowTripRow): Promise<boolean> {
    const endsAt = (seconds: number) => zonedInstant(i.service_date, (i.trip?.start_time ?? 0) + seconds, op.timezone.value).getTime()
    if (endsAt(0) > Date.now()) return false
    const { data, error } = await supabase.from('staff_trip_instance').select('pattern_id').eq('id', i.id).maybeSingle()
    if (error) throw error
    const pattern = data?.pattern_id
    return endsAt(pattern ? (await patternDurations(supabase, [pattern])).get(pattern) ?? 0 : 0) <= Date.now()
  }

  let seq = 0
  watch(trip, (i) => {
    const mine = ++seq
    const operatorId = op.currentId.value
    // The last answer stays while the dialog closes.
    if (!i || !operatorId) return
    crew.value = null
    const isStale = () => mine !== seq
    read(i, operatorId, isStale).catch(() => {
      if (!isStale()) crew.value = { kind: 'failed' }
    })
  }, { immediate: true })

  return crew
}
