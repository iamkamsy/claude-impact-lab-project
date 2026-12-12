import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CameraIcon, ChevronDownIcon, ChevronLeftIcon, ChevronUpIcon, DownloadIcon, EyeIcon, EyeOffIcon, FlaskConicalIcon, InfoIcon, ListChecksIcon, RotateCcwIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { CheckDetail } from '@/components/checks/CheckDetail'
import { CheckList } from '@/components/checks/CheckList'
import { ScanPage } from '@/components/scan/ScanPage'
import { SettingsSheet } from '@/components/SettingsSheet'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Toaster } from '@/components/ui/sonner'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { approvedCsv, decisionsWorkbook, download, isFinal, money, newDonorCsv, plural, useChecks, useDecisions } from '@/lib/data'
import { isTypingTarget, useSettings } from '@/lib/settings'
import { checkSummary, useSpeech } from '@/lib/speech'
import type { Check, ChecksReview, DecisionKind } from '@/lib/types'
import { cn } from '@/lib/utils'

type Tab = 'ready' | 'check' | 'person' | 'done'

const TABS: { id: Tab; label: string; short: string; hint: string }[] = [
  { id: 'ready', label: 'Ready to enter', short: 'Ready', hint: 'Barcode or printed donor ID, and everything agrees' },
  { id: 'check', label: 'Check quickly', short: 'Check', hint: 'Likely the right donor, one thing to confirm' },
  { id: 'person', label: 'Needs a person', short: 'Needs person', hint: 'No match, or the amounts disagree' },
  { id: 'done', label: 'Done', short: 'Done', hint: 'Decided by staff' },
]

function useMediaQuery(q: string) {
  const [match, setMatch] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const on = () => setMatch(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [q])
  return match
}

function useHash() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash
}

export default function App() {
  const [loaded, reload] = useChecks()
  const { isDark } = useSettings()
  // On phones, toasts at the bottom would cover the action bar.
  const wide = useMediaQuery('(min-width: 640px)')
  const scanning = useHash() === '#scan'
  if (loaded.status === 'locked') return <SignIn onDone={reload} />
  return (
    <>
      {scanning && <ScanPage batches={loaded.status === 'ready' ? loaded.data.batches : []} onSaved={reload} />}
      {!scanning && loaded.status === 'loading' && <p className="p-8 text-muted-foreground">Loading checks…</p>}
      {!scanning && loaded.status === 'error' && <p className="p-8 text-destructive">{loaded.message}</p>}
      {!scanning && loaded.status === 'ready' && (loaded.data.checks.length ? <Review data={loaded.data} /> : <NoChecks />)}
      <Toaster position={wide ? 'bottom-right' : 'top-center'} theme={isDark ? 'dark' : 'light'} />
    </>
  )
}

/** The staff passcode, asked once; the server then keeps the browser signed in for 30 days. */
function SignIn({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const passcode = new FormData(e.currentTarget).get('passcode')
    setBusy(true)
    setError('')
    try {
      const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode }) })
      if (r.ok) return onDone()
      setError((await r.json().catch(() => null))?.error ?? `Server error ${r.status}`)
    } catch {
      setError("Couldn't reach the server. Check the connection and try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="mx-auto flex h-svh max-w-sm flex-col justify-center gap-4 p-6">
      <h1 className="text-lg font-semibold">Mailed checks review</h1>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Label htmlFor="passcode">Staff passcode</Label>
        <input id="passcode" name="passcode" type="password" autoComplete="current-password" required autoFocus
          aria-invalid={!!error} aria-describedby={error ? 'passcode-error' : undefined}
          className="h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30" />
        {error && <p id="passcode-error" role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
      </form>
    </main>
  )
}

function NoChecks() {
  return (
    <main className="mx-auto flex h-svh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-lg font-semibold">No checks yet</h1>
      <p className="text-sm text-muted-foreground">Scan a check and its reply slip. Claude reads it, you confirm it, and it lands here ready to review.</p>
      <Button asChild>
        <a href="#scan"><CameraIcon /> Scan checks</a>
      </Button>
    </main>
  )
}

function Review({ data }: { data: ChecksReview }) {
  const { decisions, decide, undo, clearAll } = useDecisions()
  const [confirmReset, setConfirmReset] = useState(false)
  // A short "how it works" for first-time visitors; dismissed for good once closed.
  const [showIntro, setShowIntro] = useState(() => localStorage.getItem('mcfb-intro-dismissed') !== '1')
  const closeIntro = () => { setShowIntro(false); localStorage.setItem('mcfb-intro-dismissed', '1') }
  const [batch, setBatch] = useState<string>(data.batches[0]?.id ?? 'all')
  const [tab, setTab] = useState<Tab>('ready')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Names show by default on the staff screen; they never leave this computer or reach Claude.
  // New key (v2) so browsers that saved the old hidden-by-default value start with names shown.
  const [showNames, setShowNames] = useState(() => localStorage.getItem('mcfb-show-names-v2') !== '0')
  const [confirmBulk, setConfirmBulk] = useState(false)
  // Phones and small tablets show the list or one check, not both (lg and up shows both).
  const [mobileDetail, setMobileDetail] = useState(false)
  const { settings } = useSettings()
  const speech = useSpeech(settings.speechRate, settings.voice)
  // Screen-reader announcements (polite live region).
  const [announcement, setAnnouncement] = useState('')
  // After a decision the action buttons disappear; move focus to the next check's heading.
  const focusDetailRef = useRef(false)

  useEffect(() => localStorage.setItem('mcfb-show-names-v2', showNames ? '1' : '0'), [showNames])

  const inBatch = useMemo(() => data.checks.filter((c) => batch === 'all' || c.batch === batch), [data, batch])
  const lanes = useMemo(() => {
    const out: Record<Tab, Check[]> = { ready: [], check: [], person: [], done: [] }
    // Skipped checks stay in their tab (at the end) until someone decides.
    for (const c of inBatch) out[isFinal(decisions[c.scan_id]) ? 'done' : c.lane].push(c)
    for (const t of ['ready', 'check', 'person'] as const) {
      out[t].sort((a, b) => Number(!!decisions[a.scan_id]) - Number(!!decisions[b.scan_id]))
    }
    return out
  }, [inBatch, decisions])

  const list = lanes[tab]
  const selected = list.find((c) => c.scan_id === selectedId) ?? list[0] ?? null

  const select = useCallback((id: string) => {
    setSelectedId(id)
    setMobileDetail(true)
    document.getElementById(`row-${id}`)?.scrollIntoView({ block: 'nearest' })
  }, [])

  const readAloud = useCallback(() => {
    if (selected) speech.speak(checkSummary(selected, showNames))
  }, [selected, showNames, speech])

  // Read each check as it's selected, if the user turned that on.
  const selectedScan = selected?.scan_id
  const { speak } = speech
  useEffect(() => {
    if (settings.readAloudAuto && selected) speak(checkSummary(selected, showNames))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedScan, settings.readAloudAuto])

  // Single-key shortcuts (can be turned off in Settings): J / K move, R reads aloud.
  useEffect(() => {
    if (!settings.shortcuts) return
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e) || !selected) return
      if (e.key === 'r') return readAloud()
      if (e.key !== 'j' && e.key !== 'k') return
      const i = list.indexOf(selected)
      const next = list[e.key === 'j' ? i + 1 : i - 1]
      if (next) select(next.scan_id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [list, selected, select, settings.shortcuts, readAloud])

  const onDecide = useCallback(
    (kind: DecisionKind, constituentId: string | null, note: string) => {
      if (!selected) return
      const i = list.indexOf(selected)
      const next = tab === 'done' ? selected : (list[i + 1] ?? list[i - 1])
      decide([selected.scan_id], { kind, constituent_id: constituentId, note })
      const id = selected.scan_id
      const what = `${id}: ${kind === 'approved' ? `approved as ${constituentId}` : kind === 'new_donor' ? 'marked new donor' : 'skipped for now, still in this tab'}`
      toast.success(what, { action: { label: 'Undo', onClick: () => undo(id) } })
      setAnnouncement(`${what}.` + (next && next !== selected ? ` Now showing ${next.scan_id}.` : ' No more checks in this tab.'))
      focusDetailRef.current = true
      setSelectedId(next?.scan_id ?? null)
    },
    [selected, list, tab, decide, undo],
  )

  const onUndo = useCallback(() => {
    if (selected) undo(selected.scan_id)
  }, [selected, undo])

  // Batch totals so Accounting can reconcile: approved + new donors + left = the deposit.
  const sum = (cs: Check[]) => cs.reduce((s, c) => s + (c.amount_to_record ?? 0), 0)
  const batchTotal = sum(inBatch)
  const approved = inBatch.filter((c) => decisions[c.scan_id]?.kind === 'approved')
  const approvedTotal = sum(approved)
  const newDonors = inBatch.filter((c) => decisions[c.scan_id]?.kind === 'new_donor')
  const left = inBatch.filter((c) => !isFinal(decisions[c.scan_id]))
  const decidedCount = Object.keys(decisions).length
  const bulk = lanes.ready.filter((c) => c.match && !decisions[c.scan_id])
  const bulkTotal = bulk.reduce((s, c) => s + (c.amount_to_record ?? 0), 0)
  const batchInfo = data.batches.find((b) => b.id === batch)
  const scope = batch === 'all' ? 'all-batches' : `batch-${batch}`

  const exportApproved = () => {
    const { csv, count } = approvedCsv(inBatch, decisions)
    if (!count) return toast.info('Nothing approved yet in this batch.')
    download(`checks-approved-${scope}.csv`, csv)
    toast.success(`Downloaded ${plural(count, 'approved check')}. Donor IDs only, no names.`)
  }
  const exportNew = () => {
    const { csv, count } = newDonorCsv(inBatch, decisions)
    if (!count) return toast.info('No checks marked as new donors in this batch.')
    download(`checks-new-donors-${scope}.csv`, csv)
    toast.success(`Downloaded ${plural(count, 'check')} that ${count === 1 ? 'needs' : 'need'} a new donor record.`)
  }
  const exportExcel = () => {
    const { blob, count } = decisionsWorkbook(inBatch, decisions)
    if (!blob) return toast.info('Nothing approved or marked as a new donor yet in this batch.')
    download(`checks-${scope}.xlsx`, blob)
    toast.success(`Downloaded ${plural(count, 'check')} in Excel. Donor IDs only, no names.`)
  }

  return (
    <div className="flex h-svh flex-col">
      <a href="#check-detail" className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:absolute focus:top-2 focus:left-2">
        Skip to check details
      </a>
      <div aria-live="polite" role="status" className="sr-only">{announcement}</div>
      <header>
      {data.is_mock && (
        <div className="flex items-center gap-2 bg-amber-100 px-3 py-0.5 text-[11px] sm:px-4 sm:py-1 sm:text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
          <FlaskConicalIcon className="size-3.5 shrink-0" />
          <span className="sm:hidden">Sample data: invented donors and checks.</span>
          <span className="hidden sm:inline">Sample data. Every donor and check here is invented. Nothing is written to Raiser's Edge.</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 border-b px-3 py-2 sm:gap-3 sm:px-4 sm:py-3">
        <div className="mr-auto min-w-0 flex-1">
          <h1 className="truncate text-base font-semibold sm:text-lg">Mailed checks review</h1>
          <p className="hidden truncate text-xs text-muted-foreground sm:block" title="Montgomery County Food Bank · Development · match each check to a donor ID, then approve">Montgomery County Food Bank · Development · match each check to a donor ID, then approve</p>
        </div>
        <div className={cn('order-last w-full sm:order-none sm:w-auto', mobileDetail && 'hidden lg:block')}>
          <Select value={batch} onValueChange={(v) => { setBatch(v); setSelectedId(null); setConfirmBulk(false); setMobileDetail(false) }}>
            <SelectTrigger className="w-full sm:w-72" aria-label="Deposit batch"><SelectValue /></SelectTrigger>
            <SelectContent>
              {data.batches.map((b) => (
                <SelectItem key={b.id} value={b.id}>Batch {b.id} · {b.deposit_date} · {b.count} {b.count === 1 ? 'check' : 'checks'}</SelectItem>
              ))}
              <SelectItem value="all">All batches</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button asChild variant="outline" className="size-9 sm:h-8 sm:w-auto" aria-label="Scan checks">
          <a href="#scan"><CameraIcon /> <span className="hidden sm:inline">Scan checks</span></a>
        </Button>
        <Button variant="outline" className="size-9 sm:h-8 sm:w-auto" onClick={() => setShowNames((v) => !v)} title="Names never leave this computer"
          aria-pressed={showNames} aria-label={showNames ? 'Hide names' : 'Show names'}>
          {showNames ? <EyeOffIcon /> : <EyeIcon />} <span className="hidden sm:inline">{showNames ? 'Hide names' : 'Show names'}</span>
        </Button>
        <Button variant="outline" className="size-9 sm:h-8 sm:w-auto" onClick={exportNew} aria-label="Download new donors CSV">
          <DownloadIcon /> <span className="hidden sm:inline">New donors CSV</span>
        </Button>
        <Button className="size-9 sm:h-8 sm:w-auto" onClick={exportApproved} aria-label="Download approved CSV">
          <DownloadIcon /> <span className="hidden sm:inline">Approved CSV</span>
        </Button>
        <Button variant="outline" className="size-9 sm:h-8 sm:w-auto" onClick={exportExcel} aria-label="Download Excel workbook">
          <DownloadIcon /> <span className="hidden sm:inline">Excel</span>
        </Button>
        <SettingsSheet speech={speech} />
      </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col">
      {showIntro && (
        <section aria-label="How it works" className={cn('relative border-b bg-violet-50/70 px-3 py-2 pr-11 text-xs sm:px-4 sm:py-3 sm:text-sm dark:bg-violet-950/30', mobileDetail && 'hidden lg:block')}>
          <ol className="grid gap-0.5 sm:grid-cols-3 sm:gap-4">
            <li><span className="font-semibold">1. Matched on this computer.</span> <span className="hidden text-muted-foreground sm:inline">Reply-slip barcode, printed donor ID, or name and ZIP against the donor file.</span></li>
            <li><span className="font-semibold">2. Claude double-checks, with no names.</span> <span className="hidden text-muted-foreground sm:inline">It sees donor IDs and yes/no facts only, and can only make a check more cautious.</span></li>
            <li><span className="font-semibold">3. You decide.</span> <span className="hidden text-muted-foreground sm:inline">Approve, pick another donor or mark a new donor. Exports carry donor IDs, never names.</span></li>
          </ol>
          <Button variant="ghost" size="icon" className="absolute top-1 right-1 size-9 sm:top-2 sm:right-2" aria-label="Close how it works" onClick={closeIntro}><XIcon /></Button>
        </section>
      )}

      <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 border-b bg-muted/40 px-3 py-1.5 text-xs sm:gap-x-6 sm:px-4 sm:py-2 sm:text-sm', mobileDetail && 'hidden lg:flex')}>
        <span className="hidden sm:inline">
          <span className="font-medium">{batch === 'all' ? 'All batches' : `Batch ${batch}`}</span>
          {batchInfo && <span className="text-muted-foreground"> · deposited {batchInfo.deposit_date}</span>}
        </span>
        <span>{plural(inBatch.length, 'check')} · <span className="tabular-nums">{money(batchTotal)}</span></span>
        <span className="text-emerald-700 dark:text-emerald-400">Approved {approved.length} · <span className="tabular-nums">{money(approvedTotal)}</span></span>
        {newDonors.length > 0 && (
          <span className="text-sky-700 dark:text-sky-400">New donors {newDonors.length} · <span className="tabular-nums">{money(sum(newDonors))}</span></span>
        )}
        <span className="text-muted-foreground" title="Approved + new donors + left adds up to the batch total">
          Left {left.length} · <span className="tabular-nums">{money(sum(left))}</span>
        </span>
        <span className="ml-auto flex items-center gap-3">
          {settings.shortcuts && (
            <span className="hide-on-touch hidden text-xs text-muted-foreground 2xl:inline">Keys: J/K move · A approve · N new donor · S skip · R read aloud · U undo</span>
          )}
          {!showIntro && (
            <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setShowIntro(true)}>
              <InfoIcon className="size-3.5" /> How it works
            </button>
          )}
          {decidedCount > 0 && (confirmReset ? (
            <span className="flex items-center gap-1.5 text-xs">
              Clear all {plural(decidedCount, 'decision')}?
              <Button size="sm" variant="destructive" className="h-7" onClick={() => {
                clearAll(); setConfirmReset(false); setSelectedId(null)
                toast.success('Started over. Every check is back in its tab.')
              }}>Clear</Button>
              <Button size="sm" variant="ghost" className="h-7" onClick={() => setConfirmReset(false)}>Cancel</Button>
            </span>
          ) : (
            <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setConfirmReset(true)}>
              <RotateCcwIcon className="size-3.5" /> Start over
            </button>
          ))}
        </span>
      </div>

      <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 sm:px-4 sm:py-2', mobileDetail && 'hidden lg:flex')}>
        <div className="w-full sm:w-auto">
          <Tabs value={tab} onValueChange={(v) => { setTab(v as Tab); setSelectedId(null); setConfirmBulk(false); setMobileDetail(false) }}>
            <TabsList className="w-full sm:w-max">
              {TABS.map((t) => (
                <TabsTrigger key={t.id} value={t.id} title={t.hint} aria-controls="lane-panel" className="px-1 text-[13px] sm:px-1.5 sm:text-sm">
                  <span className="sm:hidden">{t.short}</span><span className="hidden sm:inline">{t.label}</span>
                  <span className="rounded bg-background/60 px-1 text-xs tabular-nums">{lanes[t.id].length}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
        <span className="hidden text-xs text-muted-foreground sm:inline">{TABS.find((t) => t.id === tab)?.hint}</span>
        {tab === 'ready' && bulk.length > 0 && (
          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:ml-auto sm:w-auto">
            {confirmBulk ? (
              <>
                <span className="text-sm">Approve {plural(bulk.length, 'check')} totalling {money(bulkTotal)}?</span>
                <Button size="sm" className="h-9 sm:h-7" onClick={() => {
                  // A person confirmed this; each check keeps its own proposed donor ID.
                  for (const c of bulk) decide([c.scan_id], { kind: 'approved', constituent_id: c.match!.constituent_id, note: 'Bulk approval' })
                  toast.success(`Approved ${plural(bulk.length, 'check')}, ${money(bulkTotal)}.`)
                  setConfirmBulk(false)
                }}>Yes, approve</Button>
                <Button size="sm" variant="ghost" className="h-9 sm:h-7" onClick={() => setConfirmBulk(false)}>Cancel</Button>
              </>
            ) : (
              <Button size="sm" variant="outline" className="h-8 sm:h-7" onClick={() => setConfirmBulk(true)}>
                <ListChecksIcon /> Approve all {bulk.length} ready
              </Button>
            )}
          </div>
        )}
      </div>

      <div id="lane-panel" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label} className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] border-t lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <ScrollArea className={cn('min-h-0 lg:border-r', mobileDetail && 'hidden lg:block')} aria-label="Checks in this tab">
          <CheckList checks={list} decisions={decisions} selectedId={selected?.scan_id ?? null} onSelect={select} />
        </ScrollArea>
        <div className={cn('flex min-h-0 flex-col', !mobileDetail && 'hidden lg:flex')}>
          {/* Phone-only bar: back to the list, and previous / next without a keyboard. */}
          <div className="flex items-center gap-1 border-b px-2 py-1.5 lg:hidden">
            <Button variant="ghost" className="h-10" onClick={() => setMobileDetail(false)}>
              <ChevronLeftIcon /> {TABS.find((t) => t.id === tab)?.short}
            </Button>
            {selected && (
              <>
                <span className="ml-auto px-2 text-sm text-muted-foreground tabular-nums">{list.indexOf(selected) + 1} of {list.length}</span>
                <Button variant="outline" size="icon" className="size-10" aria-label="Previous check" disabled={list.indexOf(selected) <= 0}
                  onClick={() => select(list[list.indexOf(selected) - 1].scan_id)}><ChevronUpIcon /></Button>
                <Button variant="outline" size="icon" className="size-10" aria-label="Next check" disabled={list.indexOf(selected) >= list.length - 1}
                  onClick={() => select(list[list.indexOf(selected) + 1].scan_id)}><ChevronDownIcon /></Button>
              </>
            )}
          </div>
          {/* A plain scroller, not ScrollArea: its table wrapper breaks the pinned action bar. */}
          <section className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-label="Check details">
            <div id="check-detail" tabIndex={-1} className="outline-none">
            {selected ? (
              <CheckDetail
                key={selected.scan_id}
                check={selected}
                decision={decisions[selected.scan_id]}
                showNames={showNames}
                onDecide={onDecide}
                onUndo={onUndo}
                shortcuts={settings.shortcuts}
                canRead={speech.supported}
                speaking={speech.speaking}
                onRead={readAloud}
                onStopReading={speech.stop}
                takeFocusRef={focusDetailRef}
              />
            ) : (
              <p className="p-8 text-center text-muted-foreground">
                {tab === 'done' ? 'No decisions yet.' : 'All clear in this tab.'}
              </p>
            )}
            </div>
          </section>
        </div>
      </div>
      </main>
    </div>
  )
}
