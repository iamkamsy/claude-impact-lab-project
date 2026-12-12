// GET /api/check-image?name=SCAN-0001-check.jpg: one saved photo, from the private bucket.
import { route } from '../server/http.js'
import { photo } from '../server/scans.js'

export default route('GET', (req) => photo(new URL(req.url).searchParams.get('name')))
