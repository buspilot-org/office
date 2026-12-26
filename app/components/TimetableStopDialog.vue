<script setup lang="ts">
// Which stop a stop of a new timetable is (office#216): one the operator
// already has, or a new one, placed on the map.
import type { StopItem } from '~/utils/stopList'
import type { DocStop } from '~/utils/newTimetable'
import type { StopChoice } from '~/utils/timetableAnswers'
import type { LngLat } from '~/utils/wkb'

const props = defineProps<{
  stop: DocStop | null
  /** Existing stops it may be, by the server's check. */
  candidates: string[]
  stops: StopItem[]
  /** "Main line, after Station, before Harbour" */
  where: string
  near: LngLat | null
  busy: boolean
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ choose: [choice: StopChoice] }>()

const { t, locale } = useI18n()
const op = useOperator()
const text = useText()

const NEW = 'new'
const OTHER = 'other'
const choice = ref<string | null>(null)
const other = ref<string | null>(null)
const name = ref<I18nText>({})
const point = ref<LngLat | null>(null)
const map = ref<{ show: (p: LngLat) => void, resize: () => void } | null>(null)
const nameFields = computed(() => withReading(op.languages.value))

watch(open, (isOpen) => {
  if (!isOpen) return
  const s = props.stop
  // Nothing chosen where an existing stop may be meant: a person decides.
  choice.value = props.candidates.length > 0 ? null : NEW
  other.value = null
  name.value = i18nFormValue(s?.name, nameFields.value)
  point.value = typeof s?.lat === 'number' && typeof s.lng === 'number' ? [s.lng, s.lat] : null
}, { immediate: true })

const byId = computed(() => new Map(props.stops.map(s => [s.id, s])))
const routesOf = (s: StopItem) => s.routes.map(r => text(r.name)).join(locale.value === 'ja' ? '、' : ', ')
const options = computed(() => props.candidates.flatMap(id => byId.value.get(id) ?? []))
const sorted = computed(() => {
  const collator = new Intl.Collator(locale.value)
  return props.stops.map(s => ({ value: s.id, title: text(s.name), subtitle: routesOf(s) })).sort((a, b) => collator.compare(a.title, b.title))
})
const mapStops = computed(() => props.stops.map(s => ({ id: s.id, name: text(s.name), coordinates: s.coordinates })))
const nearby = computed(() => byDistance(props.stops, point.value, NEARBY_METRES))
const readingOk = computed(() => isReading(name.value[KANA] ?? ''))
const result = computed<StopChoice | null>(() => {
  if (choice.value === NEW) {
    const clean = cleanI18nText(name.value)
    return clean && hasName(clean) && readingOk.value && point.value ? { name: clean, point: point.value } : null
  }
  const s = byId.value.get((choice.value === OTHER ? other.value : choice.value) ?? '')
  return s ? { id: s.id, name: s.name } : null
})
async function showMap() {
  await nextTick()
  map.value?.resize()
  const at = point.value ?? props.near
  if (at) map.value?.show(at)
}
watch(choice, (c) => {
  if (c === NEW && open.value) void showMap()
})
</script>

<template>
  <v-dialog v-model="open" max-width="720" :persistent="busy" @after-enter="showMap">
    <v-card data-testid="timetable-stop-dialog">
      <v-card-title class="text-wrap">{{ t('newTimetable.stop.title', { name: text(stop?.name) }) }}</v-card-title>
      <v-card-subtitle v-if="where" class="text-wrap">{{ where }}</v-card-subtitle>
      <v-card-text>
        <v-radio-group v-model="choice" hide-details :aria-label="t('newTimetable.stop.title', { name: text(stop?.name) })">
          <v-radio v-for="s in options" :key="s.id" :value="s.id" data-testid="stop-candidate">
            <template #label>
              <span>{{ t('newTimetable.stop.existing', { name: text(s.name) }) }}<span class="d-block text-caption">{{ s.routes.length > 0 ? t('newTimetable.stop.usedBy', { routes: routesOf(s) }) : t('newTimetable.stop.unused') }}</span></span>
            </template>
          </v-radio>
          <v-radio v-if="stops.length > 0" :value="OTHER" :label="t('newTimetable.stop.other')" data-testid="stop-other" />
          <v-autocomplete v-if="choice === OTHER" v-model="other" :items="sorted" item-props :label="t('newTimetable.stop.pick')" class="mt-2 ms-8" hide-details />
          <v-radio :value="NEW" :label="t('newTimetable.stop.new')" data-testid="stop-new" />
        </v-radio-group>
        <div v-if="choice === NEW" class="mt-4">
          <I18nTextField v-model="name" :languages="nameFields" :label="t('stops.name')" :maxlength="TEXT_MAX.longName" :errors="readingOk ? {} : { [KANA]: t('stops.readingKanji') }" required />
          <div class="text-body-2 mb-2">{{ point ? t('stops.placeMoved') : t('stops.placeHint') }}</div>
          <StopMap ref="map" v-model:point="point" :stops="mapStops" placing height="320px" />
          <v-alert v-if="nearby.length > 0" type="warning" variant="tonal" class="mt-3" data-testid="nearby-warning">
            <div>{{ t('stops.nearbyIntro') }}</div>
            <div v-for="s in nearby" :key="s.id" class="d-flex align-center flex-wrap ga-2 mt-1">
              <span>{{ t('stops.nearbyOne', { name: text(s.name), distance: formatDistance(s.distance ?? 0) }) }}</span>
              <v-btn size="small" variant="tonal" :disabled="busy" @click="emit('choose', { id: s.id, name: s.name })">{{ t('stops.useThis') }}</v-btn>
            </div>
            <div class="mt-1">{{ t('stops.nearbyOutroRoute') }}</div>
          </v-alert>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" :disabled="busy" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="!result" data-testid="stop-choose" @click="result && emit('choose', result)">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
