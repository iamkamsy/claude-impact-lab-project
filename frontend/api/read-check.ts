// POST /api/read-check {check, back, slip?}: Claude reads the photos and returns the fields for a person to confirm.
import Anthropic from '@anthropic-ai/sdk'
import { readJson, route } from '../server/http.js'
import { parseDataUrl, readCheck } from '../server/readCheck.js'

let client: Anthropic | undefined

export default route('POST', async (req) => {
  const { check, back, slip } = ((await readJson(req)) ?? {}) as { check?: unknown; back?: unknown; slip?: unknown }
  return readCheck((client ??= new Anthropic()), parseDataUrl(check), parseDataUrl(back), slip ? parseDataUrl(slip) : undefined)
})
