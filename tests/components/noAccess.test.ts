// The no-access page: its own text for a Buspilot support account (office#98).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import NoAccess from '~/pages/no-access.vue'
import { forgetReferralCode, rememberedReferralCode, rememberReferralCode } from '~/utils/signUp'

const rpc = vi.fn()
const invoke = vi.fn()
mockNuxtImport('useSupabaseClient', () => () => ({
  rpc: (...a: unknown[]) => rpc(...a),
  functions: { invoke: (...a: unknown[]) => invoke(...a) },
  auth: { signOut: vi.fn(), getSession: () => Promise.resolve({ data: { session: null } }) },
}))

async function text() {
  const wrapper = await mountSuspended(NoAccess)
  await flushPromises()
  expect(rpc).toHaveBeenCalledWith('is_support_account')
  return wrapper.text()
}

beforeEach(async () => {
  await useNuxtApp().$i18n.setLocale('ja')
  rpc.mockReset()
  invoke.mockReset()
})

describe('no-access page', () => {
  it('support account: says no operator has let the team edit', async () => {
    rpc.mockResolvedValue({ data: true, error: null })
    const shown = await text()
    expect(shown).toContain('サポートを任されている事業者はありません')
    expect(shown).toContain('「サポート」画面')
    expect(shown).not.toContain('オーナーに追加を依頼')
  })

  it('support account in English', async () => {
    await useNuxtApp().$i18n.setLocale('en')
    rpc.mockResolvedValue({ data: true, error: null })
    const shown = await text()
    expect(shown).toContain('No operator has let the Buspilot team edit right now')
    expect(shown).toContain('Reload this page')
  })

  it('anyone else: asks them to be added', async () => {
    rpc.mockResolvedValue({ data: false, error: null })
    expect(await text()).toContain('オーナーに追加を依頼')
  })

  it('check fails: the usual text', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'not found' } })
    expect(await text()).toContain('オーナーに追加を依頼')
  })

  it('until the check answers: only the title, no advice', async () => {
    rpc.mockReturnValue(new Promise(() => {}))
    const wrapper = await mountSuspended(NoAccess)
    await flushPromises()
    expect(wrapper.text()).toContain('事業者へのアクセス権がありません')
    expect(wrapper.text()).not.toContain('オーナーに追加を依頼')
    expect(wrapper.text()).not.toContain('「サポート」画面')
  })

  it('sign-up open: anyone but support registers their organisation here', async () => {
    rpc.mockImplementation((name: string) => Promise.resolve({ data: name === 'signup_open', error: null }))
    invoke.mockResolvedValue({ data: { error: 'rate_limited' }, error: null })
    const wrapper = await mountSuspended(NoAccess)
    await flushPromises()
    expect(wrapper.find('[data-testid="operator-sign-up"]').exists()).toBe(true)
    expect(wrapper.text()).not.toContain('オーナーに追加を依頼')
    await wrapper.find('input[name="organization"]').setValue('  北野   バス ')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(invoke).toHaveBeenCalledWith('create-operator', {
      body: { name: '北野   バス', languages: ['ja'], timezone: 'Asia/Tokyo', referral_code: null, captcha_token: '' },
    })
    expect(wrapper.text()).toContain('明日もう一度')
  })

  it('starts with the referral code of the link, and sends it (office#166)', async () => {
    rememberReferralCode('ABCD2345')
    rpc.mockImplementation((name: string) => Promise.resolve({ data: name === 'signup_open', error: null }))
    invoke.mockResolvedValue({ data: { error: 'rate_limited' }, error: null })
    const wrapper = await mountSuspended(NoAccess)
    await flushPromises()
    await wrapper.find('input[name="organization"]').setValue('北野バス')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(invoke.mock.calls[0]![1].body.referral_code).toBe('ABCD2345')
    expect(rememberedReferralCode(), 'kept until the operator is created').toBe('ABCD2345')
    forgetReferralCode()
    expect(rememberedReferralCode()).toBe('')
  })

  it('sign-up open, but a support account: no form', async () => {
    rpc.mockResolvedValue({ data: true, error: null })
    const wrapper = await mountSuspended(NoAccess)
    await flushPromises()
    expect(wrapper.find('[data-testid="operator-sign-up"]').exists()).toBe(false)
  })

  it('a field the server refuses is marked at the field', async () => {
    rpc.mockImplementation((name: string) => Promise.resolve({ data: name === 'signup_open', error: null }))
    invoke.mockResolvedValue({ data: null, error: null })
    invoke.mockResolvedValueOnce({ data: { error: 'invalid_request', field: 'timezone' }, error: null })
    const wrapper = await mountSuspended(NoAccess)
    await flushPromises()
    await wrapper.find('input[name="organization"]').setValue('北野バス')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('このタイムゾーンは使えません')
  })

  it('already signed up once: says so plainly, no reload loop', async () => {
    rpc.mockImplementation((name: string) => Promise.resolve({ data: name === 'signup_open', error: null }))
    invoke.mockResolvedValue({ data: { error: 'already_has_operator' }, error: null })
    const wrapper = await mountSuspended(NoAccess)
    await flushPromises()
    await wrapper.find('input[name="organization"]').setValue('北野バス')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('登録は1人1つまで')
    expect(wrapper.text()).not.toContain('再読み込み')
  })

  it('support check fails while sign-up is open: no form', async () => {
    rpc.mockImplementation((name: string) => Promise.resolve(name === 'signup_open'
      ? { data: true, error: null }
      : { data: null, error: { message: 'x' } }))
    const wrapper = await mountSuspended(NoAccess)
    await flushPromises()
    expect(wrapper.find('[data-testid="operator-sign-up"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('オーナーに追加を依頼')
  })
})
