import { Badge } from '@/components/ui/badge'
import type { Confidence } from '@/lib/types'
import { cn } from '@/lib/utils'

const STYLE: Record<Confidence, string> = {
  high: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  medium: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  low: 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200',
}

export function ConfidenceBadge({ value }: { value?: Confidence }) {
  if (!value) return null
  return <Badge className={cn('capitalize', STYLE[value])}>{value}</Badge>
}
