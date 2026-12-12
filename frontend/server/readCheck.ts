/**
 * Read a check (front, back, and its reply slip) from photos with Claude.
 *
 * api/read-check.ts exposes it to the scan page, so the API key stays on the server and never reaches the browser.
 * Credentials: ANTHROPIC_API_KEY on the server (Vercel env vars, or a .env file for npm run dev).
 */
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { ScanFields } from '../src/lib/scanFields.js'
import { HttpError } from './http.js'

export const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5'
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
type MediaType = (typeof MEDIA_TYPES)[number]
export type ImageIn = { media_type: MediaType; data: string }

const SYSTEM = `You read photos of mailed donation checks, and the reply slips that come with them, for a food bank's Development Coordinator, who confirms every field before it is used.
Copy what is on the paper. Never guess a value from anywhere else; use an empty string for anything that isn't there or can't be read.

Check:
- check_number: the number printed at the top right.
- check_date: the handwritten date, as YYYY-MM-DD. A two-digit year means 20xx.
- amount_numeric: the amount in the $ box, digits with two decimals, no $ or commas (1250.00).
- amount_written: the amount written in words on the line ending in DOLLARS, converted to digits the same way. Copy what the words say, even when it disagrees with the box.
- payer_name_printed: the name printed at the top left, exactly as printed.
- payer_zip: the 5-digit ZIP from the printed address.
- memo_line: the handwritten memo, as written. Empty if blank.
Leave out bank routing and account numbers. Ignore watermarks such as SAMPLE.

Back of the check: nothing to copy, but add a flag if the endorsement area is blank (no deposit stamp or signature), endorsed to someone other than the food bank, or the photo shows a different check from the front.

Reply slip (only when a slip photo is given; otherwise reply_slip_present is "no" and the other slip fields are empty):
- reply_slip_appeal_code: the appeal code.
- reply_slip_id_printed: the donor ID printed on the slip, if any.
- reply_slip_barcode: the text printed under the barcode, exactly, including any asterisks. Empty if there is no barcode or no readable text.
- reply_slip_handwritten: anything handwritten on the slip, as written. Don't count the ticked amount box.

unsure: every field that was hard to read or partly guessed.
flags: short plain sentences on anything a person should check, for example the box and the words disagree, the payee isn't the food bank, there's no signature, or the date is far from the deposit. Empty if nothing.`

export async function readCheck(client: Anthropic, check: ImageIn, back: ImageIn, slip?: ImageIn) {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    { type: 'text', text: 'Photo of the front of the check:' },
    { type: 'image', source: { type: 'base64', ...check } },
    { type: 'text', text: 'Photo of the back of the check:' },
    { type: 'image', source: { type: 'base64', ...back } },
  ]
  if (slip) content.push({ type: 'text', text: 'Photo of the reply slip:' }, { type: 'image', source: { type: 'base64', ...slip } })
  else content.push({ type: 'text', text: 'No reply slip came with this check.' })

  const resp = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: betaZodOutputFormat(ScanFields) },
    system: SYSTEM,
    messages: [{ role: 'user', content }],
  })
  if (resp.stop_reason === 'refusal') throw new Error('Claude declined to read this image. Enter the fields by hand.')
  if (!resp.parsed_output) throw new Error(`Claude returned no fields (stop_reason=${resp.stop_reason}). Try again or enter them by hand.`)
  return { fields: resp.parsed_output, model: resp.model }
}

/** "data:image/jpeg;base64,..." -> ImageIn, or an error for anything else. */
export function parseDataUrl(url: unknown): ImageIn {
  const m = typeof url === 'string' ? /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(url) : null
  if (!m || !MEDIA_TYPES.includes(m[1] as MediaType)) throw new HttpError(400, 'Send each photo as a JPEG, PNG or WebP data URL.')
  return { media_type: m[1] as MediaType, data: m[2] }
}
