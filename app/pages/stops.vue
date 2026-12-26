<script setup lang="ts">
// Stops on their own (office#50): every stop of the operator in a list and on
// a map, with its name, note and the routes that stop there. A change here
// applies to every route. A stop that a route still uses cannot be deleted;
// the page names those routes instead. Public stops get their QR sheet here
// too (the same sheet as on the route page).
import type { Database } from '~/types/database.types'
import type { PrintTarget } from '~/components/PrintSheetDialog.vue'
import type { StopItem } from '~/utils/stopList'

definePageMeta({ roles: ['owner', 'editor'] })

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const text = useText()
const notify = useNotify()
const pageRoute = useRoute()

const stops = shallowRef<StopItem[]>([])
const truncated = ref(false)
const selectedId = ref<string | null>(typeof pageRoute.query.stop === 'string' ? pageRoute.query.stop : null)
const search = ref('')
const center = ref<LngLat | null>(null)
const editing = ref<StopItem | null>(null)
const dialog = ref(false)
const blocked = ref(false)
const confirmDelete = ref(false)
const busy = ref(false)
const printOpen = ref(false)
const printTarget = ref<PrintTarget | null>(null)

const { today: todayNow } = usePatternDays()
const { loading, error, reload } = useOperatorLoader(async (operatorId, isStale) => {
  const result = await cachedStops(supabase, operatorId, { today: todayNow() })
  if (isStale()) return
  stops.value = result.stops
  truncated.value = result.truncated
  if (selectedId.value && !result.stops.some(s => s.id === selectedId.value)) selectedId.value = null
  // A link to one stop (?stop=): show its row.
  await nextTick()
  document.querySelector('[data-testid="stop-row"].v-list-item--active')?.scrollIntoView({ block: 'nearest' })
})

const sorted = computed(() => {
  const collator = new Intl.Collator(locale.value)
  return [...stops.value].sort((a, b) => collator.compare(text(a.name), text(b.name)))
})
const shown = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return sorted.value
  return sorted.value.filter(s => Object.values((s.name ?? {}) as Record<string, string>).some(v => String(v).toLowerCase().includes(q)))
})
const mapStops = computed(() => shown.value.map(s => ({ id: s.id, name: text(s.name), coordinates: s.coordinates })))
const selected = computed(() => stops.value.find(s => s.id === selectedId.value) ?? null)
const selectedPublic = computed(() => !!selected.value && isPublicStop(selected.value, op.operator.value?.default_visibility))

/** The name in the other languages, under the shown one. */
const otherNames = computed(() => {
  const shownName = text(selected.value?.name)
  const names = Object.values((selected.value?.name ?? {}) as Record<string, unknown>)
  return [...new Set(names.filter((v): v is string => typeof v === 'string' && !!v.trim() && v.trim() !== shownName))].join(' · ')
})

function select(id: string) {
  selectedId.value = id
}
function create() {
  editing.value = null
  dialog.value = true
}
function edit(stop: StopItem) {
  editing.value = stop
  dialog.value = true
}
async function saved(id: string) {
  selectedId.value = id
  await reload()
}
function askDelete(stop: StopItem) {
  selectedId.value = stop.id
  if (stop.routes.length > 0) blocked.value = true
  else confirmDelete.value = true
}
async function remove() {
  const stop = selected.value
  if (!stop) return
  busy.value = true
  const { error: err } = await supabase.from('stop').delete().eq('id', stop.id)
  busy.value = false
  confirmDelete.value = false
  if (err?.code === '23503') {
    // Still used (foreign key, checked at commit): by a route that took it
    // since the page loaded, or by an extra trip's planned stops.
    await reload()
    if (selected.value && selected.value.routes.length > 0) blocked.value = true
    else notify.info(t('stops.usedByLiveTrip'))
    return
  }
  if (err) return notify.error(err)
  notify.success(t('common.deleted'))
  selectedId.value = null
  await reload()
}
function printSheet(stop: StopItem) {
  printTarget.value = { kind: 'stop', id: stop.id, name: stop.name }
  printOpen.value = true
}
</script>

<template>
  <div>
    <PageHeader :title="t('stops.title')" :subtitle="stops.length > 0 ? t('stops.count', { n: stops.length }) : undefined">
      <v-btn color="primary" prepend-icon="mdi-plus" data-testid="new-stop" @click="create">{{ t('stops.new') }}</v-btn>
    </PageHeader>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4">{{ t('common.loadFailed', { message: error }) }}</v-alert>
    <v-alert v-if="truncated" type="warning" variant="tonal" class="mb-4">{{ t('stops.truncated') }}</v-alert>

    <EmptyState v-if="!loading && !error && stops.length === 0" icon="mdi-map-marker-plus" :title="t('stops.empty')" :text="t('stops.emptyText')" />

    <v-row v-else>
      <v-col cols="12" lg="5">
        <v-text-field
          v-model="search"
          :label="t('stops.search')"
          prepend-inner-icon="mdi-magnify"
          density="compact"
          clearable
          hide-details
          class="mb-2"
        />
        <v-card border flat>
          <v-list density="compact" class="stop-list" data-testid="stop-list">
            <v-list-item
              v-for="s in shown"
              :key="s.id"
              :active="s.id === selectedId"
              color="primary"
              data-testid="stop-row"
              @click="select(s.id)"
            >
              <v-list-item-title>
                {{ text(s.name) }}
                <v-icon v-if="!s.coordinates" icon="mdi-map-marker-off" size="small" :title="t('routes.noLocation')" />
              </v-list-item-title>
              <v-list-item-subtitle>
                {{ s.routes.length > 0 ? s.routes.map(r => text(r.name)).join('、') : t('stops.noRoutes') }}
              </v-list-item-subtitle>
            </v-list-item>
            <v-list-item v-if="shown.length === 0 && search" :title="t('stops.noMatch')" disabled />
          </v-list>
        </v-card>
      </v-col>
      <v-col cols="12" lg="7">
        <StopMap :stops="mapStops" :selected-id="selectedId" @select="select" @center="center = $event" />

        <v-card v-if="selected" border flat class="mt-4" data-testid="stop-details">
          <v-card-item>
            <v-card-title>{{ text(selected.name) }}</v-card-title>
            <v-card-subtitle v-if="otherNames">{{ otherNames }}</v-card-subtitle>
          </v-card-item>
          <v-card-text>
            <div v-if="text(selected.notes)" class="mb-3" style="white-space: pre-line">{{ text(selected.notes) }}</div>
            <div class="text-subtitle-2 mb-1">{{ t('stops.routes') }}</div>
            <div v-if="selected.routes.length > 0" class="d-flex flex-wrap ga-2" data-testid="stop-routes">
              <v-chip
                v-for="r in selected.routes"
                :key="r.id"
                :to="`/routes/${r.id}`"
                size="small"
                label
                :style="{ background: `#${routeColor(r.color)}`, color: `#${routeTextColor(r.color, r.text_color)}` }"
              >
                {{ r.short_name ? `${r.short_name} ` : '' }}{{ text(r.name) }}
              </v-chip>
            </div>
            <div v-else class="text-body-2 text-medium-emphasis">{{ t('stops.noRoutesLong') }}</div>
            <div v-if="!selectedPublic" class="text-caption text-medium-emphasis mt-3">{{ t('stops.noQr') }}</div>
          </v-card-text>
          <v-card-actions class="flex-wrap">
            <v-btn variant="tonal" prepend-icon="mdi-pencil" data-testid="stop-edit" @click="edit(selected)">{{ t('common.edit') }}</v-btn>
            <v-btn v-if="selectedPublic" variant="tonal" prepend-icon="mdi-qrcode" data-testid="stop-qr" @click="printSheet(selected)">{{ t('stops.printQr') }}</v-btn>
            <v-spacer />
            <v-btn variant="text" color="error" prepend-icon="mdi-delete" data-testid="stop-delete" @click="askDelete(selected)">{{ t('common.delete') }}</v-btn>
          </v-card-actions>
        </v-card>
        <div v-else-if="stops.length > 0" class="text-body-2 text-medium-emphasis mt-3">{{ t('stops.pickHint') }}</div>
      </v-col>
    </v-row>

    <StopDialog v-model="dialog" :stop="editing" :stops="stops" :near="center" @saved="saved" />
    <ConfirmDialog
      v-model="confirmDelete"
      :title="t('stops.deleteTitle')"
      :text="t('stops.deleteText', { name: text(selected?.name) })"
      :confirm-label="t('common.delete')"
      :busy="busy"
      @confirm="remove"
    />
    <v-dialog v-model="blocked" max-width="480">
      <v-card :title="t('stops.cannotDeleteTitle')" data-testid="stop-in-use">
        <v-card-text>
          <p class="mb-3">{{ t('stops.cannotDeleteText', { name: text(selected?.name) }) }}</p>
          <v-list density="compact">
            <v-list-item v-for="r in selected?.routes ?? []" :key="r.id" :to="`/routes/${r.id}`" :title="text(r.name)" prepend-icon="mdi-map-marker-path" />
          </v-list>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn color="primary" variant="flat" @click="blocked = false">{{ t('common.close') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
    <PrintSheetDialog v-model="printOpen" :target="printTarget" />
  </div>
</template>

<style scoped>
.stop-list {
  max-height: 560px;
  overflow-y: auto;
}
</style>
