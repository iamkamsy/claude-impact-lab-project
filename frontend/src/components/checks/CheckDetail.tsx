import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { AlertTriangleIcon, CheckIcon, CircleCheckIcon, CircleXIcon, ListTodoIcon, SkipForwardIcon, SquareIcon, Undo2Icon, UserPlusIcon, Volume2Icon } from 'lucide-react'
import { ClaudePacket } from './ClaudePacket'
import { ConfidenceBadge } from './ConfidenceBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { isFinal, matchConfidence, money } from '@/lib/data'
import { isTypingTarget } from '@/lib/settings'
import type { Check, Decision, DecisionKind, MatchMethod } from '@/lib/types'
import { cn } from '@/lib/utils'

const METHOD_LABEL: Record<MatchMethod, string> = {
  barcode: 'Barcode on the reply slip',
  printed_id: 'Donor ID printed on the reply slip',
  name: 'Payer name and ZIP code',
  none: 'No match found',
}

const DECISION_LABEL: Record<DecisionKind, string> = {
  approved: 'Approved',
  new_donor: 'Marked as a new donor',
  skipped: 'Skipped for now',
}

function Hidden() {
  return <span className="text-muted-foreground italic">hidden</span>
}

function Field({ label, children, warn }: { label: string; children: ReactNode; warn?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn('text-sm', warn && 'font-semibold text-rose-700 dark:text-rose-400')}>{children}</dd>
    </div>
  )
}

/** The scanned check (front and back) and reply slip, from /api/check-image. A photo that isn't there is left out. */
function CheckPhotos({ id, slip }: { id: string; slip: boolean }) {
  const [missing, setMissing] = useState<string[]>([])
  const shots = [{ kind: 'check', label: 'Check' }, { kind: 'back', label: 'Back of check' }, ...(slip ? [{ kind: 'slip', label: 'Reply slip' }] : [])].filter((s) => !missing.includes(s.kind))
  if (!shots.length) return null
  return (
    <div className={cn('grid gap-2', shots.length > 1 && 'sm:grid-cols-2')}>
      {shots.map((s) => {
        const src = `/api/check-image?name=${id}-${s.kind}.jpg`
        return (
          <a key={s.kind} href={src} target="_blank" rel="noreferrer" className="block rounded-lg border bg-muted p-1 hover:border-ring" title="Open full size">
            <img src={src} alt={`${s.label} for ${id}`} className="max-h-64 w-full object-contain" loading="lazy"
              onError={() => setMissing((m) => [...m, s.kind])} />
          </a>
        )
      })}
    </div>
  )
}

export function CheckDetail({
  check: c,
  decision,
  showNames,
  onDecide,
  onUndo,
  shortcuts,
  canRead,
  speaking,
  onRead,
  onStopReading,
  takeFocusRef,
}: {
  check: Check
  decision?: Decision
  showNames: boolean
  onDecide: (kind: DecisionKind, constituentId: string | null, note: string) => void
  onUndo: () => void
  shortcuts: boolean
  canRead: boolean
  speaking: boolean
  onRead: () => void
  onStopReading: () => void
  takeFocusRef: RefObject<boolean>
}) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  // After a decision, focus lands on this check's heading instead of being lost.
  useEffect(() => {
    // A new check starts at the top, not wherever the last one was scrolled to.
    headingRef.current?.scrollIntoView({ block: 'nearest' })
    if (takeFocusRef.current) {
      takeFocusRef.current = false
      headingRef.current?.focus()
    }
  }, [takeFocusRef])

  const [note, setNote] = useState(decision?.note ?? '')
  // Keyboard: A approve, N new donor, S skip, U undo. Ignored while typing.
  useEffect(() => {
    if (!shortcuts) return
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e)) return
      const k = e.key.toLowerCase()
      if (k === 'u' && decision) return onUndo()
      if (isFinal(decision)) return
      if (k === 'a' && c.match) onDecide('approved', c.match.constituent_id, note)
      else if (k === 'n') onDecide('new_donor', null, note)
      else if (k === 's') onDecide('skipped', null, note)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [c, decision, note, onDecide, onUndo, shortcuts])

  const amountsDisagree = c.amount_numeric != null && c.amount_written != null && c.amount_numeric !== c.amount_written

  return (
    <div className="space-y-4 p-3 sm:p-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 ref={headingRef} tabIndex={-1} className="font-mono text-lg font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">{c.scan_id}</h2>
        <span className="text-2xl font-semibold tabular-nums">{money(c.amount_to_record)}</span>
        <ConfidenceBadge value={matchConfidence(c)} />
        <span className="text-sm text-muted-foreground">
          Batch {c.batch} · check #{c.check_number} dated {c.check_date}
        </span>
        {canRead && (
          <Button size="sm" variant="outline" className="ml-auto h-9 sm:h-7" onClick={speaking ? onStopReading : onRead}>
            {speaking ? <SquareIcon /> : <Volume2Icon />} {speaking ? 'Stop' : 'Read aloud'}
            {shortcuts && !speaking && <kbd className="text-xs text-muted-foreground">R</kbd>}
          </Button>
        )}
      </div>

      <CheckPhotos key={c.scan_id} id={c.scan_id} slip={c.reply_slip_present} />

      <dl className="grid grid-cols-2 gap-3 rounded-lg border p-3 sm:grid-cols-3">
        <Field label="Amount in numbers" warn={amountsDisagree}>{money(c.amount_numeric)}{amountsDisagree && ' (doesn’t match)'}</Field>
        <Field label="Amount in words" warn={amountsDisagree}>{money(c.amount_written)}{amountsDisagree && ' (record this one)'}</Field>
        <Field label="Appeal">{c.appeal_code ? `${c.appeal_code} · ${c.appeal_name ?? ''}` : 'No reply slip code'}</Field>
        <Field label="Name printed on check">{showNames ? c.payer_name_printed : <Hidden />}</Field>
        <Field label="Payer ZIP">{c.payer_zip}</Field>
        <Field label="Reply slip">{c.reply_slip_present ? 'Came back' : 'Missing'}</Field>
        {c.memo_line && <Field label="Memo line">“{c.memo_line}”</Field>}
        {c.slip_note && <Field label="Note on slip">“{c.slip_note}”</Field>}
      </dl>

      {c.match ? (
        <section className="space-y-2">
          <h3 className="text-sm font-medium">
            Proposed donor <span className="font-normal text-muted-foreground">· matched by {METHOD_LABEL[c.method].toLowerCase()}</span>
          </h3>
          <div className="rounded-lg border p-3">
            <div className="flex flex-wrap items-baseline gap-x-3">
              <span className="font-mono font-semibold">{c.match.constituent_id}</span>
              <span>{showNames ? c.match.display_name : <Hidden />}</span>
              <span className="text-sm text-muted-foreground">{c.match.constituent_type} · ZIP {c.match.zip}</span>
            </div>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {c.match.evidence.map((e) => (
                <li key={e.label}>
                  <Badge
                    variant="outline"
                    className={cn('h-auto py-1', e.ok ? 'border-emerald-300 text-emerald-900 dark:text-emerald-200' : 'border-rose-300 text-rose-900 dark:text-rose-200')}
                  >
                    {e.ok ? <CircleCheckIcon /> : <CircleXIcon />}
                    <span className="font-semibold">{e.label}:</span> <span className="font-normal whitespace-normal">{e.detail}</span>
                  </Badge>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : (
        <p className="rounded-lg border border-dashed p-3 text-sm">No close match in the donor file. This may be a first-time donor: use <span className="font-medium">New donor</span>, or pick one of the closest names below if it's the same person.</p>
      )}

      {c.reasons.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/40">
          <h3 className="mb-1 flex items-center gap-1.5 text-sm font-medium"><AlertTriangleIcon className="size-4 text-amber-600" /> Why a person should look</h3>
          <ul className="list-disc space-y-0.5 pl-5 text-sm">
            {c.reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </section>
      )}

      {c.alternatives.length > 0 && (
        <section className="space-y-1.5">
          <h3 className="text-sm font-medium">{c.match ? 'Other donors who look similar' : 'Closest names in the donor file'}</h3>
          {c.alternatives.map((a) => (
            <div key={a.constituent_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-1.5 text-sm">
              <span className="font-mono">{a.constituent_id}</span>
              <span>{showNames ? a.display_name : <Hidden />}</span>
              <span className="text-muted-foreground">ZIP {a.zip}</span>
              <Button size="xs" variant="outline" className="ml-auto h-9 px-3 sm:h-6 sm:px-2" disabled={isFinal(decision)} onClick={() => onDecide('approved', a.constituent_id, note)}>
                Use this donor
              </Button>
            </div>
          ))}
        </section>
      )}

      {c.notes.length > 0 && (
        <section className="rounded-lg border p-3">
          <h3 className="mb-1 flex items-center gap-1.5 text-sm font-medium"><ListTodoIcon className="size-4" /> Follow-ups for the team</h3>
          <ul className="space-y-0.5 text-sm">
            {c.notes.map((n) => (
              <li key={n.kind}>
                <span className="font-medium">{n.label}</span> <span className="text-muted-foreground">({n.where}: “{n.text}”)</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ClaudePacket check={c} />

      <Separator />

      {decision && isFinal(decision) ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted p-3 text-sm">
          <CheckIcon className="size-4" />
          <span>
            <span className="font-medium">{DECISION_LABEL[decision.kind]}</span>
            {decision.constituent_id && <> as <span className="font-mono">{decision.constituent_id}</span></>}
            {decision.note && <> · “{decision.note}”</>}
          </span>
          <Button size="sm" variant="ghost" className="ml-auto h-10 sm:h-7" onClick={onUndo}>
            <Undo2Icon /> Undo {shortcuts && <kbd className="text-xs text-muted-foreground">U</kbd>}
          </Button>
        </div>
      ) : (
        // A fragment, not a wrapper: a sticky bar only pins within its parent, so its parent must be the whole panel.
        <>
          {decision?.kind === 'skipped' && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted p-3 text-sm">
              <SkipForwardIcon className="size-4" />
              <span><span className="font-medium">Skipped earlier.</span> It stays on the to-do list until someone decides.</span>
              <Button size="sm" variant="ghost" className="ml-auto h-10 sm:h-7" onClick={onUndo}>
                <Undo2Icon /> Undo skip {shortcuts && <kbd className="text-xs text-muted-foreground">U</kbd>}
              </Button>
            </div>
          )}
          <Textarea placeholder="Note for the record (optional). Please no names: notes go into the CSV." aria-label="Note for the record" value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          {/* Pinned to the bottom of the panel so the actions are always in reach, on a phone or a short laptop screen. */}
          <div className="sticky bottom-0 -mx-3 -mb-3 flex gap-2 border-t bg-background/95 px-3 py-2 backdrop-blur sm:-mx-4 sm:-mb-4 sm:px-4 sm:py-3">
            <Button className="h-11 flex-1 lg:h-8 lg:flex-none" disabled={!c.match} onClick={() => onDecide('approved', c.match?.constituent_id ?? null, note)}>
              <CheckIcon /> Approve {c.match?.constituent_id} {shortcuts && <kbd className="text-xs opacity-60">A</kbd>}
            </Button>
            <Button variant="outline" className="h-11 lg:h-8" onClick={() => onDecide('new_donor', null, note)}>
              <UserPlusIcon /> New donor {shortcuts && <kbd className="text-xs text-muted-foreground">N</kbd>}
            </Button>
            <Button variant="ghost" className="h-11 lg:h-8" onClick={() => onDecide('skipped', null, note)}>
              <SkipForwardIcon /> Skip {shortcuts && <kbd className="text-xs text-muted-foreground">S</kbd>}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
