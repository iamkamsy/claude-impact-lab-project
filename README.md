# Mailed checks review: Montgomery County Food Bank

![Mailed checks review for the Montgomery County Food Bank: match each mailed check to a donor ID, with Claude double-checking without seeing donor names](docs/banner.png)

Houston Claude Code Impact Lab, December 12, 2026. **Problem 4, Track B: mailed checks.**

**Live demo:** [https://claude-impact-lab-project.vercel.app](https://claude-impact-lab-project.vercel.app/) · scan dummy checks and review them; it opens on the checks scanned so far. Every donor and check is invented.

**Demo video (63 s):** [watch on Google Drive](https://drive.google.com/file/d/1ODgzDGPouFQhfs6WAE-jVIbW_R4ddOO0/view?usp=drive_link) (copy in the repo: [docs/demo/mcfb_camera_demo.mp4](docs/demo/mcfb_camera_demo.mp4)) · one dummy check photographed on a phone, read by Claude, matched to the right donor and approved. Subtitles and narration are next to it. Recorded on the local app with invented sample data; the voice is generated.

**LinkedIn:**
www.linkedin.com/in/adairrivera
www.linkedin.com/in/dannyarzu
www.linkedin.com/in/kamsy-ihejika/
www.linkedin.com/in/asamassekou
www.linkedin.com/in/qianasellers

**Camera scanning** runs locally (see *How to try it*): that version starts empty, and we scan the printed dummy checks live.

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
- **Out:** a CSV of approved checks, with **donor IDs only, no names**, to key in or import into Raiser's Edge, plus a CSV of checks that need a new donor record. The **Excel** button downloads the same two lists as one workbook (two sheets) to save in OneDrive or SharePoint. Nothing writes into Raiser's Edge.

## How to try it

The app starts with **no checks**. You fill it by scanning: the printed dummy checks in `dummy-checks/images/` are what we scan for the demo. Scans, photos and the donor file live in Supabase; the app is hosted on Vercel, and `npm run dev` runs the same code locally (Node 22+, Python 3.11+ for the donor loader):

```bash
# 1. Settings, in a git-ignored .env at the repo root:
#    ANTHROPIC_API_KEY=...
#    SUPABASE_URL=https://<project>.supabase.co
#    SUPABASE_SECRET_KEY=sb_secret_...   (Supabase dashboard: Project Settings > API Keys > Secret keys)

# 2. Load the donor file into Supabase: once, and again whenever a new export comes in
git clone https://github.com/Houston-Claude-Community/impact-labs-december-2026 ../impact-labs-december-2026
python tools/load_donors.py ../impact-labs-december-2026/data

# 3. Start the app
cd frontend
npm install
npm run dev
```

**Hosting** uses a Vercel project with Root Directory `frontend` and the same three environment variables. The server functions live in `frontend/api/` and the database schema is `supabase/schema.sql`. Anyone who can reach the demo can use it, so only load sample data.

Keys: `J`/`K` move, `A` approve, `N` new donor, `S` skip, `R` read aloud, `U` undo. They can be turned off in Settings. On a phone, tap a check, then use the buttons.

**A 2-minute path:** **Scan checks** → add batch B1 → photograph a dummy check and its slip → **Read with Claude** → confirm → **Save** → **Back to review** → open the check in its lane → approve → **Approved CSV**.

## Scanning checks with a phone

**Scan checks** (top right, or `/#scan`):

1. Pick the deposit batch, or **+ Add a new batch** (name defaults to the next `B<n>`, date to today).
2. Photograph the check and its reply slip (or tick "No reply slip"). **Read with Claude** fills in every field.
3. Fix anything highlighted, tick that you checked the amount, and **Save**. The check gets the next `SCAN-xxxx` number, the matcher runs, and it lands in its lane on the review screen with its photos.

The review screen shows the check and slip photos for every check.

- **Where scans go.** The Supabase `scans` table stores the `p4b_check_scans.csv` fields, and the private `check-images` bucket holds photos. The app API reads both with the server's Supabase key. Matching runs each time the review screen loads (`frontend/server/match.ts`), so a new donor export applies at once. To start over from `SCAN-0001`, empty the table and bucket and run `truncate scans restart identity` in the SQL editor.
- **Settings** include the three variables above and `CLAUDE_MODEL` (default `claude-opus-5-5`). Set them in Vercel or in `.env` for local development. Restart `npm run dev` after changing them.
- The keys stay on the server (`frontend/api/`, `frontend/server/`), never in the browser.
- On a phone: open the Vercel address, or run `npm run dev -- --host` and open the Network URL Vite prints, on the same Wi-Fi. The photo button opens the back camera.
- To try it without a camera, choose images from `dummy-checks/images/`.

This assumes, as agreed at the Impact Lab, that check images may go to Claude.

**Start over** (right end of the totals line) clears every decision, for a fresh demo. The totals line reconciles for Accounting: approved + new donors + left adds up to the batch total. A skipped check stays in its tab until someone decides.

## What's real and what's faked

- **Faked:** every donor and check is invented Impact Lab sample data. The checks we scan are the printed images in `dummy-checks/`, drawn from the Impact Lab's sample check fields. No check data is committed: the app starts empty.
- **Real:** the matching rules, the name masking, the privacy guards, the review flow and the CSV export. It's all tested end to end in a headless browser.
- **Real Claude output:** `claude-opus-5-5` reviewed **all 120 sample checks** through `tools/claude_review.py` (the results in *How well it matches*). `tools/run_all.py` now runs the same review over scanned checks and logs exactly what was sent to `scans/sent_to_claude.json`, with no names.
- **Camera scanning** (`/#scan`) is built and tested end to end with the live API on the dummy checks. It sends check photos to Claude, on the assumption agreed at the Impact Lab (see *Scanning checks with a phone*). The CSV columns haven't been checked against Raiser's Edge's import format yet.
- **Known limit:** a name written in a note that appears in neither the donor file nor the payer line would not be masked. The name scan before sending catches names from the donor file, not every name in the world.

## How it works

1. **Local matching** (`tools/make_mock_data.py`, standard library only) reads the two exports on the staff member's computer. It proposes a donor ID with evidence chips (barcode, ZIP code, amount, appeal) and picks a lane:
   - A name match needs the **same words**, ignoring titles and initials.
   - A different ZIP code, or two donors with the same name, goes to a person.
   - A name that's only *spelled* similarly is listed as a near miss, never proposed.
2. **No-names packets:** for each check it builds a small packet holding candidate donor IDs, name similarity scores, yes/no facts, and slip and memo notes with every donor-name word replaced by `[NAME]`.
3. **Claude review** (`tools/claude_review.py`, called by `tools/run_all.py`). It sends packets in batches of 20 and gets structured answers back. Three layers run before anything leaves the computer:
   - **Allowlist:** a packet may carry only known fields. An extra field such as `display_name` stops the send.
   - **Name scan:** every word is checked against every donor name and printed payer name. **One hit and nothing is sent.**
   - **Audit:** each packet sent goes into a tamper-evident (hash-chained) log, and the readable packets are saved to `scans/sent_to_claude.json`.

   Claude returns a confidence, a one-sentence reason and suggested follow-up actions. The allowlist and the log live in `tools/ask_claude.py`, a standalone standard-library version of the same step, and `claude_review.py` imports them. One pipeline, one set of guards.
4. **Review screen** (`frontend/`, React): a person makes every decision. The export holds donor IDs only.
   - **Ask Claude** (for a check with no Claude review yet, such as a new scan): the browser first checks the packet for any word from the names on that check (payer, proposed donor, look-alikes) and blocks it if one appears. Then it sends only the packet to the team's AWS Lambda (`backend/lambda_handler.py`). The Lambda accepts only the allowed fields in their fixed formats, logs a hash of the packet to a tamper-evident table (`backend/schema.sql`), then asks Claude. Claude's answer is advice: it doesn't move the check, and the screen warns when Claude is less sure than the tab. The answer is kept in the browser and included in the export's `claude_confidence` column.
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

Re-run on the sample checks: `python3 tools/make_mock_data.py ../impact-labs-december-2026/data <out folder>`, then `python3 tools/score.py ../impact-labs-december-2026/data <out folder>`. Scanned checks get their own SCAN numbers, so they can't be scored this way. The answer key isn't in this repo.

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
2. **Scanning on real mail:** the camera flow is built for dummy checks. Next is a real deposit batch, Claude's review of every scanned check without a button press, and editing or removing a saved scan.
3. **A Raiser's Edge import template** generated straight from the approved CSV.
4. **A hosted version** so staff don't need Python. The AWS Lambda in `backend/` (allowlist, field formats, audit log) already answers the Ask Claude button. Before it runs for real: put a login or a rate limit in front of it (its address is public), cap its concurrency, add a budget alert and rotate the key after today. The donor-name scan stays on the staff computer.

## Team

- **Adair Rivera:** review screen, accessibility and phone layout, matching rules and answer-key scoring _[confirm wording]_
- **Alhassane Samassekou:** Claude review step, one-command runner, scoring _[confirm wording]_
- _[name] (@createnexxusvision):_ Claude call with the no-names guard, audit log, Claude Code hook
- _[name] (@iamkamsy):_ _[role]_
- _[name] (@RamRiv):_ _[role]_
- _[name] (@qiqisell22):_ presenter and communications: demo video and script, plain-language flag wording, submission copy (see `docs/presenter-comms.md`)
- _[add anyone else]_

## For developers

- **Data contract:** `frontend/src/lib/types.ts`. `GET /api/review` serves it (an empty list before the first scan). `frontend/server/match.ts` is a port of the checks half of `tools/make_mock_data.py`; `node tools/check_matcher.mjs ../impact-labs-december-2026/data` fails if the two ever disagree.
- **`tools/ask_claude.py`** (standalone version of the Claude step, not used by `run_all.py`):
  - `--dry-run` prints exactly what would be sent, with no key and no network.
  - `--verify-log` checks the hash-chained audit log.
  - `--lanes` and `--limit` narrow the run.
  - `--model` sets the model, default `claude-sonnet-5-5`.
- **The Claude Code privacy hook** runs `tools/hooks/guard_raw_files.py` with whichever of `python3`, `python` or `py` works, including on Windows. If no Python is found, it blocks the tool call rather than letting it through.
- **Claude's second-opinion review** (`tools/run_all.py`, `tools/claude_review.py`) still works on local files only. It isn't wired into the hosted app yet, so hosted checks show no "Claude's read".

## Rules we built inside

- A person approves every match. Bulk approval asks for confirmation first.
- Exports carry donor IDs, never names. Names appear only on the staff member's screen, never in exports or anything sent to Claude.
- No bank numbers anywhere. Check images appear only in the scanning flow, kept in the git-ignored `scans/` folder.
- No API keys in the repo. Use an environment variable or a git-ignored `.env`.
- The Impact Lab answer keys are not in this repo.
