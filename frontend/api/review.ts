// GET /api/review: every saved scan, matched to the donor file, in the review screen's shape (ChecksReview).
import { route } from '../server/http.js'
import { matchChecks } from '../server/match.js'
import { loadDonorFile, loadScans } from '../server/scans.js'

export default route('GET', async () => {
  const scans = await loadScans()
  if (!scans.length) return { generated_at: '', is_mock: true, batches: [], checks: [] }
  return matchChecks(scans, await loadDonorFile())
})
