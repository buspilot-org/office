import { describe, expect, it } from 'vitest'
import { encode } from 'uqr'
import en from '../../i18n/locales/en.json'
import ja from '../../i18n/locales/ja.json'
import { cardEventKey, cardSheets, knownCardState, parseMadeCard, spacedCode, STAFF_CARD_CANCEL_REASONS, STAFF_CARD_EVENTS, STAFF_CARD_STATES, staffCardPayload, staffCardProblem, staffCardQr } from '../../app/utils/staffCard'

const SECRET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23'
const card = { id: 'c1', card_number: 'K7M2', card_secret: SECRET, start_code: '012345', start_code_expires_at: '2026-12-31T06:00:00Z' }

describe('parseMadeCard', () => {
  it('reads a new card', () => {
    expect(parseMadeCard({ card }, 'make_card')).toEqual({ cardNumber: 'K7M2', secret: SECRET, startCode: '012345', startCodeExpiresAt: '2026-12-31T06:00:00Z' })
  })
  it('never passes on a secret for a new start code', () => {
    expect(parseMadeCard({ card }, 'make_start_code')!.secret).toBeNull()
    expect(parseMadeCard({ card: { ...card, card_secret: undefined } }, 'make_start_code')!.startCode).toBe('012345')
  })
  it.each([
    [null], [{}], [{ card: null }],
    [{ card: { ...card, card_secret: undefined } }], [{ card: { ...card, card_secret: `${SECRET}4` } }], [{ card: { ...card, card_secret: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' } }],
    [{ card: { ...card, start_code: 12345 } }], [{ card: { ...card, start_code: '12345' } }],
    [{ card: { ...card, card_number: '' } }], [{ card: { ...card, start_code_expires_at: 'soon' } }],
  ])('refuses another shape: %j', (data) => {
    expect(parseMadeCard(data, 'make_card')).toBeNull()
  })
})

it('maps the function\'s errors, anything else is "failed"', () => {
  expect(['not_allowed', 'not_possible', 'rate_limited', 'not_signed_in'].map(error => staffCardProblem({ error }, 'make_card'))).toEqual(['notAllowed', 'notPossible', 'rateLimited', 'notSignedIn'])
  for (const other of [null, 'x', {}, { error: 'failed' }, { error: 'toString' }]) expect(staffCardProblem(other, 'make_card')).toBe('failed')
  expect(staffCardProblem({ error: 'not_possible' }, 'make_start_code')).toBe('noCard')
})

describe('the QR code', () => {
  it('holds what Buspilot Crew expects', () => {
    expect(staffCardPayload(SECRET)).toBe(`{"t":"buspilot-card","v":1,"c":"${SECRET}"}`)
  })
  it('draws exactly the dark modules, with a white margin of 4', () => {
    const { size, path } = staffCardQr(SECRET)
    const qr = encode(staffCardPayload(SECRET), { ecc: 'Q', border: 4 })
    expect(size).toBe(qr.size)
    const drawn = qr.data.map(row => row.map(() => false))
    for (const [, x, y, w] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) for (let i = 0; i < Number(w); i++) drawn[Number(y)]![Number(x) + i] = true
    expect(drawn).toEqual(qr.data)
    expect(qr.data.slice(0, 4).flat().some(Boolean)).toBe(false)
    // 33 mm on the card: the code without its margin is at least 25 mm.
    expect(33 * (size - 8) / size).toBeGreaterThan(25)
  })
})

describe('cardSheets', () => {
  it('starts at the chosen place and goes on with full sheets', () => {
    expect(cardSheets([], 3)).toEqual([])
    expect(cardSheets(['a'], 0)).toEqual([['a', ...Array(9).fill(null)]])
    expect(cardSheets(['a', 'b', 'c'], 8)).toEqual([[...Array(8).fill(null), 'a', 'b'], ['c', ...Array(9).fill(null)]])
    expect(cardSheets(Array(10).fill('x'), 0)).toHaveLength(1)
    expect(cardSheets(Array(10).fill('x'), 1)).toHaveLength(2)
  })
})

it('spaces the start code for reading out', () => {
  expect(spacedCode('012345')).toBe('012 345')
})

describe('texts', () => {
  const texts = { ja: ja.staffCards, en: en.staffCards }
  it.each(['ja', 'en'] as const)('%s has one for every state and event', (lang) => {
    const t = texts[lang]
    for (const s of [...STAFF_CARD_STATES, 'unknown']) {
      expect(t.chip).toHaveProperty(s)
      expect(t.about).toHaveProperty(s)
    }
    const events = [
      ...STAFF_CARD_EVENTS.map(kind => ({ kind, reason: null })),
      ...STAFF_CARD_CANCEL_REASONS.map(reason => ({ kind: 'card_cancelled', reason })),
      { kind: 'something_new', reason: null },
    ]
    for (const e of events) expect(t.events).toHaveProperty(cardEventKey(e))
  })
  it('a new state or event of the server is not mistaken for another', () => {
    expect(knownCardState('paused')).toBeNull()
    expect(cardEventKey({ kind: 'something_new', reason: null })).toBe('other')
    expect(cardEventKey({ kind: 'card_cancelled', reason: 'new_reason' })).toBe('card_cancelled')
  })
})
