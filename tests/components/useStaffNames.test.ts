import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { forgetReferences } from '../../app/utils/referenceCache'

const OP = 'd0000000-0000-4000-8000-000000000001'

const member = (name: string | null) => ({ user_id: 'me', role: 'owner', display_name: name, email: null, signed_in: true, is_me: true })
const driver = { user_id: 'u1', role: 'driver', display_name: 'Aoki', email: null, signed_in: true, is_me: false }
const records = [{ user_id: 'gone', user_name: 'Former driver', checked_at: '2026-12-01T00:00:00Z' }]
let staffAnswer: { data: unknown, error: unknown } = { data: [driver], error: null }
let recordsAnswer: { data: unknown, error: unknown } = { data: records, error: null }
const from = vi.fn()
const rpc = vi.fn(() => Promise.resolve(staffAnswer))
mockNuxtImport('useSupabaseClient', () => () => ({
  rpc: (...a: unknown[]) => rpc(...a),
  from: (table: string) => {
    from(table)
    const chain: Record<string, unknown> = {}
    for (const op of ['select', 'eq', 'not', 'order', 'limit']) chain[op] = () => chain
    chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve(recordsAnswer).then(resolve)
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
afterEach(() => {
  scopes.splice(0).forEach(s => s.stop())
  // Drop a held answer a failed test left unused.
  rpc.mockReset()
  rpc.mockImplementation(() => Promise.resolve(staffAnswer))
  recordsAnswer = { data: records, error: null }
})
// A refresh applies only while this operator is still selected.
beforeEach(() => {
  // Each test reads for itself, not from the cache between pages (office#117).
  forgetReferences()
  useState<string | null>('operator-current').value = OP
})
// The next list_staff call answers when the test says so.
function holdNextStaffAnswer() {
  let answer: (v: unknown) => void = () => {}
  rpc.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve }) as never)
  return (v: unknown) => answer(v)
}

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

    it('keeps the list and names when the records fail on the second load', async () => {
      staffAnswer = { data: [member('Old')], error: null }
      const n = names()
      await n.load(OP)
      staffAnswer = { data: [member('New')], error: null }
      recordsAnswer = { data: null, error: { message: 'offline' } }
      // The records are read again only once the cache has let them go.
      forgetReferences(OP, ['staffRecords'])
      useOwnNameSaved().value++
      await flushPromises()
      expect(n.names.value.get('me')).toBe('Old')
      expect(n.names.value.get('gone')).toBe('Former driver')
    })

    it('loads again even when the page has reloaded since without names (Status)', async () => {
      staffAnswer = { data: [member('Old')], error: null }
      const n = names()
      let pageMovedOn = false
      await n.load(OP, () => pageMovedOn)
      pageMovedOn = true
      staffAnswer = { data: [member('New')], error: null }
      useOwnNameSaved().value++
      await flushPromises()
      expect(n.names.value.get('me')).toBe('New')
    })

    it('waits for a load on its way, then loads again, so the new name wins', async () => {
      staffAnswer = { data: [member('Old')], error: null }
      const n = names()
      await n.load(OP, () => false, { pastStaff: false })
      rpc.mockClear()
      const answerLoad = holdNextStaffAnswer()
      const loading = n.load(OP, () => false, { pastStaff: false, fresh: true })
      staffAnswer = { data: [member('New')], error: null }
      useOwnNameSaved().value++
      await flushPromises()
      expect(rpc).toHaveBeenCalledTimes(1)
      answerLoad({ data: [member('Old')], error: null })
      await loading
      await flushPromises()
      expect(rpc).toHaveBeenCalledTimes(2)
      expect(n.names.value.get('me')).toBe('New')
    })

    it('drops a refresh when the page loads again meanwhile', async () => {
      staffAnswer = { data: [member('Old')], error: null }
      const n = names()
      await n.load(OP, () => false, { pastStaff: false })
      const answerRefresh = holdNextStaffAnswer()
      useOwnNameSaved().value++
      await flushPromises()
      staffAnswer = { data: [member('From the page'), driver], error: null }
      // After a change the page's reload() reads again (office#117).
      await n.load(OP, () => false, { pastStaff: false, fresh: true })
      answerRefresh({ data: [member('Late refresh')], error: null })
      await flushPromises()
      expect(n.names.value.get('me')).toBe('From the page')
      expect(n.staff.value).toHaveLength(2)
    })

    it('drops a refresh for an operator no longer selected', async () => {
      staffAnswer = { data: [member('Old')], error: null }
      const n = names()
      await n.load(OP)
      const answerRefresh = holdNextStaffAnswer()
      useOwnNameSaved().value++
      await flushPromises()
      useState<string | null>('operator-current').value = 'another'
      answerRefresh({ data: [member('Other operator')], error: null })
      await flushPromises()
      expect(n.names.value.get('me')).toBe('Old')
    })

    it('sends nothing once the page has gone', async () => {
      staffAnswer = { data: [member('Old')], error: null }
      const scope = effectScope()
      const n = scope.run(() => useStaffNames())!
      await n.load(OP)
      const answerLoad = holdNextStaffAnswer()
      const loading = n.load(OP)
      useOwnNameSaved().value++
      scope.stop()
      rpc.mockClear()
      answerLoad({ data: [member('Old')], error: null })
      await loading
      await flushPromises()
      expect(rpc).not.toHaveBeenCalled()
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

describe('useStaffNames between pages (office#117)', () => {
  it('reads the staff list and records once for two pages', async () => {
    await names().load(OP)
    await names().load(OP)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(from).toHaveBeenCalledTimes(1)
  })

  it('reads again with fresh', async () => {
    await names().load(OP)
    await names().load(OP, () => false, { fresh: true })
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(from).toHaveBeenCalledTimes(2)
  })

  it('keeps no failed staff list', async () => {
    staffAnswer = { data: null, error: { message: 'offline' } }
    await names().load(OP)
    staffAnswer = { data: [driver], error: null }
    const n = names()
    await n.load(OP)
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(n.names.value.get('u1')).toBe('Aoki')
  })

  it('ensureNames loads once per operator and reads fresh once for someone unknown (office#143)', async () => {
    staffAnswer = { data: [driver], error: null }
    const n = names()
    await n.ensureNames(OP, ['u1'])
    expect(rpc).toHaveBeenCalledTimes(1)
    // Known people: no further read.
    await n.ensureNames(OP, ['u1'])
    expect(rpc).toHaveBeenCalledTimes(1)
    // Someone unknown (may have just joined): one fresh read.
    await n.ensureNames(OP, ['u1', 'new'])
    expect(rpc).toHaveBeenCalledTimes(2)
    // Still unknown after that read (has left): no more reads for them.
    await n.ensureNames(OP, ['u1', 'new'])
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(n.names.value.get('u1')).toBe('Aoki')
  })

  it('ensureNames reads fresh again for someone after a fresh read failed (office#143)', async () => {
    staffAnswer = { data: [driver], error: null }
    const n = names()
    await n.ensureNames(OP, ['u1'])
    staffAnswer = { data: null, error: { message: 'down' } }
    await n.ensureNames(OP, ['new'])
    expect(rpc).toHaveBeenCalledTimes(2)
    staffAnswer = { data: [driver, { ...driver, user_id: 'new', display_name: 'Baba' }], error: null }
    await n.ensureNames(OP, ['new'])
    expect(rpc).toHaveBeenCalledTimes(3)
    expect(n.names.value.get('new')).toBe('Baba')
  })

  it('ensureNames starts over for another operator (office#143)', async () => {
    const OTHER = 'd0000000-0000-4000-8000-000000000002'
    staffAnswer = { data: [driver], error: null }
    const n = names()
    await n.ensureNames(OP, ['u1', 'new'])
    expect(rpc).toHaveBeenCalledTimes(2)
    useState<string | null>('operator-current').value = OTHER
    // A first load for the other operator, then one fresh read for the unknown person there.
    await n.ensureNames(OTHER, ['u1', 'new'])
    expect(rpc).toHaveBeenCalledTimes(4)
  })
})
