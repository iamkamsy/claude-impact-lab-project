import { CheckIcon, SkipForwardIcon, UserPlusIcon } from 'lucide-react'
import { ConfidenceBadge } from './ConfidenceBadge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { matchConfidence, money } from '@/lib/data'
import type { Check, Decision } from '@/lib/types'
import { cn } from '@/lib/utils'

const DECISION_WORD = { approved: 'approved', new_donor: 'marked new donor', skipped: 'skipped' }

const DECISION_ICON = {
  approved: <CheckIcon className="size-4 text-emerald-600" role="img" aria-label="Approved" />,
  new_donor: <UserPlusIcon className="size-4 text-sky-600" role="img" aria-label="New donor" />,
  skipped: <SkipForwardIcon className="size-4 text-muted-foreground" role="img" aria-label="Skipped" />,
}

export function CheckList({
  checks,
  decisions,
  selectedId,
  onSelect,
}: {
  checks: Check[]
  decisions: Record<string, Decision>
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  // One tab stop for the whole list; arrow keys move between checks (roving tabindex).
  const move = (from: number, step: number) => {
    const next = checks[Math.min(checks.length - 1, Math.max(0, from + step))]
    if (!next) return
    onSelect(next.scan_id)
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`#row-${next.scan_id} button`)?.focus())
  }

  if (checks.length === 0) {
    return <p className="p-6 text-center text-sm text-muted-foreground">Nothing here. Pick another tab.</p>
  }
  return (
    <Table>
      <TableHeader>
        <TableRow className="[&>th]:h-8 sm:[&>th]:h-10">
          <TableHead>Scan</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead className="hidden sm:table-cell">Appeal</TableHead>
          <TableHead>Donor ID</TableHead>
          <TableHead title="How sure the match is. Same as the tab it's in.">Confidence</TableHead>
          <TableHead className="w-6"><span className="sr-only">Decision</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {checks.map((c, i) => {
          const d = decisions[c.scan_id]
          const isSelected = c.scan_id === selectedId
          const conf = matchConfidence(c)
          return (
            <TableRow
              key={c.scan_id}
              id={`row-${c.scan_id}`}
              data-state={isSelected ? 'selected' : undefined}
              onClick={() => onSelect(c.scan_id)}
              className={cn('cursor-pointer [&>td]:py-1 sm:[&>td]:py-2', isSelected && 'bg-muted shadow-[inset_3px_0_0_var(--foreground)]')}
            >
              <TableCell className="font-mono text-xs">
                <button
                  type="button"
                  tabIndex={isSelected ? 0 : -1}
                  aria-current={isSelected ? 'true' : undefined}
                  aria-label={`${c.scan_id}, ${money(c.amount_to_record)}, ${conf} match confidence${d ? `, ${DECISION_WORD[d.kind]}` : ''}`}
                  className="inline-flex min-h-8 items-center rounded px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={(e) => { e.stopPropagation(); onSelect(c.scan_id) }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') { e.preventDefault(); move(i, 1) }
                    else if (e.key === 'ArrowUp') { e.preventDefault(); move(i, -1) }
                    else if (e.key === 'Home') { e.preventDefault(); move(i, -checks.length) }
                    else if (e.key === 'End') { e.preventDefault(); move(i, checks.length) }
                  }}
                >
                  {c.scan_id}
                </button>
              </TableCell>
              <TableCell className="text-right tabular-nums">{money(c.amount_to_record)}</TableCell>
              <TableCell className="hidden font-mono text-xs sm:table-cell">{c.appeal_code ?? '—'}</TableCell>
              <TableCell className="font-mono text-xs">
                {d?.constituent_id ?? c.match?.constituent_id ?? <span className="text-muted-foreground">no match</span>}
              </TableCell>
              <TableCell>
                <ConfidenceBadge value={conf} />
              </TableCell>
              <TableCell>{d ? DECISION_ICON[d.kind] : null}</TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
