// Staff and their display names (server#32). list_staff() returns the
// operator's staff: owners get everyone with emails, editors everyone without
// other people's emails, drivers only themselves. People who have left are no
// longer staff, but checklist records keep a copy of their name; those copies
// fill the gaps. Unknown people fall back to a short id label.
// Saving one's own name in the account menu bumps ownNameSaved (office#29):
// a page that has loaded names loads them again, so the new name shows
// without a reload.
// The staff list and the names from records are kept between pages
// (office#117, utils/referenceCache); `fresh` reads them again.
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
  const op = useOperator()
  // The last load, to load again the same way when one's own name changes.
  let last: { operatorId: string, opts: { strict?: boolean, pastStaff?: boolean } } | null = null
  // A newer load drops an older load's answer and any refresh's; a newer
  // refresh drops an older one's. A refresh never drops a load's answer:
  // when a load is on its way, the refresh starts after it instead, so its
  // answer is the newest.
  let loadSeq = 0
  let refreshSeq = 0
  let loadsOnTheWay = 0
  let refreshAfterLoad = false
  // A page that has gone sends no more refreshes.
  let active = true
  onScopeDispose(() => { active = false })

  /**
   * Loads the staff list and names. Best effort by default (errors leave the
   * id labels); with `strict`, a failing staff list throws (pages that list
   * staff). With `pastStaff: false`, it skips the checklist records that name
   * people who have left (office#29): for pages that only show current staff,
   * such as drivers and vehicles. With `fresh`, it reads them again instead
   * of taking what another page read in the last minutes (someone new on a
   * shift may have just joined). Resolves to whether the staff list was read
   * and applied.
   */
  async function load(operatorId: string, isStale: () => boolean = () => false, opts: { strict?: boolean, pastStaff?: boolean, fresh?: boolean } = {}): Promise<boolean> {
    last = { operatorId, opts: { strict: opts.strict, pastStaff: opts.pastStaff } }
    if (opts.fresh) forgetReferences(operatorId, ['staff', 'staffRecords'])
    const mine = ++loadSeq
    loadsOnTheWay++
    try {
      const [list, records] = await fetchNames(operatorId, opts)
      if (isStale() || mine !== loadSeq) return false
      if (list.error && opts.strict) throw list.error
      added = new Map()
      apply(list, records)
      return !list.error
    }
    finally {
      loadsOnTheWay--
      if (loadsOnTheWay === 0 && refreshAfterLoad) {
        refreshAfterLoad = false
        void refresh().catch(() => {})
      }
    }
  }

  // Loads again after one's own name changed (office#29). Not with the page's
  // isStale: a page such as Status reloads without loading names, which would
  // make every refresh stale. Best effort: a failure keeps what is shown (a
  // failing list would otherwise empty a staff page).
  async function refresh() {
    if (!last || !active) return
    const { operatorId, opts } = last
    const atLoad = loadSeq
    const mine = ++refreshSeq
    // The layout forgets the staff lists too; this keeps the composable right
    // on its own (two pages mounted read twice, which is rare).
    forgetReferences(operatorId, ['staff'])
    const [list, records] = await fetchNames(operatorId, opts)
    if (op.currentId.value !== operatorId || atLoad !== loadSeq || mine !== refreshSeq) return
    if (list.error || records?.error) return
    apply(list, records)
  }

  function fetchNames(operatorId: string, opts: { pastStaff?: boolean }) {
    return Promise.all([
      cachedAnswer(operatorId, 'staff', () => supabase.rpc('list_staff', { p_operator_id: operatorId })),
      (opts.pastStaff ?? true)
        ? cachedAnswer(operatorId, 'staffRecords', () => supabase
            .from('checklist_record')
            .select('user_id, user_name, checked_at')
            .eq('operator_id', operatorId)
            .not('user_name', 'is', null)
            .order('checked_at', { ascending: false })
            .limit(1000))
        : null,
    ])
  }

  type Answers = Awaited<ReturnType<typeof fetchNames>>
  function apply(list: Answers[0], records: Answers[1]) {
    fromRecords = !records || records.error ? new Map() : namesFromRecords(records.data ?? [])
    staff.value = list.error ? [] : (list.data ?? []) as StaffMember[]
    names.value = merge()
  }

  watch(useOwnNameSaved(), () => {
    if (!last) return
    if (loadsOnTheWay > 0) refreshAfterLoad = true
    else void refresh().catch(() => {})
  })

  /** Adds names from records a page loaded anyway (current staff names still win). */
  function addFrom(records: readonly { user_id: string | null, user_name: string | null, checked_at: string }[]) {
    const merged = new Map(added)
    for (const [id, name] of namesFromRecords(records)) merged.set(id, name)
    added = merged
    names.value = merge()
  }

  // ensureNames (office#143): the operator the names were loaded for, and the
  // people a fresh read was already done for.
  let ensuredFor: string | null = null
  const freshTried = new Set<string>()

  /**
   * Names for these people (Status: the crew on open shifts). Loads once per
   * operator (another page may have read them). Someone still unknown may
   * have just joined, so the names are read fresh once; after a fresh read
   * that worked, the same people never cause another one (someone who has
   * left stays unknown).
   */
  async function ensureNames(operatorId: string, userIds: readonly string[], isStale: () => boolean = () => false): Promise<void> {
    if (ensuredFor !== operatorId) {
      freshTried.clear()
      ensuredFor = operatorId
      await load(operatorId, isStale)
      if (isStale()) return
    }
    if (userIds.some(id => !names.value.has(id) && !freshTried.has(id))) {
      if (await load(operatorId, isStale, { fresh: true })) for (const id of userIds) freshTried.add(id)
    }
  }

  const label = (userId: string | null) => personLabel(userId, names.value, user.value?.sub ?? null, {
    you: t('drivers.you'),
    // Neutral: the person may be an owner or editor (for example "confirmed by").
    driver: t('drivers.staffMember'),
    unknown: t('drivers.unknown'),
  })

  return { names, staff, load, ensureNames, addFrom, label }
}

/**
 * A Supabase answer kept in the reference cache while it has no error. An
 * answer with an error comes back as it is (callers decide what it means)
 * and is not kept.
 */
async function cachedAnswer<R extends { error: unknown }>(operatorId: string, kind: ReferenceKind, read: () => PromiseLike<R>): Promise<R> {
  try {
    return await cachedReference(operatorId, kind, async () => {
      const answer = await read()
      if (answer.error) throw new FailedAnswer(answer)
      return answer
    })
  }
  catch (err) {
    if (err instanceof FailedAnswer) return err.answer as R
    throw err
  }
}

class FailedAnswer extends Error {
  constructor(readonly answer: unknown) {
    super('failed answer')
  }
}
