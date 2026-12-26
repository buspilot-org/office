<script setup lang="ts">
// A new timetable from an Excel or CSV file (office#216): download the
// template (with the current timetable in it), fill it in, choose it here.
// The file is read in the browser and stays there; what is saved is the
// timetable in it, to look at and complete on its own page.
import type { Database, Json } from '~/types/database.types'
import type { CalendarRow, PatternRow, TripRow } from '~/composables/useScheduleData'
import type { StopItem } from '~/utils/stopList'
import type { FileProblem, FileSheet, TimetableFile } from '~/utils/timetableFile'
import type { OwnRoute, OwnSign } from '~/utils/timetableOwn'
import type { TemplatePattern } from '~/utils/timetableTemplate'

definePageMeta({ roles: ['owner', 'editor'] })

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()
const { loadSchedule } = useScheduleData()
const { routes: loadRoutes } = useReferenceData()
const { holidays, loadHolidays } = useNationalHolidays()
const { today, day } = usePatternDays()

const routes = shallowRef<OwnRoute[]>([])
const stops = shallowRef<StopItem[]>([])
const patterns = shallowRef<PatternRow[]>([])
const trips = shallowRef<TripRow[]>([])
const calendars = shallowRef<CalendarRow[]>([])
const noTimetables = ref(false)
const loadedFor = ref<string | null>(null)
// What is chosen on the page. Declared first: loading starts at once and clears it.
const picked = ref<File[]>([])
const file = shallowRef<TimetableFile | null>(null)
const trouble = ref('')
const reading = ref(false)
/** null: a new route; undefined: somebody has to choose. */
const chosen = ref<Record<string, string | null | undefined>>({})
let read = 0
const from = ref('')
const until = ref('')
function forget() {
  read++
  picked.value = []
  file.value = null
  trouble.value = ''
  reading.value = false
  from.value = until.value = ''
}
const { loading, error } = useOperatorLoader(async (operatorId, isStale) => {
  if (loadedFor.value !== operatorId) {
    loadedFor.value = null
    forget()
  }
  const [schedule, r, s, usage] = await Promise.all([
    loadSchedule(operatorId),
    loadRoutes(operatorId),
    cachedStops(supabase, operatorId, { today: today() }),
    supabase.rpc('operator_plan_usage', { p_operator_id: operatorId }),
    loadHolidays(),
  ])
  if (isStale()) return
  patterns.value = schedule.patterns
  trips.value = schedule.trips
  calendars.value = schedule.calendars
  routes.value = r.map(x => ({ id: x.id, name: x.name, short_name: x.short_name }))
  stops.value = s.stops
  // Best effort, as on the schedule page.
  const plan = usage.error ? null : parsePlanUsage(usage.data)
  noTimetables.value = !!plan?.limited && !plan.entitlements.scheduled_routes
  loadedFor.value = operatorId
})
const ready = computed(() => !!loadedFor.value && loadedFor.value === op.currentId.value)
const labels = computed(() => routeLabels(routes.value, locale.value))

// ---- Routes with a timetable today or later
const running = computed(() => {
  const inUseCalendars = new Map(calendars.value.map(c => [c.id, tripDays(c, today()).use !== 'over']))
  const routeOf = new Map(patterns.value.filter(p => !p.archived_at).map(p => [p.id, p.route_id]))
  return new Set(trips.value.flatMap(x => (inUseCalendars.get(x.service_calendar_id) ? routeOf.get(x.pattern_id) ?? [] : [])))
})

// ---- The template
const lang = computed(() => (locale.value === 'ja' ? 'ja' : 'en'))
const withTimetable = computed(() => routes.value.filter(r => running.value.has(r.id)).map(r => ({ value: r.id, title: labels.value.get(r.id)! })))
const wanted = ref<string[]>([])
watch(withTimetable, (list) => {
  wanted.value = list.map(r => r.value)
})
// Where a next timetable is already set, one of them is chosen.
const days = computed(() => timetableDays({ routes: wanted.value.map(id => ({ id })), patterns: patterns.value.filter(p => !p.archived_at), trips: trips.value, calendars: calendars.value }, today()))
const dayItems = computed(() => days.value.map(d => ({ value: d, title: d === today() ? t('newTimetable.file.usedNow') : t('newTimetable.file.usedFrom', { day: day(d) }) })))
const usedOn = ref<string | null>(null)
watch(days, (list) => {
  if (!usedOn.value || !list.includes(usedOn.value)) usedOn.value = list[0] ?? null
}, { immediate: true })
const making = ref(false)
async function download(empty: boolean) {
  if (making.value) return
  making.value = true
  try {
    const sheets = empty ? emptyTemplate(lang.value) : await currentSheets()
    const name = [t('newTimetable.file.name'), empty ? null : fileNamePart(text(op.operator.value?.name)), today()].filter(Boolean).join('-')
    downloadBlob(`${name}.xlsx`, await writeSpreadsheet(sheets))
  }
  catch (err) {
    notify.error(err)
  }
  finally {
    making.value = false
  }
}
async function currentSheets() {
  const chosen = new Set(wanted.value)
  const mine = patterns.value.filter(p => chosen.has(p.route_id) && !p.archived_at)
  type Row = { pattern_id: string, stop_id: string, stop_sequence: number, arrival_offset: number, departure_offset: number }
  const rows = await inChunks(mine.map(p => p.id), ids => fetchAllPages<Row>((a, b) => supabase
    .from('pattern_stop').select('pattern_id, stop_id, stop_sequence, arrival_offset, departure_offset').in('pattern_id', ids).order('pattern_id').order('stop_sequence').range(a, b)))
  const at = new Map<string, TemplatePattern['stops']>()
  for (const x of rows) {
    const list = at.get(x.pattern_id) ?? []
    at.set(x.pattern_id, [...list, { stop_id: x.stop_id, arrival: x.arrival_offset, departure: x.departure_offset }])
  }
  return currentTemplate({
    routes: routes.value.filter(r => chosen.has(r.id)),
    patterns: mine.map(p => ({ id: p.id, route_id: p.route_id, direction: p.direction, stops: at.get(p.id) ?? [] })),
    trips: trips.value,
    calendars: calendars.value,
    stops: stops.value,
    holidays: holidays.value ?? [],
  }, labels.value, text, lang.value, today(), usedOn.value ?? today())
}

// ---- The file
async function choose(value: File | File[] | null | undefined) {
  const files = Array.isArray(value) ? value : value ? [value] : []
  const mine = ++read
  picked.value = files
  file.value = null
  trouble.value = ''
  if (files.length === 0) {
    reading.value = false
    return
  }
  reading.value = true
  try {
    const sheets: FileSheet[] = (await Promise.all(files.map(readSpreadsheet))).flat()
    if (mine !== read) return
    const result = readTimetable(sheets, op.languages.value)
    chosen.value = matchRoutes(result.doc, routes.value)
    file.value = { ...result, problems: [...result.problems, ...renamedStops(result, stops.value)] }
  }
  catch (err) {
    if (mine !== read) return
    trouble.value = err instanceof FileError ? t(`newTimetable.file.trouble.${err.trouble}`, { name: err.file, sheet: err.sheet }) : t('newTimetable.file.trouble.not_readable', { name: files[0]!.name })
  }
  finally {
    if (mine === read) reading.value = false
  }
}
const column = (n: number): string => (n > 0 ? column(Math.floor((n - 1) / 26)) + String.fromCharCode(65 + (n - 1) % 26) : '')
function problemText(p: FileProblem): string {
  const where = [p.sheet && t('newTimetable.file.sheet', { name: p.sheet }), p.row && t('newTimetable.file.cell', { cell: `${p.column ? column(p.column) : ''}${p.row}` })].filter(Boolean).join(' ')
  const what = t(`newTimetable.file.problem.${p.code}`, { value: p.value ?? '', other: p.other ?? '' })
  return where ? t('newTimetable.file.at', { where, what }) : what
}
const SHOWN = 10
const problems = computed(() => file.value?.problems ?? [])
const fine = computed(() => !!file.value && problems.value.length === 0)

// ---- Routes and days
const routeItems = computed(() => [
  { value: null, title: t('newTimetable.file.newRoute') },
  ...routes.value.map(r => ({ value: r.id, title: labels.value.get(r.id)! })),
])
const tripCount = (key: string) => file.value!.doc.trips.filter(x => x.route === key).length
const twice = computed(() => {
  const ids = Object.values(chosen.value).filter(x => !!x)
  return new Set(ids).size !== ids.length
})
const allChosen = computed(() => !!file.value?.doc.routes.every(r => chosen.value[r.key] !== undefined))
const replacing = computed(() => Object.values(chosen.value).some(id => id && running.value.has(id)))
/** Runs are made for today and tomorrow already. */
const earliest = computed(() => addDays(today(), replacing.value ? 2 : 0))
const needsHolidays = computed(() => !!file.value?.doc.days.some(d => d.holidays !== 'weekday'))
const known = computed(() => holidaysKnownUntil(holidays.value ?? []))
const suggested = (first: string) => (first ? longerUntil({ lastDay: addDays(first, -1), needsHolidays: needsHolidays.value }, known.value) ?? '' : '')
watch(from, (now, before) => {
  // A last day somebody has set stays.
  if (!until.value || until.value === suggested(before)) until.value = suggested(now)
})
const datesValid = computed(() => !!from.value && from.value >= earliest.value && !!until.value && until.value >= from.value && until.value <= addDays(from.value, 731))

const saving = ref(false)
function signs(): OwnSign[] {
  const patternOf = new Map(patterns.value.map(p => [p.id, p]))
  return trips.value.flatMap((x) => {
    const p = patternOf.get(x.pattern_id)
    return p && x.headsign ? [{ route_id: p.route_id, direction: p.direction, start: x.start_time, headsign: x.headsign }] : []
  })
}
const canSave = computed(() => fine.value && ready.value && allChosen.value && !twice.value && datesValid.value && !saving.value)
async function save() {
  const operatorId = op.currentId.value
  if (!canSave.value || !operatorId) return
  saving.value = true
  try {
    const { content, answers } = withOwn(file.value!, chosen.value, { routes: routes.value, stops: stops.value, signs: signs() })
    const { data, error: err } = await supabase.from('timetable_draft').insert({
      operator_id: operatorId,
      source: 'template',
      valid_from: from.value,
      valid_until: until.value,
      content: content as unknown as NonNullable<Json>,
      answers,
    }).select('id').single()
    if (err) {
      const said = `${err.message} ${err.hint}`
      if (said.includes('timetable_draft_content_size')) return notify.problem(t('newTimetable.file.problem.too_many'))
      if (said.includes('open_timetable_drafts')) return notify.problem(t('newTimetable.file.tooManyOpen'))
      return notify.error(err)
    }
    if (op.currentId.value === operatorId) await navigateTo(`/timetable/${data.id}`)
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <NuxtLink to="/schedule" class="text-body-2">{{ t('newTimetable.back') }}</NuxtLink>
    <PageHeader :title="t('newTimetable.file.title')" :subtitle="t('newTimetable.file.subtitle')" class="mt-1" />
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-progress-linear v-if="loading" indeterminate class="mb-2" />
    <v-alert v-if="noTimetables" type="info" variant="tonal" density="compact" class="mb-4" data-testid="plan-notice">
      {{ t('newTimetable.file.plan') }}
      <NuxtLink to="/plan" class="ms-1">{{ t('plan.seePlan') }}</NuxtLink>
    </v-alert>

    <template v-if="ready">
      <v-card border flat class="mb-4">
        <v-card-item>
          <v-card-title class="text-wrap">{{ t('newTimetable.file.step1') }}</v-card-title>
        </v-card-item>
        <v-card-text>
          <template v-if="withTimetable.length > 0">
            <p class="mb-3">{{ t('newTimetable.file.step1Current') }}</p>
            <v-select v-model="wanted" :items="withTimetable" multiple chips closable-chips :label="t('newTimetable.file.routes')" hide-details class="mb-3" data-testid="template-routes" />
            <v-select v-if="dayItems.length > 1" v-model="usedOn" :items="dayItems" :label="t('newTimetable.file.which')" hide-details class="mb-3" data-testid="template-day" />
            <div class="d-flex flex-wrap ga-2">
              <v-btn color="primary" variant="tonal" prepend-icon="mdi-download" :loading="making" :disabled="wanted.length === 0" data-testid="download-current" @click="download(false)">{{ usedOn && usedOn > today() ? t('newTimetable.file.downloadNext') : t('newTimetable.file.downloadCurrent') }}</v-btn>
              <v-btn variant="text" :disabled="making" data-testid="download-empty" @click="download(true)">{{ t('newTimetable.file.downloadEmpty') }}</v-btn>
            </div>
          </template>
          <template v-else>
            <p class="mb-3">{{ t('newTimetable.file.step1Empty') }}</p>
            <v-btn color="primary" variant="tonal" prepend-icon="mdi-download" :loading="making" data-testid="download-empty" @click="download(true)">{{ t('newTimetable.file.downloadEmpty') }}</v-btn>
          </template>
        </v-card-text>
      </v-card>

      <v-card border flat class="mb-4">
        <v-card-item>
          <v-card-title class="text-wrap">{{ t('newTimetable.file.step2') }}</v-card-title>
        </v-card-item>
        <v-card-text>
          <p class="mb-3">{{ t('newTimetable.file.step2Text') }}</p>
          <v-file-input
            :model-value="picked"
            multiple
            accept=".xlsx,.csv,.xls"
            :label="t('newTimetable.file.pick')"
            :loading="reading"
            :disabled="saving"
            hide-details
            data-testid="timetable-file"
            @update:model-value="choose"
          />
          <v-alert v-if="trouble" type="error" variant="tonal" density="compact" class="mt-3" data-testid="file-trouble">{{ trouble }}</v-alert>
          <v-alert v-if="problems.length > 0" type="warning" variant="tonal" density="compact" class="mt-3" data-testid="file-problems">
            {{ t('newTimetable.file.problems') }}
            <ul class="ps-5 mt-1">
              <li v-for="(p, i) in problems.slice(0, SHOWN)" :key="i">{{ problemText(p) }}</li>
              <li v-if="problems.length > SHOWN">{{ t('newTimetable.file.moreProblems', { n: problems.length - SHOWN }) }}</li>
            </ul>
          </v-alert>
          <v-alert v-if="file && file.unread.length > 0" type="info" variant="tonal" density="compact" class="mt-3" data-testid="file-unread">{{ t('newTimetable.file.unread', { names: file.unread.join(locale === 'ja' ? '、' : ', ') }) }}</v-alert>
        </v-card-text>
      </v-card>

      <v-card v-if="fine && file" border flat class="mb-4" data-testid="file-read">
        <v-card-item>
          <v-card-title class="text-wrap">{{ t('newTimetable.file.step3') }}</v-card-title>
        </v-card-item>
        <v-card-text>
          <p class="mb-3">{{ t('newTimetable.file.step3Text') }}</p>
          <div v-for="r in file.doc.routes" :key="r.key" class="d-flex flex-wrap align-center ga-3 mb-3" data-testid="file-route">
            <span style="flex: 1 1 200px">{{ text(r.name) }} <span class="text-medium-emphasis">{{ t('newTimetable.file.trips', { n: tripCount(r.key) }, tripCount(r.key)) }}</span></span>
            <v-select v-model="chosen[r.key]" :items="routeItems" :label="t('newTimetable.file.replaces', { name: text(r.name) })" :hide-details="chosen[r.key] !== undefined" :error-messages="chosen[r.key] === undefined ? [t('newTimetable.file.chooseRoute')] : []" style="flex: 1 1 260px" :disabled="saving" />
          </div>
          <v-alert v-if="twice" type="warning" variant="tonal" density="compact" class="mb-3" data-testid="route-twice">{{ t('newTimetable.file.twice') }}</v-alert>
          <div class="d-flex flex-wrap ga-3 mt-5">
            <v-text-field v-model="from" type="date" :min="earliest" :label="t('newTimetable.firstDay')" style="max-width: 220px" :error-messages="from && from < earliest ? [t('newTimetable.point.date_too_early', { day: day(earliest) })] : []" :disabled="saving" data-testid="file-from" />
            <v-text-field v-model="until" type="date" :min="from" :label="t('newTimetable.lastDay')" style="max-width: 220px" :error-messages="from && until && !datesValid && from >= earliest ? [t('newTimetable.file.badUntil')] : []" :disabled="saving" data-testid="file-until" />
          </div>
          <v-alert v-if="file.noClosedDays" type="info" variant="tonal" density="compact" class="mb-3" data-testid="no-closed-days">{{ t('newTimetable.file.noClosedDays') }}</v-alert>
          <v-btn color="primary" size="large" :disabled="!canSave" :loading="saving" data-testid="file-next" @click="save">{{ t('newTimetable.file.next') }}</v-btn>
          <p class="text-body-2 text-medium-emphasis mt-2">{{ t('newTimetable.file.nextText') }}</p>
        </v-card-text>
      </v-card>
    </template>
  </div>
</template>
