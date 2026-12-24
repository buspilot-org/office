// The operator's staff cards (server#391) for the Drivers page, read apart
// from the staff list: a server without them, or a failure here, must not
// keep the staff list from showing.
import type { Database } from '~/types/database.types'
import type { StaffCard, StaffCardsState } from '~/utils/staffCard'

export function useStaffCards() {
  const supabase = useSupabaseClient<Database>()
  const op = useOperator()
  const cards = shallowRef<ReadonlyMap<string, StaffCard>>(new Map())
  const state = ref<StaffCardsState>('loading')
  let run = 0
  let loadedFor: string | null = null

  async function load(operatorId: string) {
    const mine = ++run
    // Another operator: its cards are not the ones shown so far.
    if (loadedFor !== operatorId) {
      loadedFor = operatorId
      cards.value = new Map()
      state.value = 'loading'
    }
    const { data, error } = await supabase.rpc('list_staff_cards', { p_operator_id: operatorId })
    if (mine !== run || op.currentId.value !== operatorId) return
    // A failure keeps what is shown: an open dialog may hold a start code.
    if (!error) cards.value = new Map(((data ?? []) as StaffCard[]).map(c => [c.user_id, c]))
    state.value = !error ? 'ready' : sharedPhonesMissing(error) ? 'missing' : 'failed'
  }
  const reload = () => op.currentId.value ? load(op.currentId.value) : undefined

  return { cards, state, load, reload }
}

/** Makes a card or a new start code (staff-card Edge Function). */
export function useMakeStaffCard() {
  const supabase = useSupabaseClient<Database>()
  return async (action: StaffCardAction, operatorId: string, userId: string): Promise<{ made: MadeCard } | { problem: StaffCardProblem }> => {
    try {
      const { data, error } = await supabase.functions.invoke('staff-card', {
        body: { action, operator_id: operatorId, user_id: userId },
      })
      if (error) return { problem: staffCardProblem(await functionAnswer(error), action) }
      const made = parseMadeCard(data, action)
      return made ? { made } : { problem: 'failed' }
    }
    catch {
      return { problem: 'failed' }
    }
  }
}
