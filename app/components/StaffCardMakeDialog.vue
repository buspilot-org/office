<script setup lang="ts">
// Make and print staff cards for one or several drivers (server#391). First
// who gets one; then the cards are made one after the other, and this dialog
// shows the start codes and the sheets to print. The card secrets live only
// in this dialog's memory while it is open (the server keeps hashes):
// "Print" works again and again until it closes, and after that a new print
// is a new card. Printing only, no download: a card is a key.
import type { CardDriver, MadeCard, PrintedCard, StaffCardProblem } from '~/utils/staffCard'

const props = defineProps<{ drivers: CardDriver[], preselected: string[] }>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ changed: [] }>()

const { t } = useI18n()
const op = useOperator()
const nuxtApp = useNuxtApp()
const makeStaffCard = useMakeStaffCard()

const chosen = ref<string[]>([])
const progress = ref<{ n: number, total: number } | null>(null)
// `name` is for the screen (with a short ID if two have the same name),
// `printName` for the card.
const made = shallowRef<{ userId: string, name: string, printName: string, card: MadeCard }[]>([])
const failed = shallowRef<{ userId: string, name: string, problem: StaffCardProblem }[]>([])
const operatorName = ref('')
const first = ref(0)
const closeDialog = ref(false)
const step = useTemplateRef<HTMLElement>('step')
const busy = computed(() => progress.value !== null)
const done = computed(() => made.value.length > 0)

let stopPrinting: (() => void) | null = null
function forget() {
  stopPrinting?.()
  made.value = []
  failed.value = []
  closeDialog.value = false
}
watch(open, (isOpen) => {
  forget()
  first.value = 0
  chosen.value = isOpen ? props.preselected.filter(id => props.drivers.some(d => d.userId === id && d.card.can_make)) : []
}, { immediate: true })
// Another operator, or the page goes: nothing of the cards stays.
let active = true
watch(op.currentId, () => { open.value = false })
onBeforeUnmount(() => {
  active = false
  forget()
})

const hasCard = (d: CardDriver) => d.card.state !== 'none'
const withoutCard = computed(() => props.drivers.filter(d => d.card.can_make && !hasCard(d)).map(d => d.userId))
// Two drivers of the same name are told apart by their short ID, as in the list.
const labelOf = (d: CardDriver) => props.drivers.some(o => o.userId !== d.userId && o.name === d.name)
  ? `${d.name} (${t('staff.id', { id: shortId(d.userId) })})`
  : d.name
const notes = (d: CardDriver) => !d.card.can_make
  ? [t('staffCards.notYetShort')]
  : [hasCard(d) ? t('staffCards.replaces') : '', d.named ? '' : t('staffCards.noName', { name: d.name })].filter(Boolean)
const someInShift = computed(() => props.drivers.some(d => chosen.value.includes(d.userId) && d.inShift && hasCard(d)))

async function make() {
  const operatorId = op.currentId.value
  // In the order of the staff list. Copied: the list may be read again meanwhile.
  const people = props.drivers.filter(d => chosen.value.includes(d.userId)).map(d => ({ userId: d.userId, name: labelOf(d), printName: d.name }))
  if (!operatorId || people.length === 0 || busy.value) return
  failed.value = []
  operatorName.value = pickText(op.operator.value?.name, 'ja', op.languages.value)
  progress.value = { n: 1, total: people.length }
  // The cards are printed in Japanese; messages load lazily per locale.
  await nuxtApp.$i18n.loadLocaleMessages('ja').catch(() => {})
  const cards: typeof made.value = []
  const problems: typeof failed.value = []
  let stop: StaffCardProblem | null = null
  for (const [i, person] of people.entries()) {
    // Signed out or no longer allowed: the others would fail the same way.
    if (stop) {
      problems.push({ ...person, problem: stop })
      continue
    }
    progress.value = { n: i + 1, total: people.length }
    const result = await makeStaffCard('make_card', operatorId, person.userId)
    if (!active || !open.value || op.currentId.value !== operatorId) break
    if ('made' in result) cards.push({ ...person, card: result.made })
    else {
      problems.push({ ...person, problem: result.problem })
      if (result.problem === 'notAllowed' || result.problem === 'notSignedIn') stop = result.problem
    }
  }
  progress.value = null
  if (!active || !open.value || op.currentId.value !== operatorId) return
  made.value = cards
  failed.value = problems
  emit('changed')
  await nextTick()
  step.value?.focus()
}

const printed = computed<PrintedCard[]>(() => made.value.map(m => ({ name: m.printName, cardNumber: m.card.cardNumber, secret: m.card.secret! })))
const sheets = computed(() => cardSheets(printed.value, first.value))
const places = computed(() => Array.from({ length: CARDS_PER_SHEET }, (_, i) => ({
  value: i,
  title: t('staffCards.place', { n: i + 1, row: Math.floor(i / 2) + 1, side: t(i % 2 === 0 ? 'staffCards.left' : 'staffCards.right') }),
})))

// Also for the browser's own print command: the sheets, never this dialog
// with the start codes in it.
function preparePrint() {
  if (stopPrinting || !done.value) return
  const page = document.createElement('style')
  page.textContent = '@page { size: 210mm 297mm; margin: 0; }'
  document.head.appendChild(page)
  document.body.classList.add('printing-sheet')
  stopPrinting = () => {
    document.body.classList.remove('printing-sheet')
    page.remove()
    window.removeEventListener('afterprint', stopPrinting!)
    stopPrinting = null
  }
  window.addEventListener('afterprint', stopPrinting)
}
function print() {
  // Left over when a browser did not say that it was done.
  stopPrinting?.()
  preparePrint()
  window.print()
}
onMounted(() => window.addEventListener('beforeprint', preparePrint))
onBeforeUnmount(() => window.removeEventListener('beforeprint', preparePrint))
useLeaveGuard(() => busy.value || done.value)

function requestClose() {
  // While cards are being made, closing would lose them.
  if (busy.value) return
  if (done.value) closeDialog.value = true
  else open.value = false
}
</script>

<template>
  <v-dialog :model-value="open" max-width="860" scrollable persistent @update:model-value="requestClose">
    <v-card v-if="!done" :title="t('staffCards.makeSeveral')" data-testid="staff-card-choose">
      <v-card-text>
        <p class="text-body-2 mb-3">{{ t('staffCards.choose') }}</p>
        <v-alert v-for="f in failed" :key="f.userId" type="error" variant="tonal" density="compact" class="mb-2" data-testid="staff-card-failed">
          <strong>{{ f.name }}</strong><br>{{ t(`staffCards.problems.${f.problem}`) }}
        </v-alert>
        <v-btn v-if="withoutCard.length > 1" size="small" variant="text" class="mb-2" :disabled="busy" data-testid="staff-card-choose-all" @click="chosen = [...withoutCard]">{{ t('staffCards.chooseAll') }}</v-btn>
        <v-checkbox
          v-for="d in drivers"
          :key="d.userId"
          v-model="chosen"
          :value="d.userId"
          :label="labelOf(d)"
          :disabled="busy || !d.card.can_make"
          :messages="notes(d).join(' ')"
          :hide-details="notes(d).length === 0"
          indent-details
          density="compact"
          color="primary"
          data-testid="staff-card-driver"
          :data-user-id="d.userId"
        />
        <p v-if="drivers.length === 0" class="text-body-2">{{ t('staffCards.noDrivers') }}</p>
        <v-alert v-if="someInShift" type="warning" variant="tonal" density="compact" class="mt-3" data-testid="staff-card-in-shift">{{ t('staffCards.inShift') }}</v-alert>
        <p v-if="progress" class="text-body-2 mt-3" role="status" data-testid="staff-card-progress">{{ t('staffCards.making', progress) }}</p>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" :disabled="busy" @click="requestClose">{{ t('common.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="busy" :disabled="chosen.length === 0" data-testid="staff-card-make-chosen" @click="make">{{ t('staffCards.makeCount', { n: chosen.length }, chosen.length) }}</v-btn>
      </v-card-actions>
    </v-card>

    <v-card v-else :title="t('staffCards.result')" data-testid="staff-card-result">
      <v-card-text>
        <div ref="step" tabindex="-1" class="step">
          <v-alert type="warning" variant="tonal" density="compact" class="mb-4">{{ t('staffCards.resultOnce') }}</v-alert>
          <v-alert v-for="f in failed" :key="f.userId" type="error" variant="tonal" density="compact" class="mb-2" data-testid="staff-card-failed">
            <strong>{{ f.name }}</strong><br>{{ t(`staffCards.problems.${f.problem}`) }}
          </v-alert>
          <div class="d-flex flex-wrap ga-6">
            <StaffCardCodes :codes="made" class="column" />
            <section class="column">
              <h3 class="text-subtitle-1 font-weight-bold mb-1">{{ t('staffCards.sheetTitle') }}</h3>
              <p class="text-body-2 mb-3">{{ t('staffCards.sheetText') }}</p>
              <v-select v-model="first" :items="places" :label="t('staffCards.firstPlace')" :hint="t('staffCards.firstPlaceHint')" persistent-hint class="mb-3" data-testid="staff-card-place" />
              <div class="text-caption text-medium-emphasis mb-1" data-testid="staff-card-sheets">{{ t('staffCards.sheets', { n: sheets.length }, sheets.length) }}</div>
              <div class="previews" role="group" :aria-label="t('staffCards.previewLabel')" data-testid="staff-card-preview">
                <div v-for="(s, i) in sheets" :key="i" class="preview"><StaffCardSheet :places="s" :operator-name="operatorName" outline /></div>
              </div>
              <p class="text-body-2 mt-3 mb-0">{{ t('staffCards.noPdf') }}</p>
            </section>
          </div>
        </div>
      </v-card-text>
      <v-card-actions>
        <v-btn prepend-icon="mdi-printer" variant="tonal" data-testid="staff-card-print" @click="print">{{ t('staffCards.print') }}</v-btn>
        <v-spacer />
        <v-btn color="primary" variant="flat" data-testid="staff-card-done" @click="requestClose">{{ t('common.done') }}</v-btn>
      </v-card-actions>
    </v-card>

    <Teleport v-if="done" to="body">
      <div class="print-sheet print-sheet--cards" data-testid="staff-card-print-sheet">
        <StaffCardSheet v-for="(s, i) in sheets" :key="i" :places="s" :operator-name="operatorName" />
      </div>
    </Teleport>

    <ConfirmDialog v-model="closeDialog" :title="t('staffCards.closeTitle')" :text="t('staffCards.closeText')" :confirm-label="t('staffCards.closeConfirm')" :cancel-label="t('staffCards.keep')" confirm-color="primary" @confirm="open = false" />
  </v-dialog>
</template>

<style scoped>
.step:focus {
  outline: none;
}
.column {
  flex: 1 1 300px;
  min-width: 0;
}
/* The A4 sheet at 0.38 of its size (210 × 297 mm). */
.previews {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.preview {
  width: calc(210mm * 0.38);
  height: calc(296.5mm * 0.38);
  overflow: hidden;
  box-shadow: 0 1px 6px rgb(0 0 0 / 25%);
}
.preview > * {
  transform: scale(0.38);
  transform-origin: 0 0;
}
</style>
