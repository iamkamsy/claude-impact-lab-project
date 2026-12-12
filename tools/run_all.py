"""Run the whole backend in one go: match, Claude review, score.

    python tools/run_all.py ../impact-labs-december-2026/data
    python tools/run_all.py ../impact-labs-december-2026/data --no-claude

1. make_mock_data.py matches checks to donor IDs on this computer.
2. claude_review.py asks Claude about each check (no names sent). If it can't
   run (no credentials, no network, no anthropic package), the screen still
   works with the rule-based lanes and reasons, and this says so.
3. score.py compares the result to the answer key, if the key is there.
"""
import functools
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TOOLS = ROOT / "tools"
print = functools.partial(print, flush=True)
OUT = ROOT / "frontend" / "public" / "data"


def step(title, *args):
    print(f"\n== {title}")
    return subprocess.run([sys.executable, *map(str, args)], cwd=ROOT).returncode


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if len(args) != 1:
        raise SystemExit(__doc__)
    data = Path(args[0]).resolve()

    if step("Matching checks to donor IDs (on this computer)", TOOLS / "make_mock_data.py", data, OUT):
        raise SystemExit("Matching failed. Nothing else was run.")

    if "--no-claude" in sys.argv:
        print("\n== Claude review skipped (--no-claude). The screen shows rule-based reasons.")
    elif step("Claude review (IDs and scores only, no names)", TOOLS / "claude_review.py", data):
        print("Claude review did not finish. The screen still works with rule-based lanes and reasons.")

    if (data / "answer-keys" / "p4b_ANSWER_KEY_check_matches.csv").exists():
        step("Score against the answer key", TOOLS / "score.py", data)
    else:
        print("\n== No answer key found, so no score.")
    print(f"\nScreen data: {OUT / 'checks_review.json'}\nStart the screen: cd frontend && npm run dev")


if __name__ == "__main__":
    main()
