<script setup lang="ts">
// The operator's plan in plain words (office#90, server#182): what it
// includes and what is used today and this month. While the server does not
// enforce limits, it says that everything is available. Changing the plan is
// by contacting us (billing phase 1); no prices here.
import type { PlanUsage } from '~/utils/plan'

const props = defineProps<{
  usage: PlanUsage
  /** The plan's name in the UI language. */
  planName: string
}>()

const { t, locale } = useI18n()
const num = (x: number) => new Intl.NumberFormat(locale.value).format(x)
const e = computed(() => props.usage.entitlements)
const vehiclesFull = computed(() => vehicleLimitReached(props.usage))
const historyDays = computed(() => historyDaysCovered(props.usage))
const daysFull = computed(() => daysUsedUp(props.usage))
</script>

<template>
  <v-card border flat data-testid="plan-card">
    <v-card-item>
      <v-card-subtitle>{{ t('plan.current') }}</v-card-subtitle>
      <v-card-title class="text-h5" data-testid="plan-name">{{ planName }}</v-card-title>
    </v-card-item>
    <v-card-text>
      <v-alert v-if="!usage.limited" type="info" variant="tonal" density="compact" data-testid="plan-unlimited">
        {{ t('plan.unlimited') }}
      </v-alert>
      <template v-else>
        <v-table density="compact" class="mb-4" data-testid="plan-table">
          <tbody>
            <tr>
              <th scope="row">{{ t('plan.vehicles') }}</th>
              <td class="tabular" data-testid="plan-vehicles">
                {{ e.max_vehicles === null
                  ? t('plan.vehiclesUnlimited', { used: num(usage.vehicles_counted_today) })
                  : t('plan.vehiclesOf', { used: num(usage.vehicles_counted_today), max: num(e.max_vehicles) }) }}
                <div class="text-caption text-medium-emphasis">{{ t('plan.vehiclesHint') }}</div>
              </td>
            </tr>
            <tr>
              <th scope="row">{{ t('plan.days') }}</th>
              <td class="tabular" data-testid="plan-days">
                {{ e.active_days_per_month === null
                  ? t('plan.daysUnlimited', { used: num(usage.days_used_this_month) })
                  : t('plan.daysOf', { used: num(usage.days_used_this_month), max: num(e.active_days_per_month) }) }}
                <div class="text-caption text-medium-emphasis">{{ t('plan.daysHint') }}</div>
              </td>
            </tr>
            <!-- An older server does not know this limit: nothing to say (server#365). -->
            <tr v-if="e.history_days !== undefined">
              <th scope="row">{{ t('plan.history') }}</th>
              <td class="tabular" data-testid="plan-history">
                {{ historyDays === null ? t('plan.historyUnlimited') : t('plan.historyDays', { n: num(historyDays) }) }}
              </td>
            </tr>
            <tr v-for="f in PLAN_FEATURES" :key="f">
              <th scope="row">{{ t(`plan.features.${f}`) }}</th>
              <td :data-testid="`plan-feature-${f}`">
                <StatusChip :tone="e[f] ? 'primary' : 'unknown'">{{ e[f] ? t('plan.included') : t('plan.notIncluded') }}</StatusChip>
              </td>
            </tr>
          </tbody>
        </v-table>
        <v-alert v-if="vehiclesFull" type="info" variant="tonal" density="compact" class="mb-2" data-testid="plan-vehicles-full">
          {{ t('plan.vehiclesFull', { max: num(e.max_vehicles ?? 0) }) }}
        </v-alert>
        <v-alert v-if="daysFull" type="info" variant="tonal" density="compact" class="mb-2" data-testid="plan-days-full">
          {{ t('plan.daysFull', { max: num(e.active_days_per_month ?? 0) }) }}
        </v-alert>
        <v-alert v-if="!e.scheduled_routes" type="info" variant="tonal" density="compact" class="mb-2" data-testid="plan-no-timetables">
          {{ t('plan.noTimetables') }}
        </v-alert>
        <p class="text-body-2 text-medium-emphasis mt-2">{{ t('plan.change') }}</p>
      </template>
    </v-card-text>
  </v-card>
</template>
