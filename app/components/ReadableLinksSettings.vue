<script setup lang="ts">
// Readable links (office#212, server#71) on the settings page, for owners:
// switch them on with a name, change the name, switch them off. The server
// decides (set_readable_links) and gives one answer for a name that cannot
// be had, whatever the reason. The addresses themselves are on each route's
// page (ReadableLinksCard).
import type { Database } from '~/types/database.types'
import type { LinkAnswer, LinkNameRow } from '~/utils/readableLink'

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const config = useRuntimeConfig()
const op = useOperator()
const notify = useNotify()

const link = ref<{ enabled: boolean, name: string | null } | null>(null)
const names = shallowRef<LinkNameRow[]>([])
const typed = ref('')
const problem = ref<string | null>(null)
const busy = ref(false)
const loadFailed = ref(false)
const confirmOff = ref(false)

async function load() {
  link.value = null
  loadFailed.value = false
  problem.value = null
  const id = op.currentId.value
  if (!id) return
  const [l, n] = await Promise.all([
    supabase.from('readable_link').select('enabled, name').eq('operator_id', id).maybeSingle(),
    supabase.from('readable_link_name').select('name, state, created_at').eq('operator_id', id),
  ])
  if (id !== op.currentId.value) return
  if (l.error || n.error) {
    loadFailed.value = true
    return
  }
  names.value = n.data
  // No row: never switched on.
  link.value = l.data ?? { enabled: false, name: null }
  typed.value = link.value.name ?? ''
}
watch(() => op.currentId.value, load, { immediate: true })

const base = computed(() => String(config.public.publicSiteUrl))
const clean = computed(() => cleanLinkWord(typed.value))
const state = computed(() => names.value.find(n => n.name === link.value?.name)?.state ?? null)
const working = computed(() => workingName(link.value?.name ?? null, names.value))
/** Earlier names whose addresses still work, next to the one shown. */
const earlier = computed(() => names.value.filter(n => n.state === 'approved' && n.name !== link.value?.name).map(n => n.name))
const example = computed(() => readableAddress(base.value, 'stop', isLinkName(clean.value) ? clean.value : 'hotel-sakura', 'lobby'))
const canSave = computed(() => isLinkName(clean.value) && !(link.value?.enabled && clean.value === link.value.name))
const errorText = computed(() => problem.value ?? (typed.value.trim() !== '' && !isLinkName(clean.value) ? t('readableLinks.invalid') : null))
watch(typed, () => {
  problem.value = null
})

async function send(enabled: boolean) {
  const id = op.currentId.value
  if (!id || busy.value) return
  busy.value = true
  const { data, error } = await supabase.rpc('set_readable_links', { p_operator_id: id, p_enabled: enabled, ...(enabled ? { p_name: clean.value } : {}) })
  busy.value = false
  confirmOff.value = false
  if (id !== op.currentId.value) return
  if (error) return notify.error(error)
  const answer = data as LinkAnswer
  if (answer === 'no_public_route') {
    problem.value = t('readableLinks.noPublicRoute')
    return
  }
  if (answer === 'invalid' || answer === 'unavailable' || answer === 'too_many') {
    problem.value = answer === 'too_many'
      ? [t('readableLinks.tooMany'), ...(working.value ? [t('readableLinks.tooManyEarlier')] : [])].join(t('readableLinks.space'))
      : t(`readableLinks.${answer}`)
    return
  }
  notify.success(t(answer === 'off' ? 'readableLinks.offDone' : answer === 'waiting' ? 'readableLinks.waitingDone' : 'common.saved'))
  await load()
}
</script>

<template>
  <v-card border flat class="mt-4" :title="t('readableLinks.title')" data-testid="readable-links">
    <v-card-text>
      <v-alert v-if="loadFailed" type="error" variant="tonal" density="compact" data-testid="readable-links-failed">{{ t('searchListing.loadFailed') }}</v-alert>
      <v-progress-linear v-else-if="!link" indeterminate :aria-label="t('retention.loading')" />
      <template v-else>
        <p class="mb-3">{{ t('readableLinks.intro') }}</p>
        <div v-if="link.enabled" data-testid="readable-links-state">
          <v-alert v-if="state === 'approved'" type="success" variant="tonal" density="compact" class="mb-3">{{ t('readableLinks.on') }}</v-alert>
          <v-alert v-else-if="state === 'waiting'" type="info" variant="tonal" density="compact" class="mb-3">
            {{ t('readableLinks.waiting', { name: link.name }) }}
            <template v-if="working">{{ t('readableLinks.waitingEarlier') }}</template>
          </v-alert>
          <v-alert v-else type="warning" variant="tonal" density="compact" class="mb-3">{{ t('readableLinks.takenBack', { name: link.name }) }}</v-alert>
        </div>
        <v-text-field
          v-model="typed"
          :label="t('readableLinks.name')"
          :hint="t('readableLinks.nameHint')"
          persistent-hint
          :error-messages="errorText ? [errorText] : []"
          maxlength="60"
          :readonly="busy"
          autocapitalize="none"
          autocomplete="off"
          spellcheck="false"
          data-testid="readable-link-name"
        />
        <p class="text-body-2 mt-2">{{ t('readableLinks.example') }} <span class="font-weight-medium text-break" data-testid="readable-link-example">{{ example }}</span></p>
        <p v-if="link.enabled && earlier.length > 0" class="text-body-2 mt-2" data-testid="readable-links-earlier">{{ t('readableLinks.earlier', { names: earlier.join(t('readableLinks.comma')) }) }}</p>
        <div class="d-flex flex-wrap ga-2 mt-4">
          <v-btn v-if="link.enabled" variant="text" :disabled="busy" data-testid="readable-links-off" @click="confirmOff = true">{{ t('readableLinks.turnOff') }}</v-btn>
          <v-spacer />
          <v-btn color="primary" variant="flat" :loading="busy" :disabled="!canSave" data-testid="readable-links-save" @click="send(true)">{{ t(link.enabled ? 'readableLinks.rename' : 'readableLinks.turnOn') }}</v-btn>
        </div>
      </template>
    </v-card-text>
    <ConfirmDialog
      v-model="confirmOff"
      :title="t('readableLinks.offTitle')"
      :text="[t('readableLinks.offText'), ...(state === 'refused' ? [] : [t('readableLinks.offAgain')])].join(t('readableLinks.space'))"
      :confirm-label="t('readableLinks.turnOff')"
      confirm-color="primary"
      :busy="busy"
      @confirm="send(false)"
    />
  </v-card>
</template>
