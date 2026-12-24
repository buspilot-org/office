// The shift log's notes about two drivers' shifts on one bus (office#189).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import ShiftsPage from '~/pages/shifts.vue'
import type { StaffPart } from '~/utils/staffStream'
import { fakeSupabase } from './fakeSupabase'

const OP = 'd0000000-0000-4000-8000-000000000001'
const shift = (id: string, user: string) => ({
  id, vehicle_id: 'v1', vehicle_name: 'Bus 1', started_at: '2026-12-24T00:00:00Z', started_by: user, bus_screen: false, started_offline: id === 'a',
  ended_at: null, ended_how: null, ended_by: null, takeover_of: null, tracking_device_id: `phone-${id}`,
  shift_crew: [{ user_id: user, role: 'driver', tracking: true, joined_at: '2026-12-24T00:00:00Z', left_at: null }],
})
const note = { id: 'n1', vehicle_name: 'Bus 1', overlap_from: '2026-12-24T00:00:00Z', overlap_to: null, shift_id: 'a', driver_user_id: 'u1', other_shift_id: 'b', other_driver_user_id: 'u2' }
const staff = [['u1', 'Sato'], ['u2', 'Tanaka']].map(([user_id, display_name]) => ({ user_id, display_name, role: 'driver', email: null, is_me: false, signed_in: true }))

let notes: unknown[]
let resolved: { error: unknown }
const { client, calls } = fakeSupabase((table: string) => table === 'shift' ? [shift('a', 'u1'), shift('b', 'u2')] : table === 'shift_overlap_note' ? notes : [])
const rpc = vi.fn(async (name: string, _args?: object) => name === 'resolve_shift_overlap' ? { data: null, ...resolved } : { data: name === 'list_staff' ? staff : null, error: null })
mockNuxtImport('useSupabaseClient', () => () => ({ ...client, rpc }))
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))
let onChange: (parts: StaffPart[], fresh: boolean) => void
mockNuxtImport('useStaffStream', () => (fn: typeof onChange) => {
  onChange = fn
  return { live: ref(true) }
})

async function mount() {
  forgetReferences()
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: OP, slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '' } }]
  useState<string | null>('operator-current').value = OP
  const wrapper = await mountSuspended(ShiftsPage)
  await flushPromises()
  return wrapper
}
const all = (w: Awaited<ReturnType<typeof mount>>, id: string) => w.findAll(`[data-testid="${id}"]`)
const reads = (table: string) => calls.filter(c => c.table === table && c.op === 'select').length

beforeEach(() => {
  notes = [note]
  resolved = { error: null }
  rpc.mockClear()
})
afterEach(() => vi.useRealTimers())

describe('overlapping shifts in the shift log', () => {
  it('shows the note, a mark on both shifts and what riders see', async () => {
    const w = await mount()
    expect(all(w, 'shift-overlap-line').map(x => x.text())).toEqual(['Bus 1, Sato and Tanaka, since 2026-12-24 09:00'])
    expect(all(w, 'shift-overlap-riders')).toHaveLength(1)
    expect(all(w, 'shift-overlap-mark').map(x => x.text())).toEqual([
      'Overlaps with Tanaka\'s shift (since 2026-12-24 09:00)',
      'Overlaps with Sato\'s shift (since 2026-12-24 09:00)',
    ])
    expect(all(w, 'shift-started-offline')).toHaveLength(1)
    w.unmount()
  })

  it('"Sorted out" puts the note away for good, also if an older answer still has it', async () => {
    const w = await mount()
    await w.get('[data-testid="shift-overlap-resolve"]').trigger('click')
    await flushPromises()
    expect(rpc).toHaveBeenCalledWith('resolve_shift_overlap', { p_id: 'n1' })
    expect(all(w, 'shift-overlap')).toHaveLength(0)
    await w.get('[data-testid="range-apply"]').trigger('click')
    await flushPromises()
    expect(all(w, 'shift-overlap')).toHaveLength(0)
    expect(all(w, 'shift-overlap-mark')).toHaveLength(0)
    w.unmount()
  })

  it('keeps the note when the server refuses', async () => {
    resolved = { error: { code: '42501', message: 'not allowed' } }
    const w = await mount()
    await w.get('[data-testid="shift-overlap-resolve"]').trigger('click')
    await flushPromises()
    expect(all(w, 'shift-overlap')).toHaveLength(1)
    w.unmount()
  })

  it('reads the notes when shifts change, and the log only when the notes did', async () => {
    notes = []
    const w = await mount()
    expect(all(w, 'shift-overlap')).toHaveLength(0)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const before = { shift: reads('shift'), note: reads('shift_overlap_note') }
    onChange(['trips', 'positions'], false)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(reads('shift_overlap_note')).toBe(before.note)
    onChange(['shifts'], false)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(reads('shift_overlap_note')).toBe(before.note + 1)
    expect(reads('shift')).toBe(before.shift)
    notes = [note]
    onChange(['shifts'], false)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(reads('shift')).toBe(before.shift + 1)
    expect(all(w, 'shift-overlap')).toHaveLength(1)
    w.unmount()
  })
})
