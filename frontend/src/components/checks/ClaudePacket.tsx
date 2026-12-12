import { useState } from 'react'
import { ShieldCheckIcon, SparklesIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { askClaude, claudeAnswer, saveAnswer } from '@/lib/askClaude'
import { matchConfidence } from '@/lib/data'
import type { Check, Confidence } from '@/lib/types'

const RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 }

/** Shows exactly what Claude is (or would be) given for this check: IDs and scores, no names. */
export function ClaudePacket({ check }: { check: Check }) {
  const packet = check.claude_packet
  const [, bump] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!packet) return null
  const claude = claudeAnswer(check)
  // Claude's answer is advice: it doesn't move the check, so say so when Claude is less sure than the tab.
  const lessSure = claude && RANK[claude.confidence] < RANK[matchConfidence(check)]

  async function ask() {
    setBusy(true)
    setError(null)
    try {
      saveAnswer(check.scan_id, await askClaude(check))
      bump((n) => n + 1)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Claude is not available right now.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      {!claude && (
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={ask} disabled={busy}>
            <SparklesIcon className="size-4" /> {busy ? 'Asking Claude…' : 'Ask Claude'}
          </Button>
          {error && <span role="alert" className="text-xs text-amber-800 dark:text-amber-300">{error}</span>}
        </div>
      )}
      {claude && (
        <div className="rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm dark:border-violet-900 dark:bg-violet-950/40">
          <div className="mb-1 flex items-center gap-1.5 font-medium text-violet-900 dark:text-violet-200">
            <SparklesIcon className="size-4" /> Claude's read ({claude.confidence} confidence)
          </div>
          <p>{claude.reason}</p>
          {lessSure && (
            <p className="mt-1 font-medium text-amber-800 dark:text-amber-300">
              Claude is less sure than this tab suggests. Check this one carefully before approving.
            </p>
          )}
          {claude.note_actions.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {claude.note_actions.map((a) => <li key={a}>{a}</li>)}
            </ul>
          )}
        </div>
      )}
      <details className="group rounded-lg border bg-muted/30">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium select-none">
          <ShieldCheckIcon className="size-4 text-emerald-600" />
          What Claude sees for this check
          <span className="ml-auto text-xs font-normal text-muted-foreground group-open:hidden">Show</span>
          <span className="ml-auto hidden text-xs font-normal text-muted-foreground group-open:inline">Hide</span>
        </summary>
        <div className="border-t px-3 py-2">
          <p className="mb-2 text-xs text-muted-foreground">
            No names, addresses or bank details. Donor IDs, yes/no evidence and notes with any name replaced by [NAME].
            Matching happens on this computer first.
          </p>
          <pre tabIndex={0} aria-label="Data sent to Claude, as JSON" className="max-h-72 overflow-auto rounded bg-background p-2 font-mono text-xs leading-relaxed">
            {JSON.stringify(packet, null, 2)}
          </pre>
        </div>
      </details>
    </div>
  )
}
