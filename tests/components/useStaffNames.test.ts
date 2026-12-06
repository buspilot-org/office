import { describe, expect, it, vi } from 'vitest'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'

const OP = 'd0000000-0000-4000-8000-000000000001'

const staff = [{ user_id: 'u1', role: 'driver', display_name: 'Aoki', email: null, signed_in: true, can_rename: false, is_me: false }]
const records = [{ user_id: 'gone', user_name: 'Former driver', checked_at: '2026-12-01T00:00:00Z' }]
const from = vi.fn()
const rpc = vi.fn(() => Promise.resolve({ data: staff, error: null }))
mockNuxtImport('useSupabaseClient', () => () => ({
  rpc: (...a: unknown[]) => rpc(...a),
  from: (table: string) => {
    from(table)
    const chain: Record<string, unknown> = {}
    for (const op of ['select', 'eq', 'not', 'order', 'limit']) chain[op] = () => chain
    chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: records, error: null }).then(resolve)
    return chain
  },
}))
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))
// useI18n needs a component; the labels are not under test here.
mockNuxtImport('useI18n', () => () => ({ t: (k: string) => k }))

describe('useStaffNames', () => {
  it('names people who have left from checklist records by default', async () => {
    from.mockClear()
    const n = useStaffNames()
    await n.load(OP)
    expect(from).toHaveBeenCalledWith('checklist_record')
    expect(n.names.value.get('gone')).toBe('Former driver')
    expect(n.names.value.get('u1')).toBe('Aoki')
  })

  it('skips the records for pages that show only current staff (office#29)', async () => {
    from.mockClear()
    const n = useStaffNames()
    await n.load(OP, () => false, { pastStaff: false })
    expect(from).not.toHaveBeenCalled()
    expect(rpc).toHaveBeenLastCalledWith('list_staff', { p_operator_id: OP })
    expect(n.names.value.has('gone')).toBe(false)
    expect(n.names.value.get('u1')).toBe('Aoki')
    expect(n.staff.value).toHaveLength(1)
  })
})
