/**
 * Shared JSON request handling and plain-English errors for API routes.
 * The functions in api/ use the Web Request/Response signature, so the same code runs on Vercel
 * and, through the plugin in vite.config.ts, on the dev server.
 */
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
 * Checks the request method, runs the handler, and returns its response or a JSON error.
 */
export function route(method: 'GET' | 'POST', fn: (req: Request) => Promise<unknown>) {
  return {
    async fetch(req: Request): Promise<Response> {
      try {
        if (req.method !== method) throw new HttpError(405, `Use ${method}.`)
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
