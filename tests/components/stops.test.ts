import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import StopDialog from '~/components/StopDialog.vue'
import PatternStopsDialog from '~/components/PatternStopsDialog.vue'
import PatternDelete from '~/components/PatternDelete.vue'
import PatternArchive from '~/components/PatternArchive.vue'
import type { StopItem } from '~/utils/stopList'
import { fakeSupabase } from './fakeSupabase'

// office#50: a stop placed next to an existing one names it. office#57:
// saving a pattern is one RPC call; kept rows send their loaded numbers.
// office#55: a pattern no longer used is archived, not deleted.

let fake = fakeSupabase()
mockNuxtImport('useSupabaseClient', () => () => fake.client)
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))

if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

function operatorState() {
  useState<string | null>('operator-current').value = 'op1'
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja', 'en'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00' } }]
}

const body = () => document.body
const byTestId = (id: string) => [...body().querySelectorAll(`[data-testid="${id}"]`)]
// MapLibre needs WebGL; the map is not what these tests check.
const global = { stubs: { StopMap: true } }

afterEach(() => {
  document.body.innerHTML = ''
  fake = fakeSupabase()
})

const school: StopItem = { id: 's1', name: { ja: '学校', en: 'School' }, notes: null, gtfs_id: null, coordinates: [135.188, 34.702], routes: [] }
const gate: StopItem = { id: 's2', name: { ja: '校門' }, notes: null, gtfs_id: null, coordinates: [135.1882, 34.7021], routes: [{ id: 'r1', name: { ja: '朝便A' }, short_name: 'A', color: null, text_color: null, visibility: null, active: true }] }
const far: StopItem = { id: 's3', name: { ja: '元町' }, notes: null, gtfs_id: null, coordinates: [135.1866, 34.6897], routes: [] }

describe('StopDialog', () => {
  it('names an existing stop close by and offers it in the route editor', async () => {
    operatorState()
    const wrapper = await mountSuspended(StopDialog, {
      props: { 'modelValue': true, 'stop': gate, 'stops': [school, gate, far], 'offerExisting': true },
      global,
    })
    await flushPromises()
    const warning = byTestId('nearby-warning')[0]!
    expect(warning.textContent).toContain('School')
    expect(warning.textContent).toContain('20 m')
    expect(warning.textContent).not.toContain('元町')
    // Editing a stop that routes use says the change applies to them.
    expect(body().textContent).toContain('Changes apply to every route that stops here: 朝便A')
    const use = [...warning.querySelectorAll('button')].find(b => b.textContent?.includes('Use this stop'))!
    use.click()
    await flushPromises()
    expect(wrapper.emitted('use')).toEqual([['s1']])
  })

  it('saves the note and the position (longitude first), not an unchanged name', async () => {
    operatorState()
    const wrapper = await mountSuspended(StopDialog, { props: { modelValue: true, stop: far, stops: [school, gate, far] }, global })
    await flushPromises()
    expect(byTestId('nearby-warning')).toHaveLength(0);
    (byTestId('stop-save')[0] as HTMLButtonElement).click()
    await flushPromises()
    const update = fake.calls.find(c => c.table === 'stop' && c.op === 'update')!
    expect(update.args[0]).toEqual({ notes: null, location: 'SRID=4326;POINT(135.1866 34.6897)' })
    expect(fake.calls).toContainEqual({ table: 'stop', op: 'eq', args: ['id', 's3'] })
    expect(wrapper.emitted('saved')).toHaveLength(1)
  })

  it('saves the reading with the name; kanji in it is refused (office#32)', async () => {
    operatorState()
    await mountSuspended(StopDialog, { props: { modelValue: true, stop: far, stops: [far] }, global })
    await flushPromises()
    const field = byTestId('i18n-ja-Hrkt')[0]!
    const input = (field.matches('input') ? field : field.querySelector('input')) as HTMLInputElement
    const type = async (value: string) => {
      input.value = value
      input.dispatchEvent(new Event('input'))
      await flushPromises()
    }
    const save = byTestId('stop-save')[0] as HTMLButtonElement
    await type('元まち')
    expect(body().textContent).toContain('The reading contains kanji')
    expect(save.disabled).toBe(true)
    await type(' もとまち ')
    save.click()
    await flushPromises()
    const update = fake.calls.find(c => c.table === 'stop' && c.op === 'update')!
    expect((update.args[0] as { name: unknown }).name).toEqual({ 'ja': '元町', 'ja-Hrkt': 'もとまち' })
  })
})

describe('PatternStopsDialog', () => {
  const pattern = {
    id: 'p1',
    name: 'Morning loop',
    updated_at: '2026-12-01T00:00:00+00:00',
    archived_at: null,
    pattern_stop: [
      { stop_sequence: 1, stop_id: 's1', arrival_offset: 0, departure_offset: 0, dist_along_shape: null },
      { stop_sequence: 2, stop_id: 's2', arrival_offset: 120, departure_offset: 180, dist_along_shape: null },
      { stop_sequence: 3, stop_id: 's3', arrival_offset: 600, departure_offset: 600, dist_along_shape: null },
    ],
  }
  const stopRows = [school, gate, far].map(s => ({ id: s.id, name: s.name, notes: null, gtfs_id: null, pattern_stop: [] }))

  /** The RPC answers with this (data, or an error with code and message). */
  const rpcAnswers = (answer: { data?: unknown, error?: { code: string, message: string } }) => {
    const rpc = vi.fn(async (..._args: unknown[]) => ({ data: answer.data ?? null, error: answer.error ?? null }))
    fake.client.rpc = rpc as unknown as typeof fake.client.rpc
    return rpc
  }
  const removeSecond = async () => {
    const rows = byTestId('pattern-edit-stops')[0]!.querySelectorAll('tbody tr')
    const remove = [...rows[1]!.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Remove from this pattern')!
    remove.click()
    await flushPromises()
  }
  const save = async () => {
    (byTestId('pattern-save')[0] as HTMLButtonElement).click()
    await flushPromises()
  }

  it('takes a stop off: one call with the list as loaded, numbers of kept rows and times', async () => {
    operatorState()
    fake = fakeSupabase(table => (table === 'stop' ? stopRows : []))
    const rpc = rpcAnswers({ data: 'p1' })
    const wrapper = await mountSuspended(PatternStopsDialog, {
      props: { modelValue: true, routeId: 'r1', pattern, defaultName: 'Pattern 2' },
      global,
    })
    await flushPromises()
    const rows = byTestId('pattern-edit-stops')[0]!.querySelectorAll('tbody tr')
    expect(rows).toHaveLength(3)
    expect(rows[1]!.textContent).toContain('校門')
    await removeSecond()
    await save()

    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('save_pattern_stops', {
      p_pattern_id: 'p1',
      p_route_id: 'r1',
      p_name: 'Morning loop',
      p_stops: [
        { stop_sequence: 1, stop_id: 's1', arrival_offset: 0, departure_offset: 0 },
        { stop_sequence: 3, stop_id: 's3', arrival_offset: 600, departure_offset: 600 },
      ],
      p_loaded_updated_at: '2026-12-01T00:00:00+00:00',
    })
    // Nothing written table by table any more.
    expect(fake.calls.some(c => c.table === 'pattern_stop' || c.table === 'trip_pattern')).toBe(false)
    expect(wrapper.emitted('saved')).toEqual([['p1']])
  })

  it('reorders: kept rows keep their loaded numbers, in the new order', async () => {
    operatorState()
    fake = fakeSupabase(table => (table === 'stop' ? stopRows : []))
    const rpc = rpcAnswers({ data: 'p1' })
    await mountSuspended(PatternStopsDialog, {
      props: { modelValue: true, routeId: 'r1', pattern: { ...pattern, pattern_stop: pattern.pattern_stop.map(ps => ({ ...ps, arrival_offset: 0, departure_offset: 0 })) }, defaultName: 'Pattern 2' },
      global,
    })
    await flushPromises()
    const rows = byTestId('pattern-edit-stops')[0]!.querySelectorAll('tbody tr');
    [...rows[2]!.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Move up')!.click()
    await flushPromises()
    await save()
    const args = (rpc.mock.calls[0] as unknown as [string, { p_stops: { stop_sequence: number }[] }])[1]
    expect(args.p_stops.map(r => r.stop_sequence)).toEqual([1, 3, 2])
  })

  it('does not save one stop alone', async () => {
    operatorState()
    fake = fakeSupabase(table => (table === 'stop' ? stopRows : []))
    await mountSuspended(PatternStopsDialog, {
      props: { modelValue: true, routeId: 'r1', pattern: { ...pattern, pattern_stop: pattern.pattern_stop.slice(0, 1) }, defaultName: 'Pattern 2' },
      global,
    })
    await flushPromises()
    expect(byTestId('pattern-problems')[0]!.textContent).toContain('Choose at least two stops.')
    expect((byTestId('pattern-save')[0] as HTMLButtonElement).disabled).toBe(true)
  })

  it('keeps the list when a trip of the pattern runs, and says what can be saved now', async () => {
    operatorState()
    fake = fakeSupabase(table => (table === 'stop' ? stopRows : []))
    rpcAnswers({ error: { code: '55006', message: 'a trip of this pattern is running: its stops cannot be removed, renumbered or replaced until it ends' } })
    const wrapper = await mountSuspended(PatternStopsDialog, {
      props: { modelValue: true, routeId: 'r1', pattern, defaultName: 'Pattern 2' },
      global,
    })
    await flushPromises()
    await removeSecond()
    await save()
    // No client-side check of running trips any more: the server decides.
    expect(fake.calls.some(c => c.table === 'trip_instance')).toBe(false)
    expect(wrapper.emitted('saved')).toBeUndefined()
    expect(byTestId('pattern-dialog')).toHaveLength(1)
    expect(byTestId('pattern-edit-stops')[0]!.querySelectorAll('tbody tr')).toHaveLength(2)
    expect(byTestId('pattern-save-problem')[0]!.textContent).toContain('you can only change times and add stops after the last one')
  })

  it('someone else saved first: says so and shows the page as it is now', async () => {
    operatorState()
    fake = fakeSupabase(table => (table === 'stop' ? stopRows : []))
    rpcAnswers({ error: { code: '40001', message: 'the pattern changed since it was loaded' } })
    const wrapper = await mountSuspended(PatternStopsDialog, {
      props: { modelValue: true, routeId: 'r1', pattern, defaultName: 'Pattern 2' },
      global,
    })
    await flushPromises()
    await removeSecond()
    await save()
    expect(wrapper.emitted('saved')).toEqual([['p1']])
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
    expect(useState<{ text: string }[]>('notices').value.at(-1)?.text).toContain('Someone else changed this pattern first')
  })

  it('the pattern was deleted meanwhile: says so and closes', async () => {
    operatorState()
    fake = fakeSupabase(table => (table === 'stop' ? stopRows : []))
    rpcAnswers({ error: { code: 'P0002', message: 'pattern not found' } })
    const wrapper = await mountSuspended(PatternStopsDialog, {
      props: { modelValue: true, routeId: 'r1', pattern, defaultName: 'Pattern 2' },
      global,
    })
    await flushPromises()
    await save()
    expect(wrapper.emitted('deleted')).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')).toEqual([[false]])
    expect(useState<{ text: string }[]>('notices').value.at(-1)?.text).toBe('Someone else deleted this pattern.')
  })

  it('a stop deleted meanwhile: the list stays, the stop shows as — and must come off before saving', async () => {
    operatorState()
    let rowsNow = stopRows
    fake = fakeSupabase(table => (table === 'stop' ? rowsNow : []))
    const rpc = rpcAnswers({ error: { code: 'P0002', message: 'stop not found' } })
    const wrapper = await mountSuspended(PatternStopsDialog, {
      props: { modelValue: true, routeId: 'r1', pattern, defaultName: 'Pattern 2' },
      global,
    })
    await flushPromises()
    rowsNow = stopRows.filter(r => r.id !== 's2')
    await save()
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(wrapper.emitted('saved')).toBeUndefined()
    const list = byTestId('pattern-edit-stops')[0]!.querySelectorAll('tbody tr')
    expect(list).toHaveLength(3)
    expect(list[1]!.textContent).toContain('—')
    expect(byTestId('pattern-save-problem')[0]!.textContent).toContain('One of the chosen stops was deleted')
    expect(byTestId('pattern-problems')[0]!.textContent).toContain('A deleted stop')
    expect((byTestId('pattern-save')[0] as HTMLButtonElement).disabled).toBe(true)
  })

  it('a new pattern: one call without a pattern id; a failed save keeps the list', async () => {
    operatorState()
    fake = fakeSupabase(table => (table === 'stop' ? stopRows : []))
    const rpc = rpcAnswers({ error: { code: '42501', message: 'not allowed to edit this pattern' } })
    const wrapper = await mountSuspended(PatternStopsDialog, {
      props: { modelValue: true, routeId: 'r1', pattern: null, defaultName: 'Pattern 2' },
      global,
    })
    await flushPromises()
    for (const name of ['School', '元町']) {
      const item = [...byTestId('nearest-stops')[0]!.querySelectorAll('.v-list-item')].find(i => i.textContent?.includes(name)) as HTMLElement
      item.click()
      await flushPromises()
    }
    expect(byTestId('pattern-edit-stops')[0]!.querySelectorAll('tbody tr')).toHaveLength(2)
    await save()
    expect(rpc).toHaveBeenCalledWith('save_pattern_stops', {
      p_pattern_id: null,
      p_route_id: 'r1',
      p_name: 'Pattern 2',
      p_stops: [
        { stop_sequence: null, stop_id: 's1', arrival_offset: 0, departure_offset: 0 },
        { stop_sequence: null, stop_id: 's3', arrival_offset: 0, departure_offset: 0 },
      ],
    })
    // Nothing was saved (one transaction): no empty pattern to clean up.
    expect(fake.calls.some(c => c.table === 'trip_pattern')).toBe(false)
    expect(wrapper.emitted('saved')).toBeUndefined()
    expect(byTestId('pattern-edit-stops')[0]!.querySelectorAll('tbody tr')).toHaveLength(2)
    expect(byTestId('pattern-save-problem')[0]!.textContent).toContain('Only owners and editors can change patterns')
  })
})

describe('PatternDelete', () => {
  const pattern = { id: 'p1', name: 'Morning loop' }
  type Use = { trip?: number, trip_instance?: number, route_recording?: number }
  const data = (u: Use, deleted: unknown[] = [{ id: 'p1' }]) => (table: string) =>
    table in u ? { __count: u[table as keyof Use] } : table === 'trip_pattern' ? deleted : { __count: 0 }
  const lastNotice = () => useState<{ text: string }[]>('notices').value.at(-1)?.text
  const mount = () => mountSuspended(PatternDelete, { props: { pattern }, attachTo: document.body })
  const press = async (id: string) => {
    (byTestId(id)[0] as HTMLButtonElement).click()
    await flushPromises()
  }
  const confirmDelete = async () => {
    [...body().querySelectorAll('button')].find(b => b.textContent?.trim() === 'Delete')!.click()
    await flushPromises()
  }

  it('deletes a pattern that nothing uses, after asking', async () => {
    operatorState()
    fake = fakeSupabase(data({}))
    const wrapper = await mount()
    await press('pattern-delete')
    expect(body().textContent).toContain('Delete the pattern "Morning loop"?')
    expect(body().textContent).toContain('The stops themselves stay.')
    await confirmDelete()
    // Every run that names the pattern counts, not only extra trips.
    const runFilters = fake.calls.filter(c => c.table === 'trip_instance' && c.op === 'eq').map(c => c.args)
    expect(runFilters.length).toBeGreaterThan(0)
    expect(runFilters.every(a => a[0] === 'pattern_id' && a[1] === 'p1')).toBe(true)
    // Decided recordings of its line are deleted with it (office#219): only open drives count.
    expect(fake.calls).toContainEqual({ table: 'route_recording', op: 'eq', args: ['status', 'recording'] })
    expect(fake.calls.find(c => c.table === 'trip_pattern' && c.op === 'delete')).toBeDefined()
    expect(fake.calls).toContainEqual({ table: 'trip_pattern', op: 'eq', args: ['id', 'p1'] })
    expect(wrapper.emitted('deleted')).toHaveLength(1)
    expect(lastNotice()).toBe('Deleted')
  })

  it('refuses while timetable trips use it, and links to that pattern on the schedule', async () => {
    operatorState()
    fake = fakeSupabase(data({ trip: 3, trip_instance: 40 }))
    const wrapper = await mount()
    await press('pattern-delete')
    const box = byTestId('pattern-in-use')[0]!
    expect(box.textContent).toContain('3 timetable trips use this pattern')
    // Their runs are part of them: not named separately.
    expect(box.textContent).not.toContain('runs')
    expect(box.textContent).toContain('Open the schedule')
    expect(fake.calls.some(c => c.table === 'trip_pattern')).toBe(false)
    expect(wrapper.emitted('deleted')).toBeUndefined()
  })

  it('keeps a pattern with recorded runs', async () => {
    operatorState()
    fake = fakeSupabase(data({ trip_instance: 1 }))
    await mount()
    await press('pattern-delete')
    const box = byTestId('pattern-in-use')[0]!
    expect(box.textContent).toContain('1 run (such as an extra trip) is recorded on this pattern')
    expect(box.textContent).not.toContain('Open the schedule')
    // office#55: stop using it instead.
    expect(box.querySelector('[data-testid="pattern-archive"]')).not.toBeNull()
    expect(fake.calls.some(c => c.table === 'trip_pattern')).toBe(false)
  })

  it('a planned drive for its line is called off first', async () => {
    operatorState()
    fake = fakeSupabase(data({ route_recording: 1 }))
    await mount()
    await press('pattern-delete')
    const box = byTestId('pattern-in-use')[0]!
    expect(box.textContent).toContain('A drive that records the line of this pattern is planned or running')
    expect(box.querySelector('[data-testid="pattern-archive"]')).toBeNull()
    expect(fake.calls.some(c => c.table === 'trip_pattern')).toBe(false)
  })

  it('asks again on confirm: a trip added meanwhile blocks the delete', async () => {
    operatorState()
    let trips = 0
    fake = fakeSupabase(table => (table === 'trip' ? { __count: trips } : table === 'trip_pattern' ? [{ id: 'p1' }] : { __count: 0 }))
    const wrapper = await mount()
    await press('pattern-delete')
    trips = 1
    await confirmDelete()
    expect(byTestId('pattern-in-use')[0]!.textContent).toContain('1 timetable trip uses this pattern')
    expect(fake.calls.some(c => c.table === 'trip_pattern')).toBe(false)
    expect(wrapper.emitted('deleted')).toBeUndefined()
  })

  it('says so when the check fails, and when the pattern was already gone', async () => {
    operatorState()
    fake = fakeSupabase(data({}), { trip: { message: 'offline' } })
    await mount()
    await press('pattern-delete')
    expect(lastNotice()).toContain('offline')
    expect(byTestId('pattern-in-use')).toHaveLength(0)
    document.body.innerHTML = ''

    fake = fakeSupabase(data({}, []))
    const wrapper = await mount()
    await press('pattern-delete')
    await confirmDelete()
    expect(lastNotice()).toBe('This pattern had already been deleted.')
    expect(wrapper.emitted('deleted')).toHaveLength(1)
  })
})

describe('PatternArchive', () => {
  const pattern = { id: 'p1', name: 'Morning loop' }
  const mount = () => mountSuspended(PatternArchive, { props: { pattern }, attachTo: document.body })
  const lastNotice = () => useState<{ text: string }[]>('notices').value.at(-1)?.text
  const archiveAndConfirm = async () => {
    (byTestId('pattern-archive')[0] as HTMLButtonElement).click()
    await flushPromises()
    expect(body().textContent).toContain('Stop using the pattern "Morning loop"?')
    expect(body().textContent).toContain('the record of its runs are kept');
    [...body().querySelectorAll('button')].find(b => b.textContent?.trim() === 'Stop using it')!.click()
    await flushPromises()
  }

  it('sets archived_at after asking', async () => {
    operatorState()
    fake = fakeSupabase(table => (table === 'trip_pattern' ? [{ id: 'p1' }] : []))
    const wrapper = await mount()
    await archiveAndConfirm()
    const update = fake.calls.find(c => c.table === 'trip_pattern' && c.op === 'update')!
    expect(Object.keys(update.args[0] as object)).toEqual(['archived_at'])
    expect(fake.calls).toContainEqual({ table: 'trip_pattern', op: 'eq', args: ['id', 'p1'] })
    expect(fake.calls).toContainEqual({ table: 'trip_pattern', op: 'is', args: ['archived_at', null] })
    expect(wrapper.emitted('archived')).toHaveLength(1)
    expect(lastNotice()).toBe('This pattern is no longer used.')
  })

  it('a planned drive for its line is called off first', async () => {
    operatorState()
    fake = fakeSupabase(table => (table === 'route_recording' ? { __count: 1 } : []))
    const wrapper = await mount()
    await archiveAndConfirm()
    expect(byTestId('pattern-archive-refused')[0]!.textContent).toContain('A drive that records the line of this pattern is planned or running')
    expect(fake.calls.some(c => c.table === 'trip_pattern')).toBe(false)
    expect(wrapper.emitted('archived')).toBeUndefined()
  })

  it('refused while timetable trips use it: links to the schedule', async () => {
    operatorState()
    fake = fakeSupabase([], { trip_pattern: { code: '55006', message: 'pattern in use by timetable trips' } as never })
    const wrapper = await mount()
    await archiveAndConfirm()
    const box = byTestId('pattern-archive-refused')[0]!
    expect(box.textContent).toContain('Timetable trips use this pattern')
    expect(box.textContent).toContain('Open the schedule')
    expect(wrapper.emitted('archived')).toBeUndefined()
  })

  it('refused while a trip runs or is planned: try again later', async () => {
    operatorState()
    fake = fakeSupabase([], { trip_pattern: { code: '55006', message: 'pattern has planned or running trips' } as never })
    await mount()
    await archiveAndConfirm()
    const box = byTestId('pattern-archive-refused')[0]!
    expect(box.textContent).toContain('running or planned')
    expect(box.textContent).not.toContain('Open the schedule')
  })
})
