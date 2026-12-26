<script setup lang="ts">
// On Today, for owners and editors (office#217): a timetable that runs out
// within 30 days, with one button to extend it. After its last day no bus
// runs any more, also for timetables entered by hand.
import type { Database } from '~/types/database.types'
import type { TimetableEnd } from '~/utils/timetableEnds'

/** How many are listed: the page then does not say that nothing needs attention. */
const count = defineModel<number>('count', { default: 0 })
const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()
const { loadSchedule } = useScheduleData()
const { holidays, loadHolidays } = useNationalHolidays()
const { routes: loadRoutes } = useReferenceData()
const { today, day } = usePatternDays()

const ends = shallowRef<(TimetableEnd & { names: string })[]>([])
let shownFor: string | null = null
const { error, refresh, reloadKinds } = useOperatorLoader(async (operatorId, isStale) => {
  if (shownFor !== operatorId) {
    ends.value = []
    shownFor = operatorId
  }
  const now = today()
  // Most days nothing ends soon: the timetable is only read when something does.
  const { data, error: err } = await supabase.from('service_calendar').select('id').eq('operator_id', operatorId)
    .gte('end_date', now).lte('end_date', addDays(now, ENDS_SOON_DAYS)).limit(1)
  if (isStale()) return
  if (err) throw err
  if (data.length === 0) {
    ends.value = []
    return
  }
  const [schedule, routes] = await Promise.all([loadSchedule(operatorId), loadRoutes(operatorId), loadHolidays()])
  if (isStale()) return
  const names = new Map(routes.map(r => [r.id, text(r.name)]))
  ends.value = timetableEnds(schedule.trips, schedule.patterns, schedule.calendars, new Set(routes.filter(r => r.active).map(r => r.id)), now)
    .map(e => ({ ...e, names: e.routeIds.map(id => names.get(id)).filter(Boolean).join(locale.value === 'ja' ? '、' : ', ') }))
})
watch([ends, error], () => {
  count.value = ends.value.length + (error.value ? 1 : 0)
}, { immediate: true })
defineExpose({ refresh })

// Extend
const knownUntil = computed(() => holidaysKnownUntil(holidays.value ?? []))
const suggestion = (e: TimetableEnd) => (e.canExtend ? longerUntil(e, knownUntil.value) : null)
const extending = shallowRef<(TimetableEnd & { names: string }) | null>(null)
const open = computed({ get: () => !!extending.value, set: (v) => { if (!v) extending.value = null } })
const until = ref('')
const busy = ref(false)
function start(e: TimetableEnd & { names: string }) {
  extending.value = e
  until.value = suggestion(e) ?? ''
}
const max = computed(() => (extending.value?.needsHolidays ? knownUntil.value ?? undefined : undefined))
const valid = computed(() => !!extending.value && until.value > extending.value.lastDay && (!max.value || until.value <= max.value))
async function extend() {
  const e = extending.value
  if (!e || !valid.value || busy.value) return
  busy.value = true
  // Never shorter than somebody else has made it since.
  const { error: err } = await supabase.from('service_calendar').update({ end_date: until.value })
    .eq('operator_id', op.currentId.value!).in('id', e.calendarIds).lt('end_date', until.value)
  if (err) {
    busy.value = false
    return notify.error(err)
  }
  await reloadKinds(['schedule'])
  busy.value = false
  extending.value = null
  notify.success(t('timetableEnds.extended', { day: day(until.value) }))
}
</script>

<template>
  <div>
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-2">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-alert v-for="e in ends" :key="e.calendarIds.join()" type="warning" variant="tonal" density="compact" icon="mdi-calendar-end" class="mb-2" data-testid="timetable-ends">
      {{ t('timetableEnds.text', { names: e.names, day: day(e.lastDay) }) }}
      <template #append>
        <v-btn v-if="suggestion(e)" size="small" variant="tonal" data-testid="extend-timetable" @click="start(e)">{{ t('timetableEnds.extend') }}</v-btn>
        <NuxtLink v-else to="/schedule">{{ t('timetableEnds.see') }}</NuxtLink>
      </template>
    </v-alert>
    <ConfirmDialog v-model="open" :title="t('timetableEnds.title')" :text="t('timetableEnds.ask', { names: extending?.names ?? '' })" :confirm-label="t('timetableEnds.extend')" confirm-color="primary" :busy="busy" @confirm="extend">
      <v-card-text class="pt-0">
        <v-text-field v-model="until" type="date" :max="max" :label="t('newTimetable.lastDay')" :error-messages="valid ? [] : [max ? t('timetableEnds.between', { from: day(extending?.lastDay ?? today()), until: day(max) }) : t('timetableEnds.after', { from: day(extending?.lastDay ?? today()) })]" data-testid="extend-until" />
        <p class="text-body-2">{{ t('timetableEnds.closedDays') }}</p>
      </v-card-text>
    </ConfirmDialog>
  </div>
</template>
