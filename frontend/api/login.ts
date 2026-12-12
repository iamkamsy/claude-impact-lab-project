// POST /api/login {passcode}: the one open endpoint; sets the staff session cookie.
import { login, route } from '../server/http.js'

export default route('POST', login, { open: true })
