# Mailed checks review: Montgomery County Food Bank

Houston Claude Code Impact Lab, December 12, 2026. **Problem 4, Track B: mailed checks.**

**Live demo:** _[add the hosted link]_ · Sample data only: every donor and check is invented.

## In one line

Match each mailed check to a donor ID on the staff member's own computer, let Claude double-check it **without ever seeing a donor's name**, and hand staff a reviewed list they approve before anything is entered into Raiser's Edge.

## Who it's for

The **Development Coordinator** who matches holiday checks to donors and types them into Raiser's Edge. Accounting uses the batch totals to reconcile each deposit.

**Owner at the food bank:** _[name to confirm with MCFB staff]_. The food bank's rule: a tool counts as done only when a named staff member owns it.

## What it does

In the holiday season the mail brings dozens of checks a day, and one mailing brought 85. Today each one is matched to a donor by hand. The brief named the blocker: under the food bank's data rules, **donor names can't go into Claude, so AI couldn't help with this step**. This tool works inside that rule.

- **In:** two exports, the scanned check fields (`p4b_check_scans.csv`) and the donor file (`p2_constituents.csv`).
- **Matching, on this computer:** first the reply-slip barcode, then a donor ID printed on the slip, then the payer's name and ZIP code. Each match is checked against the donor's past gift amounts and the appeal.
- **Lanes:** each check lands in *Ready to enter*, *Check quickly* or *Needs a person*, with the evidence and a plain reason.
- **Claude's second opinion:** Claude sees only donor IDs, yes/no facts and notes with any name replaced by `[NAME]`. It can move a check to a stricter lane, never a looser one.
- **Review screen:** staff approve, pick another donor, or mark a new donor. A **"What Claude sees"** panel shows the exact data sent. Follow-ups such as monthly-giving interest, "less mail please", a new address, a tribute card or a restricted gift are listed with each check.
- **Out:** a CSV of approved checks, with **donor IDs only, no names**, to key in or import into Raiser's Edge, plus a CSV of checks that need a new donor record. Nothing writes into Raiser's Edge.

## How to try it

**Hosted:** open the live demo link above. Decisions stay in your browser.

**Locally** (Python 3.11+ and Node 20+):

```bash
# 1. Get the sample data (the Impact Lab repo) next to this one
git clone https://github.com/Houston-Claude-Community/impact-labs-december-2026 ../impact-labs-december-2026

# 2. Optional: rebuild the data. The JSON is already committed, so the screen works without this.
#    Note: --no-claude rewrites the file without Claude's reviews. Use the full run to keep them.
python3 -m venv .venv                                                     # a private Python for this project (git-ignored)
.venv/bin/pip install anthropic pydantic                                  # only needed for the Claude step
[ -f .env ] && set -a && . ./.env && set +a                               # loads ANTHROPIC_API_KEY from a git-ignored .env, if you made one
.venv/bin/python tools/run_all.py ../impact-labs-december-2026/data               # match + Claude review + score
.venv/bin/python tools/run_all.py ../impact-labs-december-2026/data --no-claude   # match + score only

# 3. Start the screen
cd frontend
npm install
npm run dev
```

Keys: `J`/`K` move, `A` approve, `N` new donor, `S` skip, `R` read aloud, `U` undo. They can be turned off in Settings. On a phone, tap a check, then use the buttons.

**A 2-minute path:** batch B1 → **Ready to enter** → approve a check → **Needs a person** → open a check, then expand **What Claude sees** → **Approved CSV**.

## Scanning checks with a phone

**Scan checks** (top right, or `/#scan`):

1. Pick the deposit batch, or **+ Add a new batch** (name defaults to the next `B<n>`, date to today).
2. Photograph the check and its reply slip (or tick "No reply slip"). **Read with Claude** fills in every field.
3. Fix anything highlighted, tick that you checked the amount, and **Save**. The check gets the next `SCAN-xxxx` number, the matcher runs, and it lands in its lane on the review screen with its photos.

The review screen shows the check and slip photos for every check (the sample checks use `dummy-checks/images/`).

- **Where scans go:** `scans/` at the repo root, gitignored because real scans hold names and check images. `scans.json` is the record, `scanned_checks.csv` has the `p4b_check_scans.csv` columns, `images/` holds the photos, and `review/checks_review.json` is what the review screen shows once anything is scanned. The committed sample file is never rewritten. Delete `scans/` to start over.
- **Settings** (shell or `.env`): `ANTHROPIC_API_KEY` (or `ant auth login`); `MCFB_DATA_DIR`, the folder with the donor file (default `../impact-labs-december-2026/data`); `MCFB_SCANS_ONLY=1` to leave out the 120 sample checks and start from an empty list, numbered from `SCAN-0001`; `CLAUDE_MODEL` (default `claude-opus-5-5`). Restart `npm run dev` after changing them.
- The key stays in the dev server process (`frontend/server/`), never in the browser.
- On a phone: run `npm run dev -- --host`, then open the Network URL Vite prints, on the same Wi-Fi. The photo button opens the back camera.
- To try it without a camera, choose images from `dummy-checks/images/`.

This assumes, as agreed at the Impact Lab, that check images may go to Claude.

## What's real and what's faked

- **Faked:** every donor and check is invented Impact Lab sample data. The scans are made-up fields, not real check images. The images in `dummy-checks/` are drawn from those fields for camera testing.
- **Real:** the matching rules, the name masking, the privacy guards, the review flow and the CSV export. It's all tested end to end in a headless browser.
- **Real Claude output:** `claude-opus-5-5` reviewed **all 120 checks** through `tools/claude_review.py`, run by `tools/run_all.py` on the current matcher. `output/sent_to_claude.json` is exactly what was sent, and it contains no names.
- **Camera scanning** (`/#scan`) is built and tested end to end with the live API on the dummy checks. It sends check photos to Claude, on the assumption agreed at the Impact Lab (see *Scanning checks with a phone*). The CSV columns haven't been checked against Raiser's Edge's import format yet.
- **Known limit:** a name written in a note that appears in neither the donor file nor the payer line would not be masked. The name scan before sending catches names from the donor file, not every name in the world.

## How it works

1. **Local matching** (`tools/make_mock_data.py`, standard library only) reads the two exports on the staff member's computer. It proposes a donor ID with evidence chips (barcode, ZIP code, amount, appeal) and picks a lane:
   - A name match needs the **same words**, ignoring titles and initials.
   - A different ZIP code, or two donors with the same name, goes to a person.
   - A name that's only *spelled* similarly is listed as a near miss, never proposed.
2. **No-names packets:** for each check it builds a small packet holding candidate donor IDs, name similarity scores, yes/no facts, and slip and memo notes with every donor-name word replaced by `[NAME]`.
3. **Claude review** (`tools/claude_review.py`, called by `tools/run_all.py`). It sends packets in batches of 20 and gets structured answers back. Before every send, a guard checks the packet against every word in every donor name and printed payer name. **If one appears, nothing is sent.** Claude returns a confidence, a one-sentence reason and suggested follow-up actions. Every packet sent is logged for audit. `tools/ask_claude.py` is a standard-library alternative with two extra layers: a field allowlist and a tamper-evident (hash-chained) log. In its first live test it answered 4 of 5 checks, so `claude_review.py` is the one we run today.
4. **Review screen** (`frontend/`, React): a person makes every decision. The export holds donor IDs only.
5. **A guard on Claude Code itself:** `.claude/settings.json` stops Claude Code from opening the files that hold names, so even the developers' AI assistant works from the no-names packets.

## How well it matches

Scored against the Impact Lab's answer key for all 120 sample checks, after the matcher and Claude's review:

| Confidence | Lane | Checks | Handled right |
|---|---|---|---|
| High | Ready to enter | 31 | **31**: right donor |
| Medium | Check quickly | 53 | **53**: right donor |
| Low | Needs a person | 36 | 21: 7 right donor, plus 14 first-time donors correctly shown as "no match" |
| **All** | | **120** | **105 (88%)** |

- **Every check in Ready or Check quickly was right (84 of 84).** All 15 mistakes land in *Needs a person*.
- Claude can only make a check more cautious. It moved a few correct checks to a stricter lane, and none the other way.
- The amount and appeal were right on all 120.
- The first version scored 91/120 because it matched first-time donors to lookalikes. The fix was the general "same words" rule above, not a fit to the answer key.

Claude's lane choices vary a little between runs (a fresh-clone run gave Check quickly 51 and Needs a person 38). The 105 right and 0 wrong outside *Needs a person* held on every run.

Re-run: `python3 tools/score.py ../impact-labs-december-2026/data`. The answer key isn't in this repo.

## Accessibility and phones

- **Settings** (top right): read aloud with **on-device voices only**, so check details never go to an online speech service. There are also text size, high contrast, dark mode and reduce motion, and single-key shortcuts can be turned off (WCAG 2.1.4).
- **Keyboard only:** a skip link, arrow keys through the list, focus that follows each decision, and decisions announced to screen readers.
- **Phones and tablets:** the list and an open check each take the full screen, with Approve, New donor and Skip pinned at the bottom as large tap targets.
- **axe-core, WCAG 2.2 AA: 0 violations** on desktop (light, dark, high contrast with large text), phone and tablet.

## What the food bank would need to use this

- **An agreed list of what data the tool may see.** The brief requires one for any real version. This design needs donor IDs and giving history on the staff computer, and sends Claude only the no-names packet shown in the app.
- **Two exports:** the donor file from Raiser's Edge (ID, name, ZIP code, gift history) refreshed before each mail season, and the scanned check fields from whatever scanner the bank uses. **No check images and no bank numbers.**
- **A named owner** in Development, and someone in Accounting to reconcile batch totals.
- **The Raiser's Edge gift import format,** so the approved CSV's columns match it exactly. Today it's meant to be keyed in, or mapped once in RE's import tool.
- **A Claude API key under the food bank's own account,** kept in an environment variable or a git-ignored `.env` file. The screen also works without it, using rule-based reasons only.

## What we'd build next

1. **Pilot on one real deposit batch** with the food bank's agreed data list. Measure the minutes saved and the matches staff overrode (`changed_from_proposed` in the export).
2. **Scanning on real mail:** the camera flow is built for dummy checks. Next is a real deposit batch, Claude's review of scanned checks, and editing or removing a saved scan.
3. **A Raiser's Edge import template** generated straight from the approved CSV.
4. **One Claude script:** `ask_claude.py`'s allowlist and tamper-evident log inside `claude_review.py`'s batching.

## Team

- **Adair Rivera:** review screen, accessibility and phone layout, matching rules and answer-key scoring _[confirm wording]_
- **Alhassane Samassekou:** Claude review step, one-command runner, scoring _[confirm wording]_
- _[name] (@createnexxusvision):_ Claude call with the no-names guard, audit log, Claude Code hook
- _[name] (@iamkamsy):_ _[role]_
- _[name] (@RamRiv):_ _[role]_
- _[add anyone else]_

## For developers

- **Data contract:** `frontend/src/lib/types.ts`. Anything that writes `frontend/public/data/checks_review.json` in that shape works.
- **`tools/ask_claude.py`:**
  - `--dry-run` prints exactly what would be sent, with no key and no network.
  - `--verify-log` checks the hash-chained audit log.
  - `--lanes` and `--limit` narrow the run.
  - `--model` sets the model, default `claude-sonnet-5-5`.
- **The Claude Code privacy hook** runs `tools/hooks/guard_raw_files.py` with whichever of `python3`, `python` or `py` works, including on Windows. If no Python is found, it blocks the tool call rather than letting it through.
- **Hosting:** `cd frontend && npm run build` writes a static site to `frontend/dist/` that works from any URL or subfolder.

## Rules we built inside

- A person approves every match. Bulk approval asks for confirmation first.
- Exports carry donor IDs, never names. Names appear only on the staff member's screen (shown by default, with a "Hide names" toggle), never in exports or anything sent to Claude.
- No bank numbers anywhere. Check images appear only in the scanning flow, kept in the git-ignored `scans/` folder.
- No API keys in the repo. Use an environment variable or a git-ignored `.env`.
- The Impact Lab answer keys are not in this repo.
