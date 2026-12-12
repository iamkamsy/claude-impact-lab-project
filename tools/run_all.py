"""Re-run the backend over the scanned checks: match, then Claude review.

    python tools/run_all.py ../impact-labs-december-2026/data
    python tools/run_all.py ../impact-labs-december-2026/data --no-claude

Works on the checks saved by the app's Scan checks page (scans/). The app
already matches each check as it's saved; run this to add Claude's review.

1. make_mock_data.py matches the scanned checks to donor IDs on this computer.
2. claude_review.py asks Claude about each check (no names sent). If it can't
   run (no credentials, no network, no anthropic package), the screen still
   works with the rule-based lanes and reasons, and this says so.
"""
import functools
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "tools"
print = functools.partial(print, flush=True)
SCANS = ROOT / "scans"
OUT = SCANS / "review"


def step(title, *args):
    print(f"\n== {title}")
    return subprocess.run([sys.executable, *map(str, args)], cwd=ROOT).returncode


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 1:
        raise SystemExit(__doc__)
    data = Path(args[0]).resolve()

    csv = SCANS / "scanned_checks.csv"
    if not csv.exists():
        raise SystemExit("No scanned checks yet. Scan some in the app first (npm run dev, then Scan checks).")
    if step("Matching checks to donor IDs (on this computer)", TOOLS / "make_mock_data.py", data, OUT, "--scans", csv, "--only-scans"):
        raise SystemExit("Matching failed. Nothing else was run.")

    if "--no-claude" in sys.argv:
        print("\n== Claude review skipped (--no-claude). The screen shows rule-based reasons.")
    elif step("Claude review (IDs and scores only, no names)", TOOLS / "claude_review.py", data):
        print("Claude review did not finish. The screen still works with rule-based lanes and reasons.")

    print(f"\nScreen data: {OUT / 'checks_review.json'}\nStart the screen: cd frontend && npm run dev")


if __name__ == "__main__":
    main()
