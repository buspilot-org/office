<script setup lang="ts">
// Asks before an extra (live) trip is cancelled, or ended when it is already
// running (office#228). Cancelling is only for a trip that has not started;
// a running one is ended by its crew in Crew, or here by owners and editors
// (a bus with an installed tracker may have no crew signed in, and a running
// trip keeps its bus from starting the next one). `trip` null: closed.
import type { Database } from '~/types/database.types'

const trip = defineModel<{ id: string, status: string } | null>({ required: true })
const props = defineProps<{ name: string }>()
/** Done, or found changed by somebody else: read the trips again. */
const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const op = useOperator()
const notify = useNotify()
const endTrip = useEndTrip()

const open = computed({ get: () => !!trip.value, set: (v) => { if (!v) trip.value = null } })
const busy = ref(false)

// The last trip asked about: its text stays while the dialog closes.
const shown = ref({ name: '', running: false })
watch(trip, (i) => { if (i) shown.value = { name: props.name, running: i.status === 'active' } }, { immediate: true })

/**
 * Drivers may cancel an extra trip of their own bus ahead of time;
 * end_trip_early takes them only during a shift on it. So the row is changed
 * directly, only while the trip has not started. Who did it is not recorded.
 */
async function cancelAsDriver(id: string) {
  const { data, error } = await supabase.from('trip_instance').update({ status: 'cancelled' }).eq('id', id).eq('status', 'planned').select('id')
  if (error) return { error }
  return { outcome: data.length > 0 ? 'cancelled' as const : 'changed' as const }
}

async function confirm() {
  const id = trip.value?.id
  if (!id || busy.value) return
  const running = shown.value.running
  busy.value = true
  try {
    const { outcome, error } = running || op.canEdit.value ? await endTrip(id, !running) : await cancelAsDriver(id)
    if (error) return notify.error(error)
    if (outcome === 'cancelled') notify.success(t('live.cancelled'))
    else if (outcome === 'ended') notify.success(t('live.ended'))
    else if (outcome === 'alreadyCancelled') notify.info(t(running ? 'live.alreadyEnded' : 'today.cancelAlready'))
    else if (outcome === 'alreadyEnded') notify.info(t('live.alreadyEnded'))
    else notify.info(t(running ? 'live.endChanged' : 'today.cancelChanged'))
    if (trip.value?.id === id) trip.value = null
    emit('changed')
  }
  finally {
    busy.value = false
  }
}
</script>

<template>
  <ConfirmDialog
    v-model="open"
    :title="t(shown.running ? 'live.endTitle' : 'live.cancelTitle')"
    :confirm-label="t(shown.running ? 'live.end' : 'live.cancel')"
    :cancel-label="t('today.goBack')"
    :busy="busy"
    @confirm="confirm"
  >
    <v-card-text data-testid="end-live-trip-dialog">
      <template v-if="shown.running">
        <p class="mb-2">{{ t('live.endText', { title: shown.name }) }}</p>
        <p class="mb-2">{{ t('live.endRiders') }}</p>
        <p class="mb-2">{{ t('live.endCrew') }}</p>
        <p>{{ t('live.endFinal') }}</p>
      </template>
      <p v-else>{{ t('live.cancelText', { title: shown.name }) }}</p>
    </v-card-text>
  </ConfirmDialog>
</template>
