<script setup lang="ts">
// First steps for a new operator (office#126): routes, vehicles, drivers.
// For owners and editors (not support), on Today, until all three are done;
// each line opens the page where it is done. Counts only (head requests).
import type { Database } from '~/types/database.types'

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()

interface Step { key: 'routes' | 'vehicles' | 'staff', to: string, icon: string, done: boolean }
const steps = ref<Step[] | null>(null)

async function count(query: PromiseLike<{ count: number | null, error: unknown }>): Promise<number | null> {
  const { count, error } = await query
  return error ? null : count
}

watch(() => op.currentId.value, async (id) => {
  steps.value = null
  if (!id || !op.canEdit.value || op.supportUntil.value) return
  const [routes, vehicles, staff] = await Promise.all([
    count(supabase.from('route').select('id', { count: 'exact', head: true }).eq('operator_id', id)),
    count(supabase.from('vehicle').select('id', { count: 'exact', head: true }).eq('operator_id', id)),
    // Anyone besides the first owner.
    count(supabase.from('staff_role').select('user_id', { count: 'exact', head: true }).eq('operator_id', id)),
  ])
  // Unknown (an error): show nothing rather than a wrong list.
  if (routes === null || vehicles === null || staff === null || id !== op.currentId.value) return
  steps.value = [
    { key: 'routes', to: '/routes', icon: 'mdi-map-marker-path', done: routes > 0 },
    { key: 'vehicles', to: '/vehicles', icon: 'mdi-bus', done: vehicles > 0 },
    { key: 'staff', to: '/drivers', icon: 'mdi-card-account-details-outline', done: staff > 1 },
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
      />
    </v-list>
  </v-card>
</template>
