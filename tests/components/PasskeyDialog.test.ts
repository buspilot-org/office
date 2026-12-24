// One's own passkeys (office#12): list, add, remove, and what goes wrong.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthRetryableFetchError } from '@supabase/supabase-js'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import PasskeyDialog from '~/components/PasskeyDialog.vue'

const list = vi.fn()
const remove = vi.fn()
const register = vi.fn()
mockNuxtImport('useSupabaseClient', () => () => ({
  auth: { registerPasskey: () => register(), passkey: { list: () => list(), delete: (a: unknown) => remove(a) } },
}))
if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}
const el = (id: string) => document.body.querySelector<HTMLElement>(`[data-testid="${id}"]`)
async function click(id: string) {
  el(id)!.click()
  await flushPromises()
}
const KEY = { id: 'k1', friendly_name: 'iCloud Keychain', created_at: '2026-12-01T00:00:00Z' }

beforeEach(async () => {
  await useNuxtApp().$i18n.setLocale('ja')
  list.mockReset().mockResolvedValue({ data: [KEY], error: null })
  remove.mockReset().mockResolvedValue({ data: null, error: null })
  register.mockReset().mockResolvedValue({ data: {}, error: null })
})
afterEach(() => {
  document.body.innerHTML = ''
})
async function open() {
  const w = await mountSuspended(PasskeyDialog, { props: { modelValue: true } })
  await flushPromises()
  return w
}

describe('PasskeyDialog', () => {
  it('names a passkey after where it is saved, and "Passkey" in the page\'s language', async () => {
    list.mockResolvedValue({ data: [KEY, { ...KEY, id: 'k2', friendly_name: 'Passkey' }], error: null })
    await open()
    expect(document.body.textContent).toContain('iCloud Keychain')
    expect([...document.body.querySelectorAll('[data-testid="passkey-row"] .v-list-item-title')].map(e => e.textContent!.trim())).toContain('パスキー')
  })

  it('says when the list could not be loaded; adding still works', async () => {
    list.mockResolvedValue({ data: null, error: { message: 'x' } })
    await open()
    expect(document.body.textContent).toContain('一覧を読み込めませんでした')
    expect(el('passkey-none')).toBeNull()
    expect(el('passkey-add')!.hasAttribute('disabled')).toBe(false)
  })

  it('closing the browser window adds nothing and is no error', async () => {
    register.mockResolvedValue({ data: null, error: { name: 'NotAllowedError' } })
    await open()
    await click('passkey-add')
    expect(el('passkey-message')!.textContent).toContain('追加されていません')
    expect(document.body.querySelector('.v-alert.text-error, .v-alert.bg-error')).toBeNull()
  })

  it('removes only after a second click, and says when it did not work', async () => {
    remove.mockResolvedValue({ data: null, error: { message: 'x' } })
    await open()
    await click('passkey-remove')
    expect(remove).not.toHaveBeenCalled()
    await click('passkey-remove-confirm')
    expect(remove).toHaveBeenCalledWith({ passkeyId: 'k1' })
    expect(el('passkey-message')!.textContent).toContain('削除できませんでした')
    expect(document.body.querySelectorAll('[data-testid="passkey-row"]')).toHaveLength(1)
  })

  it('starts fresh when opened again', async () => {
    const w = await open()
    await click('passkey-add')
    expect(el('passkey-message')).not.toBeNull()
    await w.setProps({ modelValue: false })
    await w.setProps({ modelValue: true })
    await flushPromises()
    expect(el('passkey-message')).toBeNull()
    expect(list).toHaveBeenCalledTimes(3)
  })

  it('explains why nothing changes while a staff card is in use on a shared phone', async () => {
    // What the client makes of Auth's 500: status and message, no code.
    register.mockResolvedValue({ data: null, error: new AuthRetryableFetchError('Database error creating passkey', 500) })
    remove.mockResolvedValue({ data: null, error: new AuthRetryableFetchError('Database error deleting passkey', 500) })
    await open()
    await click('passkey-add')
    expect(el('passkey-message')!.textContent).toContain('スタッフカード')
    await click('passkey-remove')
    await click('passkey-remove-confirm')
    expect(remove).toHaveBeenCalledTimes(1)
    expect(el('passkey-message')!.textContent).toContain('10分間')
    // Anything else keeps its own message.
    remove.mockResolvedValue({ data: null, error: new AuthRetryableFetchError('HTTP 503', 503) })
    await click('passkey-remove')
    await click('passkey-remove-confirm')
    expect(el('passkey-message')!.textContent).toContain('パスキーを削除できませんでした')
  })
})
