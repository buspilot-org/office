<script setup lang="ts">
// Plan the drive that records a pattern's line (office#219): the bus and the
// day, then start_route_recording() makes a trip with the pattern's stops
// that only staff see.
import type { Database } from '~/types/database.types'
import type { PlanDriveError } from '~/utils/routeRecording'
import type { VehicleData } from '~/utils/tracker'

const props = defineProps<{ pattern: { id: string, name: string, shape_id: string | null }, vehicles: readonly VehicleData[] }>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ planned: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()

const vehicleId = ref<string | null>(null)
const day = ref('')
const today = ref('')
const busy = ref(false)
const problem = ref<PlanDriveError | null>(null)
const items = computed(() => props.vehicles.filter(v => v.active).map(v => ({ value: v.id, title: v.name })))
const valid = computed(() => !!vehicleId.value && /^\d{4}-\d{2}-\d{2}$/.test(day.value) && day.value >= today.value)

watch(open, (isOpen) => {
  if (!isOpen) return
  today.value = dateInTimeZone(new Date(), op.timezone.value)
  day.value = today.value
  vehicleId.value = items.value.length === 1 ? items.value[0]!.value : null
  problem.value = null
}, { immediate: true })

async function plan() {
  if (!valid.value || busy.value) return
  busy.value = true
  problem.value = null
  try {
    const { data, error } = await supabase.rpc('start_route_recording', {
      p_pattern_id: props.pattern.id,
      p_vehicle_id: vehicleId.value!,
      p_service_date: day.value,
    })
    if (error) throw error
    if ((data as { status?: string } | null)?.status === 'already_started') notify.info(t('routeLine.alreadyPlanned'))
    else notify.success(t('routeLine.planned'))
    open.value = false
    emit('planned')
  }
  catch (err) {
    problem.value = planDriveError(err)
    if (!problem.value) notify.error(err)
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <v-dialog v-model="open" max-width="520" scrollable>
    <v-card data-testid="recording-plan">
      <v-card-title class="text-wrap">{{ t('routeLine.planTitle', { name: pattern.name }) }}</v-card-title>
      <v-card-text>
        <p class="mb-3">{{ t('routeLine.planText') }}</p>
        <p class="mb-3">{{ t('routeLine.planRiders') }}</p>
        <p v-if="pattern.shape_id" class="mb-3">{{ t('routeLine.planReplace') }}</p>
        <v-alert v-if="items.length === 0" type="info" variant="tonal" density="compact" class="mb-3">
          {{ t('routeLine.noVehicles') }}
          <NuxtLink to="/vehicles" class="ms-1">{{ t('nav.vehicles') }}</NuxtLink>
        </v-alert>
        <template v-else>
          <v-select v-model="vehicleId" :items="items" :label="t('routeLine.bus')" data-testid="recording-bus" />
          <v-text-field v-model="day" type="date" :min="today" :label="t('routeLine.day')" data-testid="recording-day" />
        </template>
        <p class="text-body-2 text-medium-emphasis">{{ t('routeLine.planCrew') }}</p>
        <v-alert v-if="problem" type="warning" variant="tonal" density="compact" class="mt-3" data-testid="recording-plan-problem">{{ t(`routeLine.planError.${problem}`) }}</v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" data-testid="recording-plan-save" @click="plan">{{ t('routeLine.planSave') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
