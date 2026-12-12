/**
 * Scanned checks live in Supabase (see supabase/schema.sql):
 *
 *   table scans                  every saved scan, in the p4b_check_scans.csv columns; scan_id comes from the database
 *   tables donors, gifts, appeals the donor file the matcher reads (tools/load_donors.py fills them)
 *   bucket check-images          SCAN-xxxx-check.jpg, SCAN-xxxx-back.jpg, SCAN-xxxx-slip.jpg (private)
 *
 * Only the server touches it, with SUPABASE_SECRET_KEY; the tables have RLS on and no policies.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { FIELDS, ScanFields } from '../src/lib/scanFields.js'
import { HttpError } from './http.js'
import type { DonorFile, ScanRow } from './match.js'

const BUCKET = 'check-images'
const IMAGE_NAME = /^SCAN-\d{4,}-(check|back|slip)\.jpg$/
const SCAN_COLUMNS = ['scan_id', 'deposit_batch', 'deposit_date', ...FIELDS].join(',')

let client: SupabaseClient | undefined
function db() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) throw new HttpError(500, 'Set SUPABASE_URL and SUPABASE_SECRET_KEY on the server.')
  return (client ??= createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }))
}

export const SaveRequest = z.object({
  deposit_batch: z.string().regex(/^[A-Za-z0-9_-]{1,30}$/, 'Batch names use letters, numbers, - and _ only.'),
  deposit_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Deposit date must be YYYY-MM-DD.'),
  fields: ScanFields.omit({ unsure: true, flags: true }),
  check: z.string(),
  back: z.string({ error: 'Add a photo of the back of the check.' }),
  slip: z.string().nullish(),
})
export type SaveRequest = z.infer<typeof SaveRequest>

/** Save one scan and its photos. Returns the saved row. All or nothing: a failed photo undoes the row. */
export async function saveScan(req: SaveRequest, photos: { check: Buffer; back: Buffer; slip: Buffer | null }): Promise<ScanRow> {
  // req.fields holds exactly the FIELDS columns: zod drops any other key.
  const row = { deposit_batch: req.deposit_batch, deposit_date: req.deposit_date, ...req.fields }
  const { data, error } = await db().from('scans').insert(row).select(SCAN_COLUMNS).single()
  if (error) throw new Error(`Couldn't save the scan: ${error.message}`)
  const saved = data as unknown as ScanRow

  const names = Object.entries(photos).filter(([, b]) => b).map(([kind, b]) => [`${saved.scan_id}-${kind}.jpg`, b!] as const)
  const results = await Promise.all(names.map(([name, b]) => db().storage.from(BUCKET).upload(name, b, { contentType: 'image/jpeg' })))
  const failed = results.find((r) => r.error)?.error
  if (failed) {
    await db().storage.from(BUCKET).remove(names.map(([name]) => name))
    await db().from('scans').delete().eq('scan_id', saved.scan_id)
    throw new Error(`Couldn't save the photos (${failed.message}). Nothing was saved; try again.`)
  }
  return saved
}

/** Every row of a table, 1000 at a time (Supabase returns at most 1000 per request). */
async function all<T>(table: string, columns: string, order: string): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from(table).select(columns).order(order).range(from, from + 999)
    if (error) throw new Error(`Couldn't read ${table}: ${error.message}`)
    out.push(...(data as T[]))
    if (data.length < 1000) return out
  }
}

/** Every saved scan, oldest first. */
export const loadScans = () => all<ScanRow>('scans', SCAN_COLUMNS, 'n')

export async function loadDonorFile(): Promise<DonorFile> {
  const [donors, gifts, appeals] = await Promise.all([
    all<DonorFile['donors'][number]>('donors', 'constituent_id,display_name,constituent_type,zip,do_not_solicit', 'constituent_id'),
    all<DonorFile['gifts'][number]>('gifts', 'constituent_id,amount,appeal_code', 'gift_id'),
    all<DonorFile['appeals'][number]>('appeals', 'appeal_code,appeal_name', 'appeal_code'),
  ])
  if (!donors.length) throw new Error('The donor file is empty. Load it with: python tools/load_donors.py <data folder>')
  return { donors, gifts, appeals }
}

/** GET /api/check-image?name=SCAN-0026-check.jpg: a saved scan's photo. */
export async function photo(name: string | null) {
  if (!name || !IMAGE_NAME.test(name)) throw new HttpError(404, 'No such photo.')
  const { data, error } = await db().storage.from(BUCKET).download(name)
  if (error) throw new HttpError(404, 'No such photo.')
  return new Response(data, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' } })
}
