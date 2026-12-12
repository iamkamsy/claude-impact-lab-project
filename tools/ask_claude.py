"""Ask Claude to review each check, sending IDs and scores only. Never a name.

Standalone, standard-library version. The pipeline (tools/run_all.py) runs
tools/claude_review.py, which imports this file's allowlist (PACKET_KEYS,
CANDIDATE_KEYS) and tamper-evident log (log_sent), so both scripts share them.
Use this one for --dry-run, --verify-log, or a machine without the anthropic package.

Reads frontend/public/data/checks_review.json (written by make_mock_data.py),
sends each check's `claude_packet` to Claude, and writes Claude's answer into
the check's `claude` field: {confidence, reason, note_actions, model}.

Three safety layers run before anything leaves this computer:

1. Allowlist. A packet may only contain the fields in PACKET_KEYS and
   CANDIDATE_KEYS. An unknown field (say, display_name) blocks the send.
2. Name scan. Every word in every text value is checked against every word in
   every donor name and every printed payer name. One hit blocks the send.
3. Audit log. Each packet that is sent is fingerprinted (SHA-256) into
   tools/out/claude_sent_log.jsonl, where each line also carries the previous
   line's fingerprint. Editing an old line breaks the chain, and
   `--verify-log` says where.

Blocked checks are listed and skipped; they are never sent.

Usage:
    # See exactly what would be sent, with no API key and no network:
    python tools/ask_claude.py --donors ../impact-labs-december-2026/data/p2_constituents.csv --dry-run

    # Ask Claude (key from the environment, never from a file in the repo):
    export ANTHROPIC_API_KEY=...
    python tools/ask_claude.py --donors ../impact-labs-december-2026/data/p2_constituents.csv

    # Check the audit log has not been edited:
    python tools/ask_claude.py --verify-log

Standard library only. Never reads data/answer-keys/.
"""

import argparse
import csv
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REVIEW = ROOT / "frontend" / "public" / "data" / "checks_review.json"
LOG = ROOT / "tools" / "out" / "claude_sent_log.jsonl"
API_URL = os.environ.get("ANTHROPIC_API_URL", "https://api.anthropic.com/v1/messages")
DEFAULT_MODEL = os.environ.get("CLAUDE_MODEL", "claude-sonnet-5-5")

# ---------------------------------------------------------------------------
# Layer 1: the only fields a packet may carry
# ---------------------------------------------------------------------------
PACKET_KEYS = {
    "scan_id", "amount_to_record", "amount_boxes_disagree", "appeal_code",
    "reply_slip_present", "match_method", "candidates",
    "slip_note_masked", "memo_line_masked",
}
CANDIDATE_KEYS = {
    "constituent_id", "id_on_slip", "name_similarity", "zip_match",
    "amount_fits_past_gifts", "gave_to_this_appeal_before", "do_not_solicit",
}
# Fixed values the packet is allowed to contain as text.
SAFE_WORDS = {"barcode", "printed", "id", "name", "none", "dm", "hol", "name"}


class Blocked(Exception):
    """Raised when a packet must not leave this computer."""


def load_name_words(donor_csv, checks):
    words = set()
    with open(donor_csv, newline="", encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh):
            words |= {w for w in re.findall(r"[a-z]+", row["display_name"].lower()) if len(w) > 1}
    for c in checks:
        words |= {w for w in re.findall(r"[a-z]+", (c.get("payer_name_printed") or "").lower()) if len(w) > 1}
    return words


def guard(packet, name_words):
    """Layers 1 and 2. Returns the exact bytes to send, or raises Blocked."""
    if not isinstance(packet, dict):
        raise Blocked("packet is missing")
    extra = set(packet) - PACKET_KEYS
    if extra:
        raise Blocked(f"packet has fields that are not allowed: {sorted(extra)}")
    for cand in packet.get("candidates") or []:
        extra = set(cand) - CANDIDATE_KEYS
        if extra:
            raise Blocked(f"candidate has fields that are not allowed: {sorted(extra)}")

    def texts(value):
        if isinstance(value, str):
            yield value
        elif isinstance(value, dict):
            for v in value.values():
                yield from texts(v)
        elif isinstance(value, list):
            for v in value:
                yield from texts(v)

    for text in texts(packet):
        for word in re.findall(r"[A-Za-z]+", text.replace("[NAME]", " ")):
            w = word.lower()
            if w in name_words and w not in SAFE_WORDS:
                raise Blocked(f"a word from a donor or payer name was found: '{word[0]}…'")
    return json.dumps(packet, sort_keys=True, separators=(",", ":"))


# ---------------------------------------------------------------------------
# Layer 3: tamper-evident log
# ---------------------------------------------------------------------------
def _last_hash():
    if not LOG.exists():
        return "0" * 64
    last = None
    with open(LOG, encoding="utf-8") as fh:
        for line in fh:
            if line.strip():
                last = line
    return json.loads(last)["hash"] if last else "0" * 64


def log_sent(scan_id, payload, model, dry_run):
    LOG.parent.mkdir(parents=True, exist_ok=True)
    entry = {
        "at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "scan_id": scan_id,
        "model": model,
        "dry_run": dry_run,
        "payload_sha256": hashlib.sha256(payload.encode()).hexdigest(),
        "prev": _last_hash(),
    }
    entry["hash"] = hashlib.sha256(json.dumps(entry, sort_keys=True).encode()).hexdigest()
    with open(LOG, "a", encoding="utf-8") as fh:
        fh.write(json.dumps(entry, sort_keys=True) + "\n")


def verify_log():
    if not LOG.exists():
        print("No log yet.")
        return True
    prev = "0" * 64
    with open(LOG, encoding="utf-8") as fh:
        for i, line in enumerate(fh, 1):
            if not line.strip():
                continue
            entry = json.loads(line)
            claimed = entry.pop("hash")
            if entry["prev"] != prev:
                print(f"Line {i}: chain broken (an earlier line was edited or removed).")
                return False
            if hashlib.sha256(json.dumps(entry, sort_keys=True).encode()).hexdigest() != claimed:
                print(f"Line {i}: this line was edited after it was written.")
                return False
            prev = claimed
    print(f"Log intact: {i} entries.")
    return True


# ---------------------------------------------------------------------------
# The ask
# ---------------------------------------------------------------------------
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

EXAMPLE_IN = {"scan_id": "SCAN-EX1", "amount_to_record": 75.0, "amount_boxes_disagree": False, "appeal_code": "26HOL-DM",
              "reply_slip_present": True, "match_method": "name",
              "candidates": [{"constituent_id": "C100001", "id_on_slip": False, "name_similarity": 0.92, "zip_match": False,
                              "amount_fits_past_gifts": True, "gave_to_this_appeal_before": True, "do_not_solicit": False}],
              "slip_note_masked": "New address on back", "memo_line_masked": None}
EXAMPLE_OUT = {"confidence": "medium",
               "reason": "Name and giving history fit C100001, but the ZIP differs; the note says they moved, so confirm the new address.",
               "note_actions": ["Update address from back of check"]}


def ask(payload, model, api_key, retries=2):
    body = {
        "model": model,
        "max_tokens": 400,
        "system": SYSTEM,
        "messages": [
            {"role": "user", "content": json.dumps(EXAMPLE_IN)},
            {"role": "assistant", "content": json.dumps(EXAMPLE_OUT)},
            {"role": "user", "content": payload},
        ],
    }
    req = urllib.request.Request(
        API_URL, data=json.dumps(body).encode(), method="POST",
        headers={"x-api-key": api_key, "anthropic-version": "2023-06-01", "content-type": "application/json"},
    )
    for attempt in range(retries + 1):
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = json.loads(resp.read())
            text = "".join(b.get("text", "") for b in data.get("content", []) if b.get("type") == "text")
            match = re.search(r"\{.*\}", text, re.S)
            answer = json.loads(match.group(0)) if match else {}
            conf = answer.get("confidence")
            if conf not in ("high", "medium", "low"):
                conf = "low"
            return {
                "confidence": conf,
                "reason": str(answer.get("reason") or "Claude did not give a reason; review by hand.")[:400],
                "note_actions": [str(a)[:120] for a in (answer.get("note_actions") or [])][:6],
                "model": data.get("model", model),
            }
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as err:
            if attempt == retries:
                raise
            time.sleep(2 * (attempt + 1))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--donors", help="Path to p2_constituents.csv (used locally to find names to block)")
    ap.add_argument("--review", default=str(REVIEW), help="checks_review.json to read and update")
    ap.add_argument("--lanes", default="check,person", help="Lanes to send: ready,check,person (default check,person)")
    ap.add_argument("--limit", type=int, default=0, help="Send at most this many checks")
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--dry-run", action="store_true", help="Show what would be sent; send nothing")
    ap.add_argument("--verify-log", action="store_true", help="Check the audit log and exit")
    args = ap.parse_args()

    if args.verify_log:
        sys.exit(0 if verify_log() else 1)
    if not args.donors:
        ap.error("--donors is required (the name scan needs the donor file)")

    review_path = Path(args.review)
    review = json.loads(review_path.read_text(encoding="utf-8"))
    checks = review["checks"]
    name_words = load_name_words(args.donors, checks)
    lanes = {l.strip() for l in args.lanes.split(",") if l.strip()}

    api_key = os.environ.get("ANTHROPIC_API_KEY")
    if not args.dry_run and not api_key:
        sys.exit("Set ANTHROPIC_API_KEY in your environment (never in a file in this repo), or use --dry-run.")

    todo = [c for c in checks if c.get("lane") in lanes]
    if args.limit:
        todo = todo[: args.limit]

    sent = blocked = 0
    for c in todo:
        try:
            payload = guard(c.get("claude_packet"), name_words)
        except Blocked as why:
            blocked += 1
            print(f"BLOCKED {c['scan_id']}: {why}. Not sent; review this check by hand.")
            continue
        if args.dry_run:
            print(f"WOULD SEND {c['scan_id']}: {payload}")
            log_sent(c["scan_id"], payload, args.model, dry_run=True)
            sent += 1
            continue
        c["claude"] = ask(payload, args.model, api_key)
        log_sent(c["scan_id"], payload, args.model, dry_run=False)
        sent += 1
        print(f"{c['scan_id']}: {c['claude']['confidence']} - {c['claude']['reason']}")

    if not args.dry_run:
        review["claude_reviewed_at"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        review_path.write_text(json.dumps(review, indent=2), encoding="utf-8")
    word = "checked" if args.dry_run else "sent to Claude"
    print(f"\n{sent} {word}, {blocked} blocked, out of {len(todo)} in lanes {sorted(lanes)}.")


if __name__ == "__main__":
    main()
