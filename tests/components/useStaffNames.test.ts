import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'

const OP = 'd0000000-0000-4000-8000-000000000001'

const member = (name: string | null) => ({ user_id: 'me', role: 'owner', display_name: name, email: null, signed_in: true, can_rename: true, is_me: true })
const driver = { user_id: 'u1', role: 'driver', display_name: 'Aoki', email: null, signed_in: true, can_rename: false, is_me: false }
const records = [{ user_id: 'gone', user_name: 'Former driver', checked_at: '2026-12-01T00:00:00Z' }]
let staffAnswer: { data: unknown, error: unknown } = { data: [driver], error: null }
const from = vi.fn()
const rpc = vi.fn(() => Promise.resolve(staffAnswer))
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

// Each composable in its own scope, stopped after the test, as a page's
// would be on unmount: otherwise earlier watchers react to later bumps.
const scopes: ReturnType<typeof effectScope>[] = []
function names() {
  const scope = effectScope()
  scopes.push(scope)
  return scope.run(() => useStaffNames())!
}
afterEach(() => scopes.splice(0).forEach(s => s.stop()))

describe('useStaffNames', () => {
  it('names people who have left from checklist records by default', async () => {
    staffAnswer = { data: [driver], error: null }
    from.mockClear()
    const n = names()
    await n.load(OP)
    expect(from).toHaveBeenCalledWith('checklist_record')
    expect(n.names.value.get('gone')).toBe('Former driver')
    expect(n.names.value.get('u1')).toBe('Aoki')
  })

  it('skips the records for pages that show only current staff (office#29)', async () => {
    staffAnswer = { data: [driver], error: null }
    from.mockClear()
    const n = names()
    await n.load(OP, () => false, { pastStaff: false })
    expect(from).not.toHaveBeenCalled()
    expect(rpc).toHaveBeenLastCalledWith('list_staff', { p_operator_id: OP })
    expect(n.names.value.has('gone')).toBe(false)
    expect(n.names.value.get('u1')).toBe('Aoki')
    expect(n.staff.value).toHaveLength(1)
  })

  describe('after one saves their own name (office#29)', () => {
    it('loads the names again, the same way, so the new name shows', async () => {
      staffAnswer = { data: [member('Old'), driver], error: null }
      const n = names()
      await n.load(OP, () => false, { pastStaff: false })
      expect(n.names.value.get('me')).toBe('Old')
      staffAnswer = { data: [member('New'), driver], error: null }
      from.mockClear()
      useOwnNameSaved().value++
      await flushPromises()
      expect(n.names.value.get('me')).toBe('New')
      expect(from).not.toHaveBeenCalled()
    })

    it('keeps the list and names when loading again fails', async () => {
      staffAnswer = { data: [member('Old'), driver], error: null }
      const n = names()
      await n.load(OP, () => false, { strict: true })
      staffAnswer = { data: null, error: { message: 'offline' } }
      useOwnNameSaved().value++
      await flushPromises()
      expect(n.staff.value).toHaveLength(2)
      expect(n.names.value.get('me')).toBe('Old')
    })

    it('keeps names a page added from its own records', async () => {
      staffAnswer = { data: [member('Old')], error: null }
      const n = names()
      await n.load(OP)
      n.addFrom([{ user_id: 'left', user_name: 'Left earlier', checked_at: '2026-11-01T00:00:00Z' }])
      staffAnswer = { data: [member('New')], error: null }
      useOwnNameSaved().value++
      await flushPromises()
      expect(n.names.value.get('me')).toBe('New')
      expect(n.names.value.get('left')).toBe('Left earlier')
    })

    it('never drops the answer of a load still on its way', async () => {
      staffAnswer = { data: [member('Old')], error: null }
      const n = names()
      await n.load(OP, () => false, { pastStaff: false })
      let answerLoad: (v: unknown) => void = () => {}
      rpc.mockImplementationOnce(() => new Promise((resolve) => { answerLoad = resolve }) as never)
      const loading = n.load(OP, () => false, { pastStaff: false })
      staffAnswer = { data: null, error: { message: 'offline' } }
      useOwnNameSaved().value++
      await flushPromises()
      answerLoad({ data: [member('New'), driver], error: null })
      await loading
      expect(n.names.value.get('me')).toBe('New')
      expect(n.staff.value).toHaveLength(2)
    })

    it('does nothing before a first load', async () => {
      rpc.mockClear()
      names()
      useOwnNameSaved().value++
      await flushPromises()
      expect(rpc).not.toHaveBeenCalled()
    })
  })
})
