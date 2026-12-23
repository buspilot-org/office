<script setup lang="ts">
// A finished trip that offers its driven route as a file (office#34). The
// route is read only when asked for; owners and editors may (RLS). Keyboard
// and screen reader users get a button.
import type { Database } from '~/types/database.types'
import type { RouteFormat } from '~/utils/drivenRoute'

const props = defineProps<{
  tripId: string
  /** The trip: the name in the file, and for screen readers. */
  label: string
  /** What the button shows instead of the trip. */
  text?: string
}>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()
const busy = ref(false)

async function save(format: RouteFormat) {
  // The operator of the list, also if the person switches while it loads.
  const operator = op.operator.value
  if (busy.value || !operator) return
  busy.value = true
  const { data, error } = await supabase
    .from('trip_track')
    // As text (EWKB): as JSON the API leaves out the time of each point.
    .select('service_date, started_at, ended_at, vehicle_name, track::text')
    .eq('operator_id', operator.id)
    .eq('trip_instance_id', props.tripId)
    .maybeSingle()
  busy.value = false
  if (op.currentId.value !== operator.id) return
  if (error) return notify.error(error)
  const points = tryParseTrack(data?.track)
  if (!data || !points) return notify.info(t('drivenRoute.none'))
  const file = drivenRouteFile({
    name: props.label,
    vehicle: data.vehicle_name,
    serviceDate: data.service_date,
    startedAt: data.started_at,
    endedAt: data.ended_at,
    points,
  }, format)
  const start = formatClock(data.started_at, operator.timezone).replace(':', '')
  const name = [operator.slug, data.service_date, start, fileNamePart(data.vehicle_name)].filter(Boolean).join('-')
  downloadText(`${name}.${format}`, file.text, file.type)
}
</script>

<template>
  <v-menu>
    <template #activator="{ props: menu }">
      <v-chip v-bind="menu" size="small" variant="tonal" append-icon="mdi-download" tag="button" type="button" :aria-busy="busy" :aria-label="`${label}: ${t('drivenRoute.menu')}`" data-testid="driven-route">
        {{ text ?? label }}
      </v-chip>
    </template>
    <v-list density="compact">
      <v-list-subheader>{{ t('drivenRoute.menu') }}</v-list-subheader>
      <v-list-item prepend-icon="mdi-map-marker-path" title="GPX" :subtitle="t('drivenRoute.gpx')" data-testid="driven-route-gpx" @click="save('gpx')" />
      <v-list-item prepend-icon="mdi-vector-polyline" title="GeoJSON" :subtitle="t('drivenRoute.geojson')" data-testid="driven-route-geojson" @click="save('geojson')" />
    </v-list>
  </v-menu>
</template>
