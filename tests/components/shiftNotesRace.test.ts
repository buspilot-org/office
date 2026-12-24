// The crew's notes in the shift log (office#201) may name children: never
// under another operator, and never an old answer over a newer one.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import ShiftsPage from '~/pages/shifts.vue'
import type { StaffPart } from '~/utils/staffStream'
import { fakeSupabase } from './fakeSupabase'

const A = 'd0000000-0000-4000-8000-000000000001'
const B = 'd0000000-0000-4000-8000-000000000002'
const shift = { id: 'a', vehicle_id: 'v1', vehicle_name: 'Bus 1', started_at: '2026-12-24T00:00:00Z', started_by: 'u1', bus_screen: false, started_offline: false, ended_at: null, ended_how: null, ended_by: null, takeover_of: null, tracking_device_id: 'p', shift_crew: [] }
const note = (id: string) => ({ id, shift_id: 'a', user_id: 'u1', body: `Note ${id}`, written_at: '2026-12-24T00:30:00Z' })
let crew: unknown[] = []
/** The next reads of the notes: how long each takes, or a failure. */
let answers: (number | 'fails')[] = []
const errors: Record<string, { message: string }> = {}
const { client } = fakeSupabase((table: string) => table === 'shift' ? [shift] : table === 'shift_note' ? crew : [], errors)
const from = (table: string) => {
  const c = client.from(table) as Record<string, unknown>
  const next = table === 'shift_note' ? answers.shift() : undefined
  if (next === undefined) return c
  const data = crew
  c.range = () => next === 'fails'
    ? Promise.resolve({ data: null, error: { message: 'Failed to fetch' } })
    : new Promise(r => setTimeout(() => r({ data, error: null }), next))
  return c
}
const rpc = vi.fn(async (name: string) => ({ data: name === 'list_staff' ? [] : null, error: null }))
mockNuxtImport('useSupabaseClient', () => () => ({ ...client, from, rpc }))
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))
let onChange: (parts: StaffPart[], fresh: boolean) => void
mockNuxtImport('useStaffStream', () => (fn: typeof onChange) => {
  onChange = fn
  return { live: ref(true) }
})
const operator = (id: string) => ({ role: 'owner', operator: { id, slug: id, name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '' } })

let w: Awaited<ReturnType<typeof mountSuspended>>
beforeEach(() => {
  forgetReferences()
  crew = []
  answers = []
  useState('operator-memberships').value = [operator(A), operator(B)]
  useState<string | null>('operator-current').value = A
})
afterEach(() => {
  w.unmount()
  vi.useRealTimers()
  for (const k of Object.keys(errors)) Reflect.deleteProperty(errors, k)
})
const mount = async () => {
  w = await mountSuspended(ShiftsPage)
  await flushPromises()
}

it('another operator: the notes go at once, also when the read fails', async () => {
  crew = [note('1')]
  await mount()
  expect(w.text()).toContain('Note 1')
  errors.shift = { message: 'Failed to fetch' }
  useState<string | null>('operator-current').value = B
  await flushPromises()
  expect(w.text()).not.toContain('Note 1')
})

it('a slow older answer does not take a newer note away', async () => {
  await mount()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  answers = [10_000, 10]
  onChange(['messages'], false)
  await vi.advanceTimersByTimeAsync(2_500)
  crew = [note('2')]
  onChange(['messages'], false)
  await vi.advanceTimersByTimeAsync(3_000)
  expect(w.text()).toContain('Note 2')
  await vi.advanceTimersByTimeAsync(20_000)
  expect(w.text()).toContain('Note 2')
})

it('a read that fails is tried once more', async () => {
  await mount()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  answers = ['fails']
  crew = [note('3')]
  onChange(['messages'], false)
  await vi.advanceTimersByTimeAsync(5_000)
  expect(w.text()).not.toContain('Note 3')
  await vi.advanceTimersByTimeAsync(31_000)
  expect(w.text()).toContain('Note 3')
})
