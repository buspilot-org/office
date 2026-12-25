<script setup lang="ts">
// Asks before a timetable trip of today or tomorrow is cancelled (office#225):
// which bus it is, what riders hear and when, who of the crew is told
// (server#513), and that it can't be taken back. `trip` null: closed.
import type { Database } from '~/types/database.types'
import type { TomorrowTripRow } from '~/composables/useTodayData'

const trip = defineModel<TomorrowTripRow | null>({ required: true })
const props = defineProps<{ today: string, vehicleName: string }>()
/** Cancelled, or found changed by somebody else: read the trips again. */
const emit = defineEmits<{ changed: [] }>()

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()

const open = computed({ get: () => !!trip.value, set: (v) => { if (!v) trip.value = null } })
const busy = ref(false)
const day = (date: string) => formatServiceDay(date, locale.value)

// The last trip asked about: its text stays while the dialog closes.
const shown = ref<{ route: string, day: string, time: string, vehicle: string, riders: string } | null>(null)
watch(trip, (i) => {
  if (!i) return
  const seconds = i.trip?.start_time ?? 0
  const start = zonedInstant(i.service_date, seconds, op.timezone.value)
  const date = day(i.service_date)
  // 24:30 is after midnight: also say it as a clock shows it.
  const after = seconds >= 86_400
    ? ` (${t('today.nextDay', { date: day(dateInTimeZone(start, op.timezone.value)), time: formatClock(start, op.timezone.value) })})`
    : ''
  shown.value = {
    route: i.route ? text(i.route.name) : '—',
    day: i.service_date === props.today
      ? t('today.dayToday', { date })
      : i.service_date === addDays(props.today, 1) ? t('today.dayTomorrow', { date }) : date,
    time: `${formatTimeOfDay(seconds)}${after}`,
    vehicle: props.vehicleName,
    riders: t(({ soon: 'today.ridersSoon', later: 'today.ridersLater', past: 'today.ridersPast' } as const)[cancelNotice(start, new Date())]),
  }
}, { immediate: true })

const crew = useCancelCrew(trip, () => props.today)
const crewText = computed(() => {
  const c = crew.value
  if (!c) return t('today.crewChecking')
  if (c.kind === 'told') {
    if (!c.names) return t('today.crewToldUnnamed')
    const names = new Intl.ListFormat(locale.value).format(c.names.map(name => t('today.crewName', { name })))
    return t('today.crewTold', { names }, c.names.length)
  }
  return t(({ nobody: 'today.crewNobody', you: 'today.crewYou', over: 'today.crewOver', failed: 'today.crewUnknown' } as const)[c.kind])
})

async function confirm() {
  const id = trip.value?.id
  const time = formatTimeOfDay(trip.value?.trip?.start_time ?? 0)
  if (!id || busy.value) return
  busy.value = true
  try {
    // Only while it has not started: the bus may have left while this was
    // open. The server decides in one step and records who cancelled
    // (server#512).
    const { data, error } = await supabase.rpc('end_trip_early', { p_trip_instance_id: id, p_only_planned: true })
    // Gone meanwhile, or no longer theirs to cancel: nothing was changed.
    const refused = error?.code === '42501' && error.message.includes('not allowed to end this trip')
    if (error && !refused) return notify.error(error)
    const answer = data as { status?: string, trip_status?: string } | null
    if (answer?.status === 'cancelled') notify.success(t('today.cancelDone', { time }))
    else if (answer?.status === 'already_ended' && answer.trip_status === 'cancelled') notify.info(t('today.cancelAlready'))
    // Started or finished.
    else notify.info(t('today.cancelChanged'))
    if (trip.value?.id === id) trip.value = null
    emit('changed')
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <ConfirmDialog
    v-model="open"
    :title="t('today.cancelTitle')"
    :confirm-label="t('today.cancelTrip')"
    :cancel-label="t('today.goBack')"
    :busy="busy"
    @confirm="confirm"
  >
    <v-card-text v-if="shown" data-testid="cancel-trip-dialog">
      <dl class="facts mb-4">
        <dt>{{ t('today.cancelRoute') }}</dt><dd>{{ shown.route }}</dd>
        <dt>{{ t('today.cancelDay') }}</dt><dd>{{ shown.day }}</dd>
        <dt>{{ t('today.cancelTime') }}</dt><dd class="tabular">{{ shown.time }}</dd>
        <dt>{{ t('today.cancelVehicle') }}</dt><dd>{{ shown.vehicle }}</dd>
      </dl>
      <p class="mb-2">{{ shown.riders }}</p>
      <p class="mb-2" aria-live="polite" data-testid="cancel-crew">{{ crewText }}</p>
      <p>{{ t('today.cancelFinal') }}</p>
    </v-card-text>
  </ConfirmDialog>
</template>

<style scoped>
.facts {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 4px 16px;
}
.facts dt {
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.facts dd {
  margin: 0;
  font-weight: 600;
}
</style>
