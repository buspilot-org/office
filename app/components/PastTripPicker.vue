<script setup lang="ts">
// Live trips of the past year to copy (office#66): the same grounds are
// visited several times a year, and Today no longer lists the last visit.
// Read when opened; drivers get their own vehicles' trips (the server filters).
import type { Database } from '~/types/database.types'
import type { TodayInstanceRow } from '~/composables/useTodayData'

const props = defineProps<{ vehicles: readonly { id: string, name: string }[] }>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ copy: [trip: TodayInstanceRow] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()

const MAX = 200
const trips = shallowRef<TodayInstanceRow[]>([])
const loading = ref(false)
const failed = ref(false)
const search = ref('')
let run = 0

watch(open, async (isOpen) => {
  const mine = ++run
  if (!isOpen || !op.currentId.value) return
  trips.value = []
  search.value = ''
  failed.value = false
  loading.value = true
  const today = dateInTimeZone(new Date(), op.timezone.value)
  const { data, error } = await supabase
    .from('staff_trip_instance')
    .select(INSTANCE_SELECT)
    .eq('operator_id', op.currentId.value)
    .eq('kind', 'live')
    .lt('service_date', today)
    .gte('service_date', addDays(today, -400))
    .order('service_date', { ascending: false })
    .order('id')
    .limit(MAX)
  if (mine !== run) return
  loading.value = false
  failed.value = !!error
  trips.value = (data ?? []) as unknown as TodayInstanceRow[]
}, { immediate: true })

const vehicleName = (id: string | null) => props.vehicles.find(v => v.id === id)?.name ?? ''
const found = computed(() => {
  const q = search.value?.normalize('NFKC').trim().toLowerCase() ?? ''
  return trips.value
    .map(trip => ({ trip, title: text(trip.title) || t('today.liveTrip'), subtitle: [trip.service_date, vehicleName(trip.vehicle_id)].filter(Boolean).join(' · ') }))
    .filter(x => !q || `${x.title} ${x.subtitle}`.normalize('NFKC').toLowerCase().includes(q))
})
function choose(trip: TodayInstanceRow) {
  open.value = false
  emit('copy', trip)
}
</script>

<template>
  <v-dialog v-model="open" max-width="560" scrollable>
    <v-card :title="t('live.pastTitle')" data-testid="past-trips">
      <v-card-text>
        <v-text-field v-model="search" :label="t('live.pastSearch')" prepend-inner-icon="mdi-magnify" density="compact" clearable hide-details class="mb-2" data-testid="past-search" />
        <v-progress-linear v-if="loading" indeterminate color="primary" />
        <v-alert v-if="failed" type="error" variant="tonal" density="compact">{{ t('live.pastFailed') }}</v-alert>
        <v-list v-if="found.length > 0" density="compact">
          <v-list-item v-for="x in found" :key="x.trip.id" :title="x.title" :subtitle="x.subtitle" append-icon="mdi-content-copy" data-testid="past-trip" @click="choose(x.trip)" />
        </v-list>
        <p v-else-if="!loading && !failed" class="text-body-2 text-medium-emphasis mt-2">{{ t('live.pastEmpty') }}</p>
        <p v-if="trips.length === MAX" class="text-caption text-medium-emphasis mt-2">{{ t('live.pastMax', { n: MAX }) }}</p>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.close') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
