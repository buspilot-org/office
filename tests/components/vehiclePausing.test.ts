import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import BusCountCard from '~/components/BusCountCard.vue'
import VehiclePauseDialog from '~/components/VehiclePauseDialog.vue'
import VehicleUsageCard from '~/components/VehicleUsageCard.vue'

const OP = 'd0000000-0000-4000-8000-000000000001'
const OP2 = 'd0000000-0000-4000-8000-000000000002'
const TODAY = '2026-12-05'
const BUS = { id: 'v1', name: 'Bus 1' }

let rpc = vi.fn()
mockNuxtImport('useSupabaseClient', () => () => ({ rpc: (...a: unknown[]) => rpc(...a) }))
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))

if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

const operator = (id: string) => ({ id, slug: id.slice(-4), name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00' })
function signIn(role: 'owner' | 'editor') {
  useState<string | null>('operator-current').value = OP
  useState('operator-memberships').value = [{ role, operator: operator(OP) }, { role, operator: operator(OP2) }]
}

const body = () => document.body
const byTestId = (id: string) => body().querySelector<HTMLElement>(`[data-testid="${id}"]`)
const input = (id: string) => byTestId(id)!.querySelector('input')!
async function type(id: string, value: string) {
  const el = input(id)
  el.value = value
  el.dispatchEvent(new Event('input'))
  await flushPromises()
}
async function click(id: string) {
  byTestId(id)!.click()
  await flushPromises()
}
const notices = () => useState<{ text: string, color: string }[]>('notices').value ?? []

afterEach(() => {
  document.body.innerHTML = ''
  rpc = vi.fn()
  useState('notices').value = []
})

describe('BusCountCard', () => {
  it('lets an owner set the number', async () => {
    signIn('owner')
    rpc.mockResolvedValue({ data: null, error: null })
    const wrapper = await mountSuspended(BusCountCard, { props: { declared: 2 }, attachTo: body() })
    await click('bus-count-edit')
    expect(input('bus-count-input').value).toBe('2')
    await type('bus-count-input', '１２')
    await click('bus-count-save')
    expect(rpc).toHaveBeenCalledWith('set_declared_buses', { p_operator_id: OP, p_declared_buses: 12 })
    expect(wrapper.emitted('saved')).toEqual([[12]])
    expect(byTestId('bus-count-input')).toBeNull()
  })

  it('keeps Save off for a number it cannot take', async () => {
    signIn('owner')
    await mountSuspended(BusCountCard, { props: { declared: null }, attachTo: body() })
    expect(byTestId('bus-count-value')!.textContent).toContain('Not set')
    await click('bus-count-edit')
    await type('bus-count-input', '1.5')
    expect(byTestId('bus-count-save')!.hasAttribute('disabled')).toBe(true)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('shows editors the number without an edit button', async () => {
    signIn('editor')
    await mountSuspended(BusCountCard, { props: { declared: 3 }, attachTo: body() })
    expect(byTestId('bus-count-value')!.textContent).toContain('3 buses')
    expect(byTestId('bus-count-edit')).toBeNull()
    expect(body().textContent).toContain('Only owners can change this.')
  })
})

describe('VehiclePauseDialog', () => {
  const mount = (pause: { id: string, vehicle_id: string, paused_from: string, paused_until: string | null } | null) =>
    mountSuspended(VehiclePauseDialog, { props: { modelValue: true, vehicle: BUS, pause, today: TODAY } })

  it('pauses from today with no last day', async () => {
    signIn('owner')
    rpc.mockResolvedValue({ data: 'p1', error: null })
    const wrapper = await mount(null)
    await flushPromises()
    expect(input('pause-from').value).toBe(TODAY)
    await click('pause-save')
    expect(rpc).toHaveBeenCalledWith('pause_vehicle', { p_vehicle_id: 'v1', p_paused_from: TODAY })
    expect(wrapper.emitted('changed')).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([false])
  })

  it('sends the last day when one is given', async () => {
    signIn('owner')
    rpc.mockResolvedValue({ data: 'p1', error: null })
    await mount(null)
    await flushPromises()
    await type('pause-until', '2026-12-31')
    await click('pause-save')
    expect(rpc).toHaveBeenCalledWith('pause_vehicle', { p_vehicle_id: 'v1', p_paused_from: TODAY, p_paused_until: '2026-12-31' })
  })

  it('ends a running pause yesterday', async () => {
    signIn('owner')
    rpc.mockResolvedValue({ data: null, error: null })
    await mount({ id: 'p1', vehicle_id: 'v1', paused_from: '2026-11-01', paused_until: null })
    await flushPromises()
    expect(byTestId('pause-end')!.textContent).toContain('End pause')
    await click('pause-end')
    expect(rpc).toHaveBeenCalledWith('end_vehicle_pause', { p_pause_id: 'p1', p_last_day: '2026-12-04' })
    expect(notices().at(-1)?.text).toContain('has ended')
  })

  it('cancels a pause that has not started', async () => {
    signIn('owner')
    rpc.mockResolvedValue({ data: null, error: null })
    await mount({ id: 'p2', vehicle_id: 'v1', paused_from: '2026-12-20', paused_until: null })
    await flushPromises()
    expect(byTestId('pause-end')!.textContent).toContain('Cancel pause')
    await click('pause-end')
    expect(rpc).toHaveBeenCalledWith('end_vehicle_pause', { p_pause_id: 'p2', p_last_day: '2026-12-19' })
    expect(notices().at(-1)?.text).toContain('is cancelled')
  })

  it('says it plainly when the period is taken or the date refused', async () => {
    signIn('owner')
    rpc.mockResolvedValue({ data: null, error: { code: '23P01', message: 'conflicting key value violates exclusion constraint' } })
    const wrapper = await mount(null)
    await flushPromises()
    await click('pause-save')
    expect(notices().at(-1)?.text).toContain('already a pause in this period')
    expect(wrapper.emitted('changed')).toBeUndefined()
    rpc.mockResolvedValue({ data: null, error: { code: '23514', message: 'a pause cannot start before today' } })
    await click('pause-save')
    expect(notices().at(-1)?.text).toContain('past days cannot be changed')
  })
})

describe('VehicleUsageCard', () => {
  const row = (name: string, counts: boolean) => ({ vehicle_id: name, vehicle_name: name, active: true, paused_days: counts ? 0 : 31, days_run: 0, days_run_while_paused: 0, counts })

  // Unmount each card: a card left on last month would fetch again in the
  // next test when the operator is set back.
  const mounted: { unmount: () => void }[] = []
  afterEach(() => mounted.splice(0).forEach(w => w.unmount()))
  const mountCard = async (p: ReturnType<typeof props>) => {
    const w = await mountSuspended(VehicleUsageCard, { props: p, attachTo: body() })
    mounted.push(w)
    return w
  }
  const props = (current: unknown[], extra: Record<string, unknown> = {}) => ({ today: TODAY, declared: null, current, currentError: '', currentLoading: false, ...extra })

  it('shows this month from the page without fetching it again', async () => {
    signIn('owner')
    await mountCard(props([row('A', true), row('B', false)]))
    await flushPromises()
    expect(rpc).not.toHaveBeenCalled()
    expect(byTestId('usage-summary')!.textContent).toContain(': 1')
  })

  it('shows the page\'s error for this month', async () => {
    signIn('owner')
    await mountCard(props([], { currentError: 'boom' }))
    expect(body().textContent).toContain('boom')
  })

  it('shows the page\'s loading for this month', async () => {
    signIn('owner')
    await mountCard(props([], { currentLoading: true }))
    expect(byTestId('vehicle-usage')!.querySelector('.v-progress-linear')).not.toBeNull()
  })

  it('fetches last month, and shows this month again without a fetch', async () => {
    signIn('owner')
    rpc.mockResolvedValue({ data: [row('L1', true), row('L2', true)], error: null })
    await mountCard(props([row('A', true)]))
    await click('usage-last-month')
    await flushPromises()
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenLastCalledWith('vehicle_month_usage', { p_operator_id: OP, p_month: '2026-11-01' })
    expect(byTestId('usage-summary')!.textContent).toContain(': 2')
    await click('usage-this-month')
    await flushPromises()
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(byTestId('usage-summary')!.textContent).toContain(': 1')
  })

  it('ignores a late answer for last month of the operator before', async () => {
    signIn('owner')
    let answerFirst: (v: unknown) => void = () => {}
    rpc.mockImplementationOnce(() => new Promise((resolve) => { answerFirst = resolve }))
    rpc.mockResolvedValueOnce({ data: [row('B', true)], error: null })
    await mountCard(props([]))
    await click('usage-last-month')
    useState<string | null>('operator-current').value = OP2
    await flushPromises()
    answerFirst({ data: [row('A1', true), row('A2', true)], error: null })
    await flushPromises()
    expect(rpc).toHaveBeenLastCalledWith('vehicle_month_usage', { p_operator_id: OP2, p_month: '2026-11-01' })
    expect(byTestId('usage-summary')!.textContent).toContain(': 1')
    expect(body().textContent).not.toContain('A1')
  })

  it('notes when more vehicles count than the number of buses', async () => {
    signIn('editor')
    await mountCard(props([row('A', true), row('B', true), row('C', false)], { declared: 1 }))
    await flushPromises()
    expect(byTestId('usage-summary')!.textContent).toContain(': 2')
    expect(byTestId('usage-above-declared')!.textContent).toContain('(2) than your number of buses (1)')
  })
})
