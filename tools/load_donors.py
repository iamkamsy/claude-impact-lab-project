"""Load the donor file into Supabase, replacing what is there, so the hosted matcher can use it.

Usage:
    python tools/load_donors.py <folder with p2_constituents.csv, p2_gifts.csv, p2_appeals.csv>

Needs SUPABASE_URL and SUPABASE_SECRET_KEY, from the shell or a .env at the repo root or in frontend/.
Prints counts only, never names. Standard library only. Re-run it whenever a new export comes in.
"""

import csv
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = Path(sys.argv[1]) if len(sys.argv) > 1 else sys.exit(__doc__)


def env(key):
    if os.environ.get(key):
        return os.environ[key]
    for f in (ROOT / ".env", ROOT / "frontend" / ".env"):
        if f.exists():
            for line in f.read_text(encoding="utf-8").splitlines():
                k, _, v = line.partition("=")
                if k.strip() == key and v.strip():
                    return v.strip().strip("\"'")
    sys.exit(f"Set {key} (in the shell or a .env file).")


URL, KEY = env("SUPABASE_URL").rstrip("/"), env("SUPABASE_SECRET_KEY")
HEADERS = {"apikey": KEY, "Content-Type": "application/json", "Prefer": "return=minimal"}
if not KEY.startswith("sb_"):  # a legacy service_role JWT also goes in Authorization
    HEADERS["Authorization"] = f"Bearer {KEY}"


def call(method, path, body=None):
    req = urllib.request.Request(f"{URL}/rest/v1/{path}", method=method, headers=HEADERS,
                                 data=None if body is None else json.dumps(body).encode())
    try:
        urllib.request.urlopen(req).read()
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {path.split('?')[0]} failed: {e.code} {e.read().decode(errors='replace')[:300]}")


def rows(name, cols):
    with open(DATA / name, newline="", encoding="utf-8-sig") as fh:
        return [{c: r[c] for c in cols} for r in csv.DictReader(fh)]


donors = rows("p2_constituents.csv", ["constituent_id", "display_name", "constituent_type", "zip", "do_not_solicit"])
gifts = rows("p2_gifts.csv", ["gift_id", "constituent_id", "amount", "appeal_code"])
appeals = rows("p2_appeals.csv", ["appeal_code", "appeal_name"])
for g in gifts:
    g["amount"] = g["amount"] or None

# Replace: clear the old file, then insert the new one in chunks.
for table, key in (("gifts", "gift_id"), ("donors", "constituent_id"), ("appeals", "appeal_code")):
    call("DELETE", f"{table}?{key}=not.is.null")
for table, data in (("donors", donors), ("gifts", gifts), ("appeals", appeals)):
    for i in range(0, len(data), 500):
        call("POST", table, data[i:i + 500])
    print(f"{table}: {len(data)} rows")
