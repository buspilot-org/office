// Staff cards (server#391, office#187): a driver signs in on a shared phone
// with a printed card (QR code) and a PIN. Office makes and prints the cards.
// The card's secret and the start code come from the staff-card Edge Function
// once; the server keeps only hashes, so a card cannot be printed again
// later: a new print is a new card. The secret goes only into the QR code on
// the card, the start code only on the screen, never on the card.
import { encode } from 'uqr'

/** What list_staff_cards says about a driver's card. */
export const STAFF_CARD_STATES = ['none', 'not_used_yet', 'start_code_ended', 'active', 'waiting', 'locked'] as const
export type StaffCardState = typeof STAFF_CARD_STATES[number]

/** A row of public.list_staff_cards (drivers only). */
export interface StaffCard {
  user_id: string
  /** False until the driver has signed in themself once (mark_own_sign_in). */
  can_make: boolean
  state: StaffCardState
  card_number: string | null
  made_at: string | null
  start_code_expires_at: string | null
  wait_until: string | null
  last_used_at: string | null
  wrong_pins_30_days: number
}

/** `missing`: the server does not have staff cards yet, so Office shows nothing of them. */
export type StaffCardsState = 'loading' | 'ready' | 'missing' | 'failed'

/** Null for a state this version does not know: "no card" would mislead. */
export function knownCardState(state: string): StaffCardState | null {
  return (STAFF_CARD_STATES as readonly string[]).includes(state) ? state as StaffCardState : null
}

/** A card or start code just made: shown now and never again. */
export interface MadeCard {
  cardNumber: string
  /** Only for a new card, not for a new start code. */
  secret: string | null
  startCode: string
  startCodeExpiresAt: string
}

/** A driver on the Drivers page with what is known about their card. */
export interface CardDriver {
  userId: string
  /** As in the staff list; printed on the card. */
  name: string
  /** False: no name yet, `name` is only a label with their short ID. */
  named: boolean
  card: StaffCard
  inShift: boolean
  /** No email address (server#393): the card is their only way in. */
  cardOnly: boolean
}

/** What a sheet needs to draw one card. */
export interface PrintedCard { name: string, cardNumber: string, secret: string }

/** Reads the staff-card function's answer; null when it is not the expected shape. */
export function parseMadeCard(data: unknown, action: StaffCardAction): MadeCard | null {
  const card = data && typeof data === 'object' ? (data as { card?: unknown }).card : null
  if (!card || typeof card !== 'object') return null
  const { card_number: cardNumber, card_secret: secret, start_code: startCode, start_code_expires_at: expires } = card as Record<string, unknown>
  if (typeof cardNumber !== 'string' || !cardNumber) return null
  if (typeof startCode !== 'string' || !/^\d{6}$/.test(startCode)) return null
  if (typeof expires !== 'string' || Number.isNaN(Date.parse(expires))) return null
  if (action === 'make_card' && (typeof secret !== 'string' || !/^[A-HJ-NP-Z2-9]{26}$/.test(secret))) return null
  return { cardNumber, secret: action === 'make_card' ? secret as string : null, startCode, startCodeExpiresAt: expires }
}

export type StaffCardAction = 'make_card' | 'make_start_code'
export type StaffCardProblem = 'notAllowed' | 'notPossible' | 'noCard' | 'rateLimited' | 'notSignedIn' | 'failed'

/** Which message to show for the function's error answer (`{ error: … }`). */
export function staffCardProblem(answer: unknown, action: StaffCardAction): StaffCardProblem {
  const code = answer && typeof answer === 'object' ? (answer as { error?: unknown }).error : null
  switch (code) {
    case 'not_allowed': return 'notAllowed'
    // For a start code: there is no card (any more).
    case 'not_possible': return action === 'make_card' ? 'notPossible' : 'noCard'
    case 'rate_limited': return 'rateLimited'
    case 'not_signed_in': return 'notSignedIn'
    default: return 'failed'
  }
}

/** What the QR code on the card holds (Buspilot Crew reads it). */
export function staffCardPayload(secret: string): string {
  return JSON.stringify({ t: 'buspilot-card', v: 1, c: secret })
}

/**
 * The card's QR code as an SVG path: plain black on white, no symbol, level Q
 * for cards that get scratched. `size` is the modules per side with the
 * white margin of 4 modules.
 */
export function staffCardQr(secret: string): { size: number, path: string } {
  const qr = encode(staffCardPayload(secret), { ecc: 'Q', border: 4 })
  let path = ''
  qr.data.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue
      const start = x
      while (x < row.length && row[x]) x++
      path += `M${start} ${y}h${x - start}v1h${start - x}z`
    }
  })
  return { size: qr.size, path }
}

/** The start code in two groups, easier to read out: 123 456. */
export const spacedCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`

// The sheet: ten business cards (91 × 55 mm) on A4, two columns of five, as
// on the usual pre-cut paper.
export const CARDS_PER_SHEET = 10

/**
 * Which card goes where: sheets of ten places, the first card on place
 * `first` (0 to 9) of the first sheet, for paper that is partly used.
 */
export function cardSheets<T>(cards: readonly T[], first: number): (T | null)[][] {
  if (cards.length === 0) return []
  const places: (T | null)[] = [...Array<null>(first).fill(null), ...cards]
  while (places.length % CARDS_PER_SHEET !== 0) places.push(null)
  const sheets: (T | null)[][] = []
  for (let i = 0; i < places.length; i += CARDS_PER_SHEET) sheets.push(places.slice(i, i + CARDS_PER_SHEET))
  return sheets
}

// The log (public.staff_card_log), newest first.
export const STAFF_CARD_EVENTS = [
  'card_made', 'card_cancelled', 'start_code_made', 'pin_set', 'pin_changed', 'signed_in',
  'wrong_start_code', 'wrong_pin', 'waiting', 'locked', 'phone_registered', 'phone_removed',
] as const
export const STAFF_CARD_CANCEL_REASONS = ['replaced', 'cancelled', 'left', 'role_changed'] as const

export interface StaffCardEvent {
  id: number
  at: string
  kind: string
  reason: string | null
  user_id: string | null
  card_number: string | null
  phone_name: string | null
  by_user_id: string | null
  by_name: string | null
  by_support: boolean
}

/** The text key of an event under `staffCards.events`; a card's end says why. */
export function cardEventKey(e: Pick<StaffCardEvent, 'kind' | 'reason'>): string {
  if (!(STAFF_CARD_EVENTS as readonly string[]).includes(e.kind)) return 'other'
  if (e.kind === 'card_cancelled' && (STAFF_CARD_CANCEL_REASONS as readonly string[]).includes(e.reason ?? '')) return `card_${e.reason}`
  return e.kind
}

/** Events a page of the log asks for. */
export const CARD_LOG_PAGE = 50
