import { SparklesIcon } from 'lucide-react'
import { claudeAnswer } from '@/lib/askClaude'
import { matchConfidence } from '@/lib/data'
import type { Check, Confidence } from '@/lib/types'

const RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 }

/** Claude's earlier answer for this check, if one was saved. */
export function ClaudePacket({ check }: { check: Check }) {
  const claude = claudeAnswer(check)
  if (!claude) return null
  // Claude's answer is advice: it doesn't move the check, so say so when Claude is less sure than the tab.
  const lessSure = RANK[claude.confidence] < RANK[matchConfidence(check)]

  return (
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
  )
}
