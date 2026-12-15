<script setup lang="ts">
// MapLibre map of the operator's stops (office#50): the brand stop marker
// with the stop's name, a ring around the chosen stop and around stops
// already on the list being edited. Click a stop to choose it. With
// `placing`, a click puts the pin for a new position instead, which can
// also be dragged.
import { useTheme } from 'vuetify'
import { Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl, type GeoJSONSource, type MapLayerMouseEvent } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import type { LngLat } from '~/utils/wkb'
import { bbox } from '~/utils/wkb'
import brand from '~/assets/brand/colors.json'
import { addMarkerImages } from '~/utils/mapImages'
import { DEFAULT_MAP_STYLE_URL, MAP_FONT_REGULAR, mapStyleUrl } from '~/utils/mapStyle'

export interface StopOnMap {
  id: string
  /** Label next to the marker. */
  name: string
  coordinates: LngLat | null
}

const props = withDefaults(defineProps<{
  stops: StopOnMap[]
  selectedId?: string | null
  /** Stops drawn with a ring, e.g. those already on the route. */
  marked?: string[]
  /** Clicks on the map place the pin (and choose no stop). */
  placing?: boolean
  height?: string
}>(), { selectedId: null, marked: () => [], placing: false, height: '420px' })

const point = defineModel<LngLat | null>('point', { default: null })
const emit = defineEmits<{ select: [id: string], center: [center: LngLat] }>()

const { t, locale } = useI18n()
const config = useRuntimeConfig()
const theme = useTheme()
const container = ref<HTMLDivElement | null>(null)
const failed = ref(false)
/** True while the map is drawn and not moving (tests wait for it). */
const idle = ref(false)
let map: MapLibreMap | null = null
let pin: Marker | null = null
let ready = false
let styleLoads = 0
let styleLoaded = false
let fitted = false

const dark = computed(() => theme.global.current.value.dark)
const styleUrl = computed(() => mapStyleUrl(String(config.public.mapStyleUrl || DEFAULT_MAP_STYLE_URL), locale.value, dark.value))
let loadedStyleUrl = ''

function features() {
  const marked = new Set(props.marked)
  return {
    type: 'FeatureCollection' as const,
    features: props.stops.flatMap(s => s.coordinates
      ? [{
          type: 'Feature' as const,
          geometry: { type: 'Point' as const, coordinates: s.coordinates },
          properties: { id: s.id, label: s.name, selected: s.id === props.selectedId, marked: marked.has(s.id) },
        }]
      : []),
  }
}

function fitAll() {
  if (!map) return
  const coords = props.stops.flatMap(s => s.coordinates ? [s.coordinates] : [])
  if (point.value) coords.push(point.value)
  const box = bbox(coords)
  if (!box) return
  map.fitBounds(box, { padding: 48, maxZoom: 16, duration: 0 })
  fitted = true
}

function render() {
  if (!map || !ready) return
  const colors = dark.value ? brand.dark : brand.light
  const casing = dark.value ? brand.dark.background : '#FFFFFF'
  const source = map.getSource('stops') as GeoJSONSource | undefined
  if (source) {
    source.setData(features())
    map.setPaintProperty('stops-ring', 'circle-stroke-color', colors.primary)
    map.setPaintProperty('stops-labels', 'text-color', colors.text)
    map.setPaintProperty('stops-labels', 'text-halo-color', casing)
  }
  else {
    map.addSource('stops', { type: 'geojson', data: features() })
    // A ring for the chosen stop (wide) and for stops on the list (thin).
    map.addLayer({
      id: 'stops-ring',
      type: 'circle',
      source: 'stops',
      filter: ['any', ['get', 'selected'], ['get', 'marked']],
      paint: {
        'circle-radius': ['case', ['get', 'selected'], 17, 14],
        'circle-color': 'rgba(0,0,0,0)',
        'circle-stroke-width': ['case', ['get', 'selected'], 4, 2],
        'circle-stroke-color': colors.primary,
      },
    })
    map.addLayer({
      id: 'stops',
      type: 'symbol',
      source: 'stops',
      layout: { 'icon-image': 'bp-stop', 'icon-allow-overlap': true },
    })
    map.addLayer({
      id: 'stops-labels',
      type: 'symbol',
      source: 'stops',
      layout: {
        'text-field': ['get', 'label'],
        'text-size': 13,
        'text-variable-anchor-offset': ['literal', ['top', [0, 1.2], 'bottom', [0, -1.2], 'left', [1.2, 0], 'right', [-1.2, 0]]],
        'text-max-width': 12,
        'text-font': ['literal', [MAP_FONT_REGULAR]],
        // The chosen stop's name wins over its neighbours'.
        'symbol-sort-key': ['case', ['get', 'selected'], 0, 1],
      },
      paint: { 'text-color': colors.text, 'text-halo-color': casing, 'text-halo-width': 1.5 },
    })
  }
  if (!fitted) {
    // The chosen stop (e.g. from a link), else all stops.
    const chosen = props.stops.find(s => s.id === props.selectedId)?.coordinates
    if (chosen) show(chosen)
    else fitAll()
  }
}

function placePin(p: LngLat | null) {
  if (!map) return
  if (!p) {
    pin?.remove()
    pin = null
    return
  }
  if (!pin) {
    pin = new Marker({ color: (dark.value ? brand.dark : brand.light).primary, draggable: true })
    pin.getElement().dataset.testid = 'stop-pin'
    pin.on('dragend', () => {
      const ll = pin?.getLngLat()
      if (ll) point.value = [ll.lng, ll.lat]
    })
    pin.setLngLat(p).addTo(map)
  }
  else pin.setLngLat(p)
}

/** Centres the map on a position (the chosen stop, a pin). */
function show(p: LngLat) {
  // A view chosen on purpose: the first data no longer fits all stops.
  fitted = true
  // Moving now: not idle until the move has ended (the flag may be stale).
  idle.value = false
  map?.easeTo({ center: p, zoom: Math.max(map.getZoom(), 15), duration: 300 })
}
/** For a map in a dialog: measure again once the dialog is open. */
function resize() {
  map?.resize()
}
defineExpose({ show, fitAll, resize })

onMounted(() => {
  if (!container.value) return
  setWorkerUrl(workerUrl)
  try {
    loadedStyleUrl = styleUrl.value
    map = new MapLibreMap({
      container: container.value,
      style: loadedStyleUrl,
      center: point.value ?? [135.19, 34.7],
      zoom: 12,
      attributionControl: { compact: true },
      // A page left open should not fetch its tiles again as they expire
      // (office#119); new tiles still load when the map moves.
      refreshExpiredTiles: false,
    })
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    map.on('style.load', async () => {
      const m = map
      if (!m) return
      const load = ++styleLoads
      ready = false
      styleLoaded = true
      failed.value = false
      try {
        await addMarkerImages(m, dark.value, () => load === styleLoads, ['bp-stop'])
      }
      catch {
        // Without the marker image the labels and rings still show.
      }
      if (map !== m || load !== styleLoads) return
      ready = true
      render()
    })
    map.on('error', (e) => {
      const source = e as unknown as { sourceId?: string, tile?: unknown }
      if (!styleLoaded && !source.sourceId && !source.tile) failed.value = true
    })
    map.on('click', (e) => {
      // While placing, every click places the pin (also on an existing stop:
      // the dialog then names it).
      if (props.placing) {
        point.value = [e.lngLat.lng, e.lngLat.lat]
        return
      }
      const hit = ready ? map?.queryRenderedFeatures(e.point, { layers: ['stops', 'stops-ring'] }) ?? [] : []
      const id = hit[0]?.properties?.id
      if (typeof id === 'string') emit('select', id)
    })
    map.on('mouseenter', 'stops', (e: MapLayerMouseEvent) => {
      if (!props.placing) e.target.getCanvas().style.cursor = 'pointer'
    })
    map.on('mouseleave', 'stops', (e: MapLayerMouseEvent) => {
      e.target.getCanvas().style.cursor = props.placing ? 'crosshair' : ''
    })
    map.on('movestart', () => {
      idle.value = false
    })
    map.on('idle', () => {
      idle.value = ready
    })
    map.on('moveend', () => {
      const c = map?.getCenter()
      if (c) emit('center', [c.lng, c.lat])
    })
    if (props.placing) map.getCanvas().style.cursor = 'crosshair'
    placePin(point.value)
  }
  catch {
    failed.value = true // e.g. no WebGL
  }
})

watch(() => [props.stops, props.selectedId, props.marked, dark.value], render, { deep: true })
watch(point, (p) => {
  placePin(p)
  if (p && map && !map.getBounds().contains(p)) show(p)
})
watch(() => props.placing, (on) => {
  if (map) map.getCanvas().style.cursor = on ? 'crosshair' : ''
})
watch(() => props.selectedId, (id) => {
  const c = props.stops.find(s => s.id === id)?.coordinates
  if (c) show(c)
})

watch(styleUrl, (url) => {
  if (!map || url === loadedStyleUrl) return
  loadedStyleUrl = url
  ready = false
  styleLoaded = false
  styleLoads++
  map.setStyle(url, { diff: false })
})

onBeforeUnmount(() => {
  pin?.remove()
  pin = null
  map?.remove()
  map = null
  ready = false
})
</script>

<template>
  <div class="stop-map rounded border" :style="{ height }">
    <div ref="container" class="w-100 h-100" role="region" :aria-label="t('stops.map')" :data-idle="idle" />
    <div v-if="failed" class="stop-map__error text-body-2 pa-4">{{ t('routes.mapFailed') }}</div>
  </div>
</template>

<style scoped>
.stop-map {
  position: relative;
  overflow: hidden;
}
.stop-map__error {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(var(--v-theme-surface));
}
</style>
