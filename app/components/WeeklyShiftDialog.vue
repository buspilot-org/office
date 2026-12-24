<script setup lang="ts">
// One regular shift of the weekly plan (office#202): which weekdays, who,
// which vehicle, which trips of the timetable, from when to when. Saved by
// save_weekly_shift() (server#429), which fills the next two weeks at once.
import type { Database } from '~/types/database.types'
import type { WeekContext, WeeklyShift, WeekTrip, WeekWarning } from '~/utils/weekPlan'

const props = defineProps<{
  /** null for a new one. */
  shift: WeeklyShift | null
  context: WeekContext
  vehicles: readonly { id: string, name: string, active: boolean }[]
  people: readonly { id: string, label: string }[]
  personLabel: (userId: string | null) => string
  warningText: (w: WeekWarning) => string
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()

const weekdays = ref<number[]>([])
const userId = ref<string | null>(null)
const vehicleId = ref<string | null>(null)
const starts = ref('')
const ends = ref('')
const startDate = ref<string | null>(null)
const endDate = ref<string | null>(null)
const skipHolidays = ref(true)
const note = ref('')
const tripIds = ref<string[]>([])
const busy = ref(false)
const confirmDelete = ref(false)

watch(open, (isOpen) => {
  if (!isOpen) return
  const s = props.shift
  weekdays.value = weekdaysToIndexes(s?.weekdays ?? 0b11111)
  userId.value = s?.user_id ?? null
  vehicleId.value = s?.vehicle_id ?? null
  starts.value = s ? formatTimeOfDay(s.start_time) : ''
  ends.value = s ? formatTimeOfDay(s.end_time) : ''
  startDate.value = s?.start_date ?? null
  endDate.value = s?.end_date ?? null
  skipHolidays.value = s?.skip_national_holidays ?? true
  note.value = s?.note ?? ''
  tripIds.value = [...(s?.tripIds ?? [])]
  confirmDelete.value = false
}, { immediate: true })

const mask = computed(() => indexesToWeekdays(weekdays.value))
const personItems = computed(() => {
  const items = props.people.map(p => ({ value: p.id as string | null, title: p.label }))
  if (userId.value && !items.some(i => i.value === userId.value)) items.push({ value: userId.value, title: props.personLabel(userId.value) })
  return [{ value: null, title: t('dayPlan.noPerson') }, ...items]
})
const vehicleItems = computed(() => [
  { value: null as string | null, title: t('dayPlan.noVehicle') },
  ...props.vehicles.filter(v => v.active || v.id === vehicleId.value).map(v => ({ value: v.id as string | null, title: v.active ? v.name : `${v.name} (${t('staff.inactive')})` })),
])
// Trips that run on the chosen weekdays, and those chosen already.
const tripItems = computed(() => [...props.context.trips.values()]
  .filter(trip => tripIds.value.includes(trip.id) || (trip.weekdays & mask.value) !== 0)
  .sort(byWeekTripStart)
  .map(trip => ({ value: trip.id, title: trip.label })))

// Empty times follow the chosen trips.
function onTrips(ids: string[]) {
  const span = (list: string[]) => weekTripsSpan(list.flatMap((id): WeekTrip[] => (props.context.trips.has(id) ? [props.context.trips.get(id)!] : [])))
  const show = (seconds: number | null) => (seconds === null ? '' : formatTimeOfDay(seconds))
  const before = span(tripIds.value)
  const after = span(ids)
  if (!starts.value || starts.value === show(before.start)) starts.value = show(after.start)
  if (!ends.value || ends.value === show(before.end)) ends.value = show(after.end)
  tripIds.value = ids
}

const start = computed(() => parseTimeOfDay(starts.value))
const end = computed(() => parseTimeOfDay(ends.value))
const startError = computed(() => (starts.value && start.value === null ? t('live.errors.invalid_time') : null))
const endError = computed(() => {
  if (ends.value && end.value === null) return t('live.errors.invalid_time')
  return start.value !== null && end.value !== null && end.value <= start.value ? t('dayPlan.endBeforeStart') : null
})
const datesError = computed(() => (startDate.value && endDate.value && endDate.value < startDate.value ? t('schedule.calendars.endBeforeStart') : null))
const tooManyTrips = computed(() => tripIds.value.length > LIST_MAX.tripsPerWeeklyShift)
// Its trips left the timetable: saved like this it would become a shift
// without trips on every weekday, so new trips are chosen first.
const tripsGone = computed(() => !!props.shift?.with_trips && props.shift.tripIds.length === 0 && tripIds.value.length === 0)
const valid = computed(() => mask.value !== 0 && !tripsGone.value && start.value !== null && end.value !== null && !endError.value && !datesError.value && !tooManyTrips.value && note.value.length <= TEXT_MAX.note)

const warnings = computed(() => (start.value !== null && end.value !== null && !endError.value
  ? weekWarnings({
      id: props.shift?.id ?? '', weekdays: mask.value, user_id: userId.value, vehicle_id: vehicleId.value, start_time: start.value, end_time: end.value,
      start_date: startDate.value || null, end_date: endDate.value || null, with_trips: tripsGone.value, tripIds: tripIds.value,
    }, props.context)
  : []))

/** Says which days stay as they are because someone changed them by hand. */
function done(answer: unknown, text: string) {
  const days = (answer as { kept_days?: string[] } | null)?.kept_days ?? []
  const format = new Intl.DateTimeFormat(locale.value, { month: 'numeric', day: 'numeric', weekday: 'short', timeZone: 'UTC' })
  notify.success(days.length === 0 ? text : `${text} ${t('weekPlan.keptDays', { days: days.map(d => format.format(new Date(`${d}T00:00:00Z`))).join(t('weekPlan.comma')) })}`)
  open.value = false
  emit('saved')
}
function failed(error: { code?: string }) {
  if (error.code !== 'BP409') return notify.error(error)
  notify.problem(t('dayPlan.changedMeanwhile'))
  open.value = false
  emit('saved')
}

async function save() {
  const operatorId = op.currentId.value
  if (!operatorId || !valid.value || busy.value) return
  busy.value = true
  // Left out = empty: the function's own default is null.
  const { data, error } = await supabase.rpc('save_weekly_shift', {
    p_operator_id: operatorId,
    p_id: props.shift?.id,
    p_updated_at: props.shift?.updated_at,
    p_weekdays: mask.value,
    p_start_time: start.value!,
    p_end_time: end.value!,
    p_user_id: userId.value ?? undefined,
    p_vehicle_id: vehicleId.value ?? undefined,
    p_trip_ids: tripIds.value,
    p_start_date: startDate.value || undefined,
    p_end_date: endDate.value || undefined,
    p_skip_national_holidays: skipHolidays.value,
    p_note: note.value.trim() || undefined,
  })
  busy.value = false
  if (error) return failed(error)
  done(data, t('weekPlan.saved'))
}

async function remove() {
  if (!props.shift || busy.value) return
  busy.value = true
  const { data, error } = await supabase.rpc('delete_weekly_shift', { p_id: props.shift.id, p_updated_at: props.shift.updated_at })
  busy.value = false
  confirmDelete.value = false
  if (error) return failed(error)
  done(data, t('weekPlan.deleted'))
}
</script>

<template>
  <v-dialog v-model="open" max-width="640" scrollable :persistent="busy">
    <v-card :title="t(shift ? 'weekPlan.edit' : 'weekPlan.new')" data-testid="weekly-shift-dialog">
      <v-card-text>
        <div class="text-body-2 mb-1">{{ t('weekPlan.weekdays') }}</div>
        <v-btn-toggle v-model="weekdays" multiple divided variant="outlined" density="comfortable" class="mb-4" data-testid="week-days">
          <v-btn v-for="i in 7" :key="i" :value="i - 1" min-width="36" class="px-1">{{ t(`weekday.short.${i - 1}`) }}</v-btn>
        </v-btn-toggle>
        <v-autocomplete v-model="userId" :items="personItems" :label="t('dayPlan.person')" data-testid="week-person" />
        <v-autocomplete v-model="vehicleId" :items="vehicleItems" :label="t('dayPlan.vehicle')" data-testid="week-vehicle" />
        <v-autocomplete
          :model-value="tripIds"
          :items="tripItems"
          :label="t('dayPlan.trips')"
          :no-data-text="t('dayPlan.noTripsLeft')"
          :hint="t('dayPlan.tripsHint')"
          :error-messages="tooManyTrips ? [t('limits.perParent.trips_per_weekly_shift', { n: LIST_MAX.tripsPerWeeklyShift })] : []"
          persistent-hint
          multiple
          chips
          closable-chips
          class="mb-4"
          data-testid="week-trips"
          @update:model-value="onTrips"
        />
        <div class="d-flex flex-wrap ga-3">
          <v-text-field v-model="starts" :label="t('dayPlan.start')" placeholder="7:00" :error-messages="startError ? [startError] : []" style="min-width: 130px" data-testid="week-start" />
          <v-text-field v-model="ends" :label="t('dayPlan.end')" placeholder="16:00" :hint="t('dayPlan.endHint')" persistent-hint :error-messages="endError ? [endError] : []" style="min-width: 130px" data-testid="week-end" />
        </div>
        <div class="d-flex flex-wrap ga-3 mt-3">
          <v-text-field v-model="startDate" type="date" clearable :label="t('weekPlan.from')" style="min-width: 160px" data-testid="week-from" />
          <v-text-field v-model="endDate" type="date" clearable :label="t('weekPlan.until')" :error-messages="datesError ? [datesError] : []" style="min-width: 160px" data-testid="week-until" />
        </div>
        <p v-if="tripIds.length > 0" class="text-body-2 text-medium-emphasis" data-testid="week-trips-decide">{{ t('weekPlan.tripsDecide') }}</p>
        <v-switch v-else v-model="skipHolidays" color="primary" :label="t('weekPlan.skipHolidays')" hide-details data-testid="week-holidays" />
        <v-textarea v-model="note" :label="t('dayPlan.note')" :hint="t('dayPlan.noteHint')" persistent-hint :maxlength="TEXT_MAX.note" rows="2" auto-grow class="mt-3" data-testid="week-note" />
      </v-card-text>
      <v-alert v-if="warnings.length > 0" type="warning" variant="tonal" density="compact" class="mx-4 flex-shrink-0" style="max-height: 30vh; overflow-y: auto" data-testid="week-dialog-warnings">
        <div v-for="(w, i) in warnings" :key="i">{{ warningText(w) }}</div>
      </v-alert>
      <v-card-actions>
        <v-btn v-if="shift" color="error" variant="text" :disabled="busy" data-testid="week-delete" @click="confirmDelete = true">{{ t('common.delete') }}</v-btn>
        <v-spacer />
        <v-btn variant="text" :disabled="busy" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" data-testid="week-save" @click="save">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
    <ConfirmDialog v-model="confirmDelete" :title="t('weekPlan.deleteTitle')" :text="t('weekPlan.deleteText')" :confirm-label="t('common.delete')" :busy="busy" @confirm="remove" />
  </v-dialog>
</template>
