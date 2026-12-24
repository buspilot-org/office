// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SwapDialog from '../../app/components/SwapDialog.vue'
import WeeklyShiftDialog from '../../app/components/WeeklyShiftDialog.vue'
import { useOperator } from '../../app/composables/useOperator'

const sent: unknown[][] = []
let answer: { data?: unknown, error?: { code?: string, message: string } | null } = {}
const client = {
  rpc(name: string, args: unknown) {
    sent.push(['rpc', name, args])
    return Promise.resolve({ data: null, error: null, ...answer })
  },
  from(table: string) {
    const chain: Record<string, unknown> = {}
    for (const name of ['update', 'in', 'eq', 'select']) {
      chain[name] = (...args: unknown[]) => {
        sent.push([table, name, ...args])
        return chain
      }
    }
    chain.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null, ...answer }).then(resolve)
    return chain
  },
}
mockNuxtImport('useSupabaseClient', () => () => client)
const { said } = vi.hoisted(() => ({ said: [] as string[][] }))
mockNuxtImport('useNotify', () => () => ({
  success: (m: string) => said.push(['success', m]), problem: (m: string) => said.push(['problem', m]), error: () => said.push(['error']),
}))
vi.stubGlobal('visualViewport', new EventTarget())

const el = (id: string) => document.body.querySelector(`[data-testid="${id}"]`) as HTMLElement
const button = (id: string) => el(id) as HTMLButtonElement
async function click(target: HTMLElement) {
  target.click()
  await flushPromises()
}
async function pick(id: string, title: string) {
  (el(id).querySelector('.v-field') as HTMLElement).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  await flushPromises()
  await click([...document.body.querySelectorAll('[role="option"]')].filter(o => o.textContent?.includes(title)).at(-1) as HTMLElement)
}
async function type(id: string, value: string) {
  const input = el(id).querySelector('input') as HTMLInputElement
  input.value = value
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}
const people = [{ id: 'u1', label: 'Sato' }, { id: 'u2', label: 'Suzuki' }]
const vehicles = [{ id: 'v1', name: 'Bus 1', active: true }, { id: 'v2', name: 'Bus 2', active: true }]
const personLabel = (id: string | null) => people.find(p => p.id === id)?.label ?? '-'
const warningText = (w: { kind: string }) => w.kind

afterEach(() => {
  document.body.innerHTML = ''
  sent.length = 0
  said.length = 0
  answer = {}
})

describe('SwapDialog (office#203)', () => {
  const shift = (id: string, over: object = {}) => ({
    id, service_date: '2099-01-05', user_id: 'u1', vehicle_id: 'v1', starts_at: '2099-01-04T22:00:00Z', ends_at: '2099-01-05T03:00:00Z',
    note: null, updated_at: '', tripIds: [], weekly_shift_id: null, changed_by_hand: false, laterTripIds: [], ...over,
  })
  const shifts = [shift('s1'), shift('s2', { starts_at: '2099-01-05T04:00:00Z', ends_at: '2099-01-05T08:00:00Z' })]
  const open = async (start: object | null) => {
    const wrapper = await mountSuspended(SwapDialog, { props: {
      modelValue: true, start, date: '2099-01-05', dayShifts: shifts, vehicles, people, personLabel, warningText,
      vehicleLabel: (id: string | null) => vehicles.find(v => v.id === id)?.name ?? '-', time: (iso: string) => iso.slice(11, 16),
      context: { shifts, trips: new Map(), bookings: [], inactiveVehicles: new Set(), mayDrive: () => true },
    } as never })
    await flushPromises()
    return wrapper
  }

  it('gives all chosen shifts to the replacement in one write, only while they are still the old person\'s', async () => {
    answer = { data: [{ id: 's1' }, { id: 's2' }] }
    const wrapper = await open({ person: 'u1', vehicle: 'v1' })
    expect(button('swap-save').disabled).toBe(true)
    await pick('swap-to', 'Suzuki')
    await click(el('swap-save'))
    expect(sent).toEqual([
      ['planned_shift', 'update', { user_id: 'u2' }],
      ['planned_shift', 'in', 'id', ['s1', 's2']],
      ['planned_shift', 'eq', 'user_id', 'u1'],
      ['planned_shift', 'select', 'id'],
    ])
    expect(said.map(s => s[0])).toEqual(['success'])
    expect(wrapper.emitted('saved')).toHaveLength(1)
  })

  it('leaves out an unticked shift, and says when someone else was faster', async () => {
    await open({ person: 'u1', vehicle: 'v1' })
    // The card's bus is chosen already.
    await click(el('swap-kind-vehicle'))
    await click(document.body.querySelectorAll('[data-testid="swap-shift"] input')[1] as HTMLElement)
    await pick('swap-to', 'Bus 2')
    await click(el('swap-save'))
    expect(sent.slice(0, 3)).toEqual([
      ['planned_shift', 'update', { vehicle_id: 'v2' }],
      ['planned_shift', 'in', 'id', ['s1']],
      ['planned_shift', 'eq', 'vehicle_id', 'v1'],
    ])
    expect(said.map(s => s[0])).toEqual(['problem'])
  })

  it('can leave the shifts open', async () => {
    answer = { data: [{ id: 's1' }, { id: 's2' }] }
    await open({ person: 'u1', vehicle: null })
    await click(el('swap-save'))
    expect(sent).toEqual([])
    // The choice at the end of the list.
    ;(el('swap-to').querySelector('.v-field') as HTMLElement).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()
    await click([...document.body.querySelectorAll('[role="option"]')].at(-1) as HTMLElement)
    await click(el('swap-save'))
    expect(sent[0]).toEqual(['planned_shift', 'update', { user_id: null }])
  })
})

describe('WeeklyShiftDialog (office#202)', () => {
  const trip = (id: string, label: string, weekdays: number) => [id, { id, label, vehicle_id: null, start: 26400, end: 29100, weekdays }] as const
  const context = { shifts: [], trips: new Map([trip('t1', '7:20 A', 0b11111), trip('t2', '9:00 Sat', 0b100000)]), mayDrive: () => true, inactiveVehicles: new Set() }
  const saved = {
    id: 'w1', weekdays: 0b1, user_id: 'u1', vehicle_id: 'v1', start_time: 25200, end_time: 90600, start_date: null, end_date: '2099-03-31',
    with_trips: false, skip_national_holidays: false, note: 'x', updated_at: 'then', tripIds: [],
  }
  const open = async (shift: object | null) => {
    const { memberships, currentId } = useOperator()
    memberships.value = [{ operator: { id: 'op1', slug: 'op', name: { ja: '学校' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'public', updated_at: '' }, role: 'owner', can_book: true }] as never
    currentId.value = 'op1'
    const wrapper = await mountSuspended(WeeklyShiftDialog, { props: { modelValue: true, shift, context, vehicles, people, personLabel, warningText } as never })
    await flushPromises()
    return wrapper
  }

  it('starts with Monday to Friday, takes the hours from the trip and saves in one call', async () => {
    const wrapper = await open(null)
    expect(button('week-save').disabled).toBe(true)
    ;(el('week-trips').querySelector('.v-field') as HTMLElement).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    await flushPromises()
    // Only trips that run on the chosen weekdays.
    expect([...document.body.querySelectorAll('[role="option"]')].map(o => o.textContent)).toEqual([expect.stringContaining('7:20 A')])
    await click(document.body.querySelector('[role="option"]') as HTMLElement)
    await pick('week-person', 'Sato')
    await click(el('week-save'))
    expect(sent).toEqual([['rpc', 'save_weekly_shift', expect.objectContaining({
      p_operator_id: 'op1', p_id: undefined, p_weekdays: 0b11111, p_start_time: 26400, p_end_time: 29100, p_user_id: 'u1', p_vehicle_id: undefined, p_trip_ids: ['t1'],
    })]])
    expect(wrapper.emitted('saved')).toHaveLength(1)
  })

  it('shows and keeps a time past midnight, and names the days that stay', async () => {
    answer = { data: { id: 'w1', kept_days: ['2026-12-28'] } }
    await open(saved)
    expect((el('week-end').querySelector('input') as HTMLInputElement).value).toBe('25:10')
    await click(el('week-save'))
    expect(sent[0]![2]).toMatchObject({ p_id: 'w1', p_updated_at: 'then', p_weekdays: 1, p_end_time: 90600, p_end_date: '2099-03-31', p_skip_national_holidays: false, p_note: 'x' })
    expect(said[0]![1]).toMatch(/12\/28/)
  })

  it('refuses an end before the start and a last day before the first', async () => {
    await open(saved)
    await type('week-end', '6:00')
    expect(button('week-save').disabled).toBe(true)
    await type('week-end', '16:00')
    expect(button('week-save').disabled).toBe(false)
    await type('week-from', '2099-04-01')
    expect(button('week-save').disabled).toBe(true)
  })

  it('asks for trips when all of them left the timetable, instead of planning days without any', async () => {
    await open({ ...saved, with_trips: true })
    expect(el('week-dialog-warnings').textContent).toContain('tripsGone')
    expect(button('week-save').disabled).toBe(true)
    await type('week-start', '6:00')
    await click(document.body.querySelectorAll('[data-testid="week-days"] button')[1] as HTMLElement)
    await pick('week-trips', '7:20 A')
    expect(button('week-save').disabled).toBe(false)
  })

  it('says so and closes when someone else changed it meanwhile', async () => {
    answer = { error: { code: 'BP409', message: 'changed' } }
    const wrapper = await open(saved)
    await click(el('week-save'))
    expect(said.map(s => s[0])).toEqual(['problem'])
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  it('deletes only the version that was opened', async () => {
    await open(saved)
    await click(el('week-delete'))
    await click([...document.body.querySelectorAll('button')].filter(b => b.textContent?.trim() === 'Delete').at(-1)!)
    expect(sent).toEqual([['rpc', 'delete_weekly_shift', { p_id: 'w1', p_updated_at: 'then' }]])
  })
})
