/**
 * Scanned checks: saved on this computer, then matched with the same matcher as the sample data.
 *
 *   scans/scans.json            every saved scan (the record)
 *   scans/scanned_checks.csv    the same rows in p4b_check_scans.csv columns, for the matcher
 *   scans/images/SCAN-xxxx-check.jpg, SCAN-xxxx-slip.jpg
 *   scans/review/checks_review.json   the matcher's output once anything is scanned; the review
 *                                     screen is served this instead of the committed sample file
 *
 * scans/ is gitignored: real scans hold donor names and check images.
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { CSV_COLUMNS, FIELDS, ScanFields } from '../src/lib/scanFields.ts'

export type Paths = {
  root: string // repo root
  dataDir: string // Impact Lab data folder (donor file etc.)
  outDir: string // frontend/public/data: the committed sample checks_review.json, never rewritten here
  scansOnly: boolean // leave out the 120 sample checks
}

type Row = Record<(typeof CSV_COLUMNS)[number], string>
type ReviewCheck = { scan_id: string; lane: string; claude: unknown }

const run = promisify(execFile)
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
const IMAGE_NAME = /^SCAN-\d{4,}-(check|slip)\.jpg$/

export const SaveRequest = z.object({
  deposit_batch: z.string().regex(/^[A-Za-z0-9_-]{1,30}$/, 'Batch names use letters, numbers, - and _ only.'),
  deposit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Deposit date must be YYYY-MM-DD.'),
  fields: ScanFields.omit({ unsure: true, flags: true }),
  check: z.string(),
  slip: z.string().nullish(),
})

async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'))
  } catch {
    return fallback
  }
}

const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
const toCsv = (rows: Row[]) => [CSV_COLUMNS.join(','), ...rows.map((r) => CSV_COLUMNS.map((c) => cell(r[c] ?? '')).join(','))].join('\r\n') + '\r\n'

// One save at a time, so two quick saves can't take the same SCAN number.
let queue: Promise<unknown> = Promise.resolve()
export function saveScan(p: Paths, req: z.infer<typeof SaveRequest>, check: Buffer, slip: Buffer | null) {
  const job = queue.then(() => save(p, req, check, slip))
  queue = job.catch(() => {})
  return job
}

async function save(p: Paths, req: z.infer<typeof SaveRequest>, check: Buffer, slip: Buffer | null) {
  const dir = path.join(p.root, 'scans')
  const images = path.join(dir, 'images')
  const storeFile = path.join(dir, 'scans.json')
  const csvFile = path.join(dir, 'scanned_checks.csv')
  const reviewDir = path.join(dir, 'review')
  const reviewFile = path.join(reviewDir, 'checks_review.json')
  await fs.mkdir(images, { recursive: true })

  const store = await readJson<Row[]>(storeFile, [])
  const sample = p.scansOnly ? { checks: [] } : await readJson(path.join(p.outDir, 'checks_review.json'), { checks: [] })
  const before = await readJson<{ checks: ReviewCheck[] }>(reviewFile, sample)
  // Next number after every scan we know of: the sample checks on screen and the saved scans.
  const last = Math.max(0, ...[...store, ...before.checks].map((r) => Number(/^SCAN-(\d+)$/.exec(r.scan_id)?.[1] ?? 0)))
  const scan_id = `SCAN-${String(last + 1).padStart(4, '0')}`

  await fs.writeFile(path.join(images, `${scan_id}-check.jpg`), check)
  if (slip) await fs.writeFile(path.join(images, `${scan_id}-slip.jpg`), slip)
  const row = { scan_id, deposit_batch: req.deposit_batch, deposit_date: req.deposit_date } as Row
  for (const f of FIELDS) row[f] = req.fields[f]
  store.push(row)
  await fs.writeFile(storeFile, JSON.stringify(store, null, 2))
  await fs.writeFile(csvFile, toCsv(store))

  // Re-run the matcher so the new check lands in a lane on the review screen.
  try {
    const args = [path.join(p.root, 'tools', 'make_mock_data.py'), p.dataDir, reviewDir, '--scans', csvFile]
    if (p.scansOnly) args.push('--only-scans')
    await run(PYTHON, args, { cwd: p.root })
  } catch (e) {
    const why = (e as { stderr?: string }).stderr?.trim().split('\n').pop() || (e as Error).message
    return { scan_id, lane: null, warning: `Saved, but matching couldn't run (${why}). Check MCFB_DATA_DIR and Python.` }
  }

  // The matcher rebuilds every check; keep Claude's earlier reviews (and the lanes they set).
  const reviewed = new Map(before.checks.filter((c) => c.claude).map((c) => [c.scan_id, c]))
  const after = await readJson<{ checks: ReviewCheck[] }>(reviewFile, { checks: [] })
  if (reviewed.size) {
    after.checks = after.checks.map((c) => reviewed.get(c.scan_id) ?? c)
    await fs.writeFile(reviewFile, JSON.stringify(after, null, 2))
  }
  return { scan_id, lane: after.checks.find((c) => c.scan_id === scan_id)?.lane ?? null, warning: null }
}

/** GET /check-images/SCAN-0026-check.jpg: a saved scan's photo, else the dummy image for the sample check. */
export async function serveImage(p: Paths, req: IncomingMessage, res: ServerResponse) {
  const name = decodeURIComponent((req.url ?? '').replace(/^\//, '').split('?')[0])
  const dirs = [path.join(p.root, 'scans', 'images')]
  if (!p.scansOnly) dirs.push(path.join(p.root, 'dummy-checks', 'images'))
  if (IMAGE_NAME.test(name)) {
    for (const d of dirs) {
      try {
        const img = await fs.readFile(path.join(d, name))
        res.setHeader('Content-Type', 'image/jpeg')
        res.setHeader('Cache-Control', 'no-store')
        return res.end(img)
      } catch {
        /* try the next folder */
      }
    }
  }
  res.statusCode = 404
  res.end()
}

/** GET /data/checks_review.json: the scanned review data when there is any, else the committed sample. */
export async function serveReview(p: Paths, res: ServerResponse, next: () => void) {
  try {
    const json = await fs.readFile(path.join(p.root, 'scans', 'review', 'checks_review.json'))
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    res.end(json)
  } catch {
    next()
  }
}
