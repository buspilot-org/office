// The line of a pattern from one drive (office#219): what the route page says,
// planning a drive, and checking the line.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import RouteLineCard from '~/components/RouteLineCard.vue'
import LinesToCheck from '~/components/LinesToCheck.vue'
import type { StaffPart } from '~/utils/staffStream'
import { fakeSupabase } from './fakeSupabase'

if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

let rows: Record<string, unknown> = {}
const errors: Record<string, { message: string }> = {}
const { client, calls } = fakeSupabase((table: string) => rows[table] ?? [], errors)
type Answer = { data?: unknown, error?: { code: string, message: string } }
let answers: Record<string, Answer> = {}
const rpc = vi.fn(async (name: string, _args?: unknown) => ({ data: answers[name]?.data ?? null, error: answers[name]?.error ?? null }))
mockNuxtImport('useSupabaseClient', () => () => ({ ...client, rpc }))
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))
let onChange: (parts: StaffPart[], fresh: boolean) => void
mockNuxtImport('useStaffStream', () => (fn: typeof onChange) => {
  onChange = fn
  return { live: ref(true) }
})

type Wrapper = Awaited<ReturnType<typeof mountSuspended>>
let w: Wrapper
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date())
const noLine = { id: 'p1', name: 'Outbound', shape_id: null, archived_at: null }
const other = { id: 'p2', name: 'Morning', shape_id: null, archived_at: null }
const lined = { ...noLine, shape_id: 'sh1' }
const recording = (more: object = {}, trip: object = {}) => ({
  id: 'r1', pattern_id: 'p1', status: 'recording', created_at: '2026-12-25T00:00:00Z',
  trip: { id: 't1', status: 'planned', service_date: today(), vehicle_id: 'v1', ...trip },
  pattern: { name: 'Outbound', route_id: 'route1', archived_at: null, route: { name: { en: 'Airport' } } }, ...more,
})
const review = (more: object = {}) => recording({ status: 'review', ...more }, { status: 'completed' })
const proposed = (more: object = {}) => ({
  line: { type: 'LineString', coordinates: [[135.1, 34.7], [135.2, 34.7]] }, length_m: 1200, problem: null, pattern_ids: ['p1', 'p2'], version: 'v1',
  stops: [{ sequence: 1, stop_id: 's1', dist_m: 0, off_m: 4 }, { sequence: 2, stop_id: 's2', dist_m: 1200, off_m: 65 }], ...more,
})
const byId = (id: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)]
const click = async (id: string) => {
  byId(id).at(-1)!.click()
  await flushPromises()
}
/** The primary button of the newest dialog. */
const confirm = async (label: string) => {
  [...document.querySelectorAll<HTMLButtonElement>('.v-overlay--active .v-card-actions button')].filter(b => b.textContent?.trim() === label).at(-1)!.click()
  await flushPromises()
}
const notices = () => useState<{ text: string }[]>('notices').value.map(n => n.text)
const rpcs = (name: string) => rpc.mock.calls.filter(c => c[0] === name).map(c => c[1])
const mount = async (pattern: object = noLine, more: object = {}) => {
  w = await mountSuspended(RouteLineCard, {
    props: { routeId: 'route1', patterns: [pattern, other], pattern, ...more } as never,
    attachTo: document.body,
    global: { stubs: { RouteMap: true } },
  })
  await flushPromises()
}

beforeEach(() => {
  forgetReferences()
  rows = {
    vehicle: [{ id: 'v1', name: 'Bus 1', active: true }, { id: 'v2', name: 'Bus 2', active: true }, { id: 'v3', name: 'Old bus', active: false }],
    stop: [{ id: 's1', name: { en: 'Station' } }, { id: 's2', name: { en: 'Harbour' } }],
  }
  answers = {}
  for (const k of Object.keys(errors)) Reflect.deleteProperty(errors, k)
  calls.length = 0
  rpc.mockClear()
  useState('notices').value = []
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = [{ role: 'editor', operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja', 'en'], branding: {}, default_visibility: 'invited_eta', updated_at: 'v1' } }]
})
afterEach(() => {
  w.unmount()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('the route page', () => {
  it('says that the bus is not shown yet, and plans the first drive', async () => {
    answers.start_route_recording = { data: { id: 'r1', trip_instance_id: 't1', status: 'started' } }
    await mount()
    expect(byId('line-missing')[0]!.textContent).toContain('The bus isn\'t shown yet. Drive the route once and it will be.')
    await click('line-plan')
    const dialog = byId('recording-plan')[0]!
    expect(dialog.textContent).toContain('Riders don\'t see this drive')
    expect(dialog.textContent).toContain('from the first stop to the last')
    // Two buses: none is chosen for the person.
    expect((byId('recording-plan-save')[0] as HTMLButtonElement).disabled).toBe(true)
    w.findAllComponents({ name: 'VSelect' }).find(c => c.attributes('data-testid') === 'recording-bus' || c.props('label') === 'Bus')!.vm.$emit('update:modelValue', 'v2')
    await flushPromises()
    await click('recording-plan-save')
    expect(rpcs('start_route_recording')).toEqual([{ p_pattern_id: 'p1', p_vehicle_id: 'v2', p_service_date: today() }])
    expect(notices()).toEqual(['The drive is planned.'])
  })

  it('chooses the only bus, and says why a drive could not be planned', async () => {
    rows.vehicle = [{ id: 'v1', name: 'Bus 1', active: true }]
    answers.start_route_recording = { error: { code: '55000', message: 'pattern archived' } }
    await mount()
    await click('line-plan')
    await click('recording-plan-save')
    expect(rpcs('start_route_recording')).toMatchObject([{ p_vehicle_id: 'v1' }])
    expect(byId('recording-plan-problem')[0]!.textContent).toContain('not in use')
    expect(notices()).toEqual([])
  })

  it('a pattern with a line says nothing, but can be recorded again', async () => {
    await mount(lined)
    expect(byId('line-missing')).toHaveLength(0)
    await click('line-plan-again')
    expect(byId('recording-plan')[0]!.textContent).toContain('The line you have now stays in use')
  })

  it('an archived pattern offers nothing', async () => {
    await mount({ ...noLine, archived_at: '2026-12-01T00:00:00Z' })
    expect(byId('line-missing')).toHaveLength(0)
    expect(byId('line-plan-again')).toHaveLength(0)
  })

  it('shows a planned drive and calls it off, only while it has not started', async () => {
    rows.route_recording = [recording()]
    answers.end_trip_early = { data: { status: 'cancelled' } }
    await mount()
    expect(byId('line-drive')[0]!.textContent).toContain(`Bus 1 · ${today()}`)
    expect(byId('line-drive')[0]!.textContent).toContain('Planned')
    await click('line-drive-end')
    await confirm('Call off the drive')
    expect(rpcs('end_trip_early')).toEqual([{ p_trip_instance_id: 't1', p_only_planned: true }])
    expect(notices()).toEqual(['The drive was called off.'])
  })

  it('a planned drive whose bus left meanwhile goes on, and is shown as it is now', async () => {
    rows.route_recording = [recording()]
    answers.end_trip_early = { data: { status: 'already_started' } }
    await mount()
    await click('line-drive-end')
    rows.route_recording = [recording({}, { status: 'active' })]
    await confirm('Call off the drive')
    expect(notices()).toEqual([expect.stringContaining('nothing was done')])
    expect(byId('line-drive')[0]!.textContent).toContain('On the way')
    expect(byId('line-drive-end')[0]!.textContent).toContain('End the drive')
  })

  it.each([
    [{ data: { status: 'ended' } }, 'The drive has ended'],
    [{ data: { status: 'completed' } }, 'The drive has ended'],
    [{ data: { status: 'already_ended', trip_status: 'completed' } }, 'This drive had already ended'],
    [{ data: { status: 'already_ended', trip_status: 'cancelled' } }, 'This drive had already ended'],
    [{ error: { code: '42501', message: 'not allowed to end this trip' } }, 'nothing was done'],
  ])('ends a running drive: %j', async (answer, notice) => {
    rows.route_recording = [recording({}, { status: 'active' })]
    answers.end_trip_early = answer
    await mount()
    await click('line-drive-end')
    await confirm('End the drive')
    expect(rpcs('end_trip_early')).toEqual([{ p_trip_instance_id: 't1' }])
    expect(notices()).toEqual([expect.stringContaining(notice)])
  })

  it.each([
    [{ data: { status: 'already_ended', trip_status: 'cancelled' } }, 'This drive had already been called off'],
    [{ data: { status: 'already_ended', trip_status: 'completed' } }, 'This drive had already ended'],
    [{ error: { code: '42501', message: 'not allowed to end this trip' } }, 'nothing was done'],
  ])('calls off a drive never driven that changed meanwhile: %j', async (answer, notice) => {
    rows.route_recording = [recording({}, { service_date: '2026-01-01' })]
    answers.end_trip_early = answer
    await mount()
    await click('line-drive-end')
    await confirm('Call off the drive')
    expect(rpcs('end_trip_early')).toEqual([{ p_trip_instance_id: 't1', p_only_planned: true }])
    expect(notices()).toEqual([expect.stringContaining(notice)])
  })

  it('does what the question said, also when the list is read again while it is open; an error keeps it open', async () => {
    rows.route_recording = [recording()]
    answers.end_trip_early = { error: { code: '08006', message: 'connection lost' } }
    await mount()
    await click('line-drive-end')
    rows.route_recording = [recording({}, { status: 'active' })]
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    onChange(['trips'], false)
    await vi.advanceTimersByTimeAsync(60_000)
    vi.useRealTimers()
    await flushPromises()
    expect(byId('line-drive')[0]!.textContent).toContain('On the way')
    await confirm('Call off the drive')
    expect(notices()).toEqual([expect.stringContaining('connection lost')])
    answers.end_trip_early = { data: { status: 'already_started' } }
    await confirm('Call off the drive')
    expect(rpcs('end_trip_early')).toEqual(Array(2).fill({ p_trip_instance_id: 't1', p_only_planned: true }))
  })

  it('shows a running drive and one that was never driven, not those of other patterns', async () => {
    rows.route_recording = [recording({}, { status: 'active' }), recording({ id: 'r2' }, { service_date: '2026-01-01' }), recording({ id: 'r3', pattern_id: 'p2' })]
    await mount()
    expect(byId('line-drive').map(d => d.querySelector('[data-testid="status-chip"]')!.textContent)).toEqual(['On the way', 'Not driven'])
    await click('line-drive-end')
    expect(document.body.textContent).toContain('call this drive off')
  })

  it('reads again when trips changed, not for positions or when nothing can change', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const reads = () => calls.filter(c => c.table === 'route_recording' && c.op === 'select').length
    rows.route_recording = [recording()]
    await mount()
    expect(reads()).toBe(1)
    onChange(['positions'], false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(reads()).toBe(1)
    rows.route_recording = [review()]
    onChange(['trips'], false)
    onChange(['trips'], false)
    await vi.advanceTimersByTimeAsync(3_000)
    expect(reads()).toBe(2)
    expect(byId('line-review')).toHaveLength(1)
    expect(w.emitted('changed')).toBeUndefined()
    // Someone else uses the line: the page reads its patterns again.
    rows.route_recording = []
    onChange(['trips'], false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(reads()).toBe(3)
    expect(w.emitted('changed')).toHaveLength(1)
    await w.setProps({ patterns: [lined], pattern: lined } as never)
    onChange(['trips'], false)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(reads()).toBe(3)
  })

  it('offers no drive while it does not know which are planned', async () => {
    errors.route_recording = { message: 'offline' }
    await mount()
    expect(byId('route-line-failed')).toHaveLength(1)
    expect(byId('line-missing')).toHaveLength(0)
    expect(byId('line-plan')).toHaveLength(0)
  })
})

describe('checking a line', () => {
  it('shows how far each stop is, points out a far one, names the other patterns, and uses the version shown', async () => {
    rows.route_recording = [review()]
    answers.route_recording_line = { data: proposed() }
    await mount(lined)
    expect(byId('line-review')[0]!.textContent).toContain('A drive of "Outbound" was recorded')
    await click('line-check')
    expect(byId('recording-stops')[0]!.textContent).toContain('4 m')
    expect(byId('recording-stops')[0]!.querySelector('[data-fit="far"]')!.textContent).toContain('65 m')
    expect(byId('recording-far')[0]!.textContent).toContain('Harbour (65 m)')
    const map = w.findAllComponents({ name: 'RouteMap' }).at(-1)!
    expect(map.props('stops').map((s: { name: string }) => s.name)).toEqual(['Station', 'Harbour (65 m)'])
    expect(byId('recording-others')[0]!.textContent).toContain('Morning')
    expect(byId('recording-others')[0]!.textContent).not.toContain('Outbound')
    expect(byId('recording-replaces')).toHaveLength(1)
    await click('recording-use')
    expect(rpcs('accept_route_recording')).toEqual([{ p_id: 'r1', p_version: 'v1' }])
    expect(w.emitted('changed')).toHaveLength(1)
    expect(notices()).toEqual(['The line is in use. The bus is shown from the next trip on.'])
  })

  it('a missed stop is marked, and the line cannot be used', async () => {
    rows.route_recording = [review()]
    answers.route_recording_line = { data: proposed({ problem: 'stops_missed', stops: [{ sequence: 1, stop_id: 's1', dist_m: 0, off_m: 4 }, { sequence: 2, stop_id: 's2', dist_m: null, off_m: null }] }) }
    await mount()
    // It waits for a decision: not "drive the route once".
    expect(byId('line-missing')).toHaveLength(0)
    await click('line-check')
    expect(byId('recording-problem')[0]!.textContent).toContain('Move the stop, or drive again.')
    expect(byId('recording-stops')[0]!.querySelector('[data-fit="missed"]')!.textContent).toContain('Not passed')
    expect((byId('recording-use')[0] as HTMLButtonElement).disabled).toBe(true)
  })

  it('without positions no stop is blamed; the drive can be left unused', async () => {
    rows.route_recording = [review()]
    answers.route_recording_line = { data: proposed({ line: null, length_m: null, problem: 'no_track', stops: [{ sequence: 1, stop_id: 's1', dist_m: null, off_m: null }] }) }
    await mount()
    await click('line-check')
    expect(byId('recording-problem')[0]!.textContent).toContain('No positions')
    expect(byId('recording-stops')[0]!.textContent).not.toContain('Not passed')
    await click('recording-discard')
    await confirm('Don\'t use it')
    expect(rpcs('discard_route_recording')).toEqual([{ p_id: 'r1' }])
    expect(w.emitted('changed')).toHaveLength(1)
  })

  it('a line that changed is loaded again, and the next try uses the new version', async () => {
    rows.route_recording = [review()]
    answers.route_recording_line = { data: proposed() }
    answers.accept_route_recording = { error: { code: '40001', message: 'the line changed since it was looked at' } }
    await mount()
    await click('line-check')
    answers.route_recording_line = { data: proposed({ version: 'v2' }) }
    await click('recording-use')
    expect(byId('recording-decision-problem')[0]!.textContent).toContain('This is the new one')
    expect(w.emitted('changed')).toBeUndefined()
    answers.accept_route_recording = { error: { code: '55006', message: 'a trip of this pattern is running' } }
    await click('recording-use')
    expect(rpcs('accept_route_recording')).toEqual([{ p_id: 'r1', p_version: 'v1' }, { p_id: 'r1', p_version: 'v2' }])
    expect(byId('recording-decision-problem')[0]!.textContent).toContain('is running now')
  })

  it('cannot be closed while it saves, and a new line that does not load is not called shown', async () => {
    rows.route_recording = [review()]
    answers.route_recording_line = { data: proposed() }
    await mount()
    await click('line-check')
    let answer = (_: unknown) => {}
    rpc.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve as never }))
    await click('recording-use')
    const close = [...byId('recording-review')[0]!.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Close')!
    expect(close.disabled).toBe(true)
    expect(w.findAllComponents({ name: 'VDialog' }).some(d => d.props('persistent') === true)).toBe(true)
    answers.route_recording_line = { error: { code: 'XX000', message: 'offline' } }
    answer({ data: null, error: { code: '40001', message: 'changed' } })
    await flushPromises()
    expect(close.disabled).toBe(false)
    expect(byId('recording-load-error')[0]!.textContent).toContain('offline')
    expect(byId('recording-decision-problem')).toHaveLength(0)
    expect((byId('recording-discard')[0] as HTMLButtonElement).disabled).toBe(true)
  })

  it('a link opens the drive; one that is decided says so', async () => {
    rows.route_recording = [review()]
    answers.route_recording_line = { data: proposed() }
    await mount(noLine, { check: 'r1' })
    expect(byId('recording-review')).toHaveLength(1)
    w.unmount()
    document.body.innerHTML = ''
    rows.route_recording = []
    await mount(noLine, { check: 'r1' })
    expect(byId('recording-review')).toHaveLength(0)
    expect(notices()).toEqual(['Someone has already decided about the line of this drive.'])
  })
})

describe('Today', () => {
  it('lists the drives to check, with a link, and counts them', async () => {
    rows.route_recording = [review()]
    w = await mountSuspended(LinesToCheck, { attachTo: document.body })
    await flushPromises()
    expect(byId('line-to-check')[0]!.textContent).toContain('A drive of "Airport · Outbound" was recorded')
    expect(byId('line-to-check')[0]!.querySelector('a')!.getAttribute('href')).toBe('/routes/route1?pattern=p1&check=r1')
    expect(w.emitted('update:count')!.at(-1)).toEqual([1])
  })

  it('a failed read is not "nothing needs attention"', async () => {
    errors.route_recording = { message: 'offline' }
    w = await mountSuspended(LinesToCheck, { attachTo: document.body })
    await flushPromises()
    expect(byId('lines-to-check-failed')).toHaveLength(1)
    expect(w.emitted('update:count')!.at(-1)).toEqual([1])
  })
})
