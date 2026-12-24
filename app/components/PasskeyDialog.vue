<script setup lang="ts">
// One's own passkeys (office#12): add one on this device, see them, remove
// one. The email code keeps working whatever happens here, so removing the
// last one locks nobody out.
import type { Database } from '~/types/database.types'
import { passkeyChangeRefused, passkeyProblem } from '~/utils/passkey'

interface Passkey { id: string, friendly_name?: string, created_at: string, last_used_at?: string }

const open = defineModel<boolean>({ required: true })

const { t, locale } = useI18n()
const supabase = useSupabaseClient<Database>()

const passkeys = ref<Passkey[] | null>(null)
const loadFailed = ref(false)
const busy = ref<string | null>(null)
const removing = ref<string | null>(null)
const message = ref<{ type: 'success' | 'info' | 'error', text: string } | null>(null)

async function load() {
  loadFailed.value = false
  const { data, error } = await supabase.auth.passkey.list()
  if (error) {
    loadFailed.value = true
    return
  }
  passkeys.value = [...(data ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at))
}

watch(open, (isOpen) => {
  if (!isOpen) return
  passkeys.value = null
  message.value = null
  removing.value = null
  void load()
}, { immediate: true })

function show(error: unknown) {
  if (passkeyChangeRefused(error)) {
    message.value = { type: 'info', text: t('passkey.cardOpen') }
    return
  }
  const problem = passkeyProblem(error)
  message.value = { type: problem === 'cancelled' || problem === 'already' ? 'info' : 'error', text: t(`passkey.addProblems.${problem}`) }
}

async function add() {
  if (busy.value) return
  busy.value = 'add'
  message.value = null
  removing.value = null
  try {
    const { error } = await supabase.auth.registerPasskey()
    if (error) return show(error)
    message.value = { type: 'success', text: t('passkey.added') }
    await load()
  }
  catch (e) {
    show(e)
  }
  finally {
    busy.value = null
  }
}

async function remove(id: string) {
  if (busy.value) return
  busy.value = id
  message.value = null
  const { error } = await supabase.auth.passkey.delete({ passkeyId: id })
  busy.value = null
  removing.value = null
  if (passkeyChangeRefused(error)) show(error)
  else message.value = error ? { type: 'error', text: t('passkey.removeFailed') } : { type: 'success', text: t('passkey.removed') }
  await load()
}

// Auth names a passkey after where it is saved ("iCloud Keychain"), or just "Passkey".
const nameOf = (p: Passkey) => p.friendly_name && p.friendly_name !== 'Passkey' ? p.friendly_name : t('passkey.unnamed')
const day = (iso: string) => new Intl.DateTimeFormat(locale.value === 'ja' ? 'ja-JP' : 'en-GB', { dateStyle: 'medium' }).format(new Date(iso))
const subtitle = (p: Passkey) => p.last_used_at
  ? t('passkey.usedOn', { added: day(p.created_at), used: day(p.last_used_at) })
  : t('passkey.addedOn', { added: day(p.created_at) })
</script>

<template>
  <v-dialog v-model="open" max-width="520">
    <v-card :title="t('passkey.title')" data-testid="passkey-dialog">
      <v-card-text>
        <p class="text-body-2 mb-3">{{ t('passkey.intro') }}</p>
        <v-alert v-if="message" :type="message.type" variant="tonal" density="compact" class="mb-3" data-testid="passkey-message">{{ message.text }}</v-alert>
        <v-alert v-if="loadFailed" type="error" variant="tonal" density="compact" class="mb-3">
          {{ t('passkey.loadFailed') }}
          <template #append><v-btn size="small" variant="text" @click="load">{{ t('common.refresh') }}</v-btn></template>
        </v-alert>
        <v-progress-linear v-else-if="!passkeys" indeterminate class="mb-3" />
        <p v-else-if="!passkeys.length" class="text-body-2 text-medium-emphasis mb-3" data-testid="passkey-none">{{ t('passkey.none') }}</p>
        <v-list v-if="passkeys?.length" density="compact" class="mb-2">
          <template v-for="p in passkeys" :key="p.id">
            <v-list-item :title="nameOf(p)" :subtitle="subtitle(p)" prepend-icon="mdi-key-variant" class="px-0" data-testid="passkey-row">
              <template #append>
                <v-btn
                  v-if="removing !== p.id"
                  size="small"
                  variant="text"
                  :disabled="!!busy"
                  :aria-label="t('passkey.removeNamed', { name: nameOf(p) })"
                  data-testid="passkey-remove"
                  @click="removing = p.id"
                >
                  {{ t('passkey.remove') }}
                </v-btn>
              </template>
            </v-list-item>
            <v-alert v-if="removing === p.id" type="info" variant="tonal" density="compact" class="mb-2">
              {{ t('passkey.removeText') }}
              <div class="d-flex justify-end ga-2 mt-2">
                <v-btn size="small" variant="text" :disabled="busy === p.id" @click="removing = null">{{ t('common.cancel') }}</v-btn>
                <v-btn size="small" color="error" variant="flat" :loading="busy === p.id" data-testid="passkey-remove-confirm" @click="remove(p.id)">{{ t('passkey.remove') }}</v-btn>
              </div>
            </v-alert>
          </template>
        </v-list>
        <v-btn color="primary" variant="flat" block prepend-icon="mdi-plus" :loading="busy === 'add'" :disabled="!!busy || (!passkeys && !loadFailed)" data-testid="passkey-add" @click="add">
          {{ t('passkey.add') }}
        </v-btn>
        <p class="text-caption text-medium-emphasis mt-3 mb-0">{{ t('passkey.ownDeviceOnly') }}</p>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="open = false">{{ t('common.close') }}</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
