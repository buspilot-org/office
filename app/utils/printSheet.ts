// Printed QR sheets for public routes and stops (office#40, server#65/#70).
//
// The QR code holds only the short-code link: buspilot.org/r/<code> or
// /s/<code>, plus ?src=<print_sheet id> so the website can count scans per
// sheet. Never the operator's name, never a readable path. Everything here
// is pure; the drawing is in sheetCanvas.ts.

export type SheetKind = 'route' | 'stop'
export type SheetSize = 'a6' | 'a5' | 'a4'

/** Paper sizes in millimetres, portrait. */
export const SHEET_SIZES: Record<SheetSize, { w: number, h: number }> = {
  a6: { w: 105, h: 148 },
  a5: { w: 148, h: 210 },
  a4: { w: 210, h: 297 },
}
export const SHEET_SIZE_KEYS = Object.keys(SHEET_SIZES) as SheetSize[]

/** Extra languages for visitors, printed under the ja and en lines. */
export type ExtraLang = 'zh-Hans' | 'zh-Hant' | 'ko'
export const EXTRA_LANGS: readonly ExtraLang[] = ['zh-Hans', 'zh-Hant', 'ko']

/** The one line that says what the code does, in every sheet language. */
export const SHEET_LINE: Record<'ja' | 'en' | ExtraLang, string> = {
  'ja': 'バスがいつ来るか、スマホで確認できます',
  'en': 'See when the bus comes, on your phone',
  'zh-Hans': '用手机查看巴士什么时候到',
  'zh-Hant': '用手機查看巴士什麼時候到',
  'ko': '버스가 언제 오는지 휴대폰으로 확인하세요',
}

/** How to use it, ja and en only (small print). */
export const SHEET_HINT = {
  ja: 'スマホのカメラで読み取ってください。アプリは不要です。',
  en: 'Scan with your phone camera. No app needed.',
} as const

/** What the code is for, ja and en. */
export const SHEET_KIND_LABEL: Record<SheetKind, string> = {
  route: '路線 · Route',
  stop: '停留所 · Bus stop',
}

/** "/r/<code>" or "/s/<code>". */
export function publicPath(kind: SheetKind, code: string): string {
  return `/${kind === 'route' ? 'r' : 's'}/${code}`
}

export function siteOrigin(base: string): string {
  try {
    return new URL(base).origin
  }
  catch {
    return 'https://buspilot.org'
  }
}

/** The link in the QR code: the short-code link with ?src=<sheet id>. */
export function sheetUrl(base: string, kind: SheetKind, code: string, sheetId: string): string {
  return `${siteOrigin(base)}${publicPath(kind, code)}?src=${encodeURIComponent(sheetId)}`
}

/** The address printed under the QR code, for typing by hand: host and path, no ?src. */
export function shortAddress(base: string, kind: SheetKind, code: string): string {
  return `${new URL(siteOrigin(base)).host}${publicPath(kind, code)}`
}

/** File names for the downloads, e.g. buspilot-s-5f11dww-ab12cd34ef-a5.pdf. */
export function sheetFileName(kind: SheetKind, code: string, sheetId: string, what: SheetSize | 'qr'): string {
  return `buspilot-${kind === 'route' ? 'r' : 's'}-${code}-${sheetId}-${what}.${what === 'qr' ? 'png' : 'pdf'}`
}

// ---------------------------------------------------------------------------
// Scans
// ---------------------------------------------------------------------------

export interface ScanRow { sheet_id: string, day: string, scans: number }

export interface ScanSummary {
  /** Today and the 6 days before. */
  last7: number
  /** Today and the 29 days before. */
  last30: number
  total: number
  /** Days with scans, newest first. */
  days: { day: string, scans: number }[]
}

/** The day [n] days before [day] (both YYYY-MM-DD). */
export function dayBefore(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - n)
  return d.toISOString().slice(0, 10)
}

/** Scans per sheet: totals for the last 7 and 30 days (counting [today], the operator's local day) and all time. */
export function summarizeScans(rows: readonly ScanRow[], today: string): Map<string, ScanSummary> {
  const from7 = dayBefore(today, 6)
  const from30 = dayBefore(today, 29)
  const out = new Map<string, ScanSummary>()
  for (const row of rows) {
    let s = out.get(row.sheet_id)
    if (!s) {
      s = { last7: 0, last30: 0, total: 0, days: [] }
      out.set(row.sheet_id, s)
    }
    s.total += row.scans
    if (row.day >= from7 && row.day <= today) s.last7 += row.scans
    if (row.day >= from30 && row.day <= today) s.last30 += row.scans
    if (row.scans > 0) s.days.push({ day: row.day, scans: row.scans })
  }
  for (const s of out.values()) s.days.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0))
  return out
}

/** Whether a printed sheet still works. */
export type SheetState = 'working' | 'retired' | 'not_public'

/**
 * 'retired': its code was replaced (revoke_public_code), so the sheet shows
 * "not found" for good. 'not_public': the code is fine but its page is not
 * shown (the route is not public, or for a stop no public route serves it),
 * until it is public again.
 */
export function sheetState(sheetCode: string, activeCodes: ReadonlySet<string>, shown: boolean): SheetState {
  if (!activeCodes.has(sheetCode)) return 'retired'
  return shown ? 'working' : 'not_public'
}

// ---------------------------------------------------------------------------
// PDF: one page with one image
// ---------------------------------------------------------------------------

const MM_TO_PT = 72 / 25.4

/**
 * A PDF with one page of [pageWidthMm] × [pageHeightMm] filled by one RGB
 * image ([pixelWidth] × [pixelHeight], 8 bits per channel), given as zlib
 * (FlateDecode) data. Text on the sheet is part of the image, so the PDF
 * needs no fonts and prints the same everywhere.
 */
export function imagePdf(opts: { pageWidthMm: number, pageHeightMm: number, pixelWidth: number, pixelHeight: number, deflated: Uint8Array, title?: string }): Uint8Array {
  const w = +(opts.pageWidthMm * MM_TO_PT).toFixed(2)
  const h = +(opts.pageHeightMm * MM_TO_PT).toFixed(2)
  const enc = new TextEncoder()
  const content = enc.encode(`q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`)
  // PDF text strings: ASCII only here; anything else would need UTF-16.
  const title = (opts.title ?? '').replace(/[^\x20-\x7E]/g, '').replace(/[()\\]/g, '\\$&')

  const objects: (Uint8Array | string)[][] = [
    ['<< /Type /Catalog /Pages 2 0 R >>'],
    ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`],
    [
      `<< /Type /XObject /Subtype /Image /Width ${opts.pixelWidth} /Height ${opts.pixelHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${opts.deflated.length} >>\nstream\n`,
      opts.deflated,
      '\nendstream',
    ],
    [`<< /Length ${content.length} >>\nstream\n`, content, '\nendstream'],
    [`<< /Title (${title}) /Producer (Buspilot Office) >>`],
  ]

  const parts: Uint8Array[] = []
  let length = 0
  const push = (part: Uint8Array | string) => {
    const bytes = typeof part === 'string' ? enc.encode(part) : part
    parts.push(bytes)
    length += bytes.length
  }
  // The binary comment marks the file as binary for transfer tools.
  push(new Uint8Array([...enc.encode('%PDF-1.4\n%'), 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]))
  const offsets: number[] = []
  objects.forEach((obj, i) => {
    offsets.push(length)
    push(`${i + 1} 0 obj\n`)
    for (const p of obj) push(p)
    push('\nendobj\n')
  })
  const xref = length
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`)
  for (const off of offsets) push(`${String(off).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`)

  const out = new Uint8Array(length)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}

/** zlib-deflates [data] with the browser's (or Node's) CompressionStream. */
export async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** RGB bytes from canvas RGBA pixels (the canvas is filled white, so alpha is dropped). */
export function rgbaToRgb(rgba: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array((rgba.length / 4) * 3)
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    out[j] = rgba[i]!
    out[j + 1] = rgba[i + 1]!
    out[j + 2] = rgba[i + 2]!
  }
  return out
}

// ---------------------------------------------------------------------------
// Line breaking
// ---------------------------------------------------------------------------

// (From U+3001: the ideographic space is a space, not a character to break at.)
const CJK = /[、-ヿ㐀-鿿가-힯豈-﫿＀-￯]/
// Characters that must not start a line (Japanese kinsoku, the common ones).
const NO_START = /^[、。，．・：；？！ー）」』】〕〉》”’ぁぃぅぇぉっゃゅょァィゥェォッャュョ,.)!?:;]/

// Characters that must not end a line: opening brackets.
const NO_END = /^[（「『【〔〈《“‘(]$/

/** Splits [text] into breakable pieces: CJK characters one by one, other words with their trailing space. */
export function breakPieces(text: string): string[] {
  const pieces: string[] = []
  let word = ''
  let open = ''
  for (const ch of text) {
    if (NO_END.test(ch)) {
      // Kinsoku: an opening bracket stays with the character after it.
      if (word) pieces.push(word)
      word = ''
      open += ch
    }
    else if (CJK.test(ch)) {
      if (word) pieces.push(word)
      word = ''
      // Kinsoku: keep closing punctuation with the character before it.
      if (!open && NO_START.test(ch) && pieces.length > 0) pieces[pieces.length - 1] += ch
      else pieces.push(open + ch)
      open = ''
    }
    else if (ch === ' ') {
      word = open + word + ch
      open = ''
      pieces.push(word)
      word = ''
    }
    else {
      word = open + word + ch
      open = ''
    }
  }
  if (word || open) pieces.push(word + open)
  return pieces
}

/** Greedy line breaking with a width function; a piece wider than a line gets a line of its own. */
export function wrapLines(text: string, maxWidth: number, width: (s: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  for (const piece of breakPieces(text)) {
    const next = line + piece
    if (line && width(next.trimEnd()) > maxWidth) {
      lines.push(line.trimEnd())
      line = piece.trimStart()
    }
    else {
      line = next
    }
  }
  if (line.trim()) lines.push(line.trimEnd())
  return lines
}
