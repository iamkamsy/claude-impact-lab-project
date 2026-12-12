import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DownloadIcon, EyeIcon, EyeOffIcon, FlaskConicalIcon, ListChecksIcon } from 'lucide-react'
import { toast } from 'sonner'
import { CheckDetail } from '@/components/checks/CheckDetail'
import { CheckList } from '@/components/checks/CheckList'
import { SettingsSheet } from '@/components/SettingsSheet'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Toaster } from '@/components/ui/sonner'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { approvedCsv, download, money, newDonorCsv, useChecks, useDecisions } from '@/lib/data'
import { isTypingTarget, useSettings } from '@/lib/settings'
import { checkSummary, useSpeech } from '@/lib/speech'
import type { Check, ChecksReview, DecisionKind } from '@/lib/types'

type Tab = 'ready' | 'check' | 'person' | 'done'

const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'ready', label: 'Ready to enter', hint: 'Barcode or printed donor ID, and everything agrees' },
  { id: 'check', label: 'Check quickly', hint: 'Likely the right donor, one thing to confirm' },
  { id: 'person', label: 'Needs a person', hint: 'No match, or the amounts disagree' },
  { id: 'done', label: 'Done', hint: 'Decided by staff' },
]

export default function App() {
  const loaded = useChecks()
  const { isDark } = useSettings()
  return (
    <>
      {loaded.status === 'loading' && <p className="p-8 text-muted-foreground">Loading checks…</p>}
      {loaded.status === 'error' && <p className="p-8 text-destructive">{loaded.message}</p>}
      {loaded.status === 'ready' && <Review data={loaded.data} />}
      <Toaster position="bottom-right" theme={isDark ? 'dark' : 'light'} />
    </>
  )
}

function Review({ data }: { data: ChecksReview }) {
  const { decisions, decide, undo } = useDecisions()
  const [batch, setBatch] = useState<string>(data.batches[0]?.id ?? 'all')
  const [tab, setTab] = useState<Tab>('ready')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showNames, setShowNames] = useState(() => localStorage.getItem('mcfb-show-names') === '1')
  const [confirmBulk, setConfirmBulk] = useState(false)
  const { settings } = useSettings()
  const speech = useSpeech(settings.speechRate, settings.voice)
  // Screen-reader announcements (polite live region).
  const [announcement, setAnnouncement] = useState('')
  // After a decision the action buttons disappear; move focus to the next check's heading.
  const focusDetailRef = useRef(false)

  useEffect(() => localStorage.setItem('mcfb-show-names', showNames ? '1' : '0'), [showNames])

  const inBatch = useMemo(() => data.checks.filter((c) => batch === 'all' || c.batch === batch), [data, batch])
  const lanes = useMemo(() => {
    const out: Record<Tab, Check[]> = { ready: [], check: [], person: [], done: [] }
    for (const c of inBatch) out[decisions[c.scan_id] ? 'done' : c.lane].push(c)
    return out
  }, [inBatch, decisions])

  const list = lanes[tab]
  const selected = list.find((c) => c.scan_id === selectedId) ?? list[0] ?? null

  const select = useCallback((id: string) => {
    setSelectedId(id)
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
      const what = `${id}: ${kind === 'approved' ? `approved as ${constituentId}` : kind === 'new_donor' ? 'marked new donor' : 'skipped'}`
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

  // Batch totals so Accounting can reconcile against the deposit.
  const batchTotal = inBatch.reduce((s, c) => s + (c.amount_to_record ?? 0), 0)
  const approved = inBatch.filter((c) => decisions[c.scan_id]?.kind === 'approved')
  const approvedTotal = approved.reduce((s, c) => s + (c.amount_to_record ?? 0), 0)
  const bulk = lanes.ready.filter((c) => c.match)
  const bulkTotal = bulk.reduce((s, c) => s + (c.amount_to_record ?? 0), 0)
  const batchInfo = data.batches.find((b) => b.id === batch)
  const scope = batch === 'all' ? 'all-batches' : `batch-${batch}`

  const exportApproved = () => {
    const { csv, count } = approvedCsv(inBatch, decisions)
    if (!count) return toast.info('Nothing approved yet in this batch.')
    download(`checks-approved-${scope}.csv`, csv)
    toast.success(`Downloaded ${count} approved checks. Donor IDs only, no names.`)
  }
  const exportNew = () => {
    const { csv, count } = newDonorCsv(inBatch, decisions)
    if (!count) return toast.info('No checks marked as new donors in this batch.')
    download(`checks-new-donors-${scope}.csv`, csv)
    toast.success(`Downloaded ${count} checks that need a new donor record.`)
  }

  return (
    <div className="flex h-svh flex-col">
      <a href="#check-detail" className="sr-only z-50 rounded bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:absolute focus:top-2 focus:left-2">
        Skip to check details
      </a>
      <div aria-live="polite" role="status" className="sr-only">{announcement}</div>
      <header>
      {data.is_mock && (
        <div className="flex items-center gap-2 bg-amber-100 px-4 py-1 text-xs text-amber-950 dark:bg-amber-950 dark:text-amber-100">
          <FlaskConicalIcon className="size-3.5" /> Sample data. Every donor and check here is invented. Nothing is written to Raiser's Edge.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
        <div className="mr-auto">
          <h1 className="text-lg font-semibold">Mailed checks review</h1>
          <p className="text-xs text-muted-foreground">Montgomery County Food Bank · Development · match each check to a donor ID, then approve</p>
        </div>
        <Select value={batch} onValueChange={(v) => { setBatch(v); setSelectedId(null); setConfirmBulk(false) }}>
          <SelectTrigger className="w-72" aria-label="Deposit batch"><SelectValue /></SelectTrigger>
          <SelectContent>
            {data.batches.map((b) => (
              <SelectItem key={b.id} value={b.id}>Batch {b.id} · {b.deposit_date} · {b.count} checks</SelectItem>
            ))}
            <SelectItem value="all">All batches</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={() => setShowNames((v) => !v)} title="Names never leave this computer" aria-pressed={showNames}>
          {showNames ? <EyeOffIcon /> : <EyeIcon />} {showNames ? 'Hide names' : 'Show names'}
        </Button>
        <Button variant="outline" onClick={exportNew}><DownloadIcon /> New donors CSV</Button>
        <Button onClick={exportApproved}><DownloadIcon /> Approved CSV</Button>
        <SettingsSheet speech={speech} />
      </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col">

      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b bg-muted/40 px-4 py-2 text-sm">
        <span>
          <span className="font-medium">{batch === 'all' ? 'All batches' : `Batch ${batch}`}</span>
          {batchInfo && <span className="text-muted-foreground"> · deposited {batchInfo.deposit_date}</span>}
        </span>
        <span>{inBatch.length} checks · <span className="tabular-nums">{money(batchTotal)}</span></span>
        <span className="text-emerald-700 dark:text-emerald-400">Approved {approved.length} · <span className="tabular-nums">{money(approvedTotal)}</span></span>
        <span className="text-muted-foreground">Left to review {inBatch.length - lanes.done.length}</span>
        {settings.shortcuts && (
          <span className="ml-auto text-xs text-muted-foreground">Keys: J/K move · A approve · N new donor · S skip · R read aloud · U undo</span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 px-4 py-2">
        <Tabs value={tab} onValueChange={(v) => { setTab(v as Tab); setSelectedId(null); setConfirmBulk(false) }}>
          <TabsList>
            {TABS.map((t) => (
              <TabsTrigger key={t.id} value={t.id} title={t.hint} aria-controls="lane-panel">
                {t.label} <span className="rounded bg-background/60 px-1 text-xs tabular-nums">{lanes[t.id].length}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <span className="text-xs text-muted-foreground">{TABS.find((t) => t.id === tab)?.hint}</span>
        {tab === 'ready' && bulk.length > 0 && (
          <div className="ml-auto flex items-center gap-2">
            {confirmBulk ? (
              <>
                <span className="text-sm">Approve {bulk.length} checks totalling {money(bulkTotal)}?</span>
                <Button size="sm" onClick={() => {
                  // A person confirmed this; each check keeps its own proposed donor ID.
                  for (const c of bulk) decide([c.scan_id], { kind: 'approved', constituent_id: c.match!.constituent_id, note: 'Approved in bulk (ready lane)' })
                  toast.success(`Approved ${bulk.length} checks, ${money(bulkTotal)}.`)
                  setConfirmBulk(false)
                }}>Yes, approve</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmBulk(false)}>Cancel</Button>
              </>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setConfirmBulk(true)}>
                <ListChecksIcon /> Approve all {bulk.length} ready
              </Button>
            )}
          </div>
        )}
      </div>

      <div id="lane-panel" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label} className="grid min-h-0 flex-1 grid-cols-1 border-t lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <ScrollArea className="min-h-0 border-r" aria-label="Checks in this tab">
          <CheckList checks={list} decisions={decisions} selectedId={selected?.scan_id ?? null} onSelect={select} />
        </ScrollArea>
        <ScrollArea className="min-h-0" aria-label="Check details">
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
        </ScrollArea>
      </div>
      </main>
    </div>
  )
}
