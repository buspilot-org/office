// Publishing the timetable as GTFS-JP (office#32, server#44): checks of the
// settings form and what is still missing on the published routes and stops.
// Which routes and stops those are comes from the server only
// (gtfs_export_preview), never from a filter here.
import type { I18nText } from './i18nText'

/** The language tag of a reading in kana (GTFS-JP). */
export const KANA = 'ja-Hrkt'

export const GTFS_LICENCES = ['CC-BY-4.0', 'CC0-1.0'] as const
export type GtfsLicence = typeof GTFS_LICENCES[number]

export const FARE_KINDS = ['free', 'flat', 'varies'] as const
export type FareKind = typeof FARE_KINDS[number]
export const FARE_MAX_YEN = 100_000

/** What people type with a Japanese keyboard, in half-width characters. */
function halfWidth(value: string): string {
  return value.normalize('NFKC').replace(/[‐‑‒–—―−ー]/g, '-').trim()
}
/** Only full-width letters and signs: Japanese in a web address stays as it is. */
function halfWidthLatin(value: string): string {
  return value.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).trim()
}

/** Whole yen from 1 ("1,200" too), or null. */
export function fareYen(value: string): number | null {
  const v = halfWidth(value).replace(/^(\d{1,3})((?:,\d{3})+)$/, m => m.replaceAll(',', ''))
  const n = /^\d{1,6}$/.test(v) ? Number(v) : 0
  return n >= 1 && n <= FARE_MAX_YEN ? n : null
}

/**
 * The website as the server stores it: Japanese in the address is encoded.
 * '' stays '' (not filled in); null is not a web address.
 */
export function websiteUrl(value: string): string | null {
  const v = halfWidthLatin(value)
  if (v === '') return ''
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : `https://${v}`)
    if (url.username || url.password || url.href.length > 500) return null
    // "2026" would become an IP address.
    if (!/\.[a-z][a-z0-9-]*$/i.test(url.hostname)) return null
    // The server's own check (gtfs_publication.website).
    return /^https?:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:\d+)?([/?#][\w/?#@!$&'()*+,;=:%.~-]*)?$/.test(url.href) ? url.href : null
  }
  catch {
    return null
  }
}

/** A Japanese phone number with area code and hyphens; '' stays ''; null is not one. */
export function phoneNumber(value: string): string | null {
  const v = halfWidth(value)
  return v === '' || /^0\d{1,4}-\d{1,4}-\d{3,4}$/.test(v) ? v : null
}

/** An email address; '' stays ''; null is not one. */
export function contactEmail(value: string): string | null {
  const v = halfWidthLatin(value)
  return v === '' || (v.length <= 254 && /^[\w!#$%&'*+/=?^`{|}~-]+(\.[\w!#$%&'*+/=?^`{|}~-]+)*@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(v)) ? v : null
}

/**
 * A 法人番号 (13 digits, the first a check digit); spaces and hyphens are
 * dropped. '' stays ''; null is not one.
 */
export function corporateNumber(value: string): string | null {
  const v = halfWidth(value).replace(/[\s-]/g, '')
  if (v === '') return ''
  if (!/^\d{13}$/.test(v)) return null
  const digits = [...v].map(Number)
  const sum = digits.slice(1).reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 1 : 2), 0)
  return digits[0] === 9 - sum % 9 ? v : null
}

const asNames = (name: unknown): I18nText => (name && typeof name === 'object' ? name as I18nText : {})
const has = (name: unknown, lang: string) => !!asNames(name)[lang]?.trim()
export const hasJapaneseName = (name: unknown) => has(name, 'ja')

/** Whether two names have the same texts, in any order of languages. */
export function sameName(a: unknown, b: unknown): boolean {
  const x = Object.entries(asNames(a))
  return x.length === Object.keys(asNames(b)).length && x.every(([lang, v]) => asNames(b)[lang] === v)
}

/** Whether a reading is free of kanji (empty is fine here). */
export function isReading(value: string): boolean {
  return !/[\p{Script=Han}々]/u.test(value)
}

/** The name fields of a route: always with Japanese, which publishing needs. */
export function withJapanese(languages: readonly string[]): string[] {
  return languages.includes('ja') ? [...languages] : [...languages, 'ja']
}

/** The name fields of a stop: the reading right after Japanese. */
export function withReading(languages: readonly string[]): string[] {
  return withJapanese(languages).flatMap(l => (l === 'ja' ? ['ja', KANA] : [l]))
}

/** At least one real name: a reading alone is none. */
export function hasName(name: I18nText): boolean {
  return Object.entries(name).some(([lang, v]) => lang !== KANA && !!v.trim())
}

export type StopGap = 'japanese' | 'reading' | 'english'
export type RouteGap = 'japanese' | 'fare' | 'english'
/** These keep the file from being published; the others are only worth adding. */
const BLOCKING: readonly (StopGap | RouteGap)[] = ['japanese', 'reading', 'fare']
export function blocksPublishing(gaps: readonly (StopGap | RouteGap)[]): boolean {
  return gaps.some(g => BLOCKING.includes(g))
}

/** What a published stop still lacks. A name in plain Latin letters needs no reading. */
export function stopGaps(name: unknown): StopGap[] {
  const gaps: StopGap[] = []
  if (!has(name, 'ja')) gaps.push('japanese')
  else if (!/^[ -~]*$/.test(asNames(name).ja!.trim()) && !has(name, KANA)) gaps.push('reading')
  if (!has(name, 'en')) gaps.push('english')
  return gaps
}

export function routeGaps(route: { name: unknown, fare_kind: string | null }): RouteGap[] {
  const gaps: RouteGap[] = []
  if (!has(route.name, 'ja')) gaps.push('japanese')
  if (route.fare_kind === null) gaps.push('fare')
  if (!has(route.name, 'en')) gaps.push('english')
  return gaps
}
