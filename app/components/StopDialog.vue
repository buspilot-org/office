<script setup lang="ts">
// Create or change a stop (office#50): name in the operator's languages with
// its reading in kana (needed to publish the timetable, office#32), a
// note for staff, and its position on the map. Placing it close to a stop
// that already exists names that stop, so the same place is not entered
// twice; from the route editor the existing stop can be taken instead.
// A change applies to every route that stops here.
import type { Database } from '~/types/database.types'
import type { StopItem } from '~/utils/stopList'
import type { LngLat } from '~/utils/wkb'

const props = withDefaults(defineProps<{
  stop: StopItem | null
  /** All of the operator's stops, for the nearby check and the map. */
  stops: StopItem[]
  /** Where the map starts for a new stop (e.g. the map's centre so far). */
  near?: LngLat | null
  /** Offer "use this stop" for a nearby one (route editor). */
  offerExisting?: boolean
}>(), { near: null, offerExisting: false })
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [id: string], use: [id: string] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()

const name = ref<I18nText>({})
const notes = ref<I18nText>({})
const point = ref<LngLat | null>(null)
const busy = ref(false)
const map = ref<{ show: (p: LngLat) => void, resize: () => void } | null>(null)

const nameFields = computed(() => withReading(op.languages.value))

watch(open, (isOpen) => {
  if (!isOpen) return
  name.value = i18nFormValue(props.stop?.name, nameFields.value)
  notes.value = i18nFormValue(props.stop?.notes, op.languages.value)
  point.value = props.stop?.coordinates ?? null
}, { immediate: true })

const others = computed(() => props.stops.filter(s => s.id !== props.stop?.id))
const mapStops = computed(() => others.value.map(s => ({ id: s.id, name: text(s.name), coordinates: s.coordinates })))
const nearby = computed(() => byDistance(others.value, point.value, NEARBY_METRES))
const cleanName = computed(() => cleanI18nText(name.value))
const readingOk = computed(() => isReading(name.value[KANA] ?? ''))
const valid = computed(() => hasName(name.value) && readingOk.value && validLngLat(point.value))
const routeNames = computed(() => (props.stop?.routes ?? []).map(r => text(r.name)).join('、'))

/** Once the dialog is open: the stop itself, or for a new one where the editor was looking. */
function start() {
  map.value?.resize()
  const at = point.value ?? props.near
  if (at) map.value?.show(at)
}

async function save() {
  if (!valid.value || !op.currentId.value) return
  busy.value = true
  // An unchanged name is left out, so a reading that someone added since this
  // form was loaded stays.
  const nameChanged = !props.stop || !sameName(cleanName.value, cleanI18nText(props.stop.name))
  const values = {
    notes: cleanI18nText(notes.value),
    location: pointText(point.value!),
  }
  const result = props.stop
    ? await supabase.from('stop').update(nameChanged ? { ...values, name: cleanName.value! } : values).eq('id', props.stop.id).select('id').single()
    : await supabase.from('stop').insert({ ...values, name: cleanName.value!, operator_id: op.currentId.value }).select('id').single()
  busy.value = false
  if (result.error) return notify.error(result.error)
  notify.success(t('common.saved'))
  open.value = false
  emit('saved', result.data.id)
}

function useExisting(id: string) {
  open.value = false
  emit('use', id)
}
</script>

<template>
  <v-dialog v-model="open" max-width="720" @after-enter="start">
    <v-card :title="stop ? t('stops.edit') : t('stops.new')" data-testid="stop-dialog">
      <v-card-text>
        <I18nTextField v-model="name" :languages="nameFields" :label="t('stops.name')" :maxlength="TEXT_MAX.longName" :errors="readingOk ? {} : { [KANA]: t('stops.readingKanji') }" required />
        <div class="text-caption text-medium-emphasis mb-3">{{ t('stops.readingHint') }}</div>
        <I18nTextField v-model="notes" :languages="op.languages.value" :label="t('stops.notes')" :maxlength="TEXT_MAX.note" textarea />
        <div class="text-body-2 mb-2">{{ point ? t('stops.placeMoved') : t('stops.placeHint') }}</div>
        <StopMap ref="map" v-model:point="point" :stops="mapStops" placing height="320px" />
        <v-alert v-if="nearby.length > 0" type="warning" variant="tonal" class="mt-3" data-testid="nearby-warning">
          <div>{{ t('stops.nearbyIntro') }}</div>
          <div v-for="s in nearby" :key="s.id" class="d-flex align-center flex-wrap ga-2 mt-1">
            <span>{{ t('stops.nearbyOne', { name: text(s.name), distance: formatDistance(s.distance ?? 0) }) }}</span>
            <v-btn v-if="offerExisting" size="small" variant="tonal" @click="useExisting(s.id)">{{ t('stops.useThis') }}</v-btn>
          </div>
          <div class="mt-1">{{ offerExisting ? t('stops.nearbyOutroRoute') : t('stops.nearbyOutro') }}</div>
        </v-alert>
        <v-alert v-if="stop && stop.routes.length > 0" type="info" variant="tonal" density="compact" class="mt-3">
          {{ t('stops.changesEveryRoute', { routes: routeNames }) }}
        </v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="!valid" data-testid="stop-save" @click="save">{{ t('common.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
