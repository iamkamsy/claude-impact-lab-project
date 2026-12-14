import type { Check, ClaudeReview } from './types'

// Answers saved in this browser by the earlier Ask Claude button, still shown and exported.
const ANSWERS_KEY = 'mcfb-claude-answers-v1'

function loadAnswers(): Record<string, ClaudeReview> {
  try {
    return JSON.parse(localStorage.getItem(ANSWERS_KEY) ?? '{}')
  } catch {
    return {}
  }
}

/** Claude's answer for a check: from the batch review if it had one, else one saved in this browser. */
export function claudeAnswer(check: Check): ClaudeReview | null {
  return check.claude ?? loadAnswers()[check.scan_id] ?? null
}
