// First steps on Today for a new operator (office#126).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import FirstSteps from '~/components/FirstSteps.vue'

const OP = 'd0000000-0000-4000-8000-000000000001'
let counts: Record<string, number | null> = {}
let staff: Array<{ role: string }> | null = []
function builder(table: string) {
  const answer = () => Promise.resolve(counts[table] === null
    ? { count: null, error: { message: 'x' } }
    : { count: counts[table] ?? 0, error: null })
  const b: Record<string, unknown> = {
    select: () => b,
    eq: () => b,
    then: (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) => answer().then(ok, fail),
  }
  return b
}
const rpc = vi.fn(() => Promise.resolve(staff === null ? { data: null, error: { message: 'x' } } : { data: staff, error: null }))
mockNuxtImport('useSupabaseClient', () => () => ({ from: (t: string) => builder(t), rpc }))

const operator = { id: OP, slug: 'op-0123456789', name: { ja: '北野バス' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-12-21T00:00:00+00:00' }

function signIn(role: 'owner' | 'editor', supportUntil?: string) {
  useState<string | null>('operator-current').value = OP
  useState('operator-memberships').value = [{ role, canBook: true, operator, supportUntil }]
}

beforeEach(async () => {
  await useNuxtApp().$i18n.setLocale('ja')
  localStorage.clear()
  counts = { route: 0, vehicle: 0 }
  staff = [{ role: 'owner' }]
  rpc.mockClear()
})

describe('FirstSteps', () => {
  it('a new owner: all three steps, each a link', async () => {
    signIn('owner')
    const w = await mountSuspended(FirstSteps)
    await flushPromises()
    const card = w.find('[data-testid="first-steps"]')
    expect(card.exists()).toBe(true)
    expect(card.text()).toContain('路線と時刻表を登録する')
    expect(card.text()).toContain('運転手・添乗員を招待する')
    expect(rpc).toHaveBeenCalledWith('list_staff', { p_operator_id: OP })
    expect(w.findAll('[data-step]').map(a => a.attributes('data-step'))).toEqual(['/routes', '/vehicles', '/drivers'])
  })

  it('done steps are marked; a bus screen account is not a driver (list_staff leaves it out)', async () => {
    signIn('owner')
    counts = { route: 2, vehicle: 1 }
    staff = [{ role: 'owner' }, { role: 'editor' }]
    const w = await mountSuspended(FirstSteps)
    await flushPromises()
    expect(w.findAll('[data-step]').map(a => a.attributes('data-step'))).toEqual(['/drivers'])
    expect(w.text()).toContain('完了')
  })

  it('all done: no card', async () => {
    signIn('owner')
    counts = { route: 1, vehicle: 1 }
    staff = [{ role: 'owner' }, { role: 'driver' }]
    const w = await mountSuspended(FirstSteps)
    await flushPromises()
    expect(w.find('[data-testid="first-steps"]').exists()).toBe(false)
  })

  it('editors and support do not see it', async () => {
    signIn('editor')
    let w = await mountSuspended(FirstSteps)
    await flushPromises()
    expect(w.find('[data-testid="first-steps"]').exists()).toBe(false)
    signIn('owner', new Date(Date.now() + 86_400_000).toISOString())
    w = await mountSuspended(FirstSteps)
    await flushPromises()
    expect(w.find('[data-testid="first-steps"]').exists()).toBe(false)
  })

  it('an error: no card rather than a wrong one', async () => {
    signIn('owner')
    counts = { route: null, vehicle: 0 }
    const w = await mountSuspended(FirstSteps)
    await flushPromises()
    expect(w.find('[data-testid="first-steps"]').exists()).toBe(false)
  })

  it('hidden by the owner: stays hidden for this operator', async () => {
    signIn('owner')
    let w = await mountSuspended(FirstSteps)
    await flushPromises()
    await w.find('[data-testid="first-steps-hide"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="first-steps"]').exists()).toBe(false)
    w = await mountSuspended(FirstSteps)
    await flushPromises()
    expect(w.find('[data-testid="first-steps"]').exists()).toBe(false)
  })
})
