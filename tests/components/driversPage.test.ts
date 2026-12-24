// The Drivers page, the shared phones (office#186) and the staff cards
// (office#187): phones and cards are read apart from the staff, so none can
// keep the others from showing.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import DriversPage from '~/pages/drivers.vue'
import { fakeSupabase } from './fakeSupabase'

const OP = 'd0000000-0000-4000-8000-000000000001'
const OTHER = 'd0000000-0000-4000-8000-000000000002'

type Answer = { data: unknown, error: unknown }
let staff: () => Promise<Answer>
let phones: (operatorId: string) => Promise<Answer>
let cards: (operatorId: string) => Promise<Answer>
const { client } = fakeSupabase([])
mockNuxtImport('useSupabaseClient', () => () => ({
  ...client,
  rpc: (name: string, args: { p_operator_id: string }) => name === 'list_staff_cards' ? cards(args.p_operator_id) : staff(),
  from: (table: string) => table === 'shared_phone'
    ? { select: () => ({ eq: (_: string, id: string) => phones(id) }) }
    : client.from(table),
}))
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))

const member = { user_id: 'me', role: 'owner', display_name: 'Hanako', email: null, is_me: true, signed_in: true }
const phone = (name: string, created_by = 'me') => ({ id: name, name, created_by, created_at: '2026-12-21T00:30:00Z', last_used_at: null })
const ok = (data: unknown): Answer => ({ data, error: null })

const driver = { ...member, user_id: 'd1', role: 'driver', display_name: 'Taro', is_me: false }
const card = (state: string, user_id = 'd1') => ({ user_id, can_make: true, state, card_number: 'NUM1', made_at: '2026-12-21T00:30:00Z', start_code_expires_at: null, wait_until: null, last_used_at: null, wrong_pins_30_days: 0 })

beforeEach(() => {
  phones = async () => ok([])
  cards = async () => ok([])
})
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

  it.each([
    ['without staff cards on the server', { code: 'PGRST202', message: 'no function' }, false],
    ['when the cards cannot be read', { message: 'Failed to fetch' }, true],
  ])('shows the drivers %s', async (_, error, says) => {
    staff = async () => ok([member, driver])
    cards = async () => ({ data: null, error })
    const wrapper = await mount()
    expect(has(wrapper, 'staff-row')).toBe(true)
    expect(has(wrapper, 'staff-cards-failed')).toBe(says)
    for (const id of ['staff-cards', 'edit-staff-card', 'staff-card-chip']) expect(has(wrapper, id)).toBe(false)
    wrapper.unmount()
  })

  it('shows each driver\'s card, and drops the cards of the operator chosen before', async () => {
    staff = async () => ok([member, driver])
    let late: (a: Answer) => void = () => {}
    cards = id => id === OP ? new Promise((resolve) => { late = resolve }) : Promise.resolve(ok([card('locked')]))
    const wrapper = await mount()
    expect(has(wrapper, 'staff-card-chip')).toBe(false)
    useState<string | null>('operator-current').value = OTHER
    await flushPromises()
    late(ok([card('active')]))
    await flushPromises()
    expect(wrapper.get('[data-testid="staff-card-chip"]').attributes('data-state')).toBe('locked')
    expect(has(wrapper, 'edit-staff-card')).toBe(true)
    wrapper.unmount()
  })

  it('asks again who is in a shift when a card dialog opens', async () => {
    vi.stubGlobal('visualViewport', new EventTarget())
    staff = async () => ok([member, driver])
    cards = async () => ok([card('active')])
    const wrapper = await mount()
    const asked = vi.spyOn(client, 'from')
    await wrapper.get('[data-testid="edit-staff-card"]').trigger('click')
    await flushPromises()
    expect(asked).toHaveBeenCalledWith('shift_crew')
    asked.mockClear()
    await wrapper.get('[data-testid="staff-cards-make"]').trigger('click')
    await flushPromises()
    expect(asked).toHaveBeenCalledWith('shift_crew')
    wrapper.unmount()
    vi.unstubAllGlobals()
  })
})
