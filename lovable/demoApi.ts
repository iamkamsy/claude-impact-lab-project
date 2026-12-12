// Demo mode for the Lovable site only. This is NOT part of the repo's main branch.
//
// The app calls /api/login, /api/review, /api/read-check, /api/scans and /api/check-image.
// On the real deployment those are served by a backend. Lovable hosts only the screen, so this
// file answers those calls inside the browser, using the sample checks in /data/checks_review.json.
// Nothing is sent anywhere: scans a visitor "saves" stay in this browser (localStorage).
// It says so on screen, and the "read" results are fixed sample text, not read by Claude.

import type { Check, ChecksReview } from '@/lib/types'

const SCANS_KEY = 'mcfb-demo-scans-v1'
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

type Saved = { scan_id: string; deposit_batch: string; deposit_date: string; fields: Record<string, string> }
const loadScans = (): Saved[] => {
  try {
    return JSON.parse(localStorage.getItem(SCANS_KEY) ?? '[]')
  } catch {
    return []
  }
}

/** A scan the visitor saved, shown in the "Needs a person" lane: the demo does not match donors. */
function toCheck(s: Saved): Check {
  const f = s.fields
  const amount = Number(f.amount_written || f.amount_numeric) || null
  return {
    scan_id: s.scan_id, batch: s.deposit_batch, deposit_date: s.deposit_date,
    check_number: f.check_number, check_date: f.check_date,
    amount_numeric: Number(f.amount_numeric) || null, amount_written: Number(f.amount_written) || null, amount_to_record: amount,
    appeal_code: f.reply_slip_appeal_code || null, appeal_name: null,
    payer_name_printed: f.payer_name_printed, payer_zip: f.payer_zip, memo_line: f.memo_line || null,
    slip_note: f.reply_slip_handwritten || null, reply_slip_present: f.reply_slip_present === 'yes',
    lane: 'person', method: 'none', match: null, alternatives: [],
    reasons: ['Demo mode: this scan is not matched to donors.'], notes: [],
  } as Check
}

async function review(realFetch: typeof fetch): Promise<ChecksReview> {
  const sample: ChecksReview = await (await realFetch(`${import.meta.env.BASE_URL}data/checks_review.json`)).json()
  const scans = loadScans()
  const checks = [...sample.checks, ...scans.map(toCheck)]
  const batches = [...sample.batches]
  for (const s of scans) {
    const b = batches.find((x) => x.id === s.deposit_batch)
    const amount = Number(s.fields.amount_written || s.fields.amount_numeric) || 0
    if (b) { b.count += 1; b.total += amount } else batches.push({ id: s.deposit_batch, deposit_date: s.deposit_date, count: 1, total: amount })
  }
  return { ...sample, batches, checks }
}

// Fixed sample values, so the scan screen can be shown end to end without a camera reader.
const SAMPLE_READ = {
  check_number: '4410', check_date: '2026-12-10', amount_numeric: '75.00', amount_written: '75.00',
  payer_name_printed: 'Sample Donor', payer_zip: '77301', memo_line: 'Holiday gift',
  reply_slip_present: 'no', reply_slip_appeal_code: '', reply_slip_id_printed: '', reply_slip_barcode: '', reply_slip_handwritten: '',
  unsure: [] as string[],
  flags: ['Demo mode: these values are sample text. Claude did not read your photo here.'],
}

export function installDemoApi() {
  const realFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href)
    if (url.origin !== location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init)
    switch (url.pathname) {
      case '/api/login':
        return json({ ok: true })
      case '/api/review':
        return json(await review(realFetch))
      case '/api/read-check':
        await new Promise((r) => setTimeout(r, 900))
        return json({ fields: SAMPLE_READ })
      case '/api/scans': {
        const body = JSON.parse(String(init?.body ?? '{}'))
        const scans = loadScans()
        const scan_id = `SCAN-D${String(scans.length + 1).padStart(3, '0')}`
        scans.push({ scan_id, deposit_batch: body.deposit_batch, deposit_date: body.deposit_date, fields: body.fields })
        localStorage.setItem(SCANS_KEY, JSON.stringify(scans))
        return json({ scan_id, lane: 'person', warning: 'Demo mode: saved in this browser only and not matched to donors.' })
      }
      default:
        return json({ error: 'Not available in demo mode' }, 404) // e.g. /api/check-image: the screen leaves the photo out
    }
  }

  const badge = document.createElement('div')
  badge.textContent = 'Demo mode · sample data · scans stay in this browser'
  badge.setAttribute('role', 'note')
  badge.style.cssText =
    'position:fixed;left:8px;bottom:8px;z-index:60;padding:3px 10px;border-radius:999px;font:12px system-ui,sans-serif;' +
    'background:#fef3c7;color:#78350f;border:1px solid #fcd34d;pointer-events:none'
  document.body.appendChild(badge)
}
