/**
 * What every API function shares: the staff passcode check, JSON bodies, and plain-English errors.
 * The functions in api/ use the Web Request/Response signature, so the same code runs on Vercel
 * and, through the plugin in vite.config.ts, on the dev server.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import Anthropic from '@anthropic-ai/sdk'

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// Vercel refuses requests over 4.5 MB; three photos shrunk by the scan page are well under.
const MAX_BODY = 4 * 1024 * 1024
const COOKIE = 'mcfb_staff'
const MONTH = 30 * 24 * 60 * 60

/** The session cookie's value: derived from MCFB_PASSCODE, so changing the passcode signs everyone out. */
function token(passcode: string) {
  return createHmac('sha256', passcode).update('mcfb-staff-session').digest('base64url')
}

function serverToken() {
  const passcode = process.env.MCFB_PASSCODE
  if (!passcode) throw new HttpError(500, 'Set MCFB_PASSCODE, the staff passcode, on the server.')
  return token(passcode)
}

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))

function signedIn(req: Request) {
  const got = new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`).exec(req.headers.get('cookie') ?? '')?.[1] ?? ''
  return same(got, serverToken())
}

/** POST /api/login {passcode}: sets the session cookie for 30 days. */
export async function login(req: Request) {
  const { passcode } = (await readJson(req)) as { passcode?: unknown }
  const expected = serverToken()
  if (typeof passcode !== 'string' || !same(token(passcode), expected)) throw new HttpError(401, 'Wrong passcode.')
  // Secure only over https, so a phone on the dev server's Wi-Fi address (http) can still sign in.
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : ''
  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json', 'Set-Cookie': `${COOKIE}=${expected}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${MONTH}${secure}` },
  })
}

export async function readJson(req: Request): Promise<unknown> {
  const text = await req.text()
  if (text.length > MAX_BODY) throw new HttpError(413, 'Photos are too large.')
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError(400, 'Request body is not JSON.')
  }
}

function errorReply(e: unknown): [number, string] {
  if (e instanceof HttpError) return [e.status, e.message]
  if (e instanceof Anthropic.AuthenticationError) return [502, 'Claude rejected the credentials. Check ANTHROPIC_API_KEY on the server.']
  if (e instanceof Anthropic.RateLimitError) return [429, 'Claude is rate-limiting us. Wait a minute and try again.']
  if (e instanceof Anthropic.APIError) return [502, `Claude API error ${e.status ?? ''}: ${e.message}`]
  if (e instanceof Anthropic.AnthropicError) return [500, `No Claude credentials found. Set ANTHROPIC_API_KEY on the server. (${e.message})`]
  return [500, e instanceof Error ? e.message : String(e)]
}

/**
 * One API function: checks the method and (unless open) the staff passcode, runs fn, and replies
 * with its result as JSON (or the Response it returns), or with {error} in plain words.
 */
export function route(method: 'GET' | 'POST', fn: (req: Request) => Promise<unknown>, { open = false } = {}) {
  return {
    async fetch(req: Request): Promise<Response> {
      try {
        if (req.method !== method) throw new HttpError(405, `Use ${method}.`)
        if (!open && !signedIn(req)) throw new HttpError(401, 'Enter the staff passcode.')
        const out = await fn(req)
        return out instanceof Response ? out : Response.json(out, { headers: { 'Cache-Control': 'no-store' } })
      } catch (e) {
        const [status, error] = errorReply(e)
        console.error(`[${new URL(req.url).pathname}] ${status} ${error}`)
        return Response.json({ error }, { status })
      }
    },
  }
}
