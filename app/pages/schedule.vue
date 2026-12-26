<script setup lang="ts">
// Schedule: trips per pattern, calendars with exceptions as date ranges, and
// a preview "which trips run on date X".
import type { Database } from '~/types/database.types'
import type { CalendarRow, PatternRow, TripRow } from '~/composables/useScheduleData'
import type { NationalHoliday } from '~/composables/useNationalHolidays'
import type { TripDays } from '~/utils/patternDates'
import type { PlanUsage } from '~/utils/plan'

definePageMeta({ roles: ['owner', 'editor'] })

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()
const { loadSchedule, calendarsRunningOn } = useScheduleData()
const { holidays, loadHolidays, holidayOn } = useNationalHolidays()

const tab = ref<'trips' | 'calendars' | 'preview'>('trips')
const patterns = shallowRef<PatternRow[]>([])
const { today: todayNow, day, nameWithDays, widenQuestion } = usePatternDays()
// Archived patterns (office#55) have no trips and get none: not offered.
// Those of a timetable that is over (office#234) only by a link to them.
const pickable = computed(() => byUse(patterns.value.filter(p => inUse(p, todayNow()) || (p.id === linkedId && !p.archived_at)), todayNow()))
const trips = shallowRef<TripRow[]>([])
const calendars = shallowRef<CalendarRow[]>([])
// ?pattern= from a link (e.g. "this pattern can't be deleted" on a route page).
const pageRoute = useRoute()
const linkedId = typeof pageRoute.query.pattern === 'string' ? pageRoute.query.pattern : null
const patternId = ref<string | null>(linkedId)

interface ExceptionForm { start: string, end: string, type: 'removed' | 'added', reason: string }
const emptyException = (): ExceptionForm => ({ start: '', end: '', type: 'removed', reason: '' })
const exceptionForm = ref<Record<string, ExceptionForm>>({})

// The plan (office#90), best effort: a notice when it has no timetabled trips.
const planUsage = shallowRef<PlanUsage | null>(null)
const noTimetables = computed(() => !!planUsage.value?.limited && planUsage.value.entitlements.scheduled_routes === false)

const { loading, error, reload } = useOperatorLoader(async (operatorId, isStale) => {
  const [data, , pu] = await Promise.all([
    loadSchedule(operatorId),
    loadHolidays(),
    supabase.rpc('operator_plan_usage', { p_operator_id: operatorId }),
  ])
  if (isStale()) return
  planUsage.value = pu.error ? null : parsePlanUsage(pu.data)
  patterns.value = data.patterns
  trips.value = data.trips
  calendars.value = data.calendars
  for (const c of data.calendars) exceptionForm.value[c.id] ??= emptyException()
  if (!pickable.value.some(p => p.id === patternId.value)) patternId.value = pickable.value[0]?.id ?? null
  await loadPreview()
})

const patternItems = computed(() => pickable.value.map(p => ({
  value: p.id,
  title: `${p.route ? text(p.route.name) : ''} · ${nameWithDays(p)}`,
})))
const picked = computed(() => pickable.value.find(p => p.id === patternId.value) ?? null)
const pickedUse = computed(() => (picked.value ? patternUse(picked.value, todayNow()) : null))
// Times without a live bus (office#219): the route's page says what to do.
const withoutLine = computed(() => (picked.value && !picked.value.shape_id && pickedUse.value !== 'over' ? picked.value : null))
const calendarName = (id: string) => calendars.value.find(c => c.id === id)?.name ?? '—'
const patternTrips = computed(() => trips.value.filter(tr => tr.pattern_id === patternId.value))
// Trips whose calendar is over are folded away; upcoming ones say from when (office#217).
const calendarById = computed(() => new Map(calendars.value.map(c => [c.id, c])))
const tripRows = computed(() => patternTrips.value.map(tr => ({ tr, days: tripDays(calendarById.value.get(tr.service_calendar_id), todayNow()) })))
const endedCount = computed(() => tripRows.value.filter(r => r.days.use === 'over').length)
const showEnded = ref(false)
// All of them ended (a link to an old timetable): then there is nothing to fold.
const allEnded = computed(() => endedCount.value > 0 && endedCount.value === tripRows.value.length)
const shownTrips = computed(() => (showEnded.value || allEnded.value ? tripRows.value : tripRows.value.filter(r => r.days.use !== 'over')))
/** "from 1 Apr", "until 31 Mar"; nothing for a trip that simply runs. */
const tripNote = (d: TripDays) => (d.from ? t('patterns.from', { day: day(d.from) }) : d.until ? t('patterns.until', { day: day(d.until) }) : '')

// Trip dialogs
const tripDialog = ref(false)
const tripMode = ref<'new' | 'edit' | 'copy'>('new')
const tripSelected = ref<TripRow | null>(null)
function openTrip(mode: 'new' | 'edit' | 'copy', trip: TripRow | null = null) {
  tripMode.value = mode
  tripSelected.value = trip
  tripDialog.value = true
}
const deleteTrip = ref<TripRow | null>(null)
const deleteOpen = computed({ get: () => !!deleteTrip.value, set: (v) => { if (!v) deleteTrip.value = null } })
const busy = ref(false)
async function confirmDeleteTrip() {
  if (!deleteTrip.value) return
  busy.value = true
  const { error: err } = await supabase.from('trip').delete().eq('id', deleteTrip.value.id)
  busy.value = false
  if (err) return notify.error(err)
  deleteTrip.value = null
  notify.success(t('common.deleted'))
  await reload()
}

// Calendars
const calendarDialog = ref(false)
const calendarSelected = ref<CalendarRow | null>(null)
function openCalendar(c: CalendarRow | null) {
  calendarSelected.value = c
  calendarDialog.value = true
}
const tripsUsing = (calendarId: string) => trips.value.filter(tr => tr.service_calendar_id === calendarId).length
const patternsOn = (calendarId: string) => {
  const ids = new Set(trips.value.filter(tr => tr.service_calendar_id === calendarId).map(tr => tr.pattern_id))
  return patterns.value.filter(p => ids.has(p.id))
}
async function deleteCalendar(c: CalendarRow) {
  const { error: err } = await supabase.from('service_calendar').delete().eq('id', c.id)
  if (err) return notify.error(err)
  notify.success(t('common.deleted'))
  await reload()
}

function formFor(calendarId: string) {
  return exceptionForm.value[calendarId] ?? emptyException()
}
// An extra day on which an old timetable would run again (office#234): asked first.
const extraDay = shallowRef<{ calendar: CalendarRow, question: string } | null>(null)
const extraDayOpen = computed({ get: () => !!extraDay.value, set: (v) => { if (!v) extraDay.value = null } })
async function addException(c: CalendarRow, sure = false) {
  const f = formFor(c.id)
  const end = f.end || f.start
  if (!f.start || end < f.start || !op.currentId.value || busy.value) return
  const question = f.type === 'added' && !sure
    ? widenQuestion(patternsOn(c.id), { ...c, calendar_exception: [...c.calendar_exception, { type: 'added', start_date: f.start, end_date: end }] })
    : null
  if (question) {
    extraDay.value = { calendar: c, question }
    return
  }
  busy.value = true
  const { error: err } = await supabase.from('calendar_exception').insert({
    operator_id: op.currentId.value,
    calendar_id: c.id,
    start_date: f.start,
    end_date: end,
    type: f.type,
    reason: f.reason.trim() || null,
  })
  busy.value = false
  extraDay.value = null
  if (err) return notify.error(err)
  exceptionForm.value[c.id] = emptyException()
  await reload()
}
async function removeException(id: string) {
  const { error: err } = await supabase.from('calendar_exception').delete().eq('id', id)
  if (err) return notify.error(err)
  await reload()
}

// Preview: the server decides which calendars run (service_days()), so it
// matches what the scheduler creates, national holidays included.
const previewDate = ref(dateInTimeZone(new Date(), op.timezone.value))
const previewCalendars = shallowRef<Set<string>>(new Set())
const previewError = ref<string | null>(null)
let previewSeq = 0
async function loadPreview() {
  const operatorId = op.currentId.value
  const date = previewDate.value
  const seq = ++previewSeq
  if (!operatorId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    previewCalendars.value = new Set()
    return
  }
  try {
    const running = await calendarsRunningOn(operatorId, date)
    if (seq !== previewSeq) return
    previewCalendars.value = running
    previewError.value = null
  }
  catch (err) {
    if (seq !== previewSeq) return
    previewCalendars.value = new Set()
    previewError.value = err instanceof Error ? err.message : String((err as { message?: unknown })?.message ?? err)
  }
}
watch(previewDate, loadPreview)
// The holiday table lists Japanese national holidays.
const previewHoliday = computed(() => (holidays.value && op.timezone.value === 'Asia/Tokyo' ? holidayOn(previewDate.value) : null))
const previewTrips = computed(() => {
  if (!previewDate.value) return []
  const byId = new Map(patterns.value.map(p => [p.id, p]))
  return tripsOnDate(trips.value, previewCalendars.value)
    .map(tr => ({ trip: tr, pattern: byId.get(tr.pattern_id) ?? null }))
    .sort((a, b) => a.trip.start_time - b.trip.start_time)
})

/** National holidays that fall on a calendar's service days (skipped or served). */
const calendarHolidays = (c: CalendarRow) => holidaysInService(c, c.calendar_exception, holidays.value ?? [])
/** "also on national holidays", or "only" for a calendar without weekdays. */
function holidaySummary(c: CalendarRow) {
  const mode = holidayMode(c)
  return t(`schedule.calendars.holidaySummary.${mode === 'always' && c.weekdays === 0 ? 'only' : mode}`)
}
const holidayLabel = (h: NationalHoliday) => `${h.date} ${text(h.name)}`

const weekdayLabels = (mask: number) => weekdaysToIndexes(mask).map(i => t(`weekday.short.${i}`)).join(' ')
const rangeLabel = (start: string, end: string) => (start === end ? start : `${start} – ${end}`)
</script>

<template>
  <div>
    <PageHeader :title="t('schedule.title')">
      <v-btn variant="tonal" prepend-icon="mdi-table-arrow-up" to="/timetable/new" data-testid="make-timetable">{{ t('newTimetable.make') }}</v-btn>
    </PageHeader>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-alert v-if="noTimetables" type="info" variant="tonal" density="compact" class="mb-4" data-testid="schedule-plan-notice">
      {{ t('plan.noTimetables') }}
      <NuxtLink to="/plan" class="ms-1">{{ t('plan.seePlan') }}</NuxtLink>
    </v-alert>

    <NewTimetables />

    <v-tabs v-model="tab" class="mb-4">
      <v-tab value="trips">{{ t('schedule.tabs.trips') }}</v-tab>
      <v-tab value="calendars">{{ t('schedule.tabs.calendars') }}</v-tab>
      <v-tab value="preview">{{ t('schedule.tabs.preview') }}</v-tab>
    </v-tabs>

    <v-window v-model="tab">
      <v-window-item value="trips">
        <EmptyState v-if="!loading && pickable.length === 0" icon="mdi-timetable" :title="t('schedule.noPatterns')" :text="t('schedule.noPatternsText')" />
        <template v-else>
          <div class="d-flex flex-wrap ga-3 align-center mb-2">
            <v-select v-model="patternId" :items="patternItems" :label="t('schedule.pattern')" style="max-width: 480px" hide-details data-testid="pattern-select" />
            <v-btn color="primary" prepend-icon="mdi-plus" :disabled="!patternId || calendars.length === 0" @click="openTrip('new')">{{ t('schedule.trip.new') }}</v-btn>
          </div>
          <v-alert v-if="calendars.length === 0" type="info" variant="tonal" density="compact" class="mb-2">{{ t('schedule.needCalendar') }}</v-alert>
          <v-alert v-if="picked && pickedUse === 'over'" type="info" variant="tonal" density="compact" icon="mdi-calendar-end" class="mb-2" data-testid="schedule-pattern-over">{{ t('patterns.overNote', { day: day(lastDay(picked)!) }) }}</v-alert>
          <v-alert v-if="withoutLine" type="info" variant="tonal" density="compact" icon="mdi-map-marker-path" class="mb-2" data-testid="schedule-line-missing">
            {{ t('routeLine.missing') }}
            <NuxtLink :to="{ path: `/routes/${withoutLine.route_id}`, query: { pattern: withoutLine.id } }" class="ms-1">{{ t('routeLine.openRoute') }}</NuxtLink>
          </v-alert>
          <v-card border flat>
            <v-table density="comfortable" data-testid="trips-table">
              <thead>
                <tr>
                  <th>{{ t('schedule.startTime') }}</th>
                  <th>{{ t('schedule.calendar') }}</th>
                  <th>{{ t('schedule.headsign') }}</th>
                  <th class="text-right">{{ t('common.actions') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="{ tr, days } in shownTrips" :key="tr.id" :class="{ 'text-medium-emphasis': days.use === 'over' }">
                  <td class="tabular">{{ formatTimeOfDay(tr.start_time) }}</td>
                  <td>
                    {{ calendarName(tr.service_calendar_id) }}
                    <div v-if="tripNote(days)" class="text-caption text-medium-emphasis" data-testid="trip-days">{{ tripNote(days) }}</div>
                  </td>
                  <td>{{ text(tr.headsign) || '—' }}</td>
                  <td class="text-right text-no-wrap">
                    <v-btn size="small" variant="text" prepend-icon="mdi-content-copy" @click="openTrip('copy', tr)">{{ t('schedule.trip.copy') }}</v-btn>
                    <v-btn size="small" variant="text" icon="mdi-pencil" :aria-label="t('common.edit')" @click="openTrip('edit', tr)" />
                    <v-btn size="small" variant="text" icon="mdi-delete" :aria-label="t('common.delete')" @click="deleteTrip = tr" />
                  </td>
                </tr>
                <tr v-if="patternTrips.length === 0">
                  <td colspan="4" class="text-medium-emphasis">{{ t('schedule.noTrips') }}</td>
                </tr>
              </tbody>
            </v-table>
          </v-card>
          <v-switch v-if="endedCount > 0 && !allEnded" v-model="showEnded" :label="t('schedule.endedTrips', { n: endedCount })" color="primary" density="compact" hide-details data-testid="show-ended-trips" />
        </template>
      </v-window-item>

      <v-window-item value="calendars">
        <div class="mb-3">
          <v-btn color="primary" prepend-icon="mdi-plus" @click="openCalendar(null)">{{ t('schedule.calendars.new') }}</v-btn>
        </div>
        <EmptyState v-if="!loading && calendars.length === 0" icon="mdi-calendar-blank" :title="t('schedule.calendars.empty')" />
        <v-card v-for="c in calendars" :key="c.id" border flat class="mb-4" data-testid="calendar-card">
          <v-card-item :title="c.name">
            <v-card-subtitle class="text-wrap">
              <template v-if="c.weekdays">{{ weekdayLabels(c.weekdays) }} · </template>
              <template v-else-if="holidayMode(c) !== 'always'">{{ t('schedule.calendars.noWeekdays') }} · </template>
              {{ rangeLabel(c.start_date, c.end_date) }}
              · {{ holidaySummary(c) }}
              · {{ t('schedule.calendars.tripCount', { n: tripsUsing(c.id) }) }}
            </v-card-subtitle>
            <template #append>
              <v-btn size="small" variant="text" icon="mdi-pencil" :aria-label="t('common.edit')" @click="openCalendar(c)" />
              <v-btn
                size="small"
                variant="text"
                icon="mdi-delete"
                :aria-label="t('common.delete')"
                :disabled="tripsUsing(c.id) > 0"
                :title="tripsUsing(c.id) > 0 ? t('schedule.calendars.inUse') : t('common.delete')"
                @click="deleteCalendar(c)"
              />
            </template>
          </v-card-item>
          <v-card-text>
            <div v-if="calendarHolidays(c).length > 0" class="mb-3" data-testid="calendar-holidays">
              <div class="text-subtitle-2 mb-1">
                {{ holidayMode(c) === 'skip' ? t('schedule.calendars.holidaysSkipped', { n: calendarHolidays(c).length }) : t('schedule.calendars.holidaysServed', { n: calendarHolidays(c).length }) }}
              </div>
              <div class="d-flex flex-wrap ga-1">
                <v-chip
                  v-for="h in calendarHolidays(c)"
                  :key="h.date"
                  size="small"
                  variant="tonal"
                  :color="holidayMode(c) === 'skip' ? 'error' : 'success'"
                  class="tabular"
                >
                  {{ holidayLabel(h) }}
                </v-chip>
              </div>
              <div class="text-caption text-medium-emphasis mt-1">{{ holidayMode(c) === 'skip' ? t('schedule.calendars.holidayExceptionHint') : t('schedule.calendars.holidayRemovedHint') }}</div>
            </div>
            <div class="text-subtitle-2 mb-1">{{ t('schedule.exceptions.title') }}</div>
            <v-table density="compact">
              <tbody>
                <tr v-for="e in c.calendar_exception" :key="e.id">
                  <td class="tabular">{{ rangeLabel(e.start_date, e.end_date) }}</td>
                  <td>
                    <v-chip size="small" :color="e.type === 'removed' ? 'error' : 'success'" variant="tonal">{{ t(`schedule.exceptions.${e.type}`) }}</v-chip>
                    <span class="text-caption ml-1">{{ t('schedule.exceptions.days', { n: daysInRange(e.start_date, e.end_date) }) }}</span>
                  </td>
                  <td>{{ e.reason }}</td>
                  <td class="text-right"><v-btn size="small" variant="text" icon="mdi-close" :aria-label="t('common.delete')" @click="removeException(e.id)" /></td>
                </tr>
                <tr v-if="c.calendar_exception.length === 0">
                  <td colspan="4" class="text-medium-emphasis">{{ t('schedule.exceptions.none') }}</td>
                </tr>
              </tbody>
            </v-table>
            <v-form class="d-flex flex-wrap ga-2 mt-3 align-start" @submit.prevent="addException(c)">
              <v-text-field v-model="formFor(c.id).start" type="date" :label="t('schedule.exceptions.from')" style="max-width: 180px" hide-details />
              <v-text-field v-model="formFor(c.id).end" type="date" :label="t('schedule.exceptions.to')" style="max-width: 180px" hide-details />
              <v-select
                v-model="formFor(c.id).type"
                :items="[{ value: 'removed', title: t('schedule.exceptions.removed') }, { value: 'added', title: t('schedule.exceptions.added') }]"
                :label="t('schedule.exceptions.type')"
                style="max-width: 200px"
                hide-details
              />
              <v-text-field v-model="formFor(c.id).reason" :label="t('schedule.exceptions.reason')" :maxlength="TEXT_MAX.name" style="min-width: 200px" hide-details />
              <v-btn type="submit" variant="tonal" :disabled="!formFor(c.id).start">{{ t('common.add') }}</v-btn>
            </v-form>
          </v-card-text>
        </v-card>
      </v-window-item>

      <v-window-item value="preview">
        <v-text-field v-model="previewDate" type="date" :label="t('schedule.preview.date')" style="max-width: 220px" />
        <v-alert v-if="previewHoliday" type="info" variant="tonal" density="compact" class="mb-3" icon="mdi-flag-variant" data-testid="preview-holiday">
          {{ t('schedule.preview.holiday', { name: text(previewHoliday.name) }) }}
        </v-alert>
        <v-alert v-if="previewError" type="error" variant="tonal" density="compact" class="mb-3">{{ t('common.loadFailed', { message: previewError }) }}</v-alert>
        <v-card border flat>
          <v-table density="compact" data-testid="preview-table">
            <tbody>
              <tr v-for="row in previewTrips" :key="row.trip.id">
                <td class="tabular" style="width: 6rem">{{ formatTimeOfDay(row.trip.start_time) }}</td>
                <td>
                  <span v-if="row.pattern?.route" class="color-swatch mr-1" :style="{ background: `#${routeColor(row.pattern.route.color)}` }" />
                  {{ row.pattern?.route ? text(row.pattern.route.name) : '' }} · {{ row.pattern?.name }}
                </td>
                <td>{{ calendarName(row.trip.service_calendar_id) }}</td>
              </tr>
              <tr v-if="previewTrips.length === 0">
                <td class="text-medium-emphasis">{{ t('schedule.preview.none', { date: previewDate }) }}</td>
              </tr>
            </tbody>
          </v-table>
        </v-card>
      </v-window-item>
    </v-window>

    <TripDialog v-model="tripDialog" :mode="tripMode" :pattern-id="patternId" :pattern="picked" :trip="tripSelected" :calendars="calendars" @saved="reload" />
    <CalendarDialog v-model="calendarDialog" :calendar="calendarSelected" :patterns="calendarSelected ? patternsOn(calendarSelected.id) : []" :holidays="holidays ?? []" @saved="reload" />
    <ConfirmDialog
      v-model="extraDayOpen"
      :title="t('schedule.trip.widenTitle')"
      :text="extraDay?.question"
      :confirm-label="t('schedule.calendars.widenConfirmDay')"
      confirm-color="primary"
      :busy="busy"
      @confirm="extraDay && addException(extraDay.calendar, true)"
    />
    <ConfirmDialog
      v-model="deleteOpen"
      :title="t('schedule.trip.deleteTitle')"
      :text="deleteTrip ? t('schedule.trip.deleteText', { time: formatTimeOfDay(deleteTrip.start_time) }) : ''"
      :confirm-label="t('common.delete')"
      :busy="busy"
      @confirm="confirmDeleteTrip"
    />
  </div>
</template>
