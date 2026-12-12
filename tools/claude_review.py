"""Ask Claude to review each check, using only the no-names packet.

Reads frontend/public/data/checks_review.json (written by make_mock_data.py),
sends each check's `claude_packet` to Claude in batches, and writes Claude's
answer into the `claude` field the review screen already shows.

Privacy, three layers before anything is sent (layers 1 and 3 are shared
with tools/ask_claude.py):
1. Allowlist: a packet may only carry the fields in ask_claude.PACKET_KEYS and
   CANDIDATE_KEYS. An extra field (say, display_name) stops the run.
2. Name scan: the outgoing text is checked against every word in the donor
   file's names and the checks' payer lines. One hit stops the run.
3. Audit: every packet sent is fingerprinted into the tamper-evident log
   tools/out/claude_sent_log.jsonl (check it with ask_claude.py --verify-log),
   and the readable packets are saved to output/sent_to_claude.json.

Caution only: Claude can move a check to a stricter lane (ready -> check ->
person), never to a looser one. A person still approves every match.

    pip install anthropic pydantic
    python tools/claude_review.py ../impact-labs-december-2026/data

Credentials come from ANTHROPIC_API_KEY or an `ant auth login` profile.
"""
import csv
import json
import re
import sys
import time
from pathlib import Path
from typing import List, Literal

from pydantic import BaseModel

from ask_claude import CANDIDATE_KEYS, PACKET_KEYS, log_sent

MODEL = "claude-opus-5-5"
ROOT = Path(__file__).resolve().parent.parent
REVIEW = ROOT / "frontend" / "public" / "data" / "checks_review.json"
LOG = ROOT / "output" / "sent_to_claude.json"
BATCH = 20

SYSTEM = """You help a food bank's Development Coordinator enter mailed donation checks.
A local script has already compared each check to the donor file on the coordinator's computer.
You see only donor IDs, similarity scores, yes/no facts and notes with names replaced by [NAME].
You never see names, and you must not ask for them.

Each check has candidate donors. The first candidate is the local script's proposed match.
For each check, return:
- confidence: high, medium or low that the first candidate is the right donor
  (low if there are no candidates).
- reason: one plain sentence (max 25 words) a coordinator can trust at a glance.
  Say what matched and what didn't. Refer to donors by ID. No jargon, no raw scores.
- note_actions: short actions from the slip note or memo line, e.g. "Set mail preference
  to email only", "Send monthly-giving info", "Read new address on back of check and update
  the record", "Check whether the gift is restricted", "Send tribute acknowledgment",
  "Amounts disagree: confirm the written amount". Empty list if none.

Rules of thumb:
- A donor ID printed on the reply slip is strong evidence, unless name similarity is low
  (possible name change, or someone else's slip).
- High name similarity plus matching ZIP: strong. Different ZIP: maybe moved; medium at best
  unless a note mentions a new address.
- Two candidates with similar scores: low. Never pick between them.
- Do-not-solicit flags don't change the match but are worth a note action.
Return one review for every scan_id you are given."""


class Review(BaseModel):
    scan_id: str
    confidence: Literal["high", "medium", "low"]
    reason: str
    note_actions: List[str]


class Reviews(BaseModel):
    reviews: List[Review]


def name_words(data_dir):
    words = set()
    for fname, col in [("p2_constituents.csv", "display_name"), ("p4b_check_scans.csv", "payer_name_printed")]:
        with open(Path(data_dir) / fname, newline="") as f:
            for row in csv.DictReader(f):
                words |= set(re.findall(r"[a-z]+", (row.get(col) or "").lower()))
    return {w for w in words if len(w) >= 3}


def allowlist(packet):
    extra = set(packet) - PACKET_KEYS
    for cand in packet.get("candidates") or []:
        extra |= set(cand) - CANDIDATE_KEYS
    if extra:
        raise SystemExit(f"Allowlist stopped the send: {packet.get('scan_id')} has fields that are not allowed "
                         f"({len(extra)}). Nothing was sent.")


def guard(text, words):
    found = {w for w in re.findall(r"[a-z]+", text.lower()) if w in words}
    if found:
        raise SystemExit(f"Privacy guard stopped the send: {len(found)} name word(s) in the packet. Nothing was sent.")


LANES = ["ready", "check", "person"]
LANE_FOR = {"high": "ready", "medium": "check", "low": "person"}


def stricter(a, b):
    return max(a, b, key=LANES.index)


def ask(client, text, tries=2):
    """Ask Claude about one batch. Try once more if it fails; give up quietly after that."""
    for attempt in range(1, tries + 1):
        try:
            resp = client.beta.messages.parse(
                model=MODEL,
                max_tokens=16000,
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
                output_config={"effort": "medium"},
                system=SYSTEM,
                messages=[{"role": "user", "content": "Checks to review:\n" + text}],
                output_format=Reviews,
            )
            if resp.parsed_output is not None:
                return resp
            problem = f"no reviews (stop_reason={resp.stop_reason})"
        except Exception as e:  # network, overload after the SDK's own retries, bad output
            problem = f"{type(e).__name__}: {e}"
        print(f"  Attempt {attempt} failed: {problem}")
        if attempt < tries:
            time.sleep(5)
    return None


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    import anthropic

    words = name_words(sys.argv[1])
    data = json.loads(REVIEW.read_text())
    checks = [c for c in data["checks"] if c.get("claude_packet")]
    client = anthropic.Anthropic()
    log, answers = [], {}

    for i in range(0, len(checks), BATCH):
        packets = [c["claude_packet"] for c in checks[i:i + BATCH]]
        text = json.dumps(packets, indent=1)
        for p in packets:
            allowlist(p)
        guard(text, words)
        log.append(packets)
        resp = ask(client, text)
        if resp is None:
            print(f"  Checks {i + 1}-{i + len(packets)}: no answer after a retry. They keep the rule-based lane and reason.")
            continue
        for p in packets:
            log_sent(p["scan_id"], json.dumps(p, sort_keys=True, separators=(",", ":")), resp.model, dry_run=False)
        for r in resp.parsed_output.reviews:
            answers[r.scan_id] = (r, resp.model)
        print(f"  Claude reviewed checks {i + 1}-{i + len(packets)}")

    if not answers:
        raise SystemExit("Claude answered no batches. Nothing was written.")

    moved = 0
    for c in data["checks"]:
        if c["scan_id"] not in answers:
            continue
        r, model = answers[c["scan_id"]]
        c["claude"] = {"confidence": r.confidence, "reason": r.reason,
                       "note_actions": r.note_actions, "model": model}
        new_lane = stricter(c["lane"], LANE_FOR[r.confidence])
        if new_lane != c["lane"]:
            c["reasons"].append(f"Claude was less sure ({r.confidence}), so this moved from '{c['lane']}' to '{new_lane}'.")
            c["lane"] = new_lane
            moved += 1

    missing = len(checks) - len(answers)
    REVIEW.write_text(json.dumps(data, indent=2), encoding="utf-8")
    LOG.parent.mkdir(exist_ok=True)
    LOG.write_text(json.dumps(log, indent=1))
    print(f"Done. {len(answers)} checks reviewed, {moved} moved to a stricter lane, {missing} missing.")
    print(f"  {REVIEW}\n  {LOG}")


if __name__ == "__main__":
    main()
