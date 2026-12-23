// The sign-in page with and without the Turnstile captcha (office#70).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import Login from '~/pages/login.vue'
import { forgetPasskeysOn } from '~/composables/usePasskeysOn'
import { rememberedReferralCode, rememberReferralCode } from '~/utils/signUp'
import type { TurnstileApi } from '~/utils/turnstile'

const signInWithOtp = vi.fn()
const signInWithPasskey = vi.fn()
const rpc = vi.fn()
const invoke = vi.fn()
mockNuxtImport('useSupabaseClient', () => () => ({
  auth: {
    signInWithOtp: (...a: unknown[]) => signInWithOtp(...a),
    signInWithPasskey: (...a: unknown[]) => signInWithPasskey(...a),
  },
  rpc: (...a: unknown[]) => rpc(...a),
  functions: { invoke: (...a: unknown[]) => invoke(...a) },
}))
mockNuxtImport('useSupabaseSession', () => () => ref(null))
mockNuxtImport('useSupabaseCookieRedirect', () => () => ({ pluck: () => null }))

// A stand-in for Cloudflare's script: remembers the options and lets the
// test hand out tokens.
let options: Parameters<TurnstileApi['render']>[1] | undefined
const turnstile = {
  render: vi.fn((_el: HTMLElement, o: Parameters<TurnstileApi['render']>[1]) => {
    options = o
    return 'w1'
  }),
  reset: vi.fn(),
  remove: vi.fn(),
}

function setSiteKey(key: string) {
  useRuntimeConfig().public.turnstileSiteKey = key
}

async function mountWithEmail() {
  const wrapper = await mountSuspended(Login)
  await wrapper.find('input[name="email"]').setValue('staff@example.com')
  await flushPromises()
  return wrapper
}

const sendButton = (w: Awaited<ReturnType<typeof mountWithEmail>>) => w.find('button[type="submit"]')

beforeEach(async () => {
  await useNuxtApp().$i18n.setLocale('ja')
  window.turnstile = turnstile
  options = undefined
  signInWithOtp.mockReset().mockResolvedValue({ data: {}, error: null })
  rpc.mockReset().mockResolvedValue({ data: false, error: null })
  invoke.mockReset().mockResolvedValue({ data: { status: 'ok' }, error: null })
  turnstile.render.mockClear()
  turnstile.reset.mockClear()
  turnstile.remove.mockClear()
})

afterEach(() => {
  setSiteKey('')
  delete window.turnstile
})

describe('sign-in page', () => {
  it('without a site key: no check, the code request has no token', async () => {
    const wrapper = await mountWithEmail()
    expect(wrapper.find('[data-testid="turnstile"]').exists()).toBe(false)
    expect(turnstile.render).not.toHaveBeenCalled()
    expect(sendButton(wrapper).attributes('disabled')).toBeUndefined()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: 'staff@example.com',
      options: { shouldCreateUser: false, captchaToken: undefined },
    })
    expect(wrapper.text()).toContain('ワンタイムコード')
  })

  it('with a site key: waits for the check, sends its token once, then starts a new check', async () => {
    setSiteKey('1x00000000000000000000AA')
    const wrapper = await mountWithEmail()
    expect(turnstile.render).toHaveBeenCalledOnce()
    expect(options).toMatchObject({ sitekey: '1x00000000000000000000AA', language: 'ja', size: 'flexible' })
    expect(sendButton(wrapper).attributes('disabled')).toBeDefined()

    options!.callback('token-1')
    await flushPromises()
    expect(sendButton(wrapper).attributes('disabled')).toBeUndefined()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(signInWithOtp).toHaveBeenCalledWith({
      email: 'staff@example.com',
      options: { shouldCreateUser: false, captchaToken: 'token-1' },
    })
    // On to the code step; the box is gone, no new check started for nothing.
    expect(wrapper.text()).toContain('ワンタイムコード')
    expect(turnstile.remove).toHaveBeenCalledWith('w1')
    expect(turnstile.reset).not.toHaveBeenCalled()
  })

  it('a second press while sending does not send the same token again', async () => {
    setSiteKey('1x00000000000000000000AA')
    let answer: (v: unknown) => void = () => {}
    signInWithOtp.mockReturnValue(new Promise((resolve) => {
      answer = resolve
    }))
    const wrapper = await mountWithEmail()
    options!.callback('token-1')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await wrapper.find('form').trigger('submit')
    expect(signInWithOtp).toHaveBeenCalledOnce()
    answer({ data: {}, error: null })
    await flushPromises()
    expect(wrapper.text()).toContain('ワンタイムコード')
  })

  it('captcha on for the project but no site key in this build: tells staff to ask an administrator', async () => {
    signInWithOtp.mockResolvedValue({ data: {}, error: { status: 400, code: 'captcha_failed', message: 'x' } })
    const wrapper = await mountWithEmail()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('ログインの設定が完了していません')
    expect(wrapper.find('input[name="email"]').exists()).toBe(true)
  })

  it('a check that fails shows a plain message until it passes', async () => {
    setSiteKey('1x00000000000000000000AA')
    const wrapper = await mountWithEmail()
    options!['error-callback']()
    await flushPromises()
    expect(wrapper.text()).toContain('ページを再読み込みしてください')
    expect(sendButton(wrapper).attributes('disabled')).toBeDefined()
    options!.callback('token-2')
    await flushPromises()
    expect(wrapper.text()).not.toContain('ページを再読み込みしてください')
    expect(sendButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('an expired token disables sending again', async () => {
    setSiteKey('1x00000000000000000000AA')
    const wrapper = await mountWithEmail()
    options!.callback('token-1')
    await flushPromises()
    options!['expired-callback']()
    await flushPromises()
    expect(sendButton(wrapper).attributes('disabled')).toBeDefined()
  })

  it('a refused token: says so plainly and stays on the email step', async () => {
    setSiteKey('1x00000000000000000000AA')
    signInWithOtp.mockResolvedValue({ data: {}, error: { status: 400, code: 'captcha_failed', message: 'captcha protection: request disallowed' } })
    const wrapper = await mountWithEmail()
    options!.callback('token-1')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('ロボットでないことの確認ができませんでした')
    expect(wrapper.find('input[name="email"]').exists()).toBe(true)
    // The used token is gone; the next request needs a new one.
    expect(turnstile.reset).toHaveBeenCalledWith('w1')
    expect(sendButton(wrapper).attributes('disabled')).toBeDefined()
  })

  it('English message and widget language', async () => {
    await useNuxtApp().$i18n.setLocale('en')
    setSiteKey('1x00000000000000000000AA')
    signInWithOtp.mockResolvedValue({ data: {}, error: { status: 400, code: 'captcha_failed', message: 'x' } })
    const wrapper = await mountWithEmail()
    expect(options).toMatchObject({ language: 'en' })
    options!.callback('token-1')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('We could not confirm that you are not a robot')
  })
})

describe('creating an account (office#126)', () => {
  it('sign-up closed: no link to it', async () => {
    const wrapper = await mountWithEmail()
    expect(rpc).toHaveBeenCalledWith('signup_open')
    expect(wrapper.find('[data-testid="show-sign-up"]').exists()).toBe(false)
  })

  it('sign-up open: creates the account with its own check, then asks for the sign-in code', async () => {
    rpc.mockResolvedValue({ data: true, error: null })
    setSiteKey('1x00000000000000000000AA')
    const wrapper = await mountSuspended(Login)
    await flushPromises()
    await wrapper.find('[data-testid="show-sign-up"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('Buspilot のアカウントを作成')
    expect(options).toMatchObject({ action: 'sign-up' })
    await wrapper.find('input[name="email"]').setValue('new@example.jp')
    options!.callback('token-s')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(invoke).toHaveBeenCalledWith('sign-up-account', { body: { email: 'new@example.jp', captcha_token: 'token-s' } })
    expect(wrapper.find('[data-testid="account-ready"]').exists()).toBe(true)
    // Back on the sign-in step, with a fresh check without an action.
    expect(options).not.toHaveProperty('action')
    expect((wrapper.find('input[name="email"]').element as HTMLInputElement).value).toBe('new@example.jp')
    expect(signInWithOtp).not.toHaveBeenCalled()
  })

  it('a refused request says why and starts a new check', async () => {
    rpc.mockResolvedValue({ data: true, error: null })
    invoke.mockResolvedValue({ data: null, error: { name: 'FunctionsFetchError', message: 'offline' } })
    const wrapper = await mountSuspended(Login)
    await flushPromises()
    await wrapper.find('[data-testid="show-sign-up"]').trigger('click')
    await flushPromises()
    await wrapper.find('input[name="email"]').setValue('new@example.jp')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('うまくいきませんでした')
    expect(wrapper.find('[data-testid="create-account"]').exists()).toBe(true)
  })
})

describe('sign-in with a passkey (office#12)', () => {
  const settings = vi.fn()
  const button = (w: Awaited<ReturnType<typeof mountWithEmail>>) => w.find('[data-testid="passkey-sign-in"]')

  beforeEach(() => {
    forgetPasskeysOn()
    signInWithPasskey.mockReset().mockResolvedValue({ data: {}, error: null })
    settings.mockReset().mockResolvedValue(new Response(JSON.stringify({ passkeys_enabled: true })))
    vi.stubGlobal('fetch', settings)
    vi.stubGlobal('isSecureContext', true)
    vi.stubGlobal('PublicKeyCredential', function () {})
    Object.defineProperty(navigator, 'credentials', { value: { create() {}, get() {} }, configurable: true })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    Object.defineProperty(navigator, 'credentials', { value: undefined, configurable: true })
  })

  it('is offered only when the project has passkeys switched on', async () => {
    settings.mockResolvedValue(new Response(JSON.stringify({ passkeys_enabled: false })))
    expect(button(await mountWithEmail()).exists()).toBe(false)
  })

  it('is hidden when the settings cannot be read, and asked again next time', async () => {
    settings.mockRejectedValueOnce(new Error('offline'))
    expect(button(await mountWithEmail()).exists()).toBe(false)
    expect(button(await mountWithEmail()).exists()).toBe(true)
  })

  it('is hidden in a browser without passkeys, without asking', async () => {
    vi.stubGlobal('PublicKeyCredential', undefined)
    expect(button(await mountWithEmail()).exists()).toBe(false)
    expect(settings).not.toHaveBeenCalled()
  })

  it('needs no email address', async () => {
    const wrapper = await mountSuspended(Login)
    await flushPromises()
    await button(wrapper).trigger('click')
    await flushPromises()
    expect(signInWithPasskey).toHaveBeenCalledWith({ options: { captchaToken: undefined } })
    expect(wrapper.find('[data-testid="passkey-note"]').exists()).toBe(false)
  })

  it('closing the browser window is no error: a calm hint to the email code', async () => {
    signInWithPasskey.mockResolvedValue({ data: null, error: { code: 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY', cause: { name: 'NotAllowedError' } } })
    const wrapper = await mountWithEmail()
    await button(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="passkey-note"]').text()).toContain('メールのコード')
    expect(sendButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it.each([
    ['webauthn_verification_failed', 400, 'アカウントのメニューでパスキーを追加'],
    ['ERROR_INVALID_RP_ID', undefined, 'このアドレスではパスキーを使えません'],
    ['over_request_rate_limit', 429, '1分ほど待って'],
  ])('%s: says what to do', async (code, status, text) => {
    signInWithPasskey.mockResolvedValue({ data: null, error: { code, status } })
    const wrapper = await mountWithEmail()
    await button(wrapper).trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain(text)
  })

  it('while it runs, the page stays on this form', async () => {
    rpc.mockResolvedValue({ data: true, error: null })
    let finish: (v: unknown) => void = () => {}
    signInWithPasskey.mockReturnValue(new Promise((r) => { finish = r }))
    const wrapper = await mountWithEmail()
    await button(wrapper).trigger('click')
    expect(wrapper.find('[data-testid="show-sign-up"]').attributes('disabled')).toBeDefined()
    finish({ data: null, error: { name: 'NotAllowedError' } })
    await flushPromises()
    expect(wrapper.find('[data-testid="show-sign-up"]').attributes('disabled')).toBeUndefined()
  })

  it('waits for the captcha, sends its token once and starts a new check after a failure', async () => {
    setSiteKey('site-key')
    signInWithPasskey.mockResolvedValue({ data: null, error: { code: 'captcha_failed' } })
    const wrapper = await mountWithEmail()
    expect(button(wrapper).attributes('disabled')).toBeDefined()
    options!.callback('tok-1')
    await flushPromises()
    // A double click: the token works once.
    void button(wrapper).trigger('click')
    await button(wrapper).trigger('click')
    await flushPromises()
    expect(signInWithPasskey).toHaveBeenCalledTimes(1)
    expect(signInWithPasskey).toHaveBeenCalledWith({ options: { captchaToken: 'tok-1' } })
    expect(turnstile.reset).toHaveBeenCalled()
    expect(button(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('ロボットでないことの確認ができませんでした')
  })
})

describe('sign-up link with a referral code (office#166)', () => {
  beforeEach(() => sessionStorage.clear())
  afterEach(() => sessionStorage.clear())

  it('keeps the code for the operator form', async () => {
    await mountSuspended(Login, { route: '/login?ref=ABCD2345' })
    expect(rememberedReferralCode()).toBe('ABCD2345')
  })

  it('starts with creating an account while sign-up is open, else with sign-in', async () => {
    rpc.mockResolvedValue({ data: true, error: null })
    const open = await mountSuspended(Login, { route: '/login?ref=ABCD2345' })
    await flushPromises()
    expect(open.text()).toContain('Buspilot のアカウントを作成')
    rpc.mockResolvedValue({ data: false, error: null })
    const closed = await mountSuspended(Login, { route: '/login?ref=ABCD2345' })
    await flushPromises()
    expect(closed.text()).not.toContain('Buspilot のアカウントを作成')
  })

  it('ignores what is not a code, and keeps the first link\'s code without one', async () => {
    await mountSuspended(Login, { route: '/login?ref=%3Cscript%3E' })
    expect(rememberedReferralCode()).toBe('')
    rememberReferralCode('ABCD2345')
    await mountSuspended(Login, { route: '/login' })
    expect(rememberedReferralCode()).toBe('ABCD2345')
  })
})
