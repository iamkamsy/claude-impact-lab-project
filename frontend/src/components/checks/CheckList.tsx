import { CheckIcon, SkipForwardIcon, UserPlusIcon } from 'lucide-react'
import { ConfidenceBadge } from './ConfidenceBadge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { money } from '@/lib/data'
import type { Check, Decision } from '@/lib/types'
import { cn } from '@/lib/utils'

const DECISION_ICON = {
  approved: <CheckIcon className="size-4 text-emerald-600" aria-label="Approved" />,
  new_donor: <UserPlusIcon className="size-4 text-sky-600" aria-label="New donor" />,
  skipped: <SkipForwardIcon className="size-4 text-muted-foreground" aria-label="Skipped" />,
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
  if (checks.length === 0) {
    return <p className="p-6 text-center text-sm text-muted-foreground">Nothing here. Pick another tab.</p>
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Scan</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead>Appeal</TableHead>
          <TableHead>Donor ID</TableHead>
          <TableHead>Confidence</TableHead>
          <TableHead className="w-6" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {checks.map((c) => {
          const d = decisions[c.scan_id]
          return (
            <TableRow
              key={c.scan_id}
              id={`row-${c.scan_id}`}
              data-state={c.scan_id === selectedId ? 'selected' : undefined}
              onClick={() => onSelect(c.scan_id)}
              className={cn('cursor-pointer', c.scan_id === selectedId && 'bg-muted')}
            >
              <TableCell className="font-mono text-xs">{c.scan_id}</TableCell>
              <TableCell className="text-right tabular-nums">{money(c.amount_to_record)}</TableCell>
              <TableCell className="font-mono text-xs">{c.appeal_code ?? '—'}</TableCell>
              <TableCell className="font-mono text-xs">
                {d?.constituent_id ?? c.match?.constituent_id ?? <span className="text-muted-foreground">no match</span>}
              </TableCell>
              <TableCell>
                <ConfidenceBadge value={c.claude?.confidence ?? c.confidence} />
              </TableCell>
              <TableCell>{d ? DECISION_ICON[d.kind] : null}</TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
