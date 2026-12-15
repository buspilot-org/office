import type { Database } from '~/types/database.types'

type Tables = Database['public']['Tables']
export type StaffRole = Database['public']['Enums']['staff_role_kind']
export type OperatorRow = Pick<
  Tables['operator']['Row'],
  'id' | 'slug' | 'name' | 'timezone' | 'languages' | 'branding' | 'default_visibility' | 'updated_at'
>

export interface OperatorMembership {
  role: StaffRole
  /** May book vehicles without being owner or editor (staff_role.can_book, server#156). */
  canBook: boolean
  operator: OperatorRow
  /**
   * Buspilot support working under an owner's grant (server#189): the end of
   * the grant (ISO time). The role is then editor.
   */
  supportUntil?: string
}

const OPERATOR_COLUMNS = 'id, slug, name, timezone, languages, branding, default_visibility, updated_at'

const STORAGE_KEY = 'buspilot_operator'

function readStoredId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  }
  catch {
    return null
  }
}

function storeId(id: string) {
  try {
    localStorage.setItem(STORAGE_KEY, id)
  }
  catch {
    // Private mode or blocked storage: the choice just is not remembered.
  }
}

/**
 * The operators the signed-in staff member works for, and the one selected in
 * the header. Roles come from `staff_role` (RLS: own rows only for drivers).
 */
export function useOperator() {
  const supabase = useSupabaseClient<Database>()
  const memberships = useState<OperatorMembership[] | null>('operator-memberships', () => null)
  const currentId = useState<string | null>('operator-current', () => null)
  const loadedFor = useState<string | null>('operator-loaded-for', () => null)

  const current = computed(() => memberships.value?.find(m => m.operator.id === currentId.value) ?? null)
  const operator = computed(() => current.value?.operator ?? null)
  const role = computed<StaffRole | null>(() => current.value?.role ?? null)
  const canEdit = computed(() => role.value === 'owner' || role.value === 'editor')
  const isOwner = computed(() => role.value === 'owner')
  // Working as Buspilot support for the selected operator: until when.
  const supportUntil = computed(() => current.value?.supportUntil ?? null)
  // Vehicle bookings: owners, editors and staff with can_book (private.can_book).
  const canBook = computed(() => canEdit.value || !!current.value?.canBook)
  const languages = computed(() => operator.value?.languages ?? ['ja'])
  const timezone = computed(() => operator.value?.timezone ?? 'Asia/Tokyo')

  async function load(userId: string, force = false) {
    if (!force && loadedFor.value === userId && memberships.value) return
    // Another person signed in (a session that ran out, a sign-out in
    // another tab): nothing read for the one before stays (office#117).
    if (loadedFor.value !== userId) forgetReferences()
    const { data, error } = await supabase
      .from('staff_role')
      .select(`role, can_book, operator:operator_id (${OPERATOR_COLUMNS})`)
      .eq('user_id', userId)
    if (error) throw error
    const list: OperatorMembership[] = (data ?? [])
      .filter(r => r.operator)
      .map(r => ({ role: r.role, canBook: r.can_book, operator: r.operator as OperatorRow }))
    list.push(...await supportMemberships(list.map(m => m.operator.id)))
    memberships.value = list.sort((a, b) => a.operator.slug.localeCompare(b.operator.slug))
    loadedFor.value = userId
    const stored = readStoredId()
    const ids = memberships.value.map(m => m.operator.id)
    currentId.value = stored && ids.includes(stored) ? stored : (ids[0] ?? null)
  }

  // Operators a Buspilot support account may edit now (server#189). Best
  // effort: empty for everyone else, and on a server without the function.
  async function supportMemberships(staffOf: string[]): Promise<OperatorMembership[]> {
    const { data: grants, error } = await supabase.rpc('my_support_operators')
    if (error || !grants?.length) return []
    const until = new Map(grants.map(g => [g.operator_id, g.valid_until]))
    const ids = [...until.keys()].filter(id => !staffOf.includes(id))
    if (ids.length === 0) return []
    const { data: rows, error: err } = await supabase.from('operator').select(OPERATOR_COLUMNS).in('id', ids)
    if (err) return []
    return (rows ?? []).map(o => ({ role: 'editor' as const, canBook: true, operator: o as OperatorRow, supportUntil: until.get(o.id) }))
  }

  /**
   * Re-reads a support account's grants (office#96): an owner may end or
   * renew one while Office is open. Ended ones drop out; the selection moves
   * on if the selected operator is gone.
   */
  async function refreshSupport() {
    const list = memberships.value
    if (!list || !list.some(m => m.supportUntil)) return
    const staff = list.filter(m => !m.supportUntil)
    const support = await supportMemberships(staff.map(m => m.operator.id))
    memberships.value = [...staff, ...support].sort((a, b) => a.operator.slug.localeCompare(b.operator.slug))
    const ids = memberships.value.map(m => m.operator.id)
    if (!currentId.value || !ids.includes(currentId.value)) currentId.value = ids[0] ?? null
  }

  function select(id: string) {
    if (memberships.value?.some(m => m.operator.id === id)) {
      currentId.value = id
      storeId(id)
    }
  }

  /** Replaces the cached operator row after the owner saved settings. */
  function updateOperator(row: OperatorRow) {
    if (!memberships.value) return
    memberships.value = memberships.value.map(m => (m.operator.id === row.id ? { ...m, operator: row } : m))
  }

  function reset() {
    // Signed out: nothing read for this account stays (office#117).
    forgetReferences()
    memberships.value = null
    currentId.value = null
    loadedFor.value = null
  }

  return {
    memberships,
    currentId,
    operator,
    role,
    canEdit,
    isOwner,
    supportUntil,
    canBook,
    languages,
    timezone,
    load,
    refreshSupport,
    select,
    updateOperator,
    reset,
  }
}
