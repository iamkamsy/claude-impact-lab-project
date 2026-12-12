import { useCallback, useEffect, useState } from 'react'
import type { Check, ChecksReview, Decision } from './types'
import { buildXlsx, type Sheet } from './xlsx'

type Loaded = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: ChecksReview }

export function useChecks(): Loaded {
  const [state, setState] = useState<Loaded>({ status: 'loading' })
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/checks_review.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`Couldn't load checks_review.json (${r.status}). Run tools/make_mock_data.py first.`)
        return r.json() as Promise<ChecksReview>
      })
      .then((data) => setState({ status: 'ready', data }))
      .catch((e: Error) => setState({ status: 'error', message: e.message }))
  }, [])
  return state
}

const STORE_KEY = 'mcfb-check-decisions-v1'

/** Staff decisions, keyed by scan_id, kept in localStorage so a refresh loses nothing. */
export function useDecisions() {
  const [decisions, setDecisions] = useState<Record<string, Decision>>(() => {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}')
    } catch {
      return {}
    }
  })
  useEffect(() => {
    localStorage.setItem(STORE_KEY, JSON.stringify(decisions))
  }, [decisions])

  const decide = useCallback((scanIds: string[], d: Omit<Decision, 'decided_at'>) => {
    const at = new Date().toISOString()
    setDecisions((prev) => {
      const next = { ...prev }
      for (const id of scanIds) next[id] = { ...d, decided_at: at }
      return next
    })
  }, [])

  const undo = useCallback((scanId: string) => {
    setDecisions((prev) => {
      const next = { ...prev }
      delete next[scanId]
      return next
    })
  }, [])

  const clearAll = useCallback(() => setDecisions({}), [])

  return { decisions, decide, undo, clearAll }
}

export const money = (n: number | null | undefined) =>
  n == null ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })

// ---- CSV export: IDs only, never names ----

function csvCell(v: unknown) {
  const s = v == null ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function toCsv(header: string[], rows: unknown[][]) {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

export function approvedTable(checks: Check[], decisions: Record<string, Decision>) {
  const header = [
    'scan_id', 'deposit_batch', 'deposit_date', 'check_number', 'check_date', 'amount', 'appeal_code',
    'constituent_id', 'match_method', 'confidence', 'changed_from_proposed', 'follow_ups', 'reviewer_note', 'approved_at',
  ]
  const rows = checks
    .filter((c) => decisions[c.scan_id]?.kind === 'approved')
    .map((c) => {
      const d = decisions[c.scan_id]
      return [
        c.scan_id, c.batch, c.deposit_date, c.check_number, c.check_date, c.amount_to_record?.toFixed(2), c.appeal_code,
        d.constituent_id, c.method, c.claude?.confidence ?? c.confidence, d.constituent_id !== c.match?.constituent_id ? 'yes' : 'no',
        c.notes.map((n) => n.label).join('; '), d.note, d.decided_at,
      ]
    })
  return { header, rows }
}

export function approvedCsv(checks: Check[], decisions: Record<string, Decision>) {
  const { header, rows } = approvedTable(checks, decisions)
  return { csv: toCsv(header, rows), count: rows.length }
}

export function newDonorTable(checks: Check[], decisions: Record<string, Decision>) {
  const header = ['scan_id', 'deposit_batch', 'deposit_date', 'check_number', 'check_date', 'amount', 'appeal_code', 'payer_zip', 'follow_ups', 'reviewer_note']
  const rows = checks
    .filter((c) => decisions[c.scan_id]?.kind === 'new_donor')
    .map((c) => [
      c.scan_id, c.batch, c.deposit_date, c.check_number, c.check_date, c.amount_to_record?.toFixed(2), c.appeal_code, c.payer_zip,
      c.notes.map((n) => n.label).join('; '), decisions[c.scan_id].note,
    ])
  return { header, rows }
}

export function newDonorCsv(checks: Check[], decisions: Record<string, Decision>) {
  const { header, rows } = newDonorTable(checks, decisions)
  return { csv: toCsv(header, rows), count: rows.length }
}

/** One Excel workbook with the same two tables as the CSV files: donor IDs only, never names. */
export function decisionsWorkbook(checks: Check[], decisions: Record<string, Decision>) {
  const a = approvedTable(checks, decisions)
  const n = newDonorTable(checks, decisions)
  const sheets: Sheet[] = []
  if (a.rows.length) sheets.push({ name: 'Approved', header: a.header, rows: a.rows, numericCols: [5] })
  if (n.rows.length) sheets.push({ name: 'New donors', header: n.header, rows: n.rows, numericCols: [5] })
  return { blob: sheets.length ? buildXlsx(sheets) : null, approved: a.rows.length, newDonors: n.rows.length }
}

export function download(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
