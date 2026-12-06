// Staff and their display names (server#32). list_staff() returns the
// operator's staff: owners get everyone with emails, editors everyone without
// other people's emails, drivers only themselves. People who have left are no
// longer staff, but checklist records keep a copy of their name; those copies
// fill the gaps. Unknown people fall back to a short id label.
// Saving one's own name in the account menu bumps ownNameSaved (office#29):
// a page that has loaded names loads them again, so the new name shows
// without a reload.
import type { Database } from '~/types/database.types'
import type { StaffMember } from '~/utils/drivers'

/** Bumped when the signed-in person saves their own name (account menu). */
export const useOwnNameSaved = () => useState<number>('own-name-saved', () => 0)

export function useStaffNames() {
  const supabase = useSupabaseClient<Database>()
  const user = useSupabaseUser()
  const { t } = useI18n()
  const names = shallowRef<Map<string, string>>(new Map())
  const staff = shallowRef<StaffMember[]>([])
  let fromRecords = new Map<string, string>()
  // Names from records a page loaded anyway (addFrom); kept when the names
  // are loaded again after one's own name changed.
  let added = new Map<string, string>()
  const merge = () => mergeStaffNames(new Map([...fromRecords, ...added]), staff.value)
  // The last load, to load again when one's own name changes. A newer load
  // drops an older load's answer and any refresh's; a refresh never drops a
  // load's answer.
  let last: { operatorId: string, isStale: () => boolean, opts: { strict?: boolean, pastStaff?: boolean } } | null = null
  let loadSeq = 0
  let refreshSeq = 0

  /**
   * Loads the staff list and names. Best effort by default (errors leave the
   * id labels); with `strict`, a failing staff list throws (pages that list
   * staff). With `pastStaff: false`, it skips the checklist records that name
   * people who have left (office#29): for pages that only show current staff,
   * such as drivers and vehicles.
   */
  async function load(operatorId: string, isStale: () => boolean = () => false, opts: { strict?: boolean, pastStaff?: boolean } = {}) {
    await fetchNames(operatorId, isStale, opts, false)
  }

  // refresh: loading again after one's own name changed. Best effort, and a
  // failure keeps what is shown (a failing list would otherwise empty a
  // staff page).
  async function fetchNames(operatorId: string, isStale: () => boolean, opts: { strict?: boolean, pastStaff?: boolean }, refresh: boolean) {
    if (!refresh) last = { operatorId, isStale, opts }
    const myLoad = refresh ? loadSeq : ++loadSeq
    const myRefresh = refresh ? ++refreshSeq : refreshSeq
    const pastStaff = opts.pastStaff ?? true
    const [list, records] = await Promise.all([
      supabase.rpc('list_staff', { p_operator_id: operatorId }),
      pastStaff
        ? supabase
            .from('checklist_record')
            .select('user_id, user_name, checked_at')
            .eq('operator_id', operatorId)
            .not('user_name', 'is', null)
            .order('checked_at', { ascending: false })
            .limit(1000)
        : null,
    ])
    if (isStale() || myLoad !== loadSeq || (refresh && myRefresh !== refreshSeq)) return
    if (refresh && (list.error || records?.error)) return
    if (list.error && opts.strict) throw list.error
    if (!refresh) added = new Map()
    fromRecords = !records || records.error ? new Map() : namesFromRecords(records.data ?? [])
    staff.value = list.error ? [] : (list.data ?? []) as StaffMember[]
    names.value = merge()
  }

  watch(useOwnNameSaved(), () => {
    if (!last) return
    void fetchNames(last.operatorId, last.isStale, last.opts, true).catch(() => {})
  })

  /** Adds names from records a page loaded anyway (current staff names still win). */
  function addFrom(records: readonly { user_id: string | null, user_name: string | null, checked_at: string }[]) {
    const merged = new Map(added)
    for (const [id, name] of namesFromRecords(records)) merged.set(id, name)
    added = merged
    names.value = merge()
  }

  const label = (userId: string | null) => personLabel(userId, names.value, user.value?.sub ?? null, {
    you: t('drivers.you'),
    // Neutral: the person may be an owner or editor (for example "confirmed by").
    driver: t('drivers.staffMember'),
    unknown: t('drivers.unknown'),
  })

  return { names, staff, load, addFrom, label }
}
