import { z } from 'zod'

/** What Claude reads off one check (and its reply slip). Same names as the p4b_check_scans.csv columns. */
export const FIELDS = [
  'check_number', 'check_date', 'amount_numeric', 'amount_written', 'payer_name_printed', 'payer_zip', 'memo_line',
  'reply_slip_present', 'reply_slip_appeal_code', 'reply_slip_id_printed', 'reply_slip_barcode', 'reply_slip_handwritten',
] as const
export type Field = (typeof FIELDS)[number]

export const ScanFields = z.object({
  check_number: z.string(),
  check_date: z.string().describe('YYYY-MM-DD'),
  amount_numeric: z.string().describe('Amount in the $ box, digits with two decimals, e.g. 1250.00'),
  amount_written: z.string().describe('Amount in words, converted to digits with two decimals'),
  payer_name_printed: z.string(),
  payer_zip: z.string(),
  memo_line: z.string(),
  reply_slip_present: z.enum(['yes', 'no']),
  reply_slip_appeal_code: z.string(),
  reply_slip_id_printed: z.string(),
  reply_slip_barcode: z.string(),
  reply_slip_handwritten: z.string(),
  unsure: z.array(z.enum(FIELDS)).describe('Fields that were hard to read or partly guessed'),
  flags: z.array(z.string()).describe('Short plain sentences a person should check'),
})
export type ScanFields = z.infer<typeof ScanFields>

/** The batch CSV has exactly the p4b_check_scans.csv columns, so the matcher reads it as-is. */
export const CSV_COLUMNS = ['scan_id', 'deposit_batch', 'deposit_date', ...FIELDS] as const
