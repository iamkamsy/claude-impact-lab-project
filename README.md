# Mailed checks review: Montgomery County Food Bank

Houston Claude Code Impact Lab, December 12, 2026. **Problem 4, Track B: mailed checks.**

In the holiday season the mail brings dozens of checks a day. A Development Coordinator matches each one to a donor by hand and types it into Raiser's Edge. Under the food bank's data rules, donor names can't go into Claude. This tool **matches checks to donor IDs on the staff member's computer**, sends Claude only IDs, scores and masked notes, and lets a person approve every match.

**Who it's for:** the Development Coordinator, with Accounting reconciling batch totals.

## What it does today

- **In:** scanned check fields (`p4b_check_scans.csv`) and the donor file (`p2_constituents.csv`), both exports.
- **Matching** (`tools/make_mock_data.py`): reply-slip barcode, then printed donor ID, then payer name + ZIP, checked against amount history and appeal. Each check lands in a lane: *Ready to enter*, *Check quickly* or *Needs a person*.
- **Review screen** (`frontend/`): evidence for each match, other similar donors, follow-ups (monthly interest, wants less mail, new address, tribute card, restricted gift), and a **"What Claude sees"** panel showing the exact no-names packet.
- **Out:** a CSV of approved checks, with **donor IDs only, no names**, to type or import into Raiser's Edge by hand, plus a CSV of checks that need a new donor record. Nothing writes into Raiser's Edge.

## Run it

You need Python 3.11+ and Node 20+.

```bash
# 1. Get the sample data (the Impact Lab repo) next to this one
git clone https://github.com/Houston-Claude-Community/impact-labs-december-2026 ../impact-labs-december-2026

# 2. Build the JSON the screen reads (already committed, so only rerun if the data or rules change)
python tools/make_mock_data.py ../impact-labs-december-2026/data frontend/public/data

# 3. Start the screen
cd frontend
npm install
npm run dev
```

Open the URL Vite prints. Keys: `J`/`K` move through the list, `A` approve, `N` new donor, `S` skip, `U` undo. Decisions stay in the browser (localStorage) until exported.

## For the backend

`frontend/src/lib/types.ts` is the contract. Anything that writes `frontend/public/data/checks_review.json` in that shape works. `tools/make_mock_data.py` is the reference implementation, standard library only. Fill `claude` on each check with `{confidence, reason, note_actions, model}` once Claude is asked, and the screen shows it.

## Asking Claude, with no names leaving the computer

`tools/ask_claude.py` fills the `claude` field on each check (`{confidence, reason, note_actions, model}`) so the review screen shows Claude's read. Three layers run before anything is sent:

1. **Allowlist:** a packet may carry only the fields in `ClaudePacket` (see `types.ts`). An extra field, such as a name, blocks the send.
2. **Name scan:** every word in the packet is checked against every word in every donor name and printed payer name. One hit blocks that check; it is listed and left for a person.
3. **Audit log:** each packet sent is fingerprinted into `tools/out/claude_sent_log.jsonl`, chained to the line before it. `--verify-log` shows if any line was edited later.

```bash
# See exactly what would be sent. No key, no network.
python tools/ask_claude.py --donors ../impact-labs-december-2026/data/p2_constituents.csv --dry-run

# Ask Claude for the "check quickly" and "needs a person" lanes (key from the environment only)
export ANTHROPIC_API_KEY=...
python tools/ask_claude.py --donors ../impact-labs-december-2026/data/p2_constituents.csv

# Confirm the audit log is intact
python tools/ask_claude.py --verify-log
```

Options: `--lanes ready,check,person`, `--limit 5` for a quick test, `--model` (default `claude-sonnet-5-5`, or set `CLAUDE_MODEL`). Standard library only.

### A guard for Claude Code itself

Claude Code sends a file's contents to the model when it reads it. `.claude/settings.json` runs `tools/hooks/guard_raw_files.py` before every read, search, edit or shell command, and blocks any that touch `p2_constituents.csv`, `p4b_check_scans.csv` or `checks_review.json` (it holds the names shown on staff screens). Running `tools/make_mock_data.py` or `tools/ask_claude.py` is allowed, because they read those files locally. Try it: ask Claude Code to open the donor file and watch it refuse.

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

## Accessibility

The **Settings** button (top right) holds the accessibility options. They're saved in the browser:

- **Read aloud:** "Read aloud" on each check (key `R`), or have each check read as it's selected. It uses **on-device voices only**, so check details are never sent to an online speech service. Names are read only when "Show names" is on.
- **Text size** (Normal, Large, Larger), **high contrast**, **dark mode** and **reduce motion**. The defaults follow the computer's own contrast and motion settings.
- **Single-key shortcuts can be turned off** (WCAG 2.1.4), for speech-input users or anyone who presses keys by accident.

**Phones and tablets:** under 1024px wide, the list and an open check each take the full screen. An open check has Back, Previous and Next at the top, and Approve, New donor and Skip pinned at the bottom as 44px tap targets. Nothing scrolls sideways at 390px wide, and shortcut hints are hidden on touch screens.

It works with a keyboard alone: there's a skip link, the check list is one Tab stop with arrow keys to move, focus moves to the next check after each decision, and decisions are announced to screen readers. Color is never the only signal: every chip and badge also has an icon or words. Scanned with axe-core against WCAG 2.2 AA: **0 violations** in light, dark, and high contrast with large text.

## How well it matches

We scored the matcher against the Impact Lab's answer key for all 120 sample checks, after building it:

| Confidence | Lane | Right donor |
|---|---|---|
| High | Ready to enter | 35 / 35 (100%) |
| Medium | Check quickly | 50 / 50 (100%) |
| Low | Needs a person | 20 / 35 (57%), all reviewed by a person |
| **All** | | **105 / 120 (88%)** |

- The amount to record and the appeal code were right on all 120 checks.
- **Every mistake lands in "Needs a person".** In 9 of the 15, the right donor is already listed on screen, one click away.
- 14 of 15 first-time donors were correctly shown as "no match".

The first version scored 91/120. It accepted names that were only *spelled* similarly, so it matched every first-time donor to a lookalike. The fix was a general rule, not a fit to the answer key: a name match needs the same words, ignoring titles and initials. A different ZIP code, or two donors with the same name, sends the check to a person.

To re-run the scoring (the answer key isn't in this repo):

```bash
python tools/score_against_answer_key.py ../impact-labs-december-2026/data/answer-keys/p4b_ANSWER_KEY_check_matches.csv frontend/public/data/checks_review.json -v
```

## What's real and what's faked

- **Faked:** every donor and check is invented sample data from the Impact Lab. The check images in `dummy-checks/` are drawn from those fields for camera testing, never real checks.
- **Real:** the matching rules, the name masking (every word that appears in a donor name or the payer line is replaced with `[NAME]`), the review flow and the CSV export.
- **Built, tested against a local stand-in for the API:** the Claude call (`tools/ask_claude.py`). Run it with a real key to fill the `claude` field; the committed JSON still has it empty.
- **Real:** camera scanning (`/#scan`), tested end to end with the live API on dummy checks.
- **Known limit:** a name in a handwritten note that is in neither the donor file nor the payer line would not be masked.

## Rules we built inside

- A person approves every match. Bulk approval asks for confirmation first.
- Exports carry donor IDs, never names.
- No API keys in the repo. Use an environment variable.
- The answer keys from the Impact Lab repo are not in this repo.
