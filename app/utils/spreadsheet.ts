// Excel and CSV files as rows of cells and back (office#216). Read in the
// browser: the file is never sent anywhere. The Excel libraries are loaded
// only when somebody uses them.
import type { Cell, FileSheet } from './timetableFile'
import type { TemplateSheet } from './timetableTemplate'

export const FILE_MAX_BYTES = 5_000_000
/** An .xlsx file is packed; a small one can unpack to more than a browser can hold. */
const UNPACKED_MAX_BYTES = 60_000_000
/** One cell far outside makes a sheet of all cells up to it. */
const SHEET_MAX = { rows: 5000, columns: 3000, cells: 2_000_000 } as const

export type FileTrouble = 'too_big' | 'too_wide' | 'not_readable' | 'old_excel'
export class FileError extends Error {
  constructor(public trouble: FileTrouble, public file: string, public sheet = '') {
    super(trouble)
  }
}

/** The sheets of an .xlsx or .csv file. */
export async function readSpreadsheet(file: File): Promise<FileSheet[]> {
  if (file.size > FILE_MAX_BYTES) throw new FileError('too_big', file.name)
  const bytes = new Uint8Array(await file.arrayBuffer())
  // Old .xls files (and .xlsx with a password) are another kind of file.
  if (bytes[0] === 0xD0 && bytes[1] === 0xCF) throw new FileError('old_excel', file.name)
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4B) {
    if (!/\.(csv|tsv|txt)$/i.test(file.name)) throw new FileError('not_readable', file.name)
    return [{ name: file.name, rows: parseCsv(decodeText(bytes)) }]
  }
  const [{ unzipSync, strFromU8 }, { default: readXlsx }] = await Promise.all([import('fflate'), import('read-excel-file/universal-single-thread')])
  let unpacked = 0
  try {
    unzipSync(bytes, {
      filter: (f) => {
        unpacked += f.originalSize
        return false
      },
    })
  }
  catch {
    throw new FileError('not_readable', file.name)
  }
  if (unpacked > UNPACKED_MAX_BYTES) throw new FileError('too_big', file.name)
  try {
    const parts = unzipSync(bytes, { filter: f => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/i.test(f.name) })
    const about = sheetFacts(new Map(Object.entries(parts).map(([name, part]) => [name, strFromU8(part)])))
    const wide = [...about].find(([, s]) => s.rows > SHEET_MAX.rows || s.columns > SHEET_MAX.columns || s.rows * s.columns > SHEET_MAX.cells)
    if (wide) throw new FileError('too_wide', file.name, wide[0])
    const sheets = await readXlsx(bytes.buffer)
    return sheets.map((s): FileSheet => ({ name: s.sheet, rows: s.data as Cell[][], broken: about.get(s.sheet)?.broken ?? [], hidden: about.get(s.sheet)?.hidden ?? false }))
  }
  catch (err) {
    throw err instanceof FileError ? err : new FileError('not_readable', file.name)
  }
}

interface SheetFacts { rows: number, columns: number, hidden: boolean, broken: NonNullable<FileSheet['broken']> }
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' }
const unescapeXml = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : ENTITIES[name] ?? all))
const attribute = (tag: string, name: string) => unescapeXml(new RegExp(`\\s(?:\\w+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(tag)?.slice(1).find(x => x !== undefined) ?? '')

/**
 * What the library doesn't say about the sheets, by name: their size, whether
 * they are hidden, and cells it gives as empty although something is in them,
 * which would read as "the bus passes": errors, and formulas without a value.
 */
export function sheetFacts(files: ReadonlyMap<string, string>): Map<string, SheetFacts> {
  const part = (name: string) => files.get(name) ?? [...files].find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1] ?? ''
  const targets = new Map([...part('xl/_rels/workbook.xml.rels').matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)].map(([tag]) => [attribute(tag, 'Id'), attribute(tag, 'Target')]))
  const out = new Map<string, SheetFacts>()
  for (const [tag] of part('xl/workbook.xml').matchAll(/<(?:\w+:)?sheet\s[^>]*>/g)) {
    const target = targets.get(/\s\w+:id\s*=\s*["']([^"']*)/.exec(tag)?.[1] ?? '') ?? ''
    const xml = part(target.startsWith('/') ? target.slice(1) : `xl/${target}`)
    const facts: SheetFacts = { rows: 0, columns: 0, hidden: /hidden/i.test(attribute(tag, 'state')), broken: [] }
    for (const [, open = '', inside = ''] of xml.matchAll(/<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const at = /^([A-Z]{1,3})(\d+)$/.exec(attribute(open, 'r'))
      if (!at) continue
      const row = Number(at[2])
      const column = [...at[1]!].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0)
      facts.rows = Math.max(facts.rows, row)
      facts.columns = Math.max(facts.columns, column)
      const value = /<(?:\w+:)?v\b[^>]*>([^<]*)</.exec(inside)?.[1]
      if (attribute(open, 't') === 'e') facts.broken.push({ row, column, value: unescapeXml(value ?? '') })
      // An empty text is a result, too: IF(…, "").
      else if (/<(?:\w+:)?f\b/.test(inside) && !value && attribute(open, 't') !== 'str') facts.broken.push({ row, column, value: '=' })
    }
    out.set(attribute(tag, 'name'), facts)
  }
  return out
}

/** UTF-8, or Shift_JIS as Excel in Japan saves it. */
export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  }
  catch {
    return new TextDecoder('shift_jis').decode(bytes)
  }
}

/** CSV with commas or tabs, "quoted" cells and either kind of line end. */
export function parseCsv(text: string): Cell[][] {
  const head = text.slice(0, text.search(/[\r\n]|$/))
  const separator = head.includes('\t') && !head.includes(',') ? '\t' : ','
  const rows: Cell[][] = []
  let row: Cell[] = []
  let cell = ''
  let quoted = false
  const endCell = () => {
    row.push(cell === '' ? null : cell)
    cell = ''
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') cell += text[++i]
      else quoted = false
    }
    else if (c === '"' && cell === '') quoted = true
    else if (c === separator) endCell()
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      endCell()
      rows.push(row)
      row = []
    }
    else cell += c
  }
  if (cell !== '' || row.length > 0) {
    endCell()
    rows.push(row)
  }
  return rows
}

/** An .xlsx file. Times are text, so that "24:10" stays as it is. */
export async function writeSpreadsheet(sheets: readonly TemplateSheet[]): Promise<Blob> {
  const { default: writeXlsx } = await import('write-excel-file/universal-single-thread')
  return await writeXlsx(sheets.map(s => ({
    sheet: s.name,
    columns: s.widths.map(width => ({ width })),
    data: s.rows.map((r, i) => r.map((c) => {
      if (c === null || c === '') return null
      const bold = s.heads.includes(i) ? { fontWeight: 'bold' as const } : {}
      return typeof c === 'number' ? { value: c, type: Number, ...bold } : { value: String(c), type: String, format: '@', ...bold }
    })),
  }))).toBlob()
}
