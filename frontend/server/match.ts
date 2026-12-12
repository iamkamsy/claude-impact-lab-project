/**
 * Match scanned checks to donors and sort them into lanes: the review screen's data (ChecksReview).
 *
 * A line-for-line port of the checks half of tools/make_mock_data.py, which stays the reference:
 * tools/check_matcher.mjs runs both on the same checks and fails if any output differs.
 * Pure: no I/O, so the same code runs on Vercel, on the dev server and in that check.
 */
import type { CSV_COLUMNS } from '../src/lib/scanFields.js'
import type { Alternative, Check, ChecksReview, ClaudePacket, Evidence, FollowUpNote, Lane, MatchMethod, NoteKind, PacketCandidate } from '../src/lib/types.js'

export type ScanRow = Record<(typeof CSV_COLUMNS)[number], string>
export type DonorFile = {
  donors: { constituent_id: string; display_name: string; constituent_type: string; zip: string; do_not_solicit: string }[]
  gifts: { constituent_id: string; amount: number | null; appeal_code: string }[]
  appeals: { appeal_code: string; appeal_name: string }[]
}
type Donor = DonorFile['donors'][number]

const STOP = new Set(['and', 'the', 'of', 'mr', 'mrs', 'ms', 'dr', 'jr', 'sr', 'family', 'trust', 'foundation', 'inc', 'llc', 'church'])
const NAME_NEAR = 0.5 // similar enough to list as a near miss for a person to consider
const DEFAULT_APPEAL = 'UNSOL' // no appeal code on the slip: record as unsolicited / general
const CONFIDENCE = { ready: 'high', check: 'medium', person: 'low' } as const

const NOTE_RULES: [NoteKind, RegExp, string][] = [
  ['monthly', /monthly/i, 'Asked about monthly giving'],
  ['stop_mail', /no more mail|stop (the )?mail|remove/i, 'Wants less mail'],
  ['new_address', /new address|moved/i, 'New address'],
  ['restricted', /backpack|use for|designate/i, 'Gift for a specific program'],
  ['tribute', /in memory|in honor|memorial/i, 'Tribute gift, may need a card'],
]

/** Python's round(x, 2): half to even. */
function round2(x: number) {
  const s = x * 100
  const f = Math.floor(s)
  const d = s - f
  return (d > 0.5 || (d === 0.5 && f % 2 !== 0) ? f + 1 : f) / 100
}

/** Python's float() on a CSV cell: NaN when it isn't a number. */
const toNum = (s: string) => (s.trim() === '' ? NaN : Number(s.trim()))
const fmt0 = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 })
const fmt2 = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function nameTokens(s: string) {
  return s.toLowerCase().replace(/[^a-z& ]/g, ' ').replace(/&/g, ' ').split(/\s+/).filter((t) => t.length > 1 && !STOP.has(t))
}

/** difflib.SequenceMatcher(None, a, b).ratio(), including its autojunk rule. */
function seqRatio(a: string, b: string) {
  const total = a.length + b.length
  if (!total) return 1
  const b2j = new Map<string, number[]>()
  for (let j = 0; j < b.length; j++) {
    if (!b2j.has(b[j])) b2j.set(b[j], [])
    b2j.get(b[j])!.push(j)
  }
  if (b.length >= 200) {
    const ntest = Math.floor(b.length / 100) + 1
    for (const [c, js] of b2j) if (js.length > ntest) b2j.delete(c)
  }
  const longest = (alo: number, ahi: number, blo: number, bhi: number) => {
    let [bi, bj, size] = [alo, blo, 0]
    let j2len = new Map<number, number>()
    for (let i = alo; i < ahi; i++) {
      const next = new Map<number, number>()
      for (const j of b2j.get(a[i]) ?? []) {
        if (j < blo) continue
        if (j >= bhi) break
        const k = (j2len.get(j - 1) ?? 0) + 1
        next.set(j, k)
        if (k > size) [bi, bj, size] = [i - k + 1, j - k + 1, k]
      }
      j2len = next
    }
    while (bi > alo && bj > blo && a[bi - 1] === b[bj - 1]) [bi, bj, size] = [bi - 1, bj - 1, size + 1]
    while (bi + size < ahi && bj + size < bhi && a[bi + size] === b[bj + size]) size++
    return [bi, bj, size] as const
  }
  let matches = 0
  const queue: [number, number, number, number][] = [[0, a.length, 0, b.length]]
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop()!
    const [i, j, k] = longest(alo, ahi, blo, bhi)
    if (!k) continue
    matches += k
    if (alo < i && blo < j) queue.push([alo, i, blo, j])
    if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi])
  }
  return (2 * matches) / total
}

function nameScore(a: string, b: string) {
  const ta = new Set(nameTokens(a))
  const tb = new Set(nameTokens(b))
  if (!ta.size || !tb.size) return 0
  const overlap = [...ta].filter((t) => tb.has(t)).length / Math.min(ta.size, tb.size)
  const seq = seqRatio([...ta].sort().join(' '), [...tb].sort().join(' '))
  return round2(Math.max(overlap, seq))
}

/** Every word of the shorter name appears in the other: same person, written differently. */
function namesAgree(a: string, b: string) {
  const ta = new Set(nameTokens(a))
  const tb = new Set(nameTokens(b))
  const within = (x: Set<string>, y: Set<string>) => [...x].every((t) => y.has(t))
  return ta.size > 0 && tb.size > 0 && (within(ta, tb) || within(tb, ta))
}

export function matchChecks(scans: ScanRow[], file: DonorFile): ChecksReview {
  const donors = new Map(file.donors.map((d) => [d.constituent_id, d]))
  const appeals = new Map(file.appeals.map((a) => [a.appeal_code, a.appeal_name]))
  const giftsBy = new Map<string, DonorFile['gifts']>()
  for (const g of file.gifts) {
    if (!giftsBy.has(g.constituent_id)) giftsBy.set(g.constituent_id, [])
    giftsBy.get(g.constituent_id)!.push(g)
  }
  // Every word in any donor name, to mask free text before it could ever be sent to Claude.
  // Over-masking is fine; under-masking is not.
  const nameWords = new Set(file.donors.flatMap((d) => d.display_name.toLowerCase().match(/[a-z]+/g) ?? []).filter((t) => t.length > 1))

  const amountFits = (cid: string, amount: number | null): [boolean | null, string] => {
    const past = (giftsBy.get(cid) ?? []).map((g) => g.amount ?? 0).filter((a) => a > 0)
    if (!past.length || amount == null) return [null, '']
    const lo = Math.min(...past)
    const hi = Math.max(...past)
    return [lo * 0.5 <= amount && amount <= hi * 2, `past gifts $${fmt0(lo)} to $${fmt0(hi)}`]
  }
  const gaveToAppeal = (cid: string, code: string) => (giftsBy.get(cid) ?? []).some((g) => g.appeal_code === code)

  const evidenceFor = (cid: string, scan: ScanRow, method: MatchMethod): Evidence[] => {
    const d = donors.get(cid)!
    const raw = toNum(scan.amount_written || scan.amount_numeric || '0')
    const amount = Number.isNaN(raw) || raw === 0 ? null : raw
    const ev: Evidence[] = []
    if (method === 'barcode') ev.push({ label: 'Barcode', ok: true, detail: `Reply slip barcode reads ${cid}` })
    else if (method === 'printed_id') ev.push({ label: 'Donor ID on slip', ok: true, detail: `Printed ID ${cid}` })
    else {
      const s = nameScore(scan.payer_name_printed, d.display_name)
      ev.push({ label: 'Name', ok: s >= 0.75, detail: s >= 0.75 ? 'Close match' : s >= 0.5 ? 'Partly matches' : 'Different' })
    }
    const zipOk = d.zip === scan.payer_zip
    ev.push({ label: 'ZIP code', ok: zipOk, detail: zipOk ? 'Same as donor record' : `Check has ${scan.payer_zip}, record has ${d.zip}` })
    const [fits, detail] = amountFits(cid, amount)
    if (fits !== null) ev.push({ label: 'Amount', ok: fits, detail: `${fits ? 'Near their usual gift' : 'Unusual for this donor'} (${detail})` })
    const code = scan.reply_slip_appeal_code
    if (code) ev.push({ label: 'Appeal', ok: true, detail: appeals.get(code) ?? code })
    if (d.do_not_solicit === 'yes') ev.push({ label: 'Do not solicit', ok: false, detail: "Thank them, but don't add them to new asks" })
    return ev
  }

  const notesFor = (scan: ScanRow): FollowUpNote[] => {
    const out: FollowUpNote[] = []
    for (const [kind, pattern, label] of NOTE_RULES) {
      for (const field of ['reply_slip_handwritten', 'memo_line'] as const) {
        const text = scan[field]
        if (text && pattern.test(text)) {
          out.push({ kind, label, text, where: field === 'reply_slip_handwritten' ? 'Reply slip' : 'Memo line' })
          break
        }
      }
    }
    return out
  }

  const maskNames = (text: string, extra: string[]) => {
    if (!text) return null
    const words = new Set([...nameWords, ...extra.flatMap((e) => e.toLowerCase().match(/[a-z]+/g) ?? []).filter((t) => t.length > 1)])
    return text.replace(/[A-Za-z]+/g, (w) => (words.has(w.toLowerCase()) ? '[NAME]' : w))
  }

  /** Facts about one candidate donor, by ID only. No names leave this function. */
  const candidatePacket = (cid: string, scan: ScanRow, method: MatchMethod, amount: number | null): PacketCandidate => ({
    constituent_id: cid,
    id_on_slip: method === 'barcode' || method === 'printed_id',
    name_similarity: nameScore(scan.payer_name_printed, donors.get(cid)!.display_name),
    zip_match: donors.get(cid)!.zip === scan.payer_zip,
    amount_fits_past_gifts: amountFits(cid, amount)[0],
    gave_to_this_appeal_before: !!scan.reply_slip_appeal_code && gaveToAppeal(cid, scan.reply_slip_appeal_code),
    do_not_solicit: donors.get(cid)!.do_not_solicit === 'yes',
  })

  /** Exactly what would be sent to Claude: IDs, scores and masked notes. Never a name. */
  const claudePacket = (scan: ScanRow, cid: string | null, method: MatchMethod, alternatives: Alternative[], amount: number | null, mismatch: boolean): ClaudePacket => {
    const extra = [scan.payer_name_printed]
    return {
      scan_id: scan.scan_id,
      amount_to_record: amount,
      amount_boxes_disagree: mismatch,
      appeal_code: scan.reply_slip_appeal_code || DEFAULT_APPEAL,
      reply_slip_present: scan.reply_slip_present === 'yes',
      match_method: method,
      candidates: [...(cid ? [candidatePacket(cid, scan, method, amount)] : []), ...alternatives.map((a) => candidatePacket(a.constituent_id, scan, 'name', amount))],
      slip_note_masked: maskNames(scan.reply_slip_handwritten, extra),
      memo_line_masked: maskNames(scan.memo_line, extra),
    }
  }

  const checks: Check[] = scans.map((s) => {
    const reasons: string[] = []
    let method: MatchMethod = 'none'
    let cid: string | null = null
    const bc = s.reply_slip_barcode.replace(/^\*+|\*+$/g, '')
    if (bc && donors.has(bc.split('|')[0])) [method, cid] = ['barcode', bc.split('|')[0]]
    else if (donors.has(s.reply_slip_id_printed)) [method, cid] = ['printed_id', s.reply_slip_id_printed]

    let alternatives: Alternative[] = []
    let ambiguous = false
    if (method === 'none') {
      // Name matching. Spelling that is merely similar is not evidence of the same person,
      // so a donor is proposed only when the words of the names agree (ignoring titles,
      // middle initials and an initial standing in for a first name). Lookalikes are kept
      // as near misses for a person to consider: a name change, a misspelling, a trust.
      type Ranked = { sameZip: boolean; appeal: boolean; sc: number; cid: string }
      const strong: Ranked[] = []
      const near: Ranked[] = []
      for (const d of donors.values()) {
        const sc = nameScore(s.payer_name_printed, d.display_name)
        if (sc < NAME_NEAR) continue
        const r = { sameZip: d.zip === s.payer_zip, appeal: !!s.reply_slip_appeal_code && gaveToAppeal(d.constituent_id, s.reply_slip_appeal_code), sc, cid: d.constituent_id }
        ;(namesAgree(s.payer_name_printed, d.display_name) ? strong : near).push(r)
      }
      // Python sorts (rank, id) tuples, highest first.
      const desc = (x: Ranked, y: Ranked) => +y.sameZip - +x.sameZip || +y.appeal - +x.appeal || y.sc - x.sc || (x.cid > y.cid ? -1 : x.cid < y.cid ? 1 : 0)
      strong.sort(desc)
      near.sort(desc)
      if (strong.length) {
        ;[method, cid] = ['name', strong[0].cid]
        // Two donors with this name and nothing (ZIP code) to tell them apart.
        ambiguous = strong.length > 1 && strong[1].sameZip === strong[0].sameZip
      }
      alternatives = [...strong.slice(1), ...near].slice(0, 3).map(({ cid: c }) => {
        const d = donors.get(c) as Donor
        return { constituent_id: c, display_name: d.display_name, zip: d.zip }
      })
    }

    let num: number | null = toNum(s.amount_numeric)
    let wr: number | null = toNum(s.amount_written)
    if (Number.isNaN(num) || Number.isNaN(wr)) num = wr = null
    const mismatch = num !== null && wr !== null && Math.abs(num - wr) > 0.005
    if (mismatch) reasons.push(`The number box says $${fmt2(num!)} but the written amount says $${fmt2(wr!)}. Record the written amount.`)
    if (s.reply_slip_present !== 'yes') reasons.push("No reply slip came back, so there's no appeal code or printed donor ID.")

    let lane: Lane
    let evidence: Evidence[] = []
    if (cid === null) {
      lane = 'person'
      reasons.unshift('No donor in the file is a close enough match. It may be a first-time donor.')
      if (alternatives.length) reasons.push('The closest names are listed below, in case the donor changed their name or used an initial.')
    } else {
      evidence = evidenceFor(cid, s, method)
      const misses = evidence.filter((e) => !e.ok && e.label !== 'Do not solicit')
      const zipMiss = misses.some((e) => e.label === 'ZIP code')
      if ((method === 'barcode' || method === 'printed_id') && !misses.length && !mismatch) lane = 'ready'
      else if (mismatch || ambiguous || (method === 'name' && misses.some((e) => e.label === 'Name' || e.label === 'ZIP code'))) lane = 'person'
      else lane = 'check'
      if (ambiguous) reasons.unshift("More than one donor has this name, and the ZIP code doesn't tell them apart. Pick the right one below.")
      else if (method === 'name' && zipMiss) reasons.unshift('Same name, but a different ZIP code. It could be a donor who moved, a trust or business account, or a different person.')
      else if (method === 'name' && lane !== 'ready') reasons.unshift("Matched on name and ZIP code only. Confirm it's the right person.")
      if (alternatives.length && lane !== 'ready') reasons.push(`${alternatives.length} other donor${alternatives.length > 1 ? 's' : ''} also look similar.`)
    }

    const d = cid ? donors.get(cid)! : null
    const amount = wr ?? num
    const appeal = s.reply_slip_appeal_code || DEFAULT_APPEAL
    return {
      scan_id: s.scan_id,
      batch: s.deposit_batch,
      deposit_date: s.deposit_date,
      check_number: s.check_number,
      check_date: s.check_date,
      amount_numeric: num,
      amount_written: wr,
      amount_to_record: amount,
      appeal_code: appeal,
      appeal_name: appeals.get(appeal) ?? null,
      payer_name_printed: s.payer_name_printed,
      payer_zip: s.payer_zip,
      memo_line: s.memo_line || null,
      slip_note: s.reply_slip_handwritten || null,
      reply_slip_present: s.reply_slip_present === 'yes',
      lane,
      method,
      match: d && { constituent_id: d.constituent_id, display_name: d.display_name, constituent_type: d.constituent_type, zip: d.zip, evidence },
      alternatives,
      reasons,
      notes: notesFor(s),
      confidence: CONFIDENCE[lane],
      claude_packet: claudePacket(s, cid, method, alternatives, amount, mismatch),
      claude: null,
    }
  })

  const batches = [...new Set(checks.map((c) => c.batch))].sort().map((id) => {
    const cs = checks.filter((c) => c.batch === id)
    return { id, deposit_date: cs[0].deposit_date, count: cs.length, total: round2(cs.reduce((t, c) => t + (c.amount_to_record ?? 0), 0)) }
  })
  // is_mock: the donor file is still the Impact Lab sample, so the review screen keeps its "sample data" banner.
  return { generated_at: new Date().toISOString().slice(0, 10), is_mock: true, batches, checks }
}
