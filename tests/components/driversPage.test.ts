// The Drivers page and the shared phones (office#186): the list of phones is
// read apart from the staff, so neither can keep the other from showing.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import DriversPage from '~/pages/drivers.vue'
import { fakeSupabase } from './fakeSupabase'

const OP = 'd0000000-0000-4000-8000-000000000001'
const OTHER = 'd0000000-0000-4000-8000-000000000002'

type Answer = { data: unknown, error: unknown }
let staff: () => Promise<Answer>
let phones: (operatorId: string) => Promise<Answer>
const { client } = fakeSupabase([])
mockNuxtImport('useSupabaseClient', () => () => ({
  ...client,
  rpc: () => staff(),
  from: (table: string) => table === 'shared_phone'
    ? { select: () => ({ eq: (_: string, id: string) => phones(id) }) }
    : client.from(table),
}))
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))

const member = { user_id: 'me', role: 'owner', display_name: 'Hanako', email: null, is_me: true, signed_in: true }
const phone = (name: string, created_by = 'me') => ({ id: name, name, created_by, created_at: '2026-12-21T00:30:00Z', last_used_at: null })
const ok = (data: unknown): Answer => ({ data, error: null })

async function mount() {
  forgetReferences()
  const operator = (id: string) => ({ role: 'owner', operator: { id, slug: id, name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '' } })
  useState('operator-memberships').value = [operator(OP), operator(OTHER)]
  useState<string | null>('operator-current').value = OP
  const wrapper = await mountSuspended(DriversPage)
  await flushPromises()
  return wrapper
}
const has = (wrapper: Awaited<ReturnType<typeof mount>>, id: string) => wrapper.find(`[data-testid="${id}"]`).exists()

afterEach(() => vi.restoreAllMocks())

describe('the Drivers page', () => {
  it.each([
    ['without shared phones on the server', { code: 'PGRST205', message: 'no table' }, false],
    ['when the phones cannot be read', { message: 'Failed to fetch' }, true],
  ])('shows the staff %s', async (_, error, says) => {
    staff = async () => ok([member])
    phones = async () => ({ data: null, error })
    const wrapper = await mount()
    expect(has(wrapper, 'office-staff-row')).toBe(true)
    expect(has(wrapper, 'shared-phones-failed')).toBe(says)
    expect(has(wrapper, 'shared-phones')).toBe(says)
    wrapper.unmount()
  })

  it('says that someone has left only once the staff list is there', async () => {
    let answer: (a: Answer) => void = () => {}
    staff = () => new Promise((resolve) => { answer = resolve })
    phones = async () => ok([phone('Office 1'), phone('Office 2', 'gone')])
    const wrapper = await mount()
    expect(wrapper.text()).toContain('Office 2')
    expect(wrapper.text()).not.toContain('no longer on the staff')
    answer(ok([member]))
    await flushPromises()
    const rows = wrapper.findAll('[data-testid="shared-phone-row"]').map(r => r.text())
    expect(rows[0]).toContain('by Hanako')
    expect(rows[1]).toContain('by someone no longer on the staff')
    wrapper.unmount()
  })

  it('calls nobody gone after a quick switch to another operator and back', async () => {
    staff = async () => ok([{ ...member, user_id: 'someone', display_name: 'Taro', is_me: false }])
    phones = async () => ok([phone('Office 1', 'someone')])
    const wrapper = await mount()
    expect(wrapper.text()).toContain('by Taro')
    // The other operator's staff arrives, the rest of its data does not.
    staff = async () => ok([member])
    const from = vi.spyOn(client, 'from').mockImplementation(() => {
      const chain: Record<string, unknown> = { then: () => new Promise(() => {}) }
      for (const op of ['select', 'eq', 'is', 'order', 'limit']) chain[op] = () => chain
      return chain
    })
    useState<string | null>('operator-current').value = OTHER
    await flushPromises()
    from.mockRestore()
    // Back: this operator's staff list is read again and stays away.
    forgetReferences()
    staff = () => new Promise(() => {})
    useState<string | null>('operator-current').value = OP
    await flushPromises()
    expect(wrapper.text()).toContain('Office 1')
    expect(wrapper.text()).not.toContain('no longer on the staff')
    wrapper.unmount()
  })

  it('drops the phones of the operator chosen before', async () => {
    staff = async () => ok([member])
    let late: (a: Answer) => void = () => {}
    phones = id => id === OP ? new Promise((resolve) => { late = resolve }) : Promise.resolve(ok([phone('Other 1')]))
    const wrapper = await mount()
    useState<string | null>('operator-current').value = OTHER
    await flushPromises()
    late(ok([phone('Office 1')]))
    await flushPromises()
    expect(wrapper.text()).toContain('Other 1')
    expect(wrapper.text()).not.toContain('Office 1')
    wrapper.unmount()
  })
})
