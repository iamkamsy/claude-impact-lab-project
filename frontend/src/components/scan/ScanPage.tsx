import { useState } from 'react'
import { ArrowLeftIcon, CameraIcon, Loader2Icon, SaveIcon, SparklesIcon, TriangleAlertIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { money } from '@/lib/data'
import { FIELDS, type Field, type ScanFields } from '@/lib/scanFields'
import type { Batch } from '@/lib/types'
import { cn } from '@/lib/utils'

const NEW = '__new'
const CHOICE_KEY = 'mcfb-scan-batch-v2'
const today = () => new Date().toLocaleDateString('en-CA') // YYYY-MM-DD, local time
const input =
  'h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30'

const LANE_LABEL: Record<string, string> = { ready: 'Ready to enter', check: 'Check quickly', person: 'Needs a person' }

const LABELS: Record<Field, string> = {
  check_number: 'Check number',
  check_date: 'Check date',
  amount_numeric: 'Amount in the box',
  amount_written: 'Amount in words',
  payer_name_printed: 'Payer name (printed)',
  payer_zip: 'Payer ZIP',
  memo_line: 'Memo',
  reply_slip_present: 'Reply slip came back',
  reply_slip_appeal_code: 'Appeal code',
  reply_slip_id_printed: 'Donor ID on slip',
  reply_slip_barcode: 'Barcode text',
  reply_slip_handwritten: 'Note on slip',
}

type Saved = { scan_id: string; batch: string; check_number: string; amount: string; lane: string | null }

/** Shrink a phone photo before sending: smaller upload, and Claude reads ~1568px images without resizing. */
async function shrink(file: File, max = 1568): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  bmp.close()
  return canvas.toDataURL('image/jpeg', 0.85)
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await r.json().catch(() => ({ error: `Server error ${r.status}` }))
  if (!r.ok) throw new Error(data.error ?? `Server error ${r.status}`)
  return data
}

/** Next "B<n>" after the existing batches, for a new deposit. */
function nextBatchId(batches: Batch[]) {
  const nums = batches.map((b) => Number(/^B(\d+)$/.exec(b.id)?.[1] ?? 0))
  return `B${Math.max(0, ...nums) + 1}`
}

function PhotoPicker({ label, photo, onPhoto }: { label: string; photo: string | null; onPhoto: (url: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Label className="text-sm font-medium">{label}</Label>
      {photo && <img src={photo} alt={label} className="max-h-56 w-full rounded-lg border bg-muted object-contain" />}
      <Button asChild variant={photo ? 'outline' : 'default'} className="h-11 w-full sm:w-auto">
        <label className="cursor-pointer">
          <CameraIcon /> {photo ? 'Retake' : 'Take or choose photo'}
          {/* capture opens the back camera on phones; on a laptop it's a file picker */}
          <input type="file" accept="image/*" capture="environment" className="sr-only"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) onPhoto(await shrink(f))
            }} />
        </label>
      </Button>
    </div>
  )
}

export function ScanPage({ batches, onSaved }: { batches: Batch[]; onSaved: () => void }) {
  const [choice, setChoice] = useState(() => localStorage.getItem(CHOICE_KEY) ?? NEW)
  const [newBatch, setNewBatch] = useState(() => ({ id: '', date: today() }))
  const [check, setCheck] = useState<string | null>(null)
  const [back, setBack] = useState<string | null>(null)
  const [slip, setSlip] = useState<string | null>(null)
  const [noSlip, setNoSlip] = useState(false)
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null)
  const [error, setError] = useState('')
  const [fields, setFields] = useState<ScanFields | null>(null)
  const [amountOk, setAmountOk] = useState(false)
  const [saved, setSaved] = useState<Saved[]>([])

  // A remembered batch that no longer exists (e.g. the data was cleared) falls back to a new batch.
  const existing = batches.find((b) => b.id === choice)
  const isNew = !existing
  const newId = newBatch.id || nextBatchId(batches)
  const deposit = existing ? { id: existing.id, date: existing.deposit_date } : { id: newId, date: newBatch.date }
  const clash = isNew && batches.some((b) => b.id === newId)

  const pick = (v: string) => {
    setChoice(v)
    localStorage.setItem(CHOICE_KEY, v)
  }

  const reset = () => {
    setCheck(null); setBack(null); setSlip(null); setNoSlip(false); setFields(null); setError(''); setAmountOk(false)
  }

  async function read() {
    setBusy('reading'); setError(''); setFields(null); setAmountOk(false)
    try {
      const r = await post<{ fields: ScanFields }>('/api/read-check', { check, back, slip: noSlip ? null : slip })
      setFields(r.fields)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  async function save() {
    if (!fields || !check || !back) return
    setBusy('saving'); setError('')
    try {
      const r = await post<{ scan_id: string; lane: string | null; warning: string | null }>('/api/scans', {
        deposit_batch: deposit.id, deposit_date: deposit.date, fields, check, back, slip: noSlip ? null : slip,
      })
      setSaved((s) => [{ scan_id: r.scan_id, batch: deposit.id, check_number: fields.check_number, amount: fields.amount_written, lane: r.lane }, ...s])
      if (r.warning) toast.warning(r.warning)
      else toast.success(`Saved ${r.scan_id}${r.lane ? ` · ${LANE_LABEL[r.lane] ?? r.lane}` : ''}`)
      pick(deposit.id) // a new batch now exists; keep adding to it
      setNewBatch({ id: '', date: today() })
      reset()
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const set = (f: Field, v: string) => setFields((x) => (x ? { ...x, [f]: v } : x))
  const disagree = fields && Number(fields.amount_numeric) !== Number(fields.amount_written)
  const ready = check && back && (slip || noSlip)

  return (
    <div className="mx-auto flex min-h-svh max-w-3xl flex-col gap-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-lg font-semibold">Scan checks</h1>
          <p className="text-xs text-muted-foreground">Photograph each check, front and back, and its reply slip. Claude reads the fields; you confirm them.</p>
        </div>
        <Button asChild variant="outline" className="h-10">
          <a href="#"><ArrowLeftIcon /> Back to review</a>
        </Button>
      </header>

      <section aria-labelledby="batch-h" className="flex flex-col gap-3 rounded-xl border p-4">
        <h2 id="batch-h" className="font-medium">Deposit batch</h2>
        <select aria-label="Deposit batch" className={input} value={isNew ? NEW : choice} onChange={(e) => pick(e.target.value)}>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>Batch {b.id} · {b.deposit_date} · {b.count} {b.count === 1 ? 'check' : 'checks'}</option>
          ))}
          <option value={NEW}>+ Add a new batch</option>
        </select>
        {isNew && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="b-id">New batch name</Label>
              <input id="b-id" className={input} value={newBatch.id} placeholder={nextBatchId(batches)} aria-invalid={clash || undefined}
                onChange={(e) => setNewBatch((b) => ({ ...b, id: e.target.value.trim() }))} />
              {clash && <p className="text-xs text-destructive">Batch {newId} already exists. Pick it from the list above.</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="b-date">Deposit date</Label>
              <input id="b-date" type="date" className={input} value={newBatch.date}
                onChange={(e) => setNewBatch((b) => ({ ...b, date: e.target.value }))} />
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="photos-h" className="flex flex-col gap-4 rounded-xl border p-4">
        <h2 id="photos-h" className="font-medium">Next check, into batch {deposit.id}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <PhotoPicker label="1. Front of the check" photo={check} onPhoto={(u) => { setCheck(u); setFields(null) }} />
          <PhotoPicker label="2. Back of the check" photo={back} onPhoto={(u) => { setBack(u); setFields(null) }} />
          <div className="flex flex-col gap-2">
            {!noSlip && <PhotoPicker label="3. The reply slip" photo={slip} onPhoto={(u) => { setSlip(u); setFields(null) }} />}
            {noSlip && <p className="text-sm font-medium">3. No reply slip</p>}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4" checked={noSlip}
                onChange={(e) => { setNoSlip(e.target.checked); setSlip(null); setFields(null) }} />
              No reply slip came with this check
            </label>
          </div>
        </div>
        <Button className="h-11 self-start" disabled={!ready || busy !== null} onClick={read}>
          {busy === 'reading' ? <Loader2Icon className="animate-spin" /> : <SparklesIcon />}
          {busy === 'reading' ? 'Claude is reading…' : 'Read with Claude'}
        </Button>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </section>

      {fields && (
        <section aria-labelledby="fields-h" className="flex flex-col gap-4 rounded-xl border p-4">
          <h2 id="fields-h" className="font-medium">Confirm what Claude read</h2>
          {fields.flags.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-lg bg-amber-100 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
              {fields.flags.map((f) => (
                <li key={f} className="flex gap-2"><TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />{f}</li>
              ))}
            </ul>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map((f) => {
              const unsure = fields.unsure.includes(f)
              return (
                <div key={f} className="flex flex-col gap-1.5">
                  <Label htmlFor={`f-${f}`}>
                    {LABELS[f]}
                    {unsure && <span className="ml-2 rounded bg-amber-200 px-1.5 text-xs text-amber-950">Claude wasn't sure</span>}
                  </Label>
                  {f === 'reply_slip_present' ? (
                    <select id={`f-${f}`} className={input} value={fields[f]} onChange={(e) => set(f, e.target.value)}>
                      <option value="yes">yes</option>
                      <option value="no">no</option>
                    </select>
                  ) : (
                    <input id={`f-${f}`} className={cn(input, unsure && 'border-amber-500 ring-2 ring-amber-300')}
                      value={fields[f]} onChange={(e) => set(f, e.target.value)} aria-invalid={unsure || undefined} />
                  )}
                </div>
              )
            })}
          </div>
          <label className={cn('flex items-start gap-2 rounded-lg border p-3 text-sm', disagree && 'border-destructive')}>
            <input type="checkbox" className="mt-0.5 size-4" checked={amountOk} onChange={(e) => setAmountOk(e.target.checked)} />
            <span>
              I checked the amount against the paper check: box {money(Number(fields.amount_numeric) || null)}, words {money(Number(fields.amount_written) || null)}.
              {disagree && <strong className="block text-destructive">These disagree. The written amount is what the bank pays.</strong>}
            </span>
          </label>
          <Button className="h-11 self-start" disabled={!amountOk || clash || busy !== null} onClick={save}>
            {busy === 'saving' ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
            {busy === 'saving' ? 'Saving and matching…' : `Save to batch ${deposit.id}`}
          </Button>
        </section>
      )}

      {saved.length > 0 && (
        <section aria-labelledby="saved-h" className="flex flex-col gap-2 rounded-xl border p-4">
          <h2 id="saved-h" className="font-medium">Saved this session</h2>
          <ul className="divide-y text-sm">
            {saved.map((s) => (
              <li key={s.scan_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="font-mono text-xs">{s.scan_id}</span>
                <span className="text-muted-foreground">Batch {s.batch} · #{s.check_number}</span>
                <span className="tabular-nums">{money(Number(s.amount) || null)}</span>
                <span className="ml-auto text-xs">{s.lane ? LANE_LABEL[s.lane] ?? s.lane : 'Not matched yet'}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Saved checks appear on the review screen in their lane, with their photos.</p>
        </section>
      )}
    </div>
  )
}
