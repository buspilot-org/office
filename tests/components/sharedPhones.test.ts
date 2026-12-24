import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import PhoneSetupDialog from '~/components/PhoneSetupDialog.vue'
import SharedPhonesCard from '~/components/SharedPhonesCard.vue'
import type { SharedPhone } from '~/utils/sharedPhone'

const OP = 'd0000000-0000-4000-8000-000000000001'
const NOW = new Date('2026-12-24T06:00:00Z')

type Answer = { data: unknown, error: unknown }
let rpc = vi.fn()
/** What shared_phone answers when the dialog asks for the phone. */
let registered: Answer = { data: null, error: null }
const asked = vi.fn()
/** What shared_phone answers when the dialog asks whether the server has it. */
let probe: Answer = { data: [], error: null }
const probed = vi.fn()

mockNuxtImport('useSupabaseClient', () => () => ({
  rpc: (...a: unknown[]) => rpc(...a),
  from: (table: string) => {
    const chain = {
      select: () => chain,
      limit: () => {
        probed()
        return { abortSignal: async () => probe }
      },
      eq: (column: string, value: string) => {
        asked(table, column, value)
        return chain
      },
      abortSignal: () => chain,
      maybeSingle: async () => registered,
    }
    return chain
  },
}))
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))
mockNuxtImport('useRuntimeConfig', original => (...args: Parameters<typeof original>) => {
  const config = original(...args)
  return {
    ...config,
    public: { ...config.public, positionsUrl: 'https://engine.example.org/v1/positions', supabase: { ...config.public.supabase, url: 'https://abc.example.org', key: 'sb_publishable_x' } },
  }
})

if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

const byTestId = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`)
async function click(id: string) {
  byTestId(id)!.click()
  await flushPromises()
}
async function submitName(value: string) {
  const el = byTestId('shared-phone-name')!.querySelector('input')!
  el.value = value
  el.dispatchEvent(new Event('input'))
  await flushPromises()
  byTestId('shared-phone-form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  await flushPromises()
}
async function pass(ms: number) {
  await vi.advanceTimersByTimeAsync(ms)
  await flushPromises()
}
const payloadOf = (id: string) => JSON.parse(byTestId(id)!.dataset.payload!)
const code = (over: object = {}) => ({ data: { id: 'phone-1', code: 'ABCD-EFGH-JK23', expires_at: new Date(Date.now() + 30 * 60_000).toISOString(), ...over }, error: null })
const notices = () => useState<{ text: string, color: string }[]>('notices').value ?? []
let visibility: DocumentVisibilityState = 'visible'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: NOW })
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility })
  useState<string | null>('operator-current').value = OP
  useState('operator-memberships').value = [{ role: 'owner', operator: { id: OP, slug: 'demo', name: { ja: 'デモ' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '2026-11-26T00:00:00+00:00' } }]
})
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
  rpc = vi.fn()
  asked.mockClear()
  registered = { data: null, error: null }
  probe = { data: [], error: null }
  probed.mockClear()
  visibility = 'visible'
  useState('notices').value = []
})

async function openDialog() {
  const wrapper = await mountSuspended(PhoneSetupDialog, { props: { modelValue: true } })
  await flushPromises()
  return wrapper
}

describe('connect a phone', () => {
  it('keeps the code for people\'s own phones as it was, with the line about printing', async () => {
    const wrapper = await openDialog()
    const payload = payloadOf('phone-setup-qr')
    expect(payload).toMatchObject({ t: 'buspilot-setup', v: 1, phone: 'personal' })
    expect(payload).not.toHaveProperty('phoneCode')
    expect(byTestId('phone-setup-print')).not.toBeNull()
    expect(rpc).not.toHaveBeenCalled()
    expect(probed).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('asks for a name, shows a code for one phone, and says when it is registered', async () => {
    rpc.mockResolvedValue(code())
    const wrapper = await openDialog()
    await click('phone-shelf')
    expect(byTestId('phone-setup-qr')).toBeNull()
    expect(byTestId('phone-setup-print')).toBeNull()
    await submitName('  営業所   1番 ')
    expect(rpc).toHaveBeenCalledWith('issue_shared_phone_code', { p_operator_id: OP, p_name: '営業所 1番' })
    expect(payloadOf('shared-phone-qr')).toMatchObject({ t: 'buspilot-setup', v: 1, phone: 'shelf', phoneCode: 'ABCD-EFGH-JK23' })
    expect(byTestId('shared-phone-expires')!.textContent).toContain('15:30')
    // Keyboard users go on from the code, then from the result.
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement!.getAttribute('role')).toBe('group')
    expect(document.activeElement!.contains(byTestId('shared-phone-qr'))).toBe(true)
    expect(byTestId('phone-setup-print')).toBeNull()

    await pass(4_000)
    expect(asked).toHaveBeenLastCalledWith('shared_phone', 'id', 'phone-1')
    expect(byTestId('shared-phone-registered')).toBeNull()
    registered = { data: { id: 'phone-1' }, error: null }
    await pass(4_000)
    expect(byTestId('shared-phone-registered')!.textContent).toContain('営業所 1番')
    expect(byTestId('shared-phone-qr')).toBeNull()
    expect(document.activeElement).toBe(byTestId('shared-phone-registered'))
    expect(wrapper.emitted('changed')).toHaveLength(1)

    // Nothing is asked any more.
    asked.mockClear()
    await pass(60_000)
    expect(asked).not.toHaveBeenCalled()
    await click('shared-phone-another')
    expect(byTestId('shared-phone-form')).not.toBeNull()
    expect(wrapper.emitted('changed')).toHaveLength(1)
    wrapper.unmount()
  })

  it('goes on after a failed check, and asks nothing while the tab is hidden', async () => {
    rpc.mockResolvedValue(code())
    const wrapper = await openDialog()
    await click('phone-shelf')
    await submitName('棚')
    registered = { data: null, error: { message: 'Failed to fetch' } }
    await pass(4_000)
    expect(byTestId('shared-phone-qr')).not.toBeNull()
    visibility = 'hidden'
    asked.mockClear()
    await pass(60_000)
    expect(asked).not.toHaveBeenCalled()
    registered = { data: { id: 'phone-1' }, error: null }
    visibility = 'visible'
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(byTestId('shared-phone-registered')).not.toBeNull()
    wrapper.unmount()
  })

  it('stops when the code has run out and offers a new one', async () => {
    rpc.mockResolvedValue(code())
    const wrapper = await openDialog()
    await click('phone-shelf')
    await submitName('棚')
    await pass(31 * 60_000)
    expect(byTestId('shared-phone-expired')).not.toBeNull()
    expect(byTestId('shared-phone-qr')).toBeNull()
    asked.mockClear()
    await pass(60_000)
    expect(asked).not.toHaveBeenCalled()
    rpc.mockResolvedValue(code({ id: 'phone-2', code: 'WXYZ-2345-6789' }))
    await click('shared-phone-new-code')
    expect(payloadOf('shared-phone-qr').phoneCode).toBe('WXYZ-2345-6789')
    await pass(4_000)
    expect(asked).toHaveBeenLastCalledWith('shared_phone', 'id', 'phone-2')
    wrapper.unmount()
  })

  it('notices a phone that registered in the last moment, also after a failed check', async () => {
    rpc.mockResolvedValue(code())
    const wrapper = await openDialog()
    await click('phone-shelf')
    await submitName('棚')
    registered = { data: null, error: { message: 'Failed to fetch' } }
    await pass(30 * 60_000 + 25_000)
    expect(byTestId('shared-phone-expired')).not.toBeNull()
    registered = { data: { id: 'phone-1' }, error: null }
    await pass(4_000)
    expect(byTestId('shared-phone-registered')).not.toBeNull()
    wrapper.unmount()
  })

  it('gives up some time after the end when every check fails', async () => {
    rpc.mockResolvedValue(code())
    const wrapper = await openDialog()
    await click('phone-shelf')
    await submitName('棚')
    registered = { data: null, error: { message: 'Failed to fetch' } }
    await pass(32 * 60_000)
    asked.mockClear()
    await pass(60_000)
    expect(asked).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('shows the code for 30 minutes also when this computer\'s clock is wrong', async () => {
    rpc.mockResolvedValue(code({ expires_at: '2026-12-24T03:00:00Z' }))
    const wrapper = await openDialog()
    await click('phone-shelf')
    await submitName('棚')
    expect(byTestId('shared-phone-qr')).not.toBeNull()
    expect(byTestId('shared-phone-expires')!.textContent).toContain('30 min left')
    wrapper.unmount()
  })

  it('drops a code that arrives after the dialog moved on', async () => {
    let answer: (a: Answer) => void = () => {}
    rpc.mockReturnValue(new Promise<Answer>((resolve) => { answer = resolve }))
    const wrapper = await openDialog()
    await click('phone-shelf')
    await submitName('棚')
    await click('phone-personal')
    answer(code())
    await flushPromises()
    await pass(10_000)
    expect(asked).not.toHaveBeenCalled()
    expect(byTestId('shared-phone-qr')).toBeNull()
    wrapper.unmount()
  })

  it('loads the list again when it goes with a code open', async () => {
    rpc.mockResolvedValue(code())
    const wrapper = await openDialog()
    await click('phone-shelf')
    await submitName('棚')
    await click('phone-personal')
    expect(wrapper.emitted('changed')).toHaveLength(1)
    asked.mockClear()
    await pass(60_000)
    expect(asked).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('says plainly why there is no code', async () => {
    const wrapper = await openDialog()
    await click('phone-shelf')
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'operator not found or not allowed' } })
    await submitName('棚')
    expect(byTestId('shared-phone-problem')!.textContent).toBe('The code cannot be made right now. Please wait a moment and try again.')
    rpc.mockResolvedValue({ data: null, error: { code: '54000', message: 'limit', hint: 'limit:shared_phone_codes_per_operator:50' } })
    await submitName('棚')
    expect(byTestId('shared-phone-problem')!.textContent).toContain('about 30 minutes')
    rpc.mockResolvedValue({ data: null, error: { code: '54000', message: 'limit', hint: 'limit:shared_phones_per_operator:1000' } })
    await submitName('棚')
    expect(byTestId('shared-phone-problem')!.textContent).toContain('at most 1,000 shared phones')
    wrapper.unmount()
  })

  it('does not send an empty or too long name', async () => {
    const wrapper = await openDialog()
    await click('phone-shelf')
    await submitName('   ')
    await submitName('あ'.repeat(61))
    expect(rpc).not.toHaveBeenCalled()
    wrapper.unmount()
  })
})

describe('a server without shared phones', () => {
  it('shows the operator\'s code for shared phones as before, without the line about printing', async () => {
    probe = { data: null, error: { code: 'PGRST205', message: 'Could not find the table' } }
    const wrapper = await openDialog()
    await click('phone-shelf')
    expect(byTestId('shared-phone-form')).toBeNull()
    expect(payloadOf('phone-setup-qr')).toMatchObject({ phone: 'shelf' })
    expect(payloadOf('phone-setup-qr')).not.toHaveProperty('phoneCode')
    expect(byTestId('phone-setup-print')).toBeNull()
    wrapper.unmount()
  })

  it('asks for the name when it cannot tell', async () => {
    probe = { data: null, error: { message: 'Failed to fetch' } }
    const wrapper = await openDialog()
    await click('phone-shelf')
    expect(byTestId('shared-phone-form')).not.toBeNull()
    // Making the code finds out: then as above.
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } })
    await submitName('棚')
    expect(byTestId('shared-phone-form')).toBeNull()
    expect(payloadOf('phone-setup-qr')).toMatchObject({ phone: 'shelf' })
    wrapper.unmount()
  })
})

describe('Buspilot support', () => {
  it('makes no codes for shared phones, and is told who can', async () => {
    useState<{ supportUntil?: string }[]>('operator-memberships').value[0]!.supportUntil = '2026-12-31T00:00:00Z'
    const wrapper = await openDialog()
    expect(byTestId('phone-setup-qr')).not.toBeNull()
    await click('phone-shelf')
    expect(byTestId('shared-phone-support')).not.toBeNull()
    expect(byTestId('shared-phone-form')).toBeNull()
    wrapper.unmount()
  })
})

describe('the list of shared phones', () => {
  const phones: SharedPhone[] = [
    { id: 'p10', name: 'Office 10', created_by: 'gone', created_at: '2026-12-20T00:00:00Z', last_used_at: null },
    { id: 'p2', name: 'Office 2', created_by: 'u1', created_at: '2026-12-21T00:30:00Z', last_used_at: '2026-12-23T22:15:00Z' },
    { id: 'p3', name: 'Office 3', created_by: null, created_at: '2026-12-21T00:30:00Z', last_used_at: null },
  ]
  const mount = (state: 'loading' | 'ready' | 'missing' | 'failed', list = phones) =>
    mountSuspended(SharedPhonesCard, { props: { phones: list, state, personName: (id: string) => id === 'u1' ? 'Hanako' : null } })

  it('shows name, registered when and by whom, and last use', async () => {
    const wrapper = await mount('ready')
    const rows = wrapper.findAll('[data-testid="shared-phone-row"]').map(r => r.text())
    expect(rows).toHaveLength(3)
    expect(rows[0]).toContain('Office 2')
    expect(rows[0]).toContain('Registered 2026-12-21 09:30 by Hanako')
    expect(rows[0]).toContain('Last used 2026-12-24 07:15')
    // Someone who has left, or whose account is gone.
    expect(rows[1]).toContain('Office 3')
    expect(rows[1]).toContain('by someone no longer on the staff')
    expect(rows[2]).toContain('by someone no longer on the staff')
    expect(rows[2]).not.toContain('Last used')
  })

  it('does not say that someone has left while the staff list is not there', async () => {
    const wrapper = await mountSuspended(SharedPhonesCard, { props: { phones, state: 'ready' as const, personName: () => undefined } })
    const row = wrapper.findAll('[data-testid="shared-phone-row"]')[0]!.text()
    expect(row).toContain('Registered 2026-12-21 09:30')
    expect(row).not.toContain('no longer')
  })

  it('shows nothing before the answer or without the server part, and says when it could not load', async () => {
    expect((await mount('loading')).find('[data-testid="shared-phones"]').exists()).toBe(false)
    expect((await mount('missing')).find('[data-testid="shared-phones"]').exists()).toBe(false)
    expect((await mount('failed', [])).find('[data-testid="shared-phones-failed"]').exists()).toBe(true)
    expect((await mount('ready', [])).find('[data-testid="shared-phones-empty"]').exists()).toBe(true)
  })

  async function removeFirst() {
    const wrapper = await mount('ready')
    await wrapper.find('[data-testid="shared-phone-remove"]').trigger('click')
    await flushPromises()
    expect(rpc).not.toHaveBeenCalled()
    const confirm = [...document.body.querySelectorAll<HTMLElement>('.v-dialog .v-btn')].find(b => b.textContent === 'Remove')!
    confirm.click()
    await flushPromises()
    return wrapper
  }

  it('removes a phone after a question', async () => {
    rpc.mockResolvedValue({ data: { status: 'removed' }, error: null })
    const wrapper = await removeFirst()
    expect(rpc).toHaveBeenCalledWith('remove_shared_phone', { p_id: 'p2' })
    expect(notices().at(-1)?.text).toContain('Removed Office 2')
    expect(wrapper.emitted('changed')).toHaveLength(1)
  })

  it('says so when removing did not work, and loads the list again', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'phone not found or not allowed' } })
    const wrapper = await removeFirst()
    expect(notices().at(-1)?.text).toContain('could not be removed')
    expect(notices().at(-1)?.text).not.toContain('phone not found')
    expect(wrapper.emitted('changed')).toHaveLength(1)
  })
})
