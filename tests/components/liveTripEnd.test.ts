// office#228: an extra trip is cancelled only before it starts; a running one is ended.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import LiveTripEnd from '~/components/LiveTripEnd.vue'
import { fakeSupabase } from './fakeSupabase'

let fake = fakeSupabase([])
mockNuxtImport('useSupabaseClient', () => () => fake.client)
// happy-dom has none; Vuetify's dialog reads it.
vi.stubGlobal('visualViewport', new EventTarget())

const dialog = () => document.querySelector('[data-testid="end-live-trip-dialog"]')?.textContent ?? ''
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.v-dialog button')].find(b => b.textContent?.trim() === label)!
const notices = () => useState<{ text: string }[]>('notices').value.map(n => n.text)
const answers = (answer: { data?: unknown, error?: { message: string, code?: string } }) => {
  fake.client.rpc.mockResolvedValue({ data: null, error: null, ...answer } as never)
}

async function ask(status: 'planned' | 'active', role = 'editor') {
  useState('operator-memberships').value = [{ role, operator: { id: 'op1', slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja', 'en'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00' } }]
  const w = await mountSuspended(LiveTripEnd, { props: { modelValue: { id: 't1', status }, name: 'School trip' } })
  await flushPromises()
  return w
}
async function press(label: string) {
  button(label).click()
  await flushPromises()
}

describe('LiveTripEnd', () => {
  beforeEach(() => {
    fake = fakeSupabase([])
    useState<string | null>('operator-current').value = 'op1'
    useState<unknown[]>('notices').value = []
  })
  afterEach(() => {
    document.body.innerHTML = ''
    useState<string | null>('operator-current').value = null
  })

  it.each([
    [{ status: 'cancelled' }, 'Trip cancelled'],
    [{ status: 'already_started', trip_status: 'active' }, 'was not cancelled'],
    [{ status: 'already_ended', trip_status: 'cancelled' }, 'already cancelled'],
    [{ status: 'already_ended', trip_status: 'completed' }, 'already ended'],
    [{ status: 'something_new' }, 'was not cancelled'],
  ])('an editor cancels a trip only while it has not started: %o', async (data, said) => {
    answers({ data })
    const w = await ask('planned')
    expect(dialog()).toContain('School trip')
    expect(dialog()).toContain('The driver is not told automatically')
    expect(dialog()).toContain('can\'t be brought back')
    await press('Cancel trip')
    expect(fake.client.rpc.mock.calls).toEqual([['end_trip_early', { p_trip_instance_id: 't1', p_only_planned: true }]])
    expect(fake.calls).toEqual([])
    expect(notices()).toHaveLength(1)
    expect(notices()[0]).toContain(said)
    expect(w.emitted('changed')).toHaveLength(1)
    expect(w.emitted('update:modelValue')).toEqual([[null]])
  })

  it.each([
    [{ status: 'ended' }, 'Trip ended'],
    [{ status: 'completed' }, 'Trip ended'],
    // Back to planned meanwhile (an extra trip without times).
    [{ status: 'cancelled' }, 'Trip cancelled'],
    [{ status: 'already_ended', trip_status: 'completed' }, 'already ended'],
    [{ status: 'already_ended', trip_status: 'cancelled' }, 'already ended'],
    [{ status: 'something_new' }, 'was not ended'],
  ])('an editor ends a running trip: %o', async (data, said) => {
    answers({ data })
    const w = await ask('active')
    expect(dialog()).toContain('already running')
    expect(dialog()).toContain('it won\'t come')
    expect(dialog()).toContain('speak to them first')
    expect(button('Cancel trip')).toBeUndefined()
    await press('End trip')
    expect(fake.client.rpc.mock.calls).toEqual([['end_trip_early', { p_trip_instance_id: 't1' }]])
    expect(notices()).toHaveLength(1)
    expect(notices()[0]).toContain(said)
    expect(w.emitted('changed')).toHaveLength(1)
  })

  it.each([
    [[{ id: 't1' }], 'Trip cancelled'],
    // Started, ended, gone, or the bus is no longer theirs: no row.
    [[], 'was not cancelled'],
  ])('a driver changes only a trip that has not started, and is told when none was: %o', async (rows, said) => {
    fake = fakeSupabase(rows)
    const w = await ask('planned', 'driver')
    expect(dialog()).not.toContain('driver is not told')
    await press('Cancel trip')
    expect(fake.client.rpc).not.toHaveBeenCalled()
    expect(fake.calls).toEqual([
      { table: 'trip_instance', op: 'update', args: [{ status: 'cancelled' }] },
      { table: 'trip_instance', op: 'eq', args: ['id', 't1'] },
      { table: 'trip_instance', op: 'eq', args: ['status', 'planned'] },
      { table: 'trip_instance', op: 'select', args: ['id'] },
    ])
    expect(notices()).toHaveLength(1)
    expect(notices()[0]).toContain(said)
    expect(w.emitted('changed')).toHaveLength(1)
  })

  it.each([['editor', 'planned', 'Cancel trip'], ['editor', 'active', 'End trip'], ['driver', 'planned', 'Cancel trip']] as const)('stays open when it fails: %s, %s', async (role, status, label) => {
    fake = fakeSupabase([], { trip_instance: { message: 'boom' } })
    answers({ error: { message: 'boom' } })
    const w = await ask(status, role)
    await press(label)
    expect(notices()[0]).toContain('boom')
    expect(w.emitted('changed')).toBeUndefined()
    expect(w.emitted('update:modelValue')).toBeUndefined()
  })

  it('a drive that records a line: says that the recording stops, nothing about riders', async () => {
    fake = fakeSupabase((table: string) => (table === 'route_recording' ? [{ id: 'r1' }] : []))
    await ask('active')
    expect(fake.calls).toContainEqual({ table: 'route_recording', op: 'eq', args: ['trip_instance_id', 't1'] })
    expect(dialog()).toContain('The recording stops here')
    expect(dialog()).not.toContain('it won\'t come')
  })

  it('opened from closed, and for one trip after the other, it names the right one', async () => {
    const w = await ask('planned')
    await w.setProps({ modelValue: null, name: '' })
    await w.setProps({ modelValue: { id: 't2', status: 'active' }, name: 'Swimming' })
    await flushPromises()
    expect(dialog()).toContain('"Swimming" is already running')
    answers({ data: { status: 'ended' } })
    await press('End trip')
    expect(fake.client.rpc.mock.calls).toEqual([['end_trip_early', { p_trip_instance_id: 't2' }]])
  })

  it('a trip that is gone was not ended: says so in plain words', async () => {
    answers({ error: { code: '42501', message: 'not allowed to end this trip' } })
    const w = await ask('active')
    await press('End trip')
    expect(notices()).toEqual(['This trip has changed in the meantime, so it was not ended. Please check the list.'])
    expect(w.emitted('changed')).toHaveLength(1)
  })
})
