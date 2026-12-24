<script setup lang="ts">
// Quick swap for one day (office#203): someone cannot work or a bus cannot
// run, and another person or vehicle takes over their planned shifts, all at
// once. Trips on the old bus that have not started move along on the server
// (server#430). The weekly plan and the timetable stay as they are.
import type { Database } from '~/types/database.types'
import type { PlanContext, PlannedShift, PlanWarning, SwapKind } from '~/utils/dayPlan'

const props = defineProps<{
  /** Person and vehicle of the card it was opened from, or null: choose here. */
  start: Record<SwapKind, string | null> | null
  date: string
  context: PlanContext
  dayShifts: readonly PlannedShift[]
  vehicles: readonly { id: string, name: string, active: boolean }[]
  people: readonly { id: string, label: string }[]
  personLabel: (userId: string | null) => string
  vehicleLabel: (vehicleId: string | null) => string
  warningText: (w: PlanWarning) => string
  time: (iso: string) => string
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const notify = useNotify()

const dateLabel = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(`${props.date}T00:00:00Z`)))

const kind = ref<SwapKind>('person')
const from = ref<string | null>(null)
// A value of its own: the field takes null for "nothing chosen yet".
const LEAVE_OPEN = 'open'
const to = ref<string | null>(null)
const chosen = ref<string[]>([])
const busy = ref(false)
const now = ref(0)

const offered = computed(() => swappable(kind.value, from.value, props.dayShifts, now.value))
const label = (id: string | null) => (kind.value === 'person' ? props.personLabel(id) : props.vehicleLabel(id))

function pickFrom(id: string | null) {
  from.value = id
  to.value = null
  chosen.value = offered.value.map(s => s.id)
}
function pickKind(k: SwapKind) {
  kind.value = k
  pickFrom(props.start?.[k] ?? null)
}
watch(open, (isOpen) => {
  if (!isOpen) return
  now.value = Date.now()
  pickKind(props.start?.vehicle && !props.start.person ? 'vehicle' : 'person')
}, { immediate: true })

// Only those with something left to swap today.
const fromItems = computed(() => {
  const ids = new Set(props.dayShifts.filter(s => Date.parse(s.ends_at) > now.value).flatMap(s => s[SWAP_COLUMN[kind.value]] ?? []))
  return [...ids].map(id => ({ value: id, title: label(id) })).sort((a, b) => a.title.localeCompare(b.title))
})
const shifts = computed(() => offered.value.filter(s => chosen.value.includes(s.id)))

// Free ones first, each with what stands against it.
const toItems = computed(() => {
  const all = kind.value === 'person' ? props.people.map(p => ({ id: p.id, title: p.label })) : props.vehicles.filter(v => v.active).map(v => ({ id: v.id, title: v.name }))
  const items = all.filter(x => x.id !== from.value).map((x) => {
    const warnings = swapWarnings(kind.value, x.id, shifts.value, props.context)
    return { value: x.id, title: x.title, free: warnings.length === 0, subtitle: warnings.length === 0 ? t('dayPlan.swap.free') : props.warningText(warnings[0]!) }
  })
  return [
    ...items.sort((a, b) => Number(b.free) - Number(a.free)),
    { value: LEAVE_OPEN, title: t(kind.value === 'person' ? 'dayPlan.noPerson' : 'dayPlan.noVehicle'), free: true, subtitle: t('dayPlan.swap.leaveOpen') },
  ]
})
const warnings = computed(() => (to.value && to.value !== LEAVE_OPEN ? swapWarnings(kind.value, to.value, shifts.value, props.context) : []))
const valid = computed(() => !!from.value && !!to.value && shifts.value.length > 0)

async function save() {
  if (!valid.value || busy.value) return
  busy.value = true
  const column = SWAP_COLUMN[kind.value]
  const ids = shifts.value.map(s => s.id)
  const next = to.value === LEAVE_OPEN ? null : to.value
  // One statement for all; one somebody else has given away meanwhile is left alone.
  const { data, error } = await supabase
    .from('planned_shift')
    .update(kind.value === 'person' ? { user_id: next } : { vehicle_id: next })
    .in('id', ids)
    .eq(column, from.value!)
    .select('id')
  busy.value = false
  if (error) return notify.error(error)
  if (data.length < ids.length) notify.problem(t('dayPlan.swap.changedMeanwhile', { n: ids.length - data.length }))
  else notify.success(t('dayPlan.swap.saved'))
  open.value = false
  emit('saved')
}
</script>

<template>
  <v-dialog v-model="open" max-width="560" scrollable :persistent="busy">
    <v-card :title="t('dayPlan.swap.title')" :subtitle="dateLabel" data-testid="swap-dialog">
      <v-card-text>
        <v-btn-toggle :model-value="kind" mandatory divided variant="outlined" density="comfortable" class="mb-4" @update:model-value="pickKind">
          <v-btn value="person" prepend-icon="mdi-account" data-testid="swap-kind-person">{{ t('dayPlan.swap.person') }}</v-btn>
          <v-btn value="vehicle" prepend-icon="mdi-bus" data-testid="swap-kind-vehicle">{{ t('dayPlan.swap.vehicle') }}</v-btn>
        </v-btn-toggle>
        <v-select
          :model-value="from"
          :items="fromItems"
          :label="t(`dayPlan.swap.from.${kind}`)"
          :no-data-text="t('dayPlan.swap.nothing')"
          data-testid="swap-from"
          @update:model-value="pickFrom"
        />
        <template v-if="from">
          <div class="text-body-2">{{ t('dayPlan.swap.shifts') }}</div>
          <v-checkbox
            v-for="s in offered"
            :key="s.id"
            v-model="chosen"
            :value="s.id"
            density="compact"
            hide-details
            :label="`${time(s.starts_at)}–${time(s.ends_at)} ${kind === 'person' ? vehicleLabel(s.vehicle_id) : personLabel(s.user_id)}`"
            data-testid="swap-shift"
          />
          <v-autocomplete
            v-model="to"
            :items="toItems"
            :item-props="item => ({ subtitle: item.subtitle, appendIcon: item.free ? undefined : 'mdi-alert' })"
            :label="t(`dayPlan.swap.to.${kind}`)"
            class="mt-4"
            data-testid="swap-to"
          />
          <p v-if="kind === 'vehicle' && to !== LEAVE_OPEN" class="text-body-2 text-medium-emphasis">{{ t('dayPlan.swap.tripsMove') }}</p>
        </template>
        <p class="text-body-2 text-medium-emphasis mt-2">{{ t('dayPlan.swap.onlyToday') }}</p>
      </v-card-text>
      <v-alert v-if="warnings.length > 0" type="warning" variant="tonal" density="compact" class="mx-4 flex-shrink-0" style="max-height: 30vh; overflow-y: auto" data-testid="swap-warnings">
        <div v-for="(w, i) in warnings" :key="i">{{ warningText(w) }}</div>
      </v-alert>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" :disabled="busy" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" data-testid="swap-save" @click="save">{{ t('dayPlan.swap.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
