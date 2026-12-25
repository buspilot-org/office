<script setup lang="ts">
// MapLibre map of one route pattern: the shape with direction chevrons and
// the stops in pattern order, the first and last stop with their own markers
// and 「始発」/「終点」 (brand README, Map markers). A stop served twice gets
// one marker with both sequence numbers.
import { useTheme } from 'vuetify'
import { Map as MapLibreMap, NavigationControl, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl'
// MapLibre finds its worker next to its own module file, which moves when
// bundled. Point it at the worker file that Vite emits as an asset.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import type { LngLat } from '~/utils/wkb'
import { bbox } from '~/utils/wkb'
import { routeColor } from '~/utils/color'
import brand from '~/assets/brand/colors.json'
import { stopMarkers, type RouteStop } from '~/utils/routeEnds'
import { addMarkerImages, arrowImage } from '~/utils/mapImages'
import { DEFAULT_MAP_STYLE_URL, MAP_FONT_BOLD, MAP_FONT_REGULAR, mapStyleUrl } from '~/utils/mapStyle'

export type MapStop = RouteStop


const props = withDefaults(defineProps<{
  line: LngLat[] | null
  stops: MapStop[]
  /** The route's own colour (hex without #); without one, the theme's primary. */
  color?: string | null
  height?: string
  /** Free pixels left and right of the route, for labels that must be readable. */
  sideRoom?: number
}>(), { color: null, height: '420px', sideRoom: 48 })

const { t, locale } = useI18n()
const config = useRuntimeConfig()
const theme = useTheme()
const container = ref<HTMLDivElement | null>(null)
const failed = ref(false)
let map: MapLibreMap | null = null
// Set once a style and our marker images are in. isStyleLoaded() is also
// false while tiles load, which would drop updates.
let ready = false
// Counts styles, so the work for one that was replaced stops.
let styleLoads = 0
// False from setStyle until its style.load: an error then is the style's.
let styleLoaded = false

// Vuetify has already resolved Auto to the browser's light or dark.
const dark = computed(() => theme.global.current.value.dark)
const styleUrl = computed(() => mapStyleUrl(String(config.public.mapStyleUrl || DEFAULT_MAP_STYLE_URL), locale.value, dark.value))
let loadedStyleUrl = ''

function stopFeatures() {
  const markers = stopMarkers(props.stops, {
    start: t('routes.start'),
    destination: t('routes.destination'),
    loop: t('routes.startAndDestination'),
  })
  return {
    type: 'FeatureCollection' as const,
    features: markers.map(m => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: m.coordinates },
      // The loop pill is wider: its label sits further out on the sides.
      properties: { label: m.label, icon: m.icon, z: m.z, end: m.end !== null, side: m.end === 'loop' && (m.side === 'left' || m.side === 'right') ? `${m.side}-wide` : m.side },
    })),
  }
}

function lineFeature() {
  return {
    type: 'FeatureCollection' as const,
    features: props.line && props.line.length > 1
      ? [{ type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: props.line }, properties: {} }]
      : [],
  }
}

function fit() {
  if (!map) return
  const box = bbox([...(props.line ?? []), ...props.stops.flatMap(s => s.coordinates ? [s.coordinates] : [])])
  if (box) map.fitBounds(box, { padding: { top: 48, bottom: 48, left: props.sideRoom, right: props.sideRoom }, maxZoom: 16, duration: 0 })
}

function render() {
  if (!map || !ready) return
  // Brand README, Map markers: routes in primary (per theme) unless they
  // have their own colour; casing and label halo in white on a light map,
  // in the background colour on a dark one.
  const colors = dark.value ? brand.dark : brand.light
  const color = props.color && routeColor(props.color) === props.color ? `#${props.color}` : colors.primary
  const casing = dark.value ? brand.dark.background : '#FFFFFF'
  const arrow = arrowImage(color)
  const line = map.getSource('route-line') as GeoJSONSource | undefined
  const stops = map.getSource('route-stops') as GeoJSONSource | undefined
  if (line && stops) {
    line.setData(lineFeature())
    stops.setData(stopFeatures())
    map.setPaintProperty('route-line', 'line-color', color)
    map.setLayoutProperty('route-arrows', 'icon-image', arrow)
    map.setPaintProperty('route-casing', 'line-color', casing)
    map.setPaintProperty('route-stop-labels', 'text-color', colors.text)
    map.setPaintProperty('route-stop-labels', 'text-halo-color', casing)
  }
  else {
    map.addSource('route-line', { type: 'geojson', data: lineFeature() })
    map.addSource('route-stops', { type: 'geojson', data: stopFeatures() })
    // Brand README, Map markers: the route 6 px wide with a 2 px casing.
    map.addLayer({ id: 'route-casing', type: 'line', source: 'route-line', paint: { 'line-color': casing, 'line-width': 10 }, layout: { 'line-join': 'round', 'line-cap': 'round' } })
    map.addLayer({ id: 'route-line', type: 'line', source: 'route-line', paint: { 'line-color': color, 'line-width': 6 }, layout: { 'line-join': 'round', 'line-cap': 'round' } })
    // Direction of travel: a chevron every 120 px, rotated with the line. It
    // gives way to the stop markers (collision), so none is drawn through a stop.
    // White or dark by contrast with the route colour (office#46).
    map.addLayer({
      id: 'route-arrows',
      type: 'symbol',
      source: 'route-line',
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 120, 'icon-image': arrow, 'icon-rotation-alignment': 'map', 'icon-keep-upright': false },
    })
    // Stops always show: icon-allow-overlap on purpose (the brand README
    // leaves it off so stops block chevrons, which still holds: without
    // ignore-placement they still enter the collision index, and they are
    // placed before the chevrons below them). The first and last stop are
    // drawn above the others.
    map.addLayer({
      id: 'route-stops',
      type: 'symbol',
      source: 'route-stops',
      layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'symbol-sort-key': ['get', 'z'] },
    })
    // Labels next to the marker, never inside it; 始発 / 終点 in bold.
    map.addLayer({
      id: 'route-stop-labels',
      type: 'symbol',
      source: 'route-stops',
      layout: {
        'text-field': ['get', 'label'],
        'text-size': 13,
        // The preferred side first (for the ends: away from the route), the
        // others when it collides. Offsets in ems (13 px) from the stop: the
        // 26 px end markers need 1.5 on the sides, the 40 px loop pill 2.
        'text-variable-anchor-offset': ['match', ['get', 'side'],
          'above', ['literal', ['bottom', [0, -1.2], 'left', [1.5, 0], 'right', [-1.5, 0], 'top', [0, 1.2]]],
          'left', ['literal', ['right', [-1.5, 0], 'top', [0, 1.2], 'bottom', [0, -1.2], 'left', [1.5, 0]]],
          'right', ['literal', ['left', [1.5, 0], 'top', [0, 1.2], 'bottom', [0, -1.2], 'right', [-1.5, 0]]],
          'left-wide', ['literal', ['right', [-2, 0], 'top', [0, 1.2], 'bottom', [0, -1.2], 'left', [2, 0]]],
          'right-wide', ['literal', ['left', [2, 0], 'top', [0, 1.2], 'bottom', [0, -1.2], 'right', [-2, 0]]],
          ['literal', ['top', [0, 1.2], 'bottom', [0, -1.2], 'left', [1.5, 0], 'right', [-1.5, 0]]],
        ],
        'text-justify': 'auto',
        'text-max-width': 16,
        // The fonts of the Buspilot style; its glyph host has no others.
        'text-font': ['case', ['get', 'end'], ['literal', [MAP_FONT_BOLD]], ['literal', [MAP_FONT_REGULAR]]],
        'symbol-sort-key': ['-', 1, ['get', 'z']],
      },
      paint: { 'text-color': colors.text, 'text-halo-color': casing, 'text-halo-width': 1.5 },
    })
  }
  fit()
}

onMounted(() => {
  if (!container.value) return
  setWorkerUrl(workerUrl)
  try {
    loadedStyleUrl = styleUrl.value
    map = new MapLibreMap({
      container: container.value,
      style: loadedStyleUrl,
      center: [135.19, 34.7],
      zoom: 12,
      attributionControl: { compact: true },
      // A page left open should not fetch its tiles again as they expire
      // (office#119); new tiles still load when the map moves.
      refreshExpiredTiles: false,
    })
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
    // Every style (the first one, and again when the language or the
    // screen colours change) comes without our layers and marker images.
    map.on('style.load', async () => {
      const m = map
      if (!m) return
      const load = ++styleLoads
      ready = false
      styleLoaded = true
      failed.value = false
      try {
        await addMarkerImages(m, dark.value, () => load === styleLoads)
      }
      catch {
        // A marker that fails to load leaves its stops without an icon; the
        // labels still show.
      }
      if (map !== m || load !== styleLoads) return
      ready = true
      render()
    })
    map.on('error', (e) => {
      // Tile, glyph or image errors are not fatal; a style that does not
      // load (HTTP, network or CSP error) is. Source errors carry sourceId.
      const source = e as unknown as { sourceId?: string, tile?: unknown }
      if (!styleLoaded && !source.sourceId && !source.tile) failed.value = true
    })
  }
  catch {
    failed.value = true // e.g. no WebGL
  }
})

// The locale too: 始発 / 終点 are part of the labels; the screen colours
// for the route colours (also with a style URL without {dark}).
watch(() => [props.line, props.stops, props.color, locale.value, dark.value], render, { deep: true })

// Another language or screen colours: load that style. Our layers are added
// again on its style.load.
watch(styleUrl, (url) => {
  if (!map || url === loadedStyleUrl) return
  loadedStyleUrl = url
  ready = false
  styleLoaded = false
  styleLoads++
  map.setStyle(url, { diff: false })
})

onBeforeUnmount(() => {
  map?.remove()
  map = null
  ready = false
})
</script>

<template>
  <div class="route-map rounded border" :style="{ height }">
    <div ref="container" class="w-100 h-100" role="region" :aria-label="t('routes.map')" />
    <div v-if="failed" class="route-map__error text-body-2 pa-4">{{ t('routes.mapFailed') }}</div>
  </div>
</template>

<style scoped>
.route-map {
  position: relative;
  overflow: hidden;
}
.route-map__error {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgb(var(--v-theme-surface));
}
</style>
