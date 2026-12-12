"""Score the review screen's data against the Impact Lab answer key.

    python tools/make_mock_data.py ../impact-labs-december-2026/data <out folder>
    python tools/score.py ../impact-labs-december-2026/data <out folder>

Scores a matcher run over the Impact Lab sample checks (scanned checks get their own
SCAN numbers, so they can't be scored). Reads <out folder>/checks_review.json and
<data>/answer-keys/p4b_ANSWER_KEY_check_matches.csv. The answer key is never
copied into this repo. Standard library only.

The number that matters: wrong donors in "ready". It should be 0.
"""
import csv
import json
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
KEY = Path("answer-keys") / "p4b_ANSWER_KEY_check_matches.csv"
LANES = [("ready", "Ready to enter"), ("check", "Check quickly"), ("person", "Needs a person")]


def score(data_dir, out_dir):
    with open(Path(data_dir) / KEY, newline="", encoding="utf-8-sig") as f:
        key = {r["scan_id"]: r for r in csv.DictReader(f)}
    checks = json.loads((Path(out_dir) / "checks_review.json").read_text(encoding="utf-8"))["checks"]

    right, total = Counter(), Counter()
    appeal = amount = 0
    for c in checks:
        k = key[c["scan_id"]]
        # No match proposed is right when the answer key says it's a first-time donor.
        proposed = (c.get("match") or {}).get("constituent_id") or "NEW"
        total[c["lane"]] += 1
        right[c["lane"]] += proposed == k["true_constituent_id"]
        appeal += (c.get("appeal_code") or "") == (k["appeal_code"] or "")
        try:
            amount += abs(float(c["amount_to_record"]) - float(k["amount_to_record"])) < 0.005
        except (TypeError, ValueError):
            pass

    n = len(checks)
    reviewed = sum(1 for c in checks if c.get("claude"))
    print(f"{n} checks, {reviewed} reviewed by Claude")
    for lane, label in LANES:
        wrong = total[lane] - right[lane]
        print(f"  {label:<15} {total[lane]:>3}   right donor {right[lane]:>3}   wrong {wrong:>3}")
    print(f"  Right donor proposed overall: {sum(right.values())}/{n}")
    print(f"  Appeal code right: {appeal}/{n}   Amount right: {amount}/{n}")
    wrong_ready = total["ready"] - right["ready"]
    print("  OK: no wrong donors in Ready" if wrong_ready == 0 else f"  WARNING: {wrong_ready} wrong donor(s) in Ready")
    return wrong_ready


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    sys.exit(1 if score(sys.argv[1], sys.argv[2]) else 0)
