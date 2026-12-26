// Excel and CSV files as rows of cells and back (office#216). Read in the
// browser: the file is never sent anywhere. The Excel libraries are loaded
// only when somebody uses them.
import type { Cell, FileSheet } from './timetableFile'
import type { TemplateSheet } from './timetableTemplate'

export const FILE_MAX_BYTES = 5_000_000
/** An .xlsx file is packed; a small one can unpack to more than a browser can hold. */
const UNPACKED_MAX_BYTES = 60_000_000

export type FileTrouble = 'too_big' | 'not_readable' | 'old_excel'
export class FileError extends Error {
  constructor(public trouble: FileTrouble, public file: string) {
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
  const [{ unzipSync }, { default: readXlsx }] = await Promise.all([import('fflate'), import('read-excel-file/universal-single-thread')])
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
    const sheets = await readXlsx(bytes.buffer)
    return sheets.map(s => ({ name: s.sheet, rows: s.data as Cell[][] }))
  }
  catch {
    throw new FileError('not_readable', file.name)
  }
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
