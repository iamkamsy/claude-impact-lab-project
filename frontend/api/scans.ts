// POST /api/scans: save a confirmed scan and its photos, and say which lane it landed in.
import { HttpError, readJson, route } from '../server/http.js'
import { matchChecks } from '../server/match.js'
import { parseDataUrl } from '../server/readCheck.js'
import { loadDonorFile, SaveRequest, saveScan } from '../server/scans.js'

export default route('POST', async (req) => {
  const parsed = SaveRequest.safeParse(await readJson(req))
  if (!parsed.success) throw new HttpError(400, parsed.error.issues.map((i) => i.message).join(' '))
  const [check, back, slip] = [parsed.data.check, parsed.data.back, parsed.data.slip].map((u) => (u ? parseDataUrl(u) : null))
  if ([check, back, slip].some((p) => p && p.media_type !== 'image/jpeg')) throw new HttpError(400, 'Save photos as JPEG.')
  const jpeg = (p: typeof check) => p && Buffer.from(p.data, 'base64')
  const row = await saveScan(parsed.data, { check: jpeg(check)!, back: jpeg(back)!, slip: jpeg(slip) })
  try {
    return { scan_id: row.scan_id, lane: matchChecks([row], await loadDonorFile()).checks[0].lane, warning: null }
  } catch (e) {
    return { scan_id: row.scan_id, lane: null, warning: `Saved, but matching couldn't run (${e instanceof Error ? e.message : e}).` }
  }
})
