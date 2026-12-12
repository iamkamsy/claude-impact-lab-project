// A small .xlsx writer with no dependencies. An .xlsx file is a zip of XML parts, so this
// writes an uncompressed zip. Plain values only: no formulas, macros or links.

export interface Sheet {
  name: string
  header: string[]
  rows: unknown[][]
  /** Columns written as numbers (shown with two decimals) instead of text. */
  numericCols?: number[]
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function colName(i: number) {
  let s = ''
  for (let n = i; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode(65 + (n % 26)) + s
  return s
}

// Style 1 = bold header, style 2 = number with two decimals.
const STYLES = `${HEAD}<styleSheet ${NS}>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>
</styleSheet>`

function sheetXml({ header, rows, numericCols = [] }: Sheet) {
  const cell = (v: unknown, r: number, c: number) => {
    if (v == null || v === '') return ''
    const ref = `${colName(c)}${r + 1}`
    if (r > 0 && numericCols.includes(c) && Number.isFinite(Number(v))) return `<c r="${ref}" s="2"><v>${Number(v)}</v></c>`
    return `<c r="${ref}" t="inlineStr"${r === 0 ? ' s="1"' : ''}><is><t>${esc(String(v))}</t></is></c>`
  }
  const data = [header, ...rows].map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c)).join('')}</row>`).join('')
  return `${HEAD}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${header.length}" width="16" customWidth="1"/></cols><sheetData>${data}</sheetData></worksheet>`
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(bytes: Uint8Array) {
  let c = 0xffffffff
  for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** Little-endian bytes of each number, given as [value, byteLength] pairs. */
const le = (...fields: [number, number][]) => fields.flatMap(([v, n]) => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 0xff))

function zip(files: [path: string, text: string][]) {
  const enc = new TextEncoder()
  const body: Uint8Array[] = []
  const index: Uint8Array[] = []
  let offset = 0
  for (const [path, text] of files) {
    const name = enc.encode(path)
    const data = enc.encode(text)
    const common: [number, number][] = [[0x0800, 2], [0, 2], [0, 2], [0x21, 2], [crc32(data), 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]]
    const local = new Uint8Array([...le([0x04034b50, 4], [20, 2]), ...le(...common)])
    // Central directory entry: same fields, plus comment length, disk, attributes and the local header's offset.
    const entry = new Uint8Array([...le([0x02014b50, 4], [20, 2], [20, 2]), ...le(...common), ...le([0, 2], [0, 2], [0, 2], [0, 4], [offset, 4])])
    body.push(local, name, data)
    index.push(entry, name)
    offset += local.length + name.length + data.length
  }
  const size = index.reduce((s, p) => s + p.length, 0)
  const end = new Uint8Array(le([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2]))
  return new Blob([...body, ...index, end] as BlobPart[], { type: `${MIME}.sheet` })
}

export function buildXlsx(sheets: Sheet[]): Blob {
  const n = (i: number) => i + 1
  return zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${MIME}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${MIME}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${n(i)}.xml" ContentType="${MIME}.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    // Excel sheet names: at most 31 characters, none of : \ / ? * [ ]
    ['xl/workbook.xml', `${HEAD}<workbook ${NS} xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31))}" sheetId="${n(i)}" r:id="rId${n(i)}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${n(i)}" Type="${REL}/worksheet" Target="worksheets/sheet${n(i)}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ...sheets.map((s, i): [string, string] => [`xl/worksheets/sheet${n(i)}.xml`, sheetXml(s)]),
  ])
}
