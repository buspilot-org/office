import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { h } from 'vue'
import AddDriverDialog from '~/components/AddDriverDialog.vue'
import InviteStaffDialog from '~/components/InviteStaffDialog.vue'
import StaffNameDialog from '~/components/StaffNameDialog.vue'
import StaffContact from '~/components/StaffContact.vue'
import StaffRowActions from '~/components/StaffRowActions.vue'

const OP = 'd0000000-0000-4000-8000-000000000001'

let invoke = vi.fn()
let rpc = vi.fn()
mockNuxtImport('useSupabaseClient', () => () => ({ functions: { invoke: (...a: unknown[]) => invoke(...a) }, rpc: (...a: unknown[]) => rpc(...a) }))
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))

if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

function owner() {
  useState<string | null>('operator-current').value = OP
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: OP, slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00' } }]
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
  invoke = vi.fn()
  rpc = vi.fn()
  useState('notices').value = []
})

describe('InviteStaffDialog', () => {
  it('sends email, role and name to invite-staff and reports success', async () => {
    owner()
    invoke.mockResolvedValue({ data: { status: 'added' }, error: null })
    const wrapper = await mountSuspended(InviteStaffDialog, { props: { modelValue: true } })
    await flushPromises()
    expect(byTestId('send-invite')!.hasAttribute('disabled')).toBe(true)
    await type('invite-email', ' Hanako@Example.org ')
    await type('invite-name', '  佐藤   花子 ')
    await click('send-invite')
    expect(invoke).toHaveBeenCalledWith('invite-staff', {
      body: { operator_id: OP, email: 'Hanako@Example.org', role: 'driver', display_name: '佐藤 花子' },
    })
    expect(wrapper.emitted('invited')).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([false])
    expect(notices().at(-1)?.text).toContain('Added Hanako@Example.org')
  })

  it('shows the reason when the function refuses', async () => {
    owner()
    const response = new Response(JSON.stringify({ error: 'rate_limited' }), { status: 429 })
    invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError(response) })
    const wrapper = await mountSuspended(InviteStaffDialog, { props: { modelValue: true } })
    await flushPromises()
    await type('invite-email', 'new@example.org')
    await click('send-invite')
    expect(byTestId('invite-problem')!.textContent).toContain('Too many invitations')
    expect(wrapper.emitted('invited')).toBeUndefined()
  })

  it('says when the person is already on the staff', async () => {
    owner()
    invoke.mockResolvedValue({ data: { status: 'already_staff' }, error: null })
    await mountSuspended(InviteStaffDialog, { props: { modelValue: true } })
    await flushPromises()
    await type('invite-email', 'known@example.org')
    await click('send-invite')
    expect(notices().at(-1)?.text).toContain('already on your staff')
  })
})

describe('AddDriverDialog', () => {
  const refused = (error: string, status: number) => ({ data: null, error: new FunctionsHttpError(new Response(JSON.stringify({ error }), { status })) })

  it('adds a driver by name, and says that they sign in only with the card', async () => {
    owner()
    invoke.mockResolvedValue({ data: { status: 'added', user_id: 'new' }, error: null })
    const wrapper = await mountSuspended(AddDriverDialog, { props: { modelValue: true } })
    await flushPromises()
    expect(byTestId('add-driver-only')!.textContent).toContain('only with their staff card and PIN on a shared phone')
    expect(byTestId('add-driver-save')!.hasAttribute('disabled')).toBe(true)
    await type('add-driver-name', '   ')
    expect(byTestId('add-driver-save')!.hasAttribute('disabled')).toBe(true)
    await type('add-driver-name', '  佐藤   一郎 ')
    await click('add-driver-save')
    expect(invoke).toHaveBeenCalledWith('add-driver', { body: { operator_id: OP, display_name: '佐藤 一郎' } })
    expect(wrapper.emitted('added')).toEqual([['new']])
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([false])
    expect(notices().at(-1)?.text).toBe('Added 佐藤 一郎.')
  })

  it.each([
    ['not_allowed', 403, 'Only owners can add drivers', undefined],
    ['rate_limited', 429, 'No more drivers can be added today', undefined],
    ['failed', 500, 'could not be added', undefined],
    // A gateway's answer: the driver may be there, so the list is read again.
    ['something else', 502, 'not certain that this worked', [[]]],
    ['invalid_request', 400, 'Please check the name', undefined],
    ['not_signed_in', 401, 'sign-in has expired', undefined],
    // The gateway's own words: nobody was added.
    ['Invalid JWT', 401, 'sign-in has expired', undefined],
    ['no such function', 404, 'could not be added', undefined],
  ])('says why it did not work: %s', async (error, status, text, unknown) => {
    owner()
    invoke.mockResolvedValue(refused(error, status))
    const wrapper = await mountSuspended(AddDriverDialog, { props: { modelValue: true } })
    await flushPromises()
    await type('add-driver-name', 'Ichiro')
    await click('add-driver-save')
    expect(byTestId('add-driver-problem')!.textContent).toContain(text)
    expect(input('add-driver-name').value).toBe('Ichiro')
    expect(wrapper.emitted('added')).toBeUndefined()
    expect(wrapper.emitted('unknown')).toEqual(unknown)
  })

  it('a name that is in the list already: only as another person', async () => {
    owner()
    await mountSuspended(AddDriverDialog, { props: { modelValue: true, names: ['佐藤 一郎'] } })
    await flushPromises()
    await type('add-driver-name', '佐藤 二郎')
    expect(byTestId('add-driver-known')).toBeNull()
    await type('add-driver-name', '佐藤  一郎')
    expect(byTestId('add-driver-known')!.textContent).toContain('already in the list')
    expect(byTestId('add-driver-save')!.textContent).toContain('Add another person')
  })

  it('an answer for the operator chosen before says nothing in the new one\'s form', async () => {
    owner()
    let answer: (a: unknown) => void = () => {}
    invoke.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    const wrapper = await mountSuspended(AddDriverDialog, { props: { modelValue: true } })
    await flushPromises()
    await type('add-driver-name', 'Ichiro')
    await click('add-driver-save')
    useState<string | null>('operator-current').value = 'other'
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([false])
    answer(refused('not_allowed', 403))
    await flushPromises()
    expect(byTestId('add-driver-problem')).toBeNull()
    expect(wrapper.emitted('added')).toBeUndefined()
  })

  it('no answer at all: not certain', async () => {
    owner()
    invoke.mockRejectedValue(new Error('network'))
    const wrapper = await mountSuspended(AddDriverDialog, { props: { modelValue: true } })
    await flushPromises()
    await type('add-driver-name', 'Ichiro')
    await click('add-driver-save')
    expect(byTestId('add-driver-problem')!.textContent).toContain('not certain that this worked')
    expect(wrapper.emitted('unknown')).toHaveLength(1)
  })
})

describe('StaffNameDialog', () => {
  it('saves one\'s own name, the only name anyone sets (server#202)', async () => {
    owner()
    rpc.mockResolvedValue({ data: '山田 太郎', error: null })
    const wrapper = await mountSuspended(StaffNameDialog, { props: { modelValue: true, person: { userId: 'me', name: null } } })
    await flushPromises()
    expect(body().textContent).toContain('Your name')
    expect(byTestId('staff-name-suggested')).toBeNull()
    await type('staff-name-input', ' 山田  太郎 ')
    await click('save-staff-name')
    expect(rpc).toHaveBeenCalledWith('set_staff_display_name', { p_user_id: 'me', p_display_name: '山田 太郎' })
    expect(wrapper.emitted('saved')).toEqual([['山田 太郎']])
  })

  it('asks on first sign-in with the suggestion prefilled, and offers Later', async () => {
    owner()
    rpc.mockResolvedValue({ data: null, error: null })
    await mountSuspended(StaffNameDialog, { props: { modelValue: true, person: { userId: 'me', name: 'Sato' }, prompt: true } })
    await flushPromises()
    expect(body().textContent).toContain('Please enter your name')
    expect(input('staff-name-input').value).toBe('Sato')
    expect(byTestId('staff-name-suggested')!.textContent).toContain('Your office suggested this name')
    expect(byTestId('cancel-staff-name')!.textContent).toContain('Later')
    await type('staff-name-input', '   ')
    await click('save-staff-name')
    expect(rpc).toHaveBeenCalledWith('set_staff_display_name', { p_user_id: 'me', p_display_name: null })
  })

  it('closes and asks for a reload when the server refuses', async () => {
    owner()
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'staff member not found or not allowed' } })
    const wrapper = await mountSuspended(StaffNameDialog, { props: { modelValue: true, person: { userId: 'me', name: 'Sato' } } })
    await flushPromises()
    await type('staff-name-input', 'Suzuki')
    await click('save-staff-name')
    expect(wrapper.emitted('refused')).toHaveLength(1)
    expect(wrapper.emitted('saved')).toBeUndefined()
    expect(notices().at(-1)?.text).toContain('could not be changed')
  })

  it('does not save names that are too long', async () => {
    owner()
    await mountSuspended(StaffNameDialog, { props: { modelValue: true, person: { userId: 'me', name: null } } })
    await flushPromises()
    await type('staff-name-input', 'x'.repeat(61))
    expect(byTestId('save-staff-name')!.hasAttribute('disabled')).toBe(true)
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('StaffContact', () => {
  const U = 'b1500000-0000-4000-8000-0000000000d1'

  it('shows the short ID, the email and that the person has not signed in yet', async () => {
    const wrapper = await mountSuspended(StaffContact, { props: { member: { user_id: U, display_name: 'Aoki', email: 'a@example.org', signed_in: false, is_me: false, card_only: false } } })
    expect(wrapper.find('[data-testid="staff-id"]').text()).toBe('ID b1500000')
    expect(wrapper.find('[data-testid="staff-id"]').attributes('title')).toBe(U)
    expect(wrapper.text()).toContain('a@example.org')
    expect(wrapper.text()).toContain('Not active here yet')
  })

  it('shows editors only the ID (no email, no sign-in state)', async () => {
    const wrapper = await mountSuspended(StaffContact, { props: { member: { user_id: U, display_name: 'Aoki', email: null, signed_in: null, is_me: false, card_only: false } } })
    expect(wrapper.find('[data-testid="staff-id"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="staff-email"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="staff-not-signed-in"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="staff-no-email"]').exists()).toBe(false)
  })

  it.each([true, null])('says "no email" for a driver without one (signed_in: %s)', async (signed_in) => {
    const wrapper = await mountSuspended(StaffContact, { props: { member: { user_id: U, display_name: 'Aoki', email: null, signed_in, is_me: false, card_only: true } } })
    expect(wrapper.find('[data-testid="staff-no-email"]').text()).toBe('No email')
    expect(wrapper.find('[data-testid="staff-id"]').exists()).toBe(true)
  })

  it('no second ID for people without a name: their label already is the short ID', async () => {
    const wrapper = await mountSuspended(StaffContact, { props: { member: { user_id: U, display_name: null, email: 'a@example.org', signed_in: true, is_me: false, card_only: false } } })
    expect(wrapper.find('[data-testid="staff-id"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('a@example.org')
  })
})

describe('StaffRowActions', () => {
  it('shows the allowed buttons with the person in their names, after the row\'s own', async () => {
    const wrapper = await mountSuspended(StaffRowActions, {
      props: { person: 'Aoki', canRename: true, canRemove: true },
      slots: { default: () => h('button', { 'data-testid': 'own' }, 'Own') },
    })
    const buttons = wrapper.findAll('button')
    expect(buttons.map(b => b.attributes('data-testid'))).toEqual(['own', 'rename-staff', 'remove-staff'])
    expect(wrapper.find('[data-testid="rename-staff"]').attributes('aria-label')).toBe('Edit the name of Aoki')
    expect(wrapper.find('[data-testid="remove-staff"]').attributes('aria-label')).toBe('Remove Aoki')
    await wrapper.find('[data-testid="rename-staff"]').trigger('click')
    await wrapper.find('[data-testid="remove-staff"]').trigger('click')
    expect(wrapper.emitted('rename')).toHaveLength(1)
    expect(wrapper.emitted('remove')).toHaveLength(1)
  })

  it('shows only the edit button on one\'s own row', async () => {
    const wrapper = await mountSuspended(StaffRowActions, { props: { person: 'You', canRename: true, canRemove: false } })
    expect(wrapper.find('[data-testid="rename-staff"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="remove-staff"]').exists()).toBe(false)
  })

  it('hides what is not allowed', async () => {
    const wrapper = await mountSuspended(StaffRowActions, { props: { person: 'Aoki', canRename: false, canRemove: false } })
    expect(wrapper.find('[data-testid="rename-staff"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="remove-staff"]').exists()).toBe(false)
  })
})
