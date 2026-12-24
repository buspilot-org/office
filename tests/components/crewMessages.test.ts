// Notices to the crew (office#200); the crew's notes, late messages and the
// setting (office#201).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import NoticesPage from '~/pages/notices.vue'
import CrewToday from '~/components/CrewToday.vue'
import CrewMessageSettings from '~/components/CrewMessageSettings.vue'
import type { StaffPart } from '~/utils/staffStream'
import type { Call } from './fakeSupabase'
import { fakeSupabase } from './fakeSupabase'

// Vuetify overlays read window.visualViewport, which happy-dom lacks.
if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

const OP = 'd0000000-0000-4000-8000-000000000001'
const OTHER = 'd0000000-0000-4000-8000-000000000002'
const staff = [['me', 'Hanako', 'owner'], ['u1', 'Sato', 'driver'], ['u2', 'Tanaka', 'driver']].map(([user_id, display_name, role]) => ({ user_id, display_name, role, email: null, is_me: user_id === 'me', signed_in: true }))

let rows: Record<string, unknown> = {}
let deleted: unknown[] = []
const errors: Record<string, { message: string }> = {}
const { client, calls } = fakeSupabase((table: string, ops: Call[]) => ops.some(o => o.op === 'delete' || o.op === 'update') && table !== 'operator' ? deleted : rows[table] ?? [], errors)
let withdrawAnswer = 'withdrawn'
const rpc = vi.fn(async (name: string, _args?: object) => ({ data: name === 'list_staff' ? staff : name === 'withdraw_late_message' ? { status: withdrawAnswer } : null, error: null }))
mockNuxtImport('useSupabaseClient', () => () => ({ ...client, rpc }))
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))
let onChange: (parts: StaffPart[], fresh: boolean) => void
mockNuxtImport('useStaffStream', () => (fn: typeof onChange) => {
  onChange = fn
  return { live: ref(true) }
})

const operator = (id: string) => ({ role: 'owner', operator: { id, slug: id, name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: 'v1' } })
type Wrapper = Awaited<ReturnType<typeof mountSuspended>>
const all = (w: Wrapper, id: string) => w.findAll(`[data-testid="${id}"]`)
const press = async (label: string) => {
  // Dialogs are teleported to the body; the newest one is open.
  const buttons = [...document.querySelectorAll<HTMLButtonElement>('.v-overlay--active .v-card-actions button')]
  buttons.filter(b => b.textContent?.trim() === label).at(-1)!.click()
  await flushPromises()
}
const notices = () => useState<{ text: string }[]>('notices').value.map(n => n.text)

let w: Wrapper
beforeEach(() => {
  forgetReferences()
  rows = {}
  deleted = []
  for (const k of Object.keys(errors)) Reflect.deleteProperty(errors, k)
  calls.length = 0
  rpc.mockClear()
  withdrawAnswer = 'withdrawn'
  useState('notices').value = []
  useState('operator-memberships').value = [operator(OP), operator(OTHER)]
  useState<string | null>('operator-current').value = OP
})
afterEach(() => {
  w.unmount()
  vi.useRealTimers()
})

describe('notices to the crew', () => {
  const notice = (id: string, more: object = {}) => ({ id, user_id: null, body: `Text ${id}`, created_by: 'me', created_at: '2026-12-24T00:00:00Z', withdrawn_at: null, reads: [], ...more })
  const mount = async () => {
    w = await mountSuspended(NoticesPage)
    await flushPromises()
  }

  it('lists who a notice is for and who has read it; a withdrawn one cannot be withdrawn again', async () => {
    rows.crew_notice = [
      notice('a', { reads: [{ user_id: 'u1', read_at: '' }, { user_id: 'u2', read_at: '' }] }),
      notice('b', { user_id: 'u1', reads: [{ user_id: 'u1', read_at: '' }] }),
      notice('c', { withdrawn_at: '2026-12-24T01:00:00Z' }),
    ]
    await mount()
    expect(all(w, 'notice-recipient').map(x => x.text())).toEqual(['To: All crew', 'To: Sato', 'To: All crew'])
    expect(all(w, 'notice-reads').map(x => x.text())).toEqual(['Read by Sato, Tanaka', 'Read', 'Not read yet'])
    expect(all(w, 'notice-withdraw')).toHaveLength(2)
    expect(all(w, 'notice-withdrawn')).toHaveLength(1)
    expect(all(w, 'notice-hint')[0]!.text()).toContain('not what it says')
  })

  it('sends to everyone, trimmed, and empties the field', async () => {
    await mount()
    expect(all(w, 'notice-send')[0]!.attributes('disabled')).toBeDefined()
    const field = w.get('textarea[name="notice-body"]')
    await field.setValue('  Bus 2 is at the garage  ')
    await all(w, 'notice-send')[0]!.trigger('click')
    await flushPromises()
    expect(calls.filter(c => c.op === 'insert').map(c => c.args[0])).toEqual([{ operator_id: OP, user_id: null, body: 'Bus 2 is at the garage' }])
    expect((field.element as HTMLTextAreaElement).value).toBe('')
  })

  it('keeps the text when sending fails, and reads the list again', async () => {
    await mount()
    await w.get('textarea[name="notice-body"]').setValue('Hello')
    errors.crew_notice = { message: 'Failed to fetch' }
    const before = calls.filter(c => c.op === 'select').length
    await all(w, 'notice-send')[0]!.trigger('click')
    await flushPromises()
    expect((w.get('textarea[name="notice-body"]').element as HTMLTextAreaElement).value).toBe('Hello')
    expect(calls.filter(c => c.op === 'select').length).toBeGreaterThan(before)
  })

  it('never carries a text to another operator\'s crew', async () => {
    await mount()
    await w.get('textarea[name="notice-body"]').setValue('For the first operator')
    useState<string | null>('operator-current').value = OTHER
    await flushPromises()
    expect((w.get('textarea[name="notice-body"]').element as HTMLTextAreaElement).value).toBe('')
  })

  it('does not say "withdrawn" when nothing was withdrawn', async () => {
    rows.crew_notice = [notice('a')]
    await mount()
    await all(w, 'notice-withdraw')[0]!.trigger('click')
    await flushPromises()
    await press('Withdraw')
    expect(notices()).toEqual([])
  })

  it('withdraws after asking, and reads again when someone read a notice', async () => {
    rows.crew_notice = [notice('a')]
    deleted = [{ id: 'a' }]
    await mount()
    await all(w, 'notice-withdraw')[0]!.trigger('click')
    await flushPromises()
    expect(calls.some(c => c.op === 'update')).toBe(false)
    await press('Withdraw')
    expect(calls.filter(c => c.op === 'update')).toHaveLength(1)
    expect(notices()).toEqual(['Notice withdrawn'])
    expect(calls.filter(c => c.table === 'crew_notice' && c.op === 'eq').map(c => c.args)).toContainEqual(['id', 'a'])

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    calls.length = 0
    onChange(['trips'], false)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(calls).toHaveLength(0)
    onChange(['messages'], false)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(calls.filter(c => c.table === 'crew_notice' && c.op === 'select')).toHaveLength(1)
  })
})

describe('messages with the crew on Today', () => {
  const late = (id: string, more: object = {}) => ({
    id, user_id: 'u1', minutes: 10, reason: 'traffic', created_at: '2026-12-24T00:00:00Z', goes_out_at: '2026-12-24T00:00:20Z', sent_at: '2026-12-24T00:01:00Z', ended_at: null, ended_how: null,
    trip: { kind: 'scheduled', title: null, trip: { start_time: 8 * 3600 }, route: { name: { ja: '北線', en: 'North line' }, short_name: null } }, ...more,
  })
  const note = { id: 'n1', shift_id: 's1', user_id: 'u2', body: 'Picked up at school', written_at: '2026-12-24T00:30:00Z', shift: { vehicle_name: 'Bus 1' } }
  const mount = async () => {
    w = await mountSuspended(CrewToday)
    await flushPromises()
  }

  it('shows nothing when there is nothing', async () => {
    await mount()
    expect(w.text()).toBe('')
  })

  it('shows late messages with their state; only one that is not over can be withdrawn', async () => {
    rows.late_message = [late('a'), late('b', { sent_at: null }), late('c', { ended_at: '2026-12-24T00:10:00Z', ended_how: 'withdrawn', reason: 'other' }), late('d', { sent_at: null, ended_at: '2026-12-24T00:00:10Z', ended_how: 'undone' })]
    await mount()
    expect(all(w, 'late-message-state').map(x => x.text())).toEqual(['Sent to riders at 09:01 · Sato', 'Not sent yet, due at 09:00 · Sato', 'Withdrawn at 09:10 · Sato'])
    expect(all(w, 'late-message')[0]!.text()).toMatch(/8:00 North line\s+about 10 min late · Heavy traffic/)
    expect(all(w, 'late-message-withdraw')).toHaveLength(2)
  })

  it.each([
    ['withdrawn', 'Riders no longer see the message.'],
    ['not_sent', 'It was not sent to riders.'],
    ['already_over', 'Riders were no longer seeing this message.'],
  ])('withdraws and says what is true: %s', async (status, says) => {
    withdrawAnswer = status
    rows.late_message = [late('a')]
    await mount()
    await all(w, 'late-message-withdraw')[0]!.trigger('click')
    await flushPromises()
    expect(rpc).not.toHaveBeenCalledWith('withdraw_late_message', expect.anything())
    await press('Withdraw')
    expect(rpc).toHaveBeenCalledWith('withdraw_late_message', { p_id: 'a' })
    expect(notices()).toEqual([says])
  })

  it('stopping one that waits says that riders will not get it; one from before midnight stays listed', async () => {
    rows.late_message = [late('b', { sent_at: null })]
    await mount()
    expect(calls.find(c => c.table === 'late_message' && c.op === 'or')?.args[0]).toMatch(/^created_at\.gte\."[^"]+",ended_at\.is\.null$/)
    await all(w, 'late-message-withdraw')[0]!.trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('Riders will not get it.')
  })

  it('shows new notes with bus and author, and deletes one after asking', async () => {
    rows.shift_note = [note]
    await mount()
    expect(all(w, 'shift-note')[0]!.text()).toContain('Picked up at school')
    expect(all(w, 'shift-note')[0]!.text()).toContain('Tanaka · Bus 1 · 2026-12-24 09:30')
    deleted = [{ id: 'n1' }]
    await all(w, 'shift-note-delete')[0]!.trigger('click')
    await flushPromises()
    expect(calls.some(c => c.op === 'delete')).toBe(false)
    await press('Delete')
    expect(all(w, 'shift-note')).toHaveLength(0)
    expect(notices()).toEqual(['Deleted'])
  })

  it('does not say "Deleted" when nothing was deleted', async () => {
    rows.shift_note = [note]
    await mount()
    await all(w, 'shift-note-delete')[0]!.trigger('click')
    await flushPromises()
    await press('Delete')
    expect(notices()).toEqual([])
    expect(all(w, 'shift-note')).toHaveLength(1)
  })

  it('never shows another operator\'s notes, also when the read fails', async () => {
    rows.shift_note = [note]
    await mount()
    errors.shift_note = { message: 'Failed to fetch' }
    useState<string | null>('operator-current').value = OTHER
    await flushPromises()
    expect(all(w, 'shift-note')).toHaveLength(0)
    expect(all(w, 'crew-today-failed')).toHaveLength(1)
  })
})

describe('the setting', () => {
  const mount = async () => {
    w = await mountSuspended(CrewMessageSettings)
    await flushPromises()
  }
  const toggle = async (v: boolean) => {
    await w.get('[data-testid="crew-rider-messages"] input').setValue(v)
    await flushPromises()
  }
  const checked = () => (w.get('[data-testid="crew-rider-messages"] input').element as HTMLInputElement).checked

  it('saves at once, only if nobody changed the operator meanwhile', async () => {
    rows.operator = { crew_rider_messages: true }
    await mount()
    expect(checked()).toBe(true)
    rows.operator = { ...operator(OP).operator, updated_at: 'v2' }
    await toggle(false)
    expect(calls.filter(c => c.op === 'update').map(c => c.args[0])).toEqual([{ crew_rider_messages: false }])
    expect(calls.filter(c => c.op === 'eq').map(c => c.args)).toContainEqual(['updated_at', 'v1'])
    expect(checked()).toBe(false)
    expect(useOperator().operator.value?.updated_at).toBe('v2')
  })

  it('goes back when saving fails', async () => {
    rows.operator = { crew_rider_messages: true }
    await mount()
    errors.operator = { message: 'no' }
    await toggle(false)
    expect(checked()).toBe(true)
  })
})
