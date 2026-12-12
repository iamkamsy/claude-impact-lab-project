// The contract between the backend and the review screen.
// GET /api/review serves this shape (frontend/server/match.ts).
// tools/make_mock_data.py is the reference implementation; tools/check_matcher.mjs checks the two agree.

export type Lane = 'ready' | 'check' | 'person'
export type MatchMethod = 'barcode' | 'printed_id' | 'name' | 'none'
export type Confidence = 'high' | 'medium' | 'low'
export type NoteKind = 'monthly' | 'stop_mail' | 'new_address' | 'restricted' | 'tribute'

export interface Batch {
  id: string
  deposit_date: string
  count: number
  total: number
}

export interface Evidence {
  label: string // "Barcode", "Name", "ZIP code", "Amount", "Appeal", "Do not solicit"
  ok: boolean
  detail: string
}

export interface Match {
  constituent_id: string
  /** Invented sample name. Shown to staff on their own screen only, never sent to Claude. */
  display_name: string
  constituent_type: string
  zip: string
  evidence: Evidence[]
}

export interface Alternative {
  constituent_id: string
  display_name: string
  zip: string
}

export interface FollowUpNote {
  kind: NoteKind
  label: string
  text: string
  where: 'Reply slip' | 'Memo line'
}

/** Facts about one candidate donor, by ID only. */
export interface PacketCandidate {
  constituent_id: string
  id_on_slip: boolean
  name_similarity: number
  zip_match: boolean
  amount_fits_past_gifts: boolean | null
  gave_to_this_appeal_before: boolean
  do_not_solicit: boolean
}

/** Exactly what is (or would be) sent to Claude. Contains no names. */
export interface ClaudePacket {
  scan_id: string
  amount_to_record: number | null
  amount_boxes_disagree: boolean
  appeal_code: string | null
  reply_slip_present: boolean
  match_method: MatchMethod
  candidates: PacketCandidate[]
  slip_note_masked: string | null
  memo_line_masked: string | null
}

/** Claude's answer, when the backend asks Claude. Null when it hasn't. */
export interface ClaudeReview {
  confidence: Confidence
  reason: string
  note_actions: string[]
  model: string
}

export interface Check {
  scan_id: string
  batch: string
  deposit_date: string
  check_number: string
  check_date: string
  amount_numeric: number | null
  amount_written: number | null
  amount_to_record: number | null
  appeal_code: string | null
  appeal_name: string | null
  /** Invented sample name from the scan. Local only. */
  payer_name_printed: string
  payer_zip: string
  memo_line: string | null
  slip_note: string | null
  reply_slip_present: boolean
  lane: Lane
  method: MatchMethod
  match: Match | null
  alternatives: Alternative[]
  reasons: string[]
  notes: FollowUpNote[]
  confidence?: Confidence
  claude_packet?: ClaudePacket | null
  claude?: ClaudeReview | null
}

export interface ChecksReview {
  generated_at: string
  is_mock: boolean
  batches: Batch[]
  checks: Check[]
}

// ---- Staff decisions (kept in the browser, exported to CSV) ----

export type DecisionKind = 'approved' | 'new_donor' | 'skipped'

export interface Decision {
  kind: DecisionKind
  /** The donor staff confirmed. May differ from the proposed match. */
  constituent_id: string | null
  note: string
  decided_at: string
}
