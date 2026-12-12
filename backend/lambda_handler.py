"""AWS Lambda: ask Claude about one check, sending IDs and scores only.

POST body: {"packet": {...ClaudePacket...}}  ->  {"claude": {confidence, reason, note_actions, model}}

Guard layers on this server:
  1. Allowlist: only the fields in PACKET_KEYS / CANDIDATE_KEYS. Anything else is rejected.
  2. Text limits: the only free text is the two masked notes. They must be short and
     may not contain digits-heavy strings, emails, or phone numbers. Names are masked as [NAME].
  3. Audit log: SHA-256 of each payload, chained to the previous row, stored in Neon.

The donor name scan (layer 2 of the local tool) runs in the browser or on the staff
computer, because donor names must never be uploaded here. This function never receives them.

Secrets come from Lambda environment variables the owner sets, never from code or git:
  ANTHROPIC_API_KEY   the Claude API key
  NEON_DATABASE_URL   postgres connection string for the audit table
CORS is set on the Function URL itself, not here (duplicate headers break browsers).

The Function URL is public and unauthenticated, and its address is in a public repo. Before
leaving it running: set reserved concurrency on the function (for example 2), add an AWS
budget alert, and rotate the Claude key after the event.
Standard library only.
"""

import hashlib
import json
import os
import re
import urllib.parse
import urllib.request
from datetime import datetime, timezone

API_URL = "https://api.anthropic.com/v1/messages"
MODEL = os.environ.get("CLAUDE_MODEL", "claude-sonnet-5-5")

PACKET_KEYS = {
    "scan_id", "amount_to_record", "amount_boxes_disagree", "appeal_code",
    "reply_slip_present", "match_method", "candidates",
    "slip_note_masked", "memo_line_masked",
}
CANDIDATE_KEYS = {
    "constituent_id", "id_on_slip", "name_similarity", "zip_match",
    "amount_fits_past_gifts", "gave_to_this_appeal_before", "do_not_solicit",
}
NOTE_FIELDS = ("slip_note_masked", "memo_line_masked")
MAX_CANDIDATES = 8
MAX_NOTE = 160

SYSTEM = """You help a food bank's Development Coordinator review mailed checks before they are typed into the donor database.

You never see names or addresses. Each check arrives as a packet: the check's ID, the amount, the appeal code, how it was matched, and facts about each candidate donor by ID (name similarity from 0 to 1, ZIP match, whether the amount fits past gifts, whether they gave to this appeal before, do-not-solicit). Notes from the reply slip have names replaced with [NAME].

Your job, for one check:
1. Say how sure a person can be that the top candidate is the right donor: "high", "medium" or "low".
   - high: donor ID on the slip, or strong name similarity (0.85+) with a ZIP match and an amount that fits.
   - medium: one good candidate but one signal is off (ZIP differs, amount unusual, middle initial).
   - low: no candidate, two or more close candidates, or signals that disagree.
   A wrong match creates a false record, so when unsure, choose the lower level.
2. Give one plain sentence a busy staff member can act on. Mention the deciding signal. Never invent a name.
3. List follow-up actions from the notes, in short imperative phrases (for example "Send monthly giving info", "Update mailing preference to email", "Record as restricted to Backpack program", "Update address from back of check"). Empty list if none. If the amount boxes disagree, add "Record the written amount".

Answer with only a JSON object: {"confidence": "...", "reason": "...", "note_actions": ["..."]}"""


MATCH_METHODS = {"barcode", "printed_id", "name", "none"}


class Blocked(Exception):
    pass


def is_number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def is_flag(v):
    return v is None or isinstance(v, bool)


def guard(packet):
    if not isinstance(packet, dict):
        raise Blocked("packet is missing")
    extra = set(packet) - PACKET_KEYS
    if extra:
        raise Blocked(f"fields not allowed: {sorted(extra)}")
    # Every field has a fixed shape, so only the two masked notes can carry free text.
    if not isinstance(packet.get("scan_id"), str) or not re.fullmatch(r"SCAN-\d{4,6}", packet["scan_id"]):
        raise Blocked("scan_id must look like SCAN-0001")
    if packet.get("match_method") not in MATCH_METHODS:
        raise Blocked("match_method is not one of the known methods")
    code = packet.get("appeal_code")
    if code is not None and not (isinstance(code, str) and re.fullmatch(r"[A-Z0-9-]{2,16}", code)):
        raise Blocked("appeal_code must look like 26HOL-DM")
    amount = packet.get("amount_to_record")
    if amount is not None and not (is_number(amount) and 0 <= amount < 1_000_000):
        raise Blocked("amount_to_record must be a number")
    for key in ("amount_boxes_disagree", "reply_slip_present"):
        if not is_flag(packet.get(key)):
            raise Blocked(f"{key} must be true, false or empty")
    cands = packet.get("candidates") or []
    if not isinstance(cands, list) or len(cands) > MAX_CANDIDATES:
        raise Blocked("too many candidates")
    for cand in cands:
        if not isinstance(cand, dict):
            raise Blocked("bad candidate")
        extra = set(cand) - CANDIDATE_KEYS
        if extra:
            raise Blocked(f"candidate fields not allowed: {sorted(extra)}")
        if not re.fullmatch(r"C\d{6}", str(cand.get("constituent_id", ""))):
            raise Blocked("constituent_id must look like C123456")
        sim = cand.get("name_similarity")
        if sim is not None and not (is_number(sim) and 0 <= sim <= 1):
            raise Blocked("name_similarity must be a number from 0 to 1")
        for key in CANDIDATE_KEYS - {"constituent_id", "name_similarity"}:
            if not is_flag(cand.get(key)):
                raise Blocked(f"candidate {key} must be true, false or empty")
    for key in NOTE_FIELDS:
        text = packet.get(key)
        if text is None:
            continue
        if not isinstance(text, str) or len(text) > MAX_NOTE:
            raise Blocked(f"{key} is too long")
        if re.search(r"@|\d{3}[-.\s]?\d{3,4}|\d{5}", text):
            raise Blocked(f"{key} looks like an email, phone number or address")
    return json.dumps(packet, sort_keys=True, separators=(",", ":"))


def ask_claude(payload):
    body = {"model": MODEL, "max_tokens": 400, "system": SYSTEM,
            "messages": [{"role": "user", "content": payload}]}
    req = urllib.request.Request(
        API_URL, data=json.dumps(body).encode(), method="POST",
        headers={"x-api-key": os.environ["ANTHROPIC_API_KEY"],
                 "anthropic-version": "2023-06-01", "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        data = json.loads(resp.read())
    text = "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")
    m = re.search(r"\{.*\}", text, re.S)
    ans = json.loads(m.group(0)) if m else {}
    conf = ans.get("confidence") if ans.get("confidence") in ("high", "medium", "low") else "low"
    return {"confidence": conf,
            "reason": str(ans.get("reason") or "No reason given; review by hand.")[:400],
            "note_actions": [str(a)[:120] for a in (ans.get("note_actions") or [])][:6],
            "model": data.get("model", MODEL)}


def neon(query, params):
    """Neon's serverless HTTP SQL endpoint. No driver needed."""
    url = os.environ["NEON_DATABASE_URL"]
    host = urllib.parse.urlparse(url).hostname
    req = urllib.request.Request(
        f"https://{host}/sql", data=json.dumps({"query": query, "params": params}).encode(), method="POST",
        headers={"Neon-Connection-String": url, "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as resp:
        return json.loads(resp.read())


def log_sent(scan_id, payload):
    rows = neon("select hash from claude_sent_log order by id desc limit 1", []).get("rows", [])
    prev = rows[0]["hash"] if rows else "0" * 64
    entry = {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "scan_id": scan_id,
             "model": MODEL, "payload_sha256": hashlib.sha256(payload.encode()).hexdigest(), "prev": prev}
    entry["hash"] = hashlib.sha256(json.dumps(entry, sort_keys=True).encode()).hexdigest()
    neon("insert into claude_sent_log (at, scan_id, model, payload_sha256, prev, hash) values ($1,$2,$3,$4,$5,$6)",
         [entry["at"], scan_id, MODEL, entry["payload_sha256"], prev, entry["hash"]])


def respond(status, body):
    return {"statusCode": status,
            # CORS headers come from the Function URL's own Cors setting. Adding them here
            # too sends each header twice, and browsers reject that.
            "headers": {"content-type": "application/json"},
            "body": json.dumps(body)}


def handler(event, context):
    if event.get("requestContext", {}).get("http", {}).get("method") == "OPTIONS":
        return respond(204, {})
    try:
        packet = json.loads(event.get("body") or "{}").get("packet")
        payload = guard(packet)
    except Blocked as why:
        return respond(422, {"blocked": str(why)})
    except ValueError:
        return respond(400, {"error": "body must be JSON"})
    try:
        log_sent(packet["scan_id"], payload)  # log before sending: no send without a record
    except Exception:
        return respond(503, {"error": "The audit log is unavailable, so nothing was sent to Claude. Review this check by hand."})
    try:
        return respond(200, {"claude": ask_claude(payload)})
    except Exception:
        return respond(502, {"error": "Claude did not answer; review this check by hand."})
