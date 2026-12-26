<script setup lang="ts">
// The days a kind of day of a new timetable runs on (office#216).
import type { DocDay } from '~/utils/newTimetable'
import type { DayRule } from '~/utils/timetableFile'

const props = defineProps<{ days: DocDay | null, busy: boolean }>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ save: [rule: DayRule] }>()
const { t } = useI18n()

const MODES = ['skip', 'weekday', 'also'] as const
const weekdays = ref<number[]>([])
const holidays = ref<DocDay['holidays']>('skip')
watch(open, (isOpen) => {
  if (!isOpen) return
  weekdays.value = weekdaysToIndexes(props.days?.weekdays ?? 0)
  holidays.value = props.days?.holidays ?? 'skip'
}, { immediate: true })
// Without a weekday only where it runs on dates of its own.
const valid = computed(() => weekdays.value.length > 0 || holidays.value === 'also' || (props.days?.extra?.length ?? 0) > 0)
</script>

<template>
  <v-dialog v-model="open" max-width="520" :persistent="busy">
    <v-card data-testid="timetable-days-dialog">
      <v-card-title class="text-wrap">{{ t('newTimetable.days.title', { name: days?.name ?? '' }) }}</v-card-title>
      <v-card-text>
        <v-btn-toggle v-model="weekdays" multiple divided variant="outlined" density="comfortable" class="mb-4" :aria-label="t('schedule.calendars.weekdays')">
          <v-btn v-for="i in 7" :key="i" :value="i - 1">{{ t(`weekday.short.${i - 1}`) }}</v-btn>
        </v-btn-toggle>
        <v-radio-group v-model="holidays" :label="t('schedule.calendars.holidays')" hide-details>
          <v-radio v-for="m in MODES" :key="m" :value="m" :label="t(`newTimetable.days.holidays.${m}`)" />
        </v-radio-group>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" :disabled="busy" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" data-testid="save-days" @click="emit('save', { weekdays: indexesToWeekdays(weekdays), holidays })">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
