<script setup lang="ts">
// First steps for a new operator (office#126): routes, vehicles, drivers.
// For owners (not support), on Today, until all three are done or the owner
// hides the card (remembered per operator in this browser); each line opens
// the page where it is done, and a whole timetable can come from a file (office#216). Drivers come from list_staff, which leaves bus
// screen accounts out.
import type { Database } from '~/types/database.types'

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()

interface Step { key: 'routes' | 'vehicles' | 'staff', to: string, icon: string, done: boolean }
const steps = ref<Step[] | null>(null)

async function count(query: PromiseLike<{ count: number | null, error: unknown }>): Promise<number | null> {
  try {
    const { count, error } = await query
    return error ? null : count
  }
  catch {
    return null
  }
}

async function driverCount(operatorId: string): Promise<number | null> {
  try {
    const { data, error } = await supabase.rpc('list_staff', { p_operator_id: operatorId })
    return error || !data ? null : data.filter(s => s.role === 'driver').length
  }
  catch {
    return null
  }
}

const HIDDEN_KEY = 'buspilot_first_steps_hidden'
function hiddenFor(id: string): boolean {
  try {
    return (localStorage.getItem(HIDDEN_KEY) ?? '').split(',').includes(id)
  }
  catch {
    return false
  }
}
function hide() {
  const id = op.currentId.value
  steps.value = null
  if (!id) return
  try {
    const list = (localStorage.getItem(HIDDEN_KEY) ?? '').split(',').filter(Boolean)
    localStorage.setItem(HIDDEN_KEY, [...new Set([...list, id])].slice(-20).join(','))
  }
  catch {
    // Blocked storage: hidden until the next visit only.
  }
}

watch(() => op.currentId.value, async (id) => {
  steps.value = null
  if (!id || !op.isOwner.value || op.supportUntil.value || hiddenFor(id)) return
  const [routes, vehicles, drivers] = await Promise.all([
    count(supabase.from('route').select('id', { count: 'exact', head: true }).eq('operator_id', id)),
    count(supabase.from('vehicle').select('id', { count: 'exact', head: true }).eq('operator_id', id)),
    driverCount(id),
  ])
  // Unknown (an error): show nothing rather than a wrong list.
  if (routes === null || vehicles === null || drivers === null || id !== op.currentId.value) return
  steps.value = [
    { key: 'routes', to: '/routes', icon: 'mdi-map-marker-path', done: routes > 0 },
    { key: 'vehicles', to: '/vehicles', icon: 'mdi-bus', done: vehicles > 0 },
    { key: 'staff', to: '/drivers', icon: 'mdi-card-account-details-outline', done: drivers > 0 },
  ]
}, { immediate: true })

const show = computed(() => !!steps.value && steps.value.some(s => !s.done))
</script>

<template>
  <v-card v-if="show" border flat class="mb-4" data-testid="first-steps">
    <v-card-item>
      <v-card-title>{{ t('firstSteps.title') }}</v-card-title>
      <v-card-subtitle class="text-wrap">{{ t('firstSteps.text') }}</v-card-subtitle>
    </v-card-item>
    <v-list density="compact">
      <v-list-item
        v-for="s in steps"
        :key="s.key"
        :to="s.done ? undefined : s.to"
        :prepend-icon="s.done ? 'mdi-check-circle' : s.icon"
        :base-color="s.done ? 'success' : undefined"
        :title="t(`firstSteps.${s.key}`)"
        :subtitle="s.done ? t('firstSteps.done') : undefined"
        :data-step="s.done ? undefined : s.to"
      />
    </v-list>
    <v-card-text v-if="steps?.some(s => s.key === 'routes' && !s.done)" class="py-0">
      <NuxtLink to="/timetable/new" data-testid="first-steps-timetable">{{ t('firstSteps.timetable') }}</NuxtLink>
    </v-card-text>
    <v-card-actions>
      <v-spacer />
      <v-btn variant="text" data-testid="first-steps-hide" @click="hide">{{ t('firstSteps.hide') }}</v-btn>
    </v-card-actions>
  </v-card>
</template>
