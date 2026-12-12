"""Claude Code PreToolUse hook: keep files with donor or payer names away from Claude.

Claude Code sends a file's contents to the model when it reads it. This hook
stops Claude from reading the files that hold names (the two sample CSVs and
the review screen's JSON, which shows staff the invented names), so Claude
works only from the no-names packets. Local scripts in
tools/ may still read those files on this computer; that never sends names.

Exit code 2 blocks the tool call and tells Claude why. Wired up in
.claude/settings.json. Standard library only.
"""

import json
import re
import sys

NAME_FILES = ("p2_constituents.csv", "p4b_check_scans.csv", "checks_review.json")
# Chaining or piping could run something else on the same file.
CHAINING = re.compile(r"[;&|`]|\$\(")
# Running our own local scripts is fine: they read the files on this computer.
LOCAL_SCRIPT = re.compile(r"^\s*(?:[A-Z_]+=\S+\s+)*python3?\s+(?:\S*/)?tools/(?:make_mock_data|ask_claude)\.py\b")


def main():
    try:
        event = json.load(sys.stdin)
    except json.JSONDecodeError:
        return 0
    tool = event.get("tool_name", "")
    data = event.get("tool_input") or {}

    if tool == "Bash":
        command = data.get("command", "")
        touched = any(f in command for f in NAME_FILES)
        if touched and (CHAINING.search(command) or not LOCAL_SCRIPT.match(command)):
            return block(command)
        return 0

    target = " ".join(str(data.get(k, "")) for k in ("file_path", "path", "pattern", "glob"))
    if any(f in target for f in NAME_FILES):
        return block(target)
    return 0


def block(what):
    sys.stderr.write(
        "Blocked by the food bank's data rules: this file holds donor or payer names, "
        "and names must never reach Claude. To see exactly what Claude is allowed to see, run "
        "python3 tools/ask_claude.py --donors <path to p2_constituents.csv> --dry-run, which prints "
        "the no-names packets. tools/make_mock_data.py and tools/ask_claude.py read these files locally.\n"
    )
    return 2


if __name__ == "__main__":
    sys.exit(main())
