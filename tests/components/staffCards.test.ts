// Staff cards on the Drivers page (office#187): making and printing, new
// start code, cancel, and what stays when something goes wrong.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import StaffCardDialog from '~/components/StaffCardDialog.vue'
import StaffCardLog from '~/components/StaffCardLog.vue'
import StaffCardMakeDialog from '~/components/StaffCardMakeDialog.vue'
import type { CardDriver, StaffCard } from '~/utils/staffCard'

const OP = 'd0000000-0000-4000-8000-000000000001'
const OTHER = 'd0000000-0000-4000-8000-000000000002'
const SECRET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23'

const invoke = vi.fn()
const rpc = vi.fn()
mockNuxtImport('useSupabaseClient', () => () => ({ rpc, functions: { invoke } }))
mockNuxtImport('useSupabaseUser', () => () => ref({ sub: 'me' }))
if (!('visualViewport' in globalThis)) {
  Object.defineProperty(globalThis, 'visualViewport', {
    value: { width: 1024, height: 768, offsetLeft: 0, offsetTop: 0, scale: 1, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  })
}

const all = (id: string) => [...document.body.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)]
const el = (id: string) => all(id)[0]
async function click(target: HTMLElement | undefined) {
  target!.click()
  await flushPromises()
}
const button = (text: string) => [...document.body.querySelectorAll<HTMLElement>('button')].filter(b => b.textContent!.trim() === text).at(-1)
const refused = (error: string) => ({ data: null, error: new FunctionsHttpError(new Response(JSON.stringify({ error }), { status: 409 })) })
const made = (n = 1, secret = true) => ({ data: { card: { id: `c${n}`, card_number: `NUM${n}`, ...(secret ? { card_secret: SECRET } : {}), start_code: `12345${n}`, start_code_expires_at: '2026-12-31T06:00:00Z' } }, error: null })
const staffCard = (over: Partial<StaffCard> = {}): StaffCard => ({
  user_id: 'u', can_make: true, state: 'none', card_number: null, made_at: null, start_code_expires_at: null, wait_until: null, last_used_at: null, wrong_pins_30_days: 0, ...over,
})
const driver = (userId: string, name: string, card: Partial<StaffCard> = {}, inShift = false): CardDriver => ({ userId, name, named: true, card: staffCard({ user_id: userId, ...card }), inShift, cardOnly: false })
const active = { state: 'active', card_number: 'NUM9', made_at: '2026-12-20T00:00:00Z', last_used_at: '2026-12-23T22:10:00Z', wrong_pins_30_days: 3 } as const

beforeEach(async () => {
  await useNuxtApp().$i18n.setLocale('ja')
  const operator = (id: string) => ({ role: 'owner', operator: { id, slug: id, name: { ja: 'デモ交通', en: 'Demo' }, timezone: 'Asia/Tokyo', languages: ['ja'], branding: {}, default_visibility: 'invited_eta', updated_at: '' } })
  useState('operator-memberships').value = [operator(OP), operator(OTHER)]
  useState<string | null>('operator-current').value = OP
  invoke.mockReset()
  rpc.mockReset().mockResolvedValue({ data: [], error: null })
})
afterEach(() => {
  document.body.innerHTML = ''
  document.body.className = ''
})

const mountMake = async (drivers: CardDriver[], preselected: string[] = []) => {
  const w = await mountSuspended(StaffCardMakeDialog, { props: { 'modelValue': true, drivers, preselected, 'onUpdate:modelValue': (v: boolean) => w.setProps({ modelValue: v }) } })
  await flushPromises()
  return w
}
const mountCard = async (d: CardDriver) => {
  const w = await mountSuspended(StaffCardDialog, { props: { 'modelValue': true, 'driver': d, 'nameOf': (id: string) => `name of ${id}`, 'onUpdate:modelValue': (v: boolean) => w.setProps({ modelValue: v }) } })
  await flushPromises()
  return w
}

describe('making cards', () => {
  const three = [driver('a', '青木'), driver('b', '馬場', active, true), driver('c', '千葉', { can_make: false })]

  it('offers only drivers who can have one, and says whose card stops', async () => {
    const w = await mountMake(three, ['c'])
    const boxes = all('staff-card-driver')
    expect(boxes[2]!.querySelector('input')!.disabled).toBe(true)
    expect(boxes[2]!.textContent).toContain('最初のメールでのログイン')
    expect(boxes[1]!.textContent).toContain('今のカードは使えなくなります')
    // "c" was asked for, but cannot have one.
    expect(el('staff-card-make-chosen')!.hasAttribute('disabled')).toBe(true)
    expect(el('staff-card-in-shift')).toBeUndefined()
    await click(boxes[1]!.querySelector('input')!)
    expect(el('staff-card-in-shift')).toBeDefined()
    w.unmount()
  })

  it('makes them one after the other and shows codes and sheets; a failure is named', async () => {
    invoke.mockResolvedValueOnce(made(1)).mockResolvedValueOnce(refused('rate_limited'))
    const w = await mountMake(three, ['a', 'b'])
    await click(el('staff-card-make-chosen'))
    expect(invoke.mock.calls.map(c => [c[0], c[1].body])).toEqual([
      ['staff-card', { action: 'make_card', operator_id: OP, user_id: 'a' }],
      ['staff-card', { action: 'make_card', operator_id: OP, user_id: 'b' }],
    ])
    expect(all('start-code').map(e => e.textContent)).toEqual(['123 451'])
    expect(el('start-code-how')!.textContent).toContain('かけ直して')
    expect(el('staff-card-failed')!.textContent).toContain('馬場')
    expect(el('staff-card-failed')!.textContent).toContain('1日10回')
    expect(w.emitted('changed')).toHaveLength(1)
    // The printed sheet: name, operator, number, QR code, and no start code.
    const sheet = el('staff-card-print-sheet')!
    expect(sheet.parentElement).toBe(document.body)
    expect(sheet.textContent).toContain('青木')
    expect(sheet.textContent).toContain('デモ交通')
    expect(sheet.textContent).toContain('NUM1')
    expect(sheet.textContent).not.toMatch(/123 ?451/)
    expect(sheet.innerHTML).not.toContain(SECRET)
    w.unmount()
  })

  it('tells drivers of the same name apart, and says what a card without a name will show', async () => {
    const w = await mountMake([driver('aaaaaaaa1', '佐藤'), driver('bbbbbbbb1', '佐藤'), { ...driver('c', 'スタッフ c'), named: false }])
    const texts = all('staff-card-driver').map(e => e.textContent)
    expect(texts[0]).toContain('aaaaaaaa')
    expect(texts[1]).toContain('bbbbbbbb')
    expect(texts[2]).toContain('「スタッフ c」と印刷されます')
    w.unmount()
  })

  it('tells them apart next to the start codes and in messages too, but not on the card', async () => {
    invoke.mockResolvedValueOnce(made(1)).mockResolvedValueOnce(refused('rate_limited'))
    const w = await mountMake([driver('aaaaaaaa1', '佐藤'), driver('bbbbbbbb1', '佐藤')], ['aaaaaaaa1', 'bbbbbbbb1'])
    await click(el('staff-card-make-chosen'))
    expect(el('start-code-row')!.textContent).toContain('aaaaaaaa')
    expect(el('staff-card-failed')!.textContent).toContain('bbbbbbbb')
    expect(el('staff-card-sheet')!.textContent).toContain('佐藤')
    expect(el('staff-card-sheet')!.textContent).not.toContain('aaaaaaaa')
    w.unmount()
  })

  it('stops asking once the person is signed out', async () => {
    invoke.mockResolvedValue(refused('not_signed_in'))
    const w = await mountMake([driver('a', '青木'), driver('b', '馬場')], ['a', 'b'])
    await click(el('staff-card-make-chosen'))
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(all('staff-card-failed')).toHaveLength(2)
    expect(el('staff-card-choose')).toBeDefined()
    w.unmount()
  })

  it('prints again and again, and cleans up after itself', async () => {
    invoke.mockResolvedValue(made())
    const print = vi.fn()
    vi.stubGlobal('print', print)
    const w = await mountMake([driver('a', '青木')], ['a'])
    await click(el('staff-card-make-chosen'))
    const pages = () => [...document.head.querySelectorAll('style')].filter(s => s.textContent!.includes('@page'))
    for (let i = 0; i < 2; i++) {
      await click(el('staff-card-print'))
      expect(document.body.classList.contains('printing-sheet')).toBe(true)
      expect(pages()).toHaveLength(1)
      expect(print).toHaveBeenCalledTimes(i + 1)
      window.dispatchEvent(new Event('afterprint'))
      expect(document.body.classList.contains('printing-sheet')).toBe(false)
      expect(pages()).toHaveLength(0)
    }
    // The browser's own print command prints the sheets too.
    window.dispatchEvent(new Event('beforeprint'))
    expect(document.body.classList.contains('printing-sheet')).toBe(true)
    window.dispatchEvent(new Event('afterprint'))
    // Reloading would lose the cards: the browser asks.
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false)
    // A browser that never says it is done: closing cleans up.
    await click(el('staff-card-print'))
    w.unmount()
    expect(document.body.classList.contains('printing-sheet')).toBe(false)
    expect(pages()).toHaveLength(0)
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true)
    window.dispatchEvent(new Event('beforeprint'))
    expect(document.body.classList.contains('printing-sheet')).toBe(false)
    vi.unstubAllGlobals()
  })

  it('asks before it closes, and then nothing of the cards is left', async () => {
    invoke.mockResolvedValue(made())
    const w = await mountMake([driver('a', '青木')], ['a'])
    await click(el('staff-card-make-chosen'))
    await click(el('staff-card-done'))
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await click(button('閉じる'))
    expect(w.emitted('update:modelValue')).toEqual([[false]])
    expect(el('staff-card-print-sheet')).toBeUndefined()
    await w.setProps({ modelValue: true })
    await flushPromises()
    expect(all('start-code')).toHaveLength(0)
    w.unmount()
  })

  it('another operator ends it, also while a card is being made', async () => {
    let answer: (a: unknown) => void = () => {}
    invoke.mockReturnValue(new Promise((resolve) => { answer = resolve }))
    const w = await mountMake([driver('a', '青木'), driver('b', '馬場')], ['a', 'b'])
    await click(el('staff-card-make-chosen'))
    expect(el('staff-card-progress')!.textContent).toContain('1 / 2')
    useState<string | null>('operator-current').value = OTHER
    await flushPromises()
    answer(made())
    await flushPromises()
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(w.emitted('update:modelValue')).toEqual([[false]])
    expect(el('staff-card-print-sheet')).toBeUndefined()
    w.unmount()
  })
})

describe('one driver\'s card', () => {
  it('shows number, last use and wrong PINs, in the operator\'s time', async () => {
    const w = await mountCard(driver('a', '青木', active))
    expect(el('staff-card-last-used')!.textContent).toContain('2026-12-24 07:10')
    expect(el('staff-card-wrong-pins')!.textContent).toBe('3 回')
    expect(el('staff-card-dialog')!.textContent).toContain('NUM9')
    w.unmount()
  })

  it.each([
    ['not_used_yet', { start_code_expires_at: '2026-12-31T06:00:00Z' }, '2026-12-31 15:00'],
    ['start_code_ended', {}, '新しい開始コードを作って'],
    ['waiting', { wait_until: '2026-12-23T23:15:00Z' }, '08:15'],
    ['locked', {}, 'カードが止まっています'],
    ['paused', {}, '確認できません'],
  ])('explains %s', async (state, over, text) => {
    const w = await mountCard(driver('a', '青木', { ...active, ...over, state: state as StaffCard['state'] }))
    expect(el('staff-card-about')!.textContent).toContain(text)
    w.unmount()
  })

  it('the button is off, with the reason, before the first own sign-in', async () => {
    const w = await mountCard(driver('a', '青木', { can_make: false }))
    expect(el('staff-card-make')!.hasAttribute('disabled')).toBe(true)
    expect(el('staff-card-not-yet')!.textContent).toContain('メールで一度ログイン')
    expect(el('staff-card-new-code')).toBeUndefined()
    expect(el('staff-card-cancel')).toBeUndefined()
    w.unmount()
  })

  it('makes a new start code after a question, shows it, and asks before it goes', async () => {
    invoke.mockResolvedValue(made(7, false))
    const w = await mountCard(driver('a', '青木', active, true))
    await click(el('staff-card-new-code'))
    expect(invoke).not.toHaveBeenCalled()
    expect(el('staff-card-in-shift')).toBeDefined()
    await click(button('新しい開始コード'))
    expect(invoke).toHaveBeenCalledWith('staff-card', { body: { action: 'make_start_code', operator_id: OP, user_id: 'a' } })
    expect(el('start-code')!.textContent).toBe('123 457')
    expect(w.emitted('changed')).toHaveLength(1)
    await click(el('staff-card-close'))
    expect(w.emitted('update:modelValue')).toBeUndefined()
    await click(button('閉じる'))
    expect(w.emitted('update:modelValue')).toEqual([[false]])
    await w.setProps({ modelValue: true })
    await flushPromises()
    expect(el('start-code')).toBeUndefined()
    w.unmount()
  })

  it('does not call a used card unused while its new start code waits', async () => {
    const w = await mountCard(driver('a', '青木', { ...active, state: 'not_used_yet', start_code_expires_at: '2026-12-31T06:00:00Z' }))
    expect(el('staff-card-dialog')!.textContent).not.toContain('まだ使っていません')
    expect(el('staff-card-about')!.textContent).toContain('開始コードがまだ使われていません')
    w.unmount()
  })

  it('keeps the message when someone else has removed the driver, and says that the card is gone', async () => {
    invoke.mockResolvedValue(refused('not_possible'))
    const w = await mountCard(driver('a', '青木', active))
    await click(el('staff-card-new-code'))
    await click(button('新しい開始コード'))
    await w.setProps({ driver: null as unknown as CardDriver })
    await flushPromises()
    expect(el('staff-card-problem')!.textContent).toContain('このカードはもう使えません')
    w.unmount()
  })

  it('says when a new start code is not certain', async () => {
    invoke.mockRejectedValue(new TypeError('Failed to fetch'))
    const w = await mountCard(driver('a', '青木', active))
    await click(el('staff-card-new-code'))
    await click(button('新しい開始コード'))
    expect(el('staff-card-problem')!.textContent).toContain('使えなくなっている場合があります')
    w.unmount()
  })

  it.each([[null, false], [{ message: 'x' }, true]])('cancels (error: %j)', async (error, says) => {
    const w = await mountCard(driver('a', '青木', active))
    rpc.mockImplementation(async (name: string) => name === 'cancel_staff_card' ? { data: error ? null : { status: 'cancelled' }, error } : { data: [], error: null })
    await click(el('staff-card-cancel'))
    await click(button('無効にする'))
    expect(rpc).toHaveBeenCalledWith('cancel_staff_card', { p_operator_id: OP, p_user_id: 'a' })
    expect(!!el('staff-card-problem')).toBe(says)
    expect(w.emitted('changed')).toHaveLength(1)
    w.unmount()
  })
})

describe('the log', () => {
  const event = (id: number, over = {}) => ({ id, at: '2026-12-23T22:10:00Z', kind: 'signed_in', reason: null, user_id: 'a', card_number: 'NUM9', phone_name: '営業所 1番', by_user_id: null, by_name: null, by_support: false, ...over })
  const mountLog = async (userId: string | null) => {
    const w = await mountSuspended(StaffCardLog, { props: { operatorId: OP, userId, nameOf: (id: string) => `name of ${id}` } })
    await flushPromises()
    return w
  }

  it('says what, when, on which phone and by whom', async () => {
    rpc.mockResolvedValue({ data: [
      event(4), event(3, { kind: 'card_cancelled', reason: 'replaced', phone_name: null, by_name: '花子' }),
      event(2, { kind: 'phone_registered', user_id: null, card_number: null, by_user_id: 'x' }), event(1, { kind: 'new_kind', by_support: true }),
    ], error: null })
    const w = await mountLog(null)
    const rows = w.findAll('[data-testid="staff-card-event"]').map(r => r.text())
    expect(rows[0]).toContain('2026-12-24 07:10 · name of a · カード NUM9 · 営業所 1番')
    expect(rows[1]).toContain('新しいカードを作ったため')
    expect(rows[1]).toContain('担当：花子')
    expect(rows[2]).toContain('担当：name of x')
    expect(rows[3]).toContain('そのほかの記録')
    expect(rows[3]).toContain('Buspilot サポート')
    w.unmount()
  })

  it('reads on from the last entry, and a failure keeps what is shown', async () => {
    rpc.mockResolvedValueOnce({ data: Array.from({ length: 50 }, (_, i) => event(100 - i)), error: null })
    const w = await mountLog('a')
    expect(w.text()).not.toContain('name of a')
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'x' } })
    await w.get('[data-testid="staff-card-log-more"]').trigger('click')
    await flushPromises()
    expect(rpc).toHaveBeenLastCalledWith('staff_card_log', { p_operator_id: OP, p_user_id: 'a', p_before: 51, p_limit: 50 })
    expect(w.find('[data-testid="staff-card-log-failed"]').exists()).toBe(true)
    expect(w.findAll('[data-testid="staff-card-event"]')).toHaveLength(50)
    rpc.mockResolvedValueOnce({ data: [event(50)], error: null })
    await w.get('[data-testid="staff-card-log-failed"] button').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-testid="staff-card-event"]')).toHaveLength(51)
    expect(w.find('[data-testid="staff-card-log-more"]').exists()).toBe(false)
    w.unmount()
  })
})

describe('the card of a driver without an email address', () => {
  it('says that it is their only way in, also before cancelling it', async () => {
    const w = await mountCard({ ...driver('a', '青木', active), cardOnly: true })
    expect(el('staff-card-only')!.textContent).toContain('ログインできるのは、共用のスマートフォンで')
    await click(el('staff-card-cancel'))
    expect(document.body.textContent).toContain('新しいカードを作るまでログインできません')
    expect(document.body.textContent).not.toContain('メールでのログインは今までどおり')
    w.unmount()
  })

  it('says nothing of it for the others', async () => {
    const w = await mountCard(driver('a', '青木', active))
    expect(el('staff-card-only')).toBeUndefined()
    await click(el('staff-card-cancel'))
    expect(document.body.textContent).toContain('メールでのログインは今までどおり')
    w.unmount()
  })
})
