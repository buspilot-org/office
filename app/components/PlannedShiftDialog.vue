<script setup lang="ts">
// One planned shift (office#24): who, which vehicle, from when to when, which
// trips. Person and vehicle may stay open. What clashes is shown while
// typing; it never stops the save (a bus can be handed over mid-day).
import type { Database } from '~/types/database.types'
import type { PlanContext, PlannedShift, PlanTrip, PlanWarning } from '~/utils/dayPlan'

const props = defineProps<{
  /** null for a new one. */
  shift: PlannedShift | null
  date: string
  context: PlanContext
  /** The shifts of this day: their trips are taken. */
  dayShifts: readonly PlannedShift[]
  vehicles: readonly { id: string, name: string, active: boolean }[]
  people: readonly { id: string, label: string }[]
  personLabel: (userId: string | null) => string
  warningText: (w: PlanWarning) => string
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()
const tz = computed(() => op.timezone.value)

const userId = ref<string | null>(null)
const vehicleId = ref<string | null>(null)
const starts = ref('')
const ends = ref('')
const note = ref('')
const tripIds = ref<string[]>([])
const busy = ref(false)
const confirmDelete = ref(false)
// The saved row; also set when a new shift was saved but its trips were not.
const saved = shallowRef<{ id: string, updated_at: string, tripIds: string[] } | null>(null)
const savedFields = shallowRef<Pick<PlannedShift, 'user_id' | 'vehicle_id' | 'starts_at' | 'ends_at' | 'note'> | null>(null)

watch(open, (isOpen) => {
  if (!isOpen) return
  const s = props.shift
  saved.value = s ? { id: s.id, updated_at: s.updated_at, tripIds: s.tripIds } : null
  savedFields.value = s
  userId.value = s?.user_id ?? null
  vehicleId.value = s?.vehicle_id ?? null
  starts.value = s ? plannedInput(s.starts_at, props.date, tz.value) : ''
  ends.value = s ? plannedInput(s.ends_at, props.date, tz.value) : ''
  note.value = s?.note ?? ''
  tripIds.value = [...(s?.tripIds ?? [])]
  confirmDelete.value = false
}, { immediate: true })

const personItems = computed(() => {
  const items = props.people.map(p => ({ value: p.id as string | null, title: p.label }))
  if (userId.value && !items.some(i => i.value === userId.value)) items.push({ value: userId.value, title: props.personLabel(userId.value) })
  return [{ value: null, title: t('dayPlan.noPerson') }, ...items]
})
const vehicleItems = computed(() => [
  { value: null as string | null, title: t('dayPlan.noVehicle') },
  ...props.vehicles.filter(v => v.active || v.id === vehicleId.value).map(v => ({ value: v.id as string | null, title: v.active ? v.name : `${v.name} (${t('staff.inactive')})` })),
])
// Trips of the day that no other planned shift has.
const tripItems = computed(() => {
  const taken = new Set(props.dayShifts.filter(s => s.id !== saved.value?.id).flatMap(s => s.tripIds))
  return [...props.context.trips.values()]
    .filter(trip => tripIds.value.includes(trip.id) || (!trip.cancelled && !taken.has(trip.id)))
    .sort(byStart)
    .map(trip => ({ value: trip.id, title: trip.label }))
})

// Empty times follow the chosen trips.
function onTrips(ids: string[]) {
  const span = (list: string[]) => tripsSpan(list.flatMap((id): PlanTrip[] => (props.context.trips.has(id) ? [props.context.trips.get(id)!] : [])))
  const show = (iso: string | null) => (iso ? plannedInput(iso, props.date, tz.value) : '')
  const before = span(tripIds.value)
  const after = span(ids)
  if (!starts.value || starts.value === show(before.start)) starts.value = show(after.start)
  if (!ends.value || ends.value === show(before.end)) ends.value = show(after.end)
  tripIds.value = ids
}

const startIso = computed(() => plannedInstant(starts.value, props.date, tz.value))
const endIso = computed(() => plannedInstant(ends.value, props.date, tz.value))
const startError = computed(() => (startIso.value === undefined ? t('live.errors.invalid_time') : null))
const endError = computed(() => {
  if (endIso.value === undefined) return t('live.errors.invalid_time')
  return startIso.value && endIso.value && endIso.value <= startIso.value ? t('dayPlan.endBeforeStart') : null
})
const tooManyTrips = computed(() => tripIds.value.length > LIST_MAX.tripsPerPlannedShift)
const valid = computed(() => !!startIso.value && !!endIso.value && !endError.value && !tooManyTrips.value && note.value.length <= TEXT_MAX.note)

const warnings = computed(() => (startIso.value && endIso.value && !endError.value
  ? planWarnings({ id: saved.value?.id ?? '', user_id: userId.value, vehicle_id: vehicleId.value, starts_at: startIso.value, ends_at: endIso.value, tripIds: tripIds.value, savedVehicleId: savedFields.value?.vehicle_id, savedTripIds: saved.value?.tripIds }, props.context)
  : []))

async function save() {
  const operatorId = op.currentId.value
  if (!operatorId || !valid.value || busy.value) return
  busy.value = true
  const fields = { user_id: userId.value, vehicle_id: vehicleId.value, starts_at: startIso.value!, ends_at: endIso.value!, note: note.value.trim() || null }
  const changes = tripChanges(saved.value?.tripIds ?? [], tripIds.value)
  // Nothing changed: a save would count as a change by hand, and the day
  // would no longer follow the weekly plan.
  if (savedFields.value && samePlan(fields, savedFields.value) && changes.add.length + changes.remove.length === 0) {
    busy.value = false
    open.value = false
    return
  }
  // Only the plan as it was opened: not when someone changed it meanwhile.
  const { data, error } = saved.value
    ? await supabase.from('planned_shift').update(fields).eq('id', saved.value.id).eq('updated_at', saved.value.updated_at).select('id, updated_at')
    : await supabase.from('planned_shift').insert({ ...fields, operator_id: operatorId, service_date: props.date }).select('id, updated_at')
  if (error || !data?.[0]) {
    busy.value = false
    if (error) return notify.error(error)
    notify.problem(t('dayPlan.changedMeanwhile'))
    open.value = false
    return emit('saved')
  }
  const row = data[0]
  savedFields.value = fields
  saved.value = { ...row, tripIds: saved.value?.tripIds ?? [] }
  let failed = await saveTrips(operatorId, row.id, changes)
  // Someone else planned some of these trips meanwhile: leave those out, save the rest.
  let taken: string[] = []
  if ((failed as { code?: string } | null)?.code === '23505') {
    taken = await takenTrips(row.id, changes.add)
    if (taken.length > 0) {
      tripIds.value = tripIds.value.filter(id => !taken.includes(id))
      failed = await saveTrips(operatorId, row.id, tripChanges(saved.value.tripIds, tripIds.value))
    }
  }
  busy.value = false
  emit('saved')
  if (failed) {
    // The rest is saved; the form stays, and saving again sends only the trips left.
    return notify.error(failed)
  }
  if (taken.length > 0) notify.problem(t('dayPlan.tripTaken', { trips: taken.map(id => props.context.trips.get(id)?.label ?? '—').join(', ') }))
  else notify.success(t('common.saved'))
  open.value = false
}

async function takenTrips(shiftId: string, ids: string[]): Promise<string[]> {
  const found = await Promise.all(chunked(ids, 100).map(part => supabase
    .from('planned_shift_trip').select('trip_instance_id').in('trip_instance_id', part).neq('planned_shift_id', shiftId)))
  return found.flatMap(r => (r.data ?? []).map(x => x.trip_instance_id))
}

async function saveTrips(operatorId: string, shiftId: string, { add, remove }: { add: string[], remove: string[] }): Promise<unknown> {
  // In parts, so the address stays short (up to 200 trips).
  for (const ids of chunked(remove, 100)) {
    const { error } = await supabase.from('planned_shift_trip').delete().eq('planned_shift_id', shiftId).in('trip_instance_id', ids)
    if (error) return error
    saved.value = { ...saved.value!, tripIds: saved.value!.tripIds.filter(id => !ids.includes(id)) }
  }
  if (add.length > 0) {
    const { error } = await supabase.from('planned_shift_trip').insert(add.map(id => ({ operator_id: operatorId, planned_shift_id: shiftId, trip_instance_id: id })))
    if (error) return error
    saved.value = { ...saved.value!, tripIds: [...saved.value!.tripIds, ...add] }
  }
  return null
}

async function remove() {
  if (!saved.value) return
  busy.value = true
  const { data, error } = await supabase.from('planned_shift').delete().eq('id', saved.value.id).eq('updated_at', saved.value.updated_at).select('id')
  busy.value = false
  confirmDelete.value = false
  if (error) return notify.error(error)
  if (data?.length) notify.success(t('dayPlan.deleted'))
  else notify.problem(t('dayPlan.changedMeanwhile'))
  open.value = false
  emit('saved')
}
</script>

<template>
  <v-dialog v-model="open" max-width="640" scrollable :persistent="busy">
    <v-card :title="t(shift ? 'dayPlan.edit' : 'dayPlan.new')" :subtitle="date" data-testid="planned-shift-dialog">
      <v-card-text>
        <v-autocomplete v-model="userId" :items="personItems" :label="t('dayPlan.person')" data-testid="plan-person" />
        <v-autocomplete v-model="vehicleId" :items="vehicleItems" :label="t('dayPlan.vehicle')" data-testid="plan-vehicle" />
        <v-autocomplete
          :model-value="tripIds"
          :items="tripItems"
          :label="t('dayPlan.trips')"
          :no-data-text="t('dayPlan.noTripsLeft')"
          :hint="t('dayPlan.tripsHint')"
          :error-messages="tooManyTrips ? [t('limits.perParent.trips_per_planned_shift', { n: LIST_MAX.tripsPerPlannedShift })] : []"
          persistent-hint
          multiple
          chips
          closable-chips
          class="mb-4"
          data-testid="plan-trips"
          @update:model-value="onTrips"
        />
        <div class="d-flex flex-wrap ga-3">
          <v-text-field v-model="starts" :label="t('dayPlan.start')" placeholder="7:00" :error-messages="startError ? [startError] : []" style="min-width: 130px" data-testid="plan-start" />
          <v-text-field v-model="ends" :label="t('dayPlan.end')" placeholder="16:00" :hint="t('dayPlan.endHint')" persistent-hint :error-messages="endError ? [endError] : []" style="min-width: 130px" data-testid="plan-end" />
        </div>
        <v-textarea v-model="note" :label="t('dayPlan.note')" :hint="t('dayPlan.noteHint')" persistent-hint :maxlength="TEXT_MAX.note" rows="2" auto-grow class="mt-3" data-testid="plan-note" />
      </v-card-text>
      <v-alert v-if="warnings.length > 0" type="warning" variant="tonal" density="compact" class="mx-4 flex-shrink-0" style="max-height: 30vh; overflow-y: auto" data-testid="plan-dialog-warnings">
        <div v-for="(w, i) in warnings" :key="i">{{ warningText(w) }}</div>
      </v-alert>
      <v-card-actions>
        <v-btn v-if="saved" color="error" variant="text" :disabled="busy" data-testid="plan-delete" @click="confirmDelete = true">{{ t('common.delete') }}</v-btn>
        <v-spacer />
        <v-btn variant="text" :disabled="busy" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" data-testid="plan-save" @click="save">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
    <ConfirmDialog v-model="confirmDelete" :title="t('dayPlan.deleteTitle')" :text="t('dayPlan.deleteText')" :confirm-label="t('common.delete')" :busy="busy" @confirm="remove" />
  </v-dialog>
</template>
