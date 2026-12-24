<script setup lang="ts">
// The readable addresses of a public route and its stops (office#212,
// server#71), on the route's page, while the operator has them on: copy one,
// or change its last part (the route's or stop's slug). An earlier address
// keeps working. Switching on and the name are in the settings.
import type { Database } from '~/types/database.types'
import type { LinkNameRow } from '~/utils/readableLink'
import type { SheetKind } from '~/utils/printSheet'

interface Row { kind: SheetKind, id: string, slug: string, name: unknown }

const props = defineProps<{
  routeId: string
  routeName: unknown
  /** The route's stops (each once), in pattern order. */
  stops: { id: string, name: unknown }[]
  visibility: string
  active: boolean
}>()

const { t } = useI18n()
const supabase = useSupabaseClient<Database>()
const config = useRuntimeConfig()
const op = useOperator()
const text = useText()
const notify = useNotify()

const isPublic = computed(() => props.visibility === 'public' && props.active)
const base = computed(() => String(config.public.publicSiteUrl))
const enabled = ref(false)
const name = ref<string | null>(null)
/** The team took the current name away and no earlier one works. */
const refused = ref(false)
const rows = shallowRef<Row[]>([])
const loadError = ref<string | null>(null)
// Each load() gets a number; an answer to an older load is dropped.
let generation = 0
/** The operator of the last load. */
let id0: string | null = null

const editing = ref<Row | null>(null)
const typed = ref('')
const problem = ref<string | null>(null)
const busy = ref(false)

async function load() {
  const gen = ++generation
  loadError.value = null
  // Another operator's name must not stand next to this route.
  if (id0 !== op.currentId.value) {
    enabled.value = false
    name.value = null
    rows.value = []
  }
  const id = op.currentId.value
  id0 = id
  if (!id || !isPublic.value) {
    enabled.value = false
    return
  }
  const link = await supabase.from('readable_link').select('enabled, name').eq('operator_id', id).maybeSingle()
  if (gen !== generation) return
  if (link.error) {
    loadError.value = link.error.message
    return
  }
  enabled.value = link.data?.enabled ?? false
  if (!enabled.value) return
  const stopIds = props.stops.map(s => s.id)
  const [names, route, stops] = await Promise.all([
    supabase.from('readable_link_name').select('name, state, created_at').eq('operator_id', id),
    supabase.from('route').select('slug').eq('operator_id', id).eq('id', props.routeId).maybeSingle(),
    stopIds.length ? supabase.from('stop').select('id, slug').eq('operator_id', id).in('id', stopIds) : Promise.resolve({ data: [], error: null }),
  ])
  if (gen !== generation) return
  const error = names.error ?? route.error ?? stops.error
  if (error) {
    loadError.value = error.message
    return
  }
  name.value = workingName(link.data?.name ?? null, (names.data ?? []) as LinkNameRow[])
  refused.value = names.data?.find(n => n.name === link.data?.name)?.state === 'refused'
  const slugs = new Map((stops.data ?? []).map(s => [s.id, s.slug]))
  rows.value = [
    ...(route.data ? [{ kind: 'route' as const, id: props.routeId, slug: route.data.slug, name: props.routeName }] : []),
    ...props.stops.flatMap(s => slugs.has(s.id) ? [{ kind: 'stop' as const, id: s.id, slug: slugs.get(s.id)!, name: s.name }] : []),
  ]
}
watch(() => [props.routeId, props.stops.map(s => s.id).join(','), op.currentId.value, isPublic.value], load, { immediate: true })

const address = (row: Row, slug = row.slug) => readableAddress(base.value, row.kind, name.value ?? '', slug)
const rowName = (row: Row) => text(row.kind === 'route' ? props.routeName : row.name)
const clean = computed(() => cleanLinkWord(typed.value))
const errorText = computed(() => problem.value ?? (typed.value.trim() !== '' && !isLinkSlug(clean.value) ? t('readableLinks.slugInvalid') : null))
watch(typed, () => {
  problem.value = null
})

async function copy(row: Row) {
  try {
    await navigator.clipboard.writeText(readableUrl(base.value, row.kind, name.value!, row.slug))
    notify.success(t('readableLinks.copied'))
  }
  catch {
    notify.problem(t('readableLinks.copyFailed'))
  }
}

function edit(row: Row) {
  editing.value = row
  typed.value = row.slug
  problem.value = null
}

/** Not the Enter that ends a Japanese conversion. */
function onEnter(e: KeyboardEvent) {
  if (!e.isComposing) save()
}

async function save() {
  const row = editing.value
  if (!row || busy.value || !isLinkSlug(clean.value)) return
  if (clean.value === row.slug) {
    editing.value = null
    return
  }
  busy.value = true
  const { data, error } = await supabase.from(row.kind).update({ slug: clean.value }).eq('id', row.id).select('id').maybeSingle()
  busy.value = false
  // The person left this page or operator meanwhile.
  if (editing.value !== row) return
  if (error?.code === '23505') {
    // Another route or stop of the same operator has it, or had it.
    problem.value = t('readableLinks.slugTaken')
    return
  }
  if (error || !data) return notify.error(error ?? t('readableLinks.notSaved'))
  editing.value = null
  notify.success(t('common.saved'))
  await load()
}
</script>

<template>
  <v-card v-if="isPublic && (enabled || loadError)" border flat class="mt-6" data-testid="readable-addresses">
    <v-card-title class="text-subtitle-1">{{ t('readableLinks.title') }}</v-card-title>
    <v-card-text>
      <v-alert v-if="loadError" type="error" variant="tonal" density="compact">{{ t('common.loadFailed', { message: loadError }) }}</v-alert>
      <p v-else-if="!name" data-testid="readable-addresses-waiting">{{ t(refused ? 'readableLinks.noneRefused' : 'readableLinks.noneYet') }}</p>
      <template v-else>
        <p class="mb-2">{{ t('readableLinks.cardIntro') }}</p>
        <v-list density="compact" class="py-0">
          <v-list-item v-for="row in rows" :key="`${row.kind}-${row.id}`" class="px-0" :data-testid="`readable-${row.id}`">
            <v-list-item-title>{{ rowName(row) }}</v-list-item-title>
            <v-list-item-subtitle class="text-break" style="-webkit-line-clamp: unset">{{ address(row) }}</v-list-item-subtitle>
            <template #append>
              <v-btn icon="mdi-content-copy" size="small" variant="text" :aria-label="t('readableLinks.copy', { name: rowName(row) })" :title="t('readableLinks.copy', { name: rowName(row) })" data-testid="readable-copy" @click="copy(row)" />
              <v-btn icon="mdi-pencil" size="small" variant="text" :aria-label="t('readableLinks.change', { name: rowName(row) })" :title="t('readableLinks.change', { name: rowName(row) })" data-testid="readable-edit" @click="edit(row)" />
            </template>
          </v-list-item>
        </v-list>
      </template>
    </v-card-text>

    <v-dialog :model-value="!!editing" max-width="480" :persistent="busy" @update:model-value="editing = null">
      <v-card v-if="editing" :title="t('readableLinks.changeTitle', { name: rowName(editing) })">
        <v-card-text>
          <v-text-field
            v-model="typed"
            :label="t('readableLinks.slug')"
            :hint="t('readableLinks.slugHint')"
            persistent-hint
            :error-messages="errorText ? [errorText] : []"
            maxlength="63"
            autocapitalize="none"
            autocomplete="off"
            spellcheck="false"
            autofocus
            :readonly="busy"
            data-testid="readable-slug"
            @keydown.enter="onEnter"
          />
          <p class="text-body-2 text-break mt-2">{{ address(editing, isLinkSlug(clean) ? clean : editing.slug) }}</p>
          <p class="text-body-2 mt-2">{{ t('readableLinks.changeKeeps') }}</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" :disabled="busy" @click="editing = null">{{ t('common.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="busy" :disabled="!isLinkSlug(clean)" data-testid="readable-slug-save" @click="save">{{ t('common.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>
