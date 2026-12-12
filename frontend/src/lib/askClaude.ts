import type { Check, ClaudePacket, ClaudeReview } from './types'

/**
 * Ask Claude about one check, through the hackathon Lambda. Names never leave this computer:
 * the name scan below runs here, before anything is sent, and the server enforces a field allowlist.
 * The URL is not a secret. The API key lives only in the Lambda's environment.
 */
export const CLAUDE_API_URL: string =
  import.meta.env.VITE_CLAUDE_API_URL ?? 'https://3nashuyzeqhoroyzldxgq2pf7a0xanzh.lambda-url.us-east-2.on.aws/'

// Fixed words a packet may contain as text (same list as tools/ask_claude.py).
const SAFE_WORDS = new Set(['barcode', 'printed', 'id', 'name', 'none', 'dm', 'hol'])

const words = (text: string) => (text.toLowerCase().match(/[a-z]+/g) ?? []).filter((w) => w.length > 1)

/** Every word of every name this check knows about: the payer, the matched donor, the look-alikes. */
export function nameWordsFor(check: Check): Set<string> {
  const out = new Set<string>()
  const add = (s?: string | null) => s && words(s).forEach((w) => out.add(w))
  add(check.payer_name_printed)
  add(check.match?.display_name)
  check.alternatives.forEach((a) => add(a.display_name))
  return out
}

function texts(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) return value.flatMap(texts)
  if (value && typeof value === 'object') return Object.values(value).flatMap(texts)
  return []
}

/** Returns a reason the packet must not be sent, or null when it is clean. */
export function blockReason(check: Check): string | null {
  const packet = check.claude_packet
  if (!packet) return 'This check has no packet to send.'
  const names = nameWordsFor(check)
  for (const text of texts(packet)) {
    for (const w of words(text.replaceAll('[NAME]', ' '))) {
      if (names.has(w) && !SAFE_WORDS.has(w)) return `A word from a donor or payer name was found ("${w[0]}…"). Review this one by hand.`
    }
  }
  return null
}

// Answers from the Ask Claude button, kept in this browser so a reload or the export doesn't lose them.
const ANSWERS_KEY = 'mcfb-claude-answers-v1'

function loadAnswers(): Record<string, ClaudeReview> {
  try {
    return JSON.parse(localStorage.getItem(ANSWERS_KEY) ?? '{}')
  } catch {
    return {}
  }
}

/** Claude's answer for a check: from the batch review if it had one, else from the Ask Claude button. */
export function claudeAnswer(check: Check): ClaudeReview | null {
  return check.claude ?? loadAnswers()[check.scan_id] ?? null
}

export function saveAnswer(scanId: string, answer: ClaudeReview) {
  localStorage.setItem(ANSWERS_KEY, JSON.stringify({ ...loadAnswers(), [scanId]: answer }))
}

export async function askClaude(check: Check): Promise<ClaudeReview> {
  const blocked = blockReason(check)
  if (blocked) throw new Error(blocked)
  const packet: ClaudePacket = check.claude_packet!
  const res = await fetch(CLAUDE_API_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ packet }),
  })
  const body = await res.json().catch(() => ({}))
  if (res.status === 422) throw new Error(`Blocked before sending: ${body.blocked ?? 'packet not allowed'}`)
  if (!res.ok || !body.claude) throw new Error(body.error ?? `Claude is not available right now (${res.status}). Review this one by hand.`)
  return body.claude as ClaudeReview
}
