<script setup lang="ts">
// Vehicle bookings (office#86, server#156): who uses which of the operator's
// own vehicles when, and when a vehicle is away for inspection or repairs.
// Every staff member sees the calendar; owners, editors and staff with the
// booking role (staff_role.can_book) book, edit and cancel. Week view: one
// row per vehicle; month view: a calendar with one colour per vehicle; list
// view: the month day by day (the default on phones). Times are in the
// operator's time zone.
import { useDisplay } from 'vuetify'
import type { Database } from '~/types/database.types'
import type { Booking, BookingKind, CalendarView } from '~/utils/booking'

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const staffNames = useStaffNames()
const { xs } = useDisplay()

const tz = computed(() => op.timezone.value)
const today = ref(dateInTimeZone(new Date(), tz.value))
const view = ref<CalendarView>(xs.value ? 'list' : 'week')
const anchor = ref(today.value)
const vehicleFilter = ref<string | null>(null)
const showCancelled = ref(false)

const vehicles = shallowRef<{ id: string, name: string, active: boolean }[]>([])
const bookings = shallowRef<Booking[]>([])

const days = computed(() => viewDays(view.value, anchor.value))
const range = computed(() => daysRange(days.value, tz.value))

const reference = useReferenceData()
const { loading, error, reload, refresh } = useOperatorLoader(async (operatorId, isStale) => {
  today.value = dateInTimeZone(new Date(), tz.value)
  const { from, to } = range.value
  const [v, b] = await Promise.all([
    reference.vehicles(operatorId),
    supabase
      .from('vehicle_booking')
      .select(BOOKING_COLUMNS)
      .eq('operator_id', operatorId)
      .lt('starts_at', to.toISOString())
      .gt('ends_at', from.toISOString())
      .order('starts_at')
      .limit(2000),
    staffNames.load(operatorId, isStale),
  ])
  if (isStale()) return
  if (b.error) throw b.error
  vehicles.value = [...v]
  bookings.value = (b.data ?? []) as Booking[]
})
// Another period changes no reference data.
watch(range, () => void refresh())

// Vehicles: active ones, and inactive ones with something in this period.
const shownVehicles = computed(() => vehicles.value.filter(v => v.active || bookings.value.some(b => b.vehicle_id === v.id)))
const colorOf = (vehicleId: string) => vehicleColor(vehicles.value.findIndex(v => v.id === vehicleId))
const vehicleName = (id: string) => vehicles.value.find(v => v.id === id)?.name ?? '—'
// The vehicle filter is for the month and list views; the week shows every
// vehicle in its own row.
const filter = computed(() => (view.value === 'week' ? null : vehicleFilter.value))
const visible = computed(() => bookings.value.filter(b =>
  (showCancelled.value || !b.cancelled_at) && (!filter.value || b.vehicle_id === filter.value)))
const onDay = (day: string, vehicleId?: string) =>
  bookingsOnDay(visible.value.filter(b => !vehicleId || b.vehicle_id === vehicleId), day, tz.value)

// Navigation
function move(step: number) {
  anchor.value = view.value === 'week' ? addDays(anchor.value, 7 * step) : addMonths(anchor.value, step)
}
function goToday() {
  today.value = dateInTimeZone(new Date(), tz.value)
  anchor.value = today.value
}
const weekdayOf = (day: string) => t(`weekday.short.${weekdayIndex(day)}`)
const dayLabel = (day: string) => t('bookings.dayLabel', { date: shortDate(day), weekday: weekdayOf(day) })
const periodLabel = computed(() => {
  if (view.value === 'week') {
    const first = days.value[0]!
    const last = days.value[6]!
    return `${first.slice(0, 4)}/${shortDate(first)} – ${shortDate(last)}`
  }
  const [y, m] = anchor.value.split('-').map(Number) as [number, number]
  return new Intl.DateTimeFormat(locale.value, { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)))
})
const inMonth = (day: string) => day.slice(0, 7) === anchor.value.slice(0, 7)

const viewItems = computed(() => [
  { value: 'week', title: t('bookings.views.week'), icon: 'mdi-calendar-week' },
  { value: 'month', title: t('bookings.views.month'), icon: 'mdi-calendar-month' },
  { value: 'list', title: t('bookings.views.list'), icon: 'mdi-format-list-bulleted' },
])
const vehicleItems = computed(() => [{ value: null as string | null, title: t('bookings.allVehicles') }, ...shownVehicles.value.map(v => ({ value: v.id as string | null, title: v.name }))])

// Names of the people in the calendar; drivers to choose from.
const people = computed(() => [...staffNames.staff.value]
  .sort((a, b) => Number(a.role !== 'driver') - Number(b.role !== 'driver'))
  .map(s => ({ id: s.user_id, label: staffNames.label(s.user_id) })))

// Dialog
const dialog = ref(false)
const selected = ref<Booking | null>(null)
const preset = ref<{ kind: BookingKind, vehicleId: string | null, day: string } | null>(null)
function openBooking(b: Booking) {
  selected.value = b
  preset.value = null
  dialog.value = true
}
function openNew(kind: BookingKind, vehicleId: string | null = null, day: string | null = null) {
  selected.value = null
  const start = day ?? (days.value.includes(today.value) ? today.value : days.value.find(inMonth) ?? today.value)
  preset.value = { kind, vehicleId: vehicleId ?? filter.value, day: start }
  dialog.value = true
}

// What line-through and the wrench icon say, for screen readers.
const chipAria = (b: Booking, day: string, withVehicle: boolean) => [
  chipLabel(b, day),
  withVehicle ? vehicleName(b.vehicle_id) : null,
  b.kind === 'block' ? `${t('bookings.block')}: ${b.purpose}` : b.purpose,
  b.cancelled_at ? t('bookings.cancelledShort') : null,
].filter(Boolean).join(' · ')
const chipLabel = (b: Booking, day: string) => formatSpan(b, tz.value, { day, allDay: t('bookings.allDay') })
// Drivers get only their own name from list_staff (server#32): other people
// they cannot name are shown without an id label.
const user = useSupabaseUser()
const knownName = (id: string | null) =>
  id && (staffNames.names.value.has(id) || id === user.value?.sub) ? staffNames.label(id) : null
const personLabel = (id: string | null) => (id ? knownName(id) ?? t('bookings.someone') : staffNames.label(null))
</script>

<template>
  <div>
    <PageHeader :title="t('bookings.title')" :subtitle="t('bookings.subtitle')">
      <template v-if="op.canBook.value">
        <v-btn variant="tonal" prepend-icon="mdi-wrench-clock" data-testid="new-block" @click="openNew('block')">{{ t('bookings.newBlock') }}</v-btn>
        <v-btn color="primary" variant="flat" prepend-icon="mdi-calendar-plus" data-testid="new-booking" @click="openNew('booking')">{{ t('bookings.newBooking') }}</v-btn>
      </template>
    </PageHeader>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-alert v-if="!op.canBook.value" type="info" variant="tonal" density="compact" class="mb-4" data-testid="bookings-read-only">
      {{ t('bookings.askToBook') }}
    </v-alert>

    <div class="d-flex flex-wrap align-center ga-2 mb-4">
      <v-btn-toggle v-model="view" mandatory density="comfortable" variant="outlined" divided data-testid="bookings-view">
        <v-btn v-for="item in viewItems" :key="item.value" :value="item.value" :prepend-icon="item.icon" :data-testid="`view-${item.value}`">
          {{ item.title }}
        </v-btn>
      </v-btn-toggle>
      <div class="d-flex align-center">
        <v-btn icon="mdi-chevron-left" variant="text" :aria-label="t('bookings.previous')" data-testid="bookings-prev" @click="move(-1)" />
        <v-btn variant="text" data-testid="bookings-today" @click="goToday">{{ t('bookings.today') }}</v-btn>
        <v-btn icon="mdi-chevron-right" variant="text" :aria-label="t('bookings.next')" data-testid="bookings-next" @click="move(1)" />
      </div>
      <div class="text-subtitle-1 font-weight-bold" data-testid="bookings-period">{{ periodLabel }}</div>
      <v-spacer />
      <v-select
        v-if="view !== 'week'"
        v-model="vehicleFilter"
        :items="vehicleItems"
        :label="t('bookings.vehicle')"
        density="compact"
        hide-details
        style="max-width: 220px; min-width: 160px"
        data-testid="bookings-vehicle-filter"
      />
      <v-switch v-model="showCancelled" color="primary" density="compact" hide-details :label="t('bookings.showCancelled')" data-testid="bookings-show-cancelled" />
    </div>

    <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-2" />

    <EmptyState v-if="!loading && !error && vehicles.length === 0" icon="mdi-bus" :title="t('bookings.noVehicles')" :text="t('bookings.noVehiclesText')" />

    <!-- Week: one row per vehicle -->
    <v-card v-else-if="view === 'week'" border flat class="booking-scroll">
      <table class="booking-week" data-testid="bookings-week">
        <thead>
          <tr>
            <th class="booking-week__vehicle">{{ t('bookings.vehicle') }}</th>
            <th v-for="day in days" :key="day" :class="{ 'booking-today': day === today }">{{ dayLabel(day) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="v in shownVehicles" :key="v.id" data-testid="bookings-week-row" :data-vehicle-id="v.id">
            <th class="booking-week__vehicle" scope="row">
              <span class="booking-dot" :style="{ background: colorOf(v.id) }" />{{ v.name }}
              <div v-if="!v.active" class="text-caption text-medium-emphasis">{{ t('staff.inactive') }}</div>
            </th>
            <td v-for="day in days" :key="day" :class="{ 'booking-today': day === today }" :data-day="day">
              <button
                v-for="b in onDay(day, v.id)"
                :key="b.id"
                type="button"
                class="booking-chip"
                :class="{ 'booking-chip--block': b.kind === 'block', 'booking-chip--cancelled': !!b.cancelled_at }"
                :style="{ '--booking-color': colorOf(b.vehicle_id) }"
                :aria-label="chipAria(b, day, false)"
                data-testid="booking-chip"
                :data-booking-id="b.id"
                @click="openBooking(b)"
              >
                <span class="booking-chip__time"><v-icon v-if="b.kind === 'block'" icon="mdi-wrench" size="14" class="mr-1" />{{ chipLabel(b, day) }}</span>
                <span class="booking-chip__text">{{ b.purpose }}</span>
              </button>
              <v-btn
                v-if="op.canBook.value && v.active"
                icon="mdi-plus"
                size="x-small"
                variant="text"
                class="booking-add"
                :aria-label="t('bookings.addFor', { vehicle: v.name, day: dayLabel(day) })"
                data-testid="booking-add"
                @click="openNew('booking', v.id, day)"
              />
            </td>
          </tr>
        </tbody>
      </table>
    </v-card>

    <!-- Month: a calendar, one colour per vehicle -->
    <v-card v-else-if="view === 'month'" border flat class="booking-scroll">
      <div class="booking-month" data-testid="bookings-month">
        <div v-for="i in 7" :key="`h${i}`" class="booking-month__head">{{ weekdayOf(days[i - 1]!) }}</div>
        <div
          v-for="day in days"
          :key="day"
          class="booking-month__day"
          :class="{ 'booking-month__day--other': !inMonth(day), 'booking-today': day === today }"
          :data-day="day"
        >
          <div class="booking-month__date">{{ Number(day.slice(8, 10)) }}</div>
          <button
            v-for="b in onDay(day)"
            :key="b.id"
            type="button"
            class="booking-chip"
            :class="{ 'booking-chip--block': b.kind === 'block', 'booking-chip--cancelled': !!b.cancelled_at }"
            :style="{ '--booking-color': colorOf(b.vehicle_id) }"
            :aria-label="chipAria(b, day, true)"
            data-testid="booking-chip"
            :data-booking-id="b.id"
            @click="openBooking(b)"
          >
            <span class="booking-chip__time"><v-icon v-if="b.kind === 'block'" icon="mdi-wrench" size="14" class="mr-1" />{{ chipLabel(b, day) }}</span>
            <span class="booking-chip__text">{{ vehicleName(b.vehicle_id) }} · {{ b.purpose }}</span>
          </button>
        </div>
      </div>
    </v-card>

    <!-- List: the month day by day -->
    <template v-else>
      <template v-for="day in days" :key="day">
        <template v-if="onDay(day).length > 0">
          <h2 class="text-subtitle-1 font-weight-bold mt-4 mb-1" :class="{ 'text-primary': day === today }">
            {{ dayLabel(day) }}<span v-if="day === today" class="ml-2 text-caption">{{ t('bookings.today') }}</span>
          </h2>
          <v-card border flat>
            <v-list lines="two" data-testid="bookings-list">
              <template v-for="(b, i) in onDay(day)" :key="b.id">
                <v-divider v-if="i > 0" />
                <v-list-item data-testid="booking-row" :data-booking-id="b.id" :class="{ 'booking-row--cancelled': !!b.cancelled_at }" @click="openBooking(b)">
                  <template #prepend>
                    <v-avatar :color="colorOf(b.vehicle_id)" size="36">
                      <v-icon :icon="b.kind === 'block' ? 'mdi-wrench' : 'mdi-bus'" color="white" size="20" />
                    </v-avatar>
                  </template>
                  <v-list-item-title class="font-weight-bold">{{ chipLabel(b, day) }} · {{ vehicleName(b.vehicle_id) }}</v-list-item-title>
                  <v-list-item-subtitle>
                    <span v-if="b.kind === 'block'">{{ t('bookings.block') }}: </span>{{ b.purpose }}
                    <span v-if="knownName(b.driver_id)"> · {{ knownName(b.driver_id) }}</span>
                    <span v-if="b.cancelled_at"> · {{ t('bookings.cancelledShort') }}</span>
                  </v-list-item-subtitle>
                </v-list-item>
              </template>
            </v-list>
          </v-card>
        </template>
      </template>
      <EmptyState v-if="!loading && !error && vehicles.length > 0 && visible.length === 0" icon="mdi-calendar-blank" :title="t('bookings.emptyMonth')" :text="op.canBook.value ? t('bookings.emptyText') : ''" />
    </template>

    <BookingDialog
      v-model="dialog"
      :booking="selected"
      :preset="preset"
      :vehicles="vehicles"
      :people="people"
      :person-label="personLabel"
      @saved="reload"
    />
  </div>
</template>

<style scoped>
.booking-scroll {
  overflow-x: auto;
}
.booking-week {
  width: 100%;
  min-width: 860px;
  border-collapse: collapse;
  table-layout: fixed;
}
.booking-week th,
.booking-week td {
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-left: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  padding: 6px;
  vertical-align: top;
  text-align: left;
}
.booking-week thead th {
  font-size: 0.8125rem;
  font-weight: 600;
}
.booking-week__vehicle {
  width: 128px;
  border-left: none !important;
  font-weight: 600;
}
.booking-week td {
  min-height: 56px;
  height: 56px;
}
.booking-today {
  background: rgba(var(--v-theme-primary), 0.06);
}
.booking-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  margin-right: 6px;
}
.booking-chip {
  display: block;
  width: 100%;
  margin-bottom: 4px;
  padding: 2px 6px;
  border: 0;
  border-radius: 6px;
  border-left: 4px solid var(--booking-color);
  background: color-mix(in srgb, var(--booking-color) 14%, transparent);
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.75rem;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
}
.booking-chip:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
}
.booking-chip--block {
  background: repeating-linear-gradient(
    135deg,
    color-mix(in srgb, var(--booking-color) 10%, transparent) 0 6px,
    color-mix(in srgb, var(--booking-color) 22%, transparent) 6px 12px
  );
}
.booking-chip--cancelled,
.booking-row--cancelled {
  opacity: 0.55;
  text-decoration: line-through;
}
.booking-chip__time {
  display: block;
  font-weight: 600;
  white-space: nowrap;
}
.booking-chip__text {
  overflow-wrap: anywhere;
}
.booking-add {
  opacity: 0.6;
}
.booking-add:hover,
.booking-add:focus-visible {
  opacity: 1;
}
.booking-month {
  display: grid;
  grid-template-columns: repeat(7, minmax(110px, 1fr));
  min-width: 770px;
}
.booking-month__head {
  padding: 6px;
  font-size: 0.8125rem;
  font-weight: 600;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
.booking-month__day {
  min-height: 96px;
  padding: 4px;
  border-bottom: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-left: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
.booking-month__day:nth-child(7n + 1) {
  border-left: none;
}
.booking-month__day--other {
  opacity: 0.5;
}
.booking-month__date {
  font-size: 0.8125rem;
  font-weight: 600;
  margin-bottom: 2px;
}
</style>
