// @vitest-environment nuxt
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PlannedShiftDialog from '../../app/components/PlannedShiftDialog.vue'
import { useOperator } from '../../app/composables/useOperator'

let answers: { table: string, op: string, error?: { code?: string, message: string }, data?: unknown }[] = []
const sent: { table: string, op: string, args: unknown }[] = []
const filters: unknown[][] = []
const client = {
  from(table: string) {
    let op = ''
    const chain: Record<string, unknown> = {}
    for (const name of ['insert', 'update', 'delete']) {
      chain[name] = (args: unknown) => {
        op = name
        sent.push({ table, op: name, args })
        return chain
      }
    }
    for (const name of ['eq', 'neq', 'in']) {
      chain[name] = (...args: unknown[]) => {
        filters.push([table, op, name, ...args])
        return chain
      }
    }
    chain.select = () => {
      op ||= 'select'
      return chain
    }
    chain.then = (resolve: (v: unknown) => unknown) => {
      const i = answers.findIndex(a => a.table === table && a.op === op)
      const a = i >= 0 ? answers.splice(i, 1)[0]! : null
      return Promise.resolve({ data: a && 'data' in a ? a.data : [{ id: 's1', updated_at: 'u2' }], error: a?.error ?? null }).then(resolve)
    }
    return chain
  },
}
mockNuxtImport('useSupabaseClient', () => () => client)

// The list of trips is placed by the visible part of the window, which the test DOM lacks.
vi.stubGlobal('visualViewport', new EventTarget())

const date = '2026-11-26'
const trips = new Map([
  ['t1', { id: 't1', label: '7:20 A', vehicle_id: null, start: '2026-11-25T22:20:00.000Z', end: '2026-11-25T23:05:00.000Z', cancelled: false }],
])
const props = {
  modelValue: true, shift: null, date, dayShifts: [],
  context: { shifts: [], trips, bookings: [], inactiveVehicles: new Set(), mayDrive: () => true },
  vehicles: [{ id: 'v1', name: 'Bus 1', active: true }],
  people: [{ id: 'u1', label: 'Sato' }],
  personLabel: () => '', warningText: (w: { kind: string }) => w.kind,
}
const el = (id: string) => document.body.querySelector(`[data-testid="${id}"]`) as HTMLElement
const save = () => el('plan-save') as HTMLButtonElement
async function type(id: string, value: string) {
  const input = el(id).querySelector('input') as HTMLInputElement
  input.value = value
  input.dispatchEvent(new Event('input'))
  await flushPromises()
}
async function chooseTrip() {
  (el('plan-trips').querySelector('.v-field') as HTMLElement).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  await flushPromises()
  ;(document.body.querySelector('[role="option"]') as HTMLElement).click()
  await flushPromises()
}
async function open(over: object = {}) {
  const { memberships, currentId } = useOperator()
  memberships.value = [{ operator: { id: 'op1', slug: 'op', name: { ja: '学校' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'public', updated_at: '' }, role: 'owner', can_book: true }] as never
  currentId.value = 'op1'
  const wrapper = await mountSuspended(PlannedShiftDialog, { props: { ...props, ...over } as never })
  await flushPromises()
  return wrapper
}
afterEach(() => {
  document.body.innerHTML = ''
  sent.length = 0
  filters.length = 0
  answers = []
  vi.clearAllMocks()
})

describe('PlannedShiftDialog (office#24)', () => {
  it('saves a new one with only its hours, past midnight too', async () => {
    const wrapper = await open()
    expect(save().disabled).toBe(true)
    await type('plan-start', '22:00')
    await type('plan-end', '21:00')
    expect(save().disabled).toBe(true)
    await type('plan-end', '25:10')
    save().click()
    await flushPromises()
    expect(sent).toEqual([{ table: 'planned_shift', op: 'insert', args: { operator_id: 'op1', service_date: date, user_id: null, vehicle_id: null, starts_at: '2026-11-26T13:00:00.000Z', ends_at: '2026-11-26T16:10:00.000Z', note: null } }])
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  const shift = { id: 's1', service_date: date, user_id: 'u1', vehicle_id: 'v1', starts_at: '2026-11-25T22:00:00Z', ends_at: '2026-11-26T03:00:00Z', note: 'x', updated_at: 'u1', tripIds: ['t1'] }

  it('says so and closes when someone else changed it meanwhile', async () => {
    answers = [{ table: 'planned_shift', op: 'update', data: [] }]
    const wrapper = await open({ shift })
    await type('plan-end', '13:00')
    save().click()
    await flushPromises()
    expect(sent.map(s => s.table)).toEqual(['planned_shift'])
    // Only the version that was opened.
    expect(filters).toContainEqual(['planned_shift', 'update', 'eq', 'updated_at', 'u1'])
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
    expect(wrapper.emitted('saved')).toHaveLength(1)
  })

  // Any write marks a day of the weekly plan as changed by hand (server#429).
  it('writes nothing when nothing was changed', async () => {
    const wrapper = await open({ shift })
    save().click()
    await flushPromises()
    expect(sent).toEqual([])
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  it('deletes only the version that was opened', async () => {
    answers = [{ table: 'planned_shift', op: 'delete', data: [] }]
    await open({ shift })
    el('plan-delete').click()
    await flushPromises()
    ;[...document.body.querySelectorAll('button')].filter(b => b.textContent?.trim() === 'Delete').at(-1)!.click()
    await flushPromises()
    expect(sent.map(s => s.op)).toEqual(['delete'])
    expect(filters).toContainEqual(['planned_shift', 'delete', 'eq', 'updated_at', 'u1'])
  })

  it('leaves out a trip that someone else planned meanwhile, and saves the rest', async () => {
    answers = [
      { table: 'planned_shift_trip', op: 'insert', error: { code: '23505', message: 'duplicate' } },
      { table: 'planned_shift_trip', op: 'select', data: [{ trip_instance_id: 't1' }] },
    ]
    const wrapper = await open()
    await chooseTrip()
    save().click()
    await flushPromises()
    expect(filters).toContainEqual(['planned_shift_trip', 'select', 'neq', 'planned_shift_id', 's1'])
    expect(sent.map(s => `${s.table} ${s.op}`)).toEqual(['planned_shift insert', 'planned_shift_trip insert'])
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })

  it('stays open when only the trips failed, and then changes the saved one instead of adding another', async () => {
    answers = [{ table: 'planned_shift_trip', op: 'insert', error: { code: '08000', message: 'network' } }]
    const wrapper = await open()
    // Choosing a trip fills the empty hours.
    await chooseTrip()
    expect((el('plan-start').querySelector('input') as HTMLInputElement).value).toBe('07:20')
    save().click()
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    save().click()
    await flushPromises()
    expect(sent.map(s => `${s.table} ${s.op}`)).toEqual(['planned_shift insert', 'planned_shift_trip insert', 'planned_shift update', 'planned_shift_trip insert'])
    expect(filters).toContainEqual(['planned_shift', 'update', 'eq', 'updated_at', 'u2'])
    expect(sent[3]!.args).toEqual([{ operator_id: 'op1', planned_shift_id: 's1', trip_instance_id: 't1' }])
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
  })
})
