/**
 * Read a check (front, back, and its reply slip) from photos with Claude.
 *
 * readCheck() is the reading step; checkReaderPlugin() exposes it to the scan page as
 * POST /api/read-check on the Vite dev server, so the API key stays on this computer's
 * server process and never reaches the browser.
 *
 * Credentials: ANTHROPIC_API_KEY in the shell, frontend/.env or the repo-root .env, or an `ant auth login` profile.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import path from 'node:path'
import { loadEnv, type Plugin } from 'vite'
import { ScanFields } from '../src/lib/scanFields.ts'
import { type Paths, SaveRequest, saveScan, serveImage, serveReview } from './scans.ts'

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

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const MAX_BODY = 25 * 1024 * 1024 // three phone photos, already shrunk by the scan page

async function readJson(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) throw new HttpError(413, 'Photos are too large.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'Request body is not JSON.')
  }
}

function errorReply(e: unknown): [number, string] {
  if (e instanceof HttpError) return [e.status, e.message]
  if (e instanceof Anthropic.AuthenticationError) return [401, 'Claude rejected the credentials. Check ANTHROPIC_API_KEY, then restart npm run dev.']
  if (e instanceof Anthropic.RateLimitError) return [429, 'Claude is rate-limiting us. Wait a minute and try again.']
  if (e instanceof Anthropic.APIError) return [502, `Claude API error ${e.status ?? ''}: ${e.message}`]
  if (e instanceof Anthropic.AnthropicError) return [500, `No Claude credentials found. Set ANTHROPIC_API_KEY (or run ant auth login), then restart npm run dev. (${e.message})`]
  return [500, e instanceof Error ? e.message : String(e)]
}

/** Run a JSON POST endpoint: parse the body, call fn, reply with its result or a plain error. */
async function handle(req: IncomingMessage, res: ServerResponse, name: string, fn: (body: unknown) => Promise<unknown>) {
  let status = 200
  let body: unknown
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'Use POST.')
    body = await fn(await readJson(req))
  } catch (e) {
    const [s, message] = errorReply(e)
    status = s
    body = { error: message }
    console.error(`[${name}] ${s} ${message}`)
  }
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

async function readEndpoint(body: unknown, client: Anthropic) {
  const { check, back, slip } = (body ?? {}) as { check?: unknown; back?: unknown; slip?: unknown }
  return readCheck(client, parseDataUrl(check), parseDataUrl(back), slip ? parseDataUrl(slip) : undefined)
}

async function saveEndpoint(body: unknown, paths: Paths) {
  const parsed = SaveRequest.safeParse(body)
  if (!parsed.success) throw new HttpError(400, parsed.error.issues.map((i) => i.message).join(' '))
  const photos = [parsed.data.check, parsed.data.back, parsed.data.slip].map((u) => (u ? parseDataUrl(u) : null))
  if (photos.some((p) => p && p.media_type !== 'image/jpeg')) throw new HttpError(400, 'Save photos as JPEG.')
  const [check, back, slip] = photos.map((p) => p && Buffer.from(p.data, 'base64'))
  return saveScan(paths, parsed.data, check!, back!, slip)
}

export function checkReaderPlugin(): Plugin {
  let client: Anthropic | undefined
  let apiKey: string | undefined
  let paths: Paths
  // Built on first use, so the dev server starts even before credentials are set.
  const getClient = () => (client ??= new Anthropic(apiKey ? { apiKey } : {}))
  return {
    name: 'check-reader',
    configResolved(config) {
      // Vite doesn't put .env values into process.env for server code, so read settings here:
      // the shell first, then frontend/.env, then the repo-root .env. Never sent to the browser.
      const root = path.resolve(config.root, '..')
      const envDir = typeof config.envDir === 'string' ? config.envDir : config.root
      const fileEnv = { ...loadEnv(config.mode, root, ['ANTHROPIC_', 'MCFB_']), ...loadEnv(config.mode, envDir, ['ANTHROPIC_', 'MCFB_']) }
      const env = (k: string) => process.env[k] || fileEnv[k] || undefined
      apiKey = env('ANTHROPIC_API_KEY')
      paths = { root, dataDir: path.resolve(root, env('MCFB_DATA_DIR') ?? '../impact-labs-december-2026/data') }
      config.logger.info(`  check-reader: Claude key ${apiKey ? 'found' : 'not found; set ANTHROPIC_API_KEY in .env or run ant auth login'}`)
      config.logger.info(`  check-reader: donor file from ${paths.dataDir}`)
    },
    configureServer(server) {
      server.middlewares.use('/api/read-check', (req, res) => void handle(req, res, 'read-check', (b) => readEndpoint(b, getClient())))
      server.middlewares.use('/api/scans', (req, res) => void handle(req, res, 'save-scan', (b) => saveEndpoint(b, paths)))
      server.middlewares.use('/check-images', (req, res) => void serveImage(paths, req, res))
      server.middlewares.use('/data/checks_review.json', (_req, res) => void serveReview(paths, res))
    },
  }
}
