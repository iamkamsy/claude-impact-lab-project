# ReviewMe: mailed check review for the Montgomery County Food Bank

![ReviewMe for the Montgomery County Food Bank: match each mailed check to a donor ID](docs/banner.png)

Houston Claude Code Impact Lab, December 12, 2026. **Problem 4, Track B: mailed checks.**

**Live demo:** [https://claude-impact-lab-project.vercel.app](https://claude-impact-lab-project.vercel.app/) · scan dummy checks and review them; it opens on the checks scanned so far. Every donor and check is invented.

**Demo video (63 s):** [watch on Google Drive](https://drive.google.com/file/d/1ODgzDGPouFQhfs6WAE-jVIbW_R4ddOO0/view?usp=drive_link) (copy in the repo: [docs/demo/mcfb_camera_demo.mp4](docs/demo/mcfb_camera_demo.mp4)) · one dummy check photographed on a phone, read by Claude, matched to the right donor and approved. Subtitles and narration are next to it. Recorded on the local app with invented sample data; the voice is generated.

**LinkedIn:**
[www.linkedin.com/in/adairrivera](https://www.linkedin.com/in/adairrivera)
[www.linkedin.com/in/dannyarzu](https://www.linkedin.com/in/dannyarzu)
[www.linkedin.com/in/kamsy-ihejika/](https://www.linkedin.com/in/kamsy-ihejika/)
[www.linkedin.com/in/asamassekou](https://www.linkedin.com/in/asamassekou)
[www.linkedin.com/in/qianasellers](https://www.linkedin.com/in/qianasellers)

## In one line

Photograph each mailed check, let Claude read it, match it to a donor ID against the donor file, and hand staff a reviewed list they approve before anything is entered into Raiser's Edge.

## Who it's for

The **Development Coordinator** who matches holiday checks to donors and types them into Raiser's Edge. Accounting uses the batch totals to reconcile each deposit.

**Owner at the food bank:** _[name to confirm with MCFB staff]_. The food bank's rule: a tool counts as done only when a named staff member owns it.

## What it does

In the holiday season the mail brings dozens of checks a day, and one mailing brought 85. Today each one is matched to a donor by hand.

- **Scan:** photograph the check front, the back, and the reply slip if one came back. Claude reads the fields; a person confirms them.
- **Matching (server code, not AI):** first the reply-slip barcode, then a donor ID printed on the slip, then the payer's name and ZIP code. Each match is checked against the donor's past gift amounts and the appeal. The donor file lives in Supabase, loaded from the Impact Lab's invented sample export.
- **Lanes:** each check lands in *Ready to enter*, *Check quickly* or *Needs a person*, with the evidence and a plain reason.
- **Review screen:** staff approve, pick another donor, or mark a new donor. Follow-ups such as monthly-giving interest, "less mail please", a new address, a tribute card or a restricted gift are listed with each check.
- **Out:** the **Approved** menu downloads the approved checks as a CSV file or an Excel workbook, with **donor IDs only, no names**, to key in or import into Raiser's Edge. **New donors CSV** lists checks that need a new donor record. The Excel workbook holds both lists as two sheets. Nothing writes into Raiser's Edge.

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

**Hosting** uses a Vercel project with Root Directory `frontend` and the same three environment variables. The server functions live in `frontend/api/` and the database schema is `supabase/schema.sql`. The API has no login: anyone who can reach the demo can use it, so only load sample data.

Keys: `J`/`K` move, `A` approve, `N` new donor, `S` skip, `R` read aloud, `U` undo. They can be turned off in Settings. On a phone, tap a check, then use the buttons.

**A 2-minute path:** **Scan checks** → **+ Add a new batch** → photograph a dummy check and its slip → **Read with Claude** → confirm → **Save** → **Back to review** → open the check in its lane → approve → **Approved** → **CSV file**.

## Scanning checks with a phone

**Scan checks** (top right, or `/#scan`):

1. Pick the deposit batch, or **+ Add a new batch** (name defaults to the next `B<n>`, date to today).
2. Photograph the check front and back, and its reply slip (or tick "No reply slip came with this check"). **Read with Claude** fills in every field.
3. Fix anything highlighted, tick that you checked the amount against the paper check, and **Save**. The check gets the next `SCAN-xxxx` number, the matcher runs, and it lands in its lane on the review screen with its photos.

- **Where scans go.** The Supabase `scans` table stores the `p4b_check_scans.csv` fields, and the private `check-images` bucket holds the photos. The app API reads both with the server's Supabase key. Matching runs each time the review screen loads (`frontend/server/match.ts`), so a new donor export applies at once. To start over from `SCAN-0001`, empty the table and bucket and run `truncate scans restart identity` in the SQL editor.
- **Settings** include the three variables above and `CLAUDE_MODEL` (default `claude-opus-5-5`). Set them in Vercel or in `.env` for local development. Restart `npm run dev` after changing them.
- The keys stay on the server (`frontend/api/`, `frontend/server/`), never in the browser.
- On a phone: open the Vercel address, or run `npm run dev -- --host` and open the Network URL Vite prints, on the same Wi-Fi. The photo button opens the back camera.
- To try it without a camera, choose images from `dummy-checks/images/`.

The full check photos go to Claude, as agreed at the Impact Lab: that includes the printed name, address and bank numbers on the check. See `docs/technical-overview.md` for what that means and how it could be reduced.

**Start over** (right end of the totals line, once something is decided) clears every decision, for a fresh demo. The totals line reconciles for Accounting: approved + new donors + left adds up to the batch total. A skipped check stays in its tab until someone decides.

## What's real and what's faked

- **Faked:** every donor and check is invented Impact Lab sample data. The checks we scan are the printed images in `dummy-checks/`, drawn from the Impact Lab's sample check fields. No check data is committed: the app starts empty.
- **Real:** Claude reading the photos, the matching rules, the review flow and the CSV and Excel exports, running on Vercel and Supabase.
- **Real Claude output, offline:** `claude-opus-5-5` reviewed **all 120 sample checks** through `tools/claude_review.py` (the results in *How well it matches*). That second-opinion review runs only through the offline tools; the hosted app doesn't call it.
- The export columns haven't been checked against Raiser's Edge's import format yet.

## How it works

1. **Read** (`frontend/server/readCheck.ts`): Claude gets the photos and returns the check fields as structured output, plus the fields it was unsure of and anything a person should check (for example a blank endorsement).
2. **Save** (`frontend/api/scans.ts`): the confirmed fields go into the `scans` table and the photos into the `check-images` bucket. If a photo upload fails, nothing is saved.
3. **Match** (`frontend/server/match.ts`): proposes a donor ID with evidence chips (barcode, ZIP code, amount, appeal) and picks a lane:
   - A name match needs the **same words**, ignoring titles and initials.
   - A different ZIP code, or two donors with the same name, goes to a person.
   - A name that's only *spelled* similarly is listed as a near miss, never proposed.
4. **Review screen** (`frontend/`, React): a person makes every decision. Decisions are kept in the browser. The exports hold donor IDs only.
5. **Offline second opinion** (`tools/run_all.py` → `tools/make_mock_data.py`, `tools/claude_review.py`): builds a no-names packet per check (candidate donor IDs, name similarity scores, yes/no facts, and notes with every donor-name word replaced by `[NAME]`) and asks Claude about it in batches of 20. Three layers run before anything leaves the computer:
   - **Allowlist:** a packet may carry only known fields. An extra field such as `display_name` stops the send.
   - **Name scan:** every word is checked against every donor name and printed payer name. **One hit and nothing is sent.**
   - **Local log:** each packet sent is fingerprinted into a hash-chained file, `tools/out/claude_sent_log.jsonl`, and the readable packets are saved to `scans/sent_to_claude.json`.

   Claude can move a check to a stricter lane, never a looser one. The allowlist and the log live in `tools/ask_claude.py`, and `claude_review.py` imports them.
6. **A guard on Claude Code itself:** `.claude/settings.json` stops Claude Code from opening the files that hold names, so the developers' AI assistant works from the no-names packets.

## How well it matches

Scored with the offline pipeline (matcher plus Claude's second opinion) against the Impact Lab's answer key for all 120 sample checks:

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

Claude's lane choices vary a little between runs (a fresh-clone run gave Check quickly 51 and Needs a person 38). The 105 right and 0 wrong outside *Needs a person* held on every run. The hosted app uses the same matcher without the Claude step, so it hasn't been scored on its own.

Re-run on the sample checks: `python3 tools/make_mock_data.py ../impact-labs-december-2026/data <out folder>`, then `python3 tools/score.py ../impact-labs-december-2026/data <out folder>`. Scanned checks get their own SCAN numbers, so they can't be scored this way. The answer key isn't in this repo.

## Accessibility and phones

- **Settings** (top right): read aloud with **on-device voices only**, so check details never go to an online speech service. There are also text size, high contrast, light/dark/system theme and reduce motion, and single-key shortcuts can be turned off (WCAG 2.1.4).
- **Keyboard only:** a skip link, arrow keys through the list, focus that follows each decision, and decisions announced to screen readers.
- **Phones and tablets:** the list and an open check each take the full screen, with Approve, New donor and Skip pinned at the bottom as large tap targets.
- **axe-core, WCAG 2.2 AA:** 0 violations on desktop (light, dark, high contrast with large text), phone and tablet, measured before the ReviewMe header changes.

## What the food bank would need to use this

- **An agreed list of what data the tool may see.** The brief requires one for any real version. Today the full check photos go to Claude; see `docs/technical-overview.md` for a design that sends less.
- **The donor file from Raiser's Edge** (ID, name, ZIP code, gift history), refreshed before each mail season and loaded with `tools/load_donors.py`.
- **A login in front of the app** before any real data goes in.
- **A named owner** in Development, and someone in Accounting to reconcile batch totals.
- **The Raiser's Edge gift import format,** so the approved export's columns match it exactly. Today it's meant to be keyed in, or mapped once in RE's import tool.
- **A Claude API key under the food bank's own account,** kept in Vercel's environment variables or a git-ignored `.env` file.

## What we'd build next

1. **Pilot on one real deposit batch** with the food bank's agreed data list. Measure the minutes saved and the matches staff overrode (`changed_from_proposed` in the export).
2. **Scanning on real mail:** the camera flow is built for dummy checks. Next is a real deposit batch, Claude's review of every scanned check without a button press, and editing or removing a saved scan.
3. **A Raiser's Edge import template** generated straight from the approved export.
4. **Decisions saved in Supabase** instead of the browser, so staff can share a batch.

The full list, with the privacy and security items, is in `docs/technical-overview.md`.

## Team

- **Adair Rivera:** review screen, accessibility and phone layout, matching rules and answer-key scoring _[confirm wording]_
- **Alhassane Samassekou:** Claude review step, one-command runner, scoring _[confirm wording]_
- _[name] (@createnexxusvision):_ Claude call with the no-names guard, audit log, Claude Code hook
- _[name] (@iamkamsy):_ _[role]_
- _[name] (@RamRiv):_ _[role]_
- _[name] (@qiqisell22):_ presenter and communications: demo video and script, plain-language flag wording, submission copy (see `docs/presenter-comms.md`)
- _[add anyone else]_

## For developers

- **Technical deep dive:** `docs/technical-overview.md`.
- **Data contract:** `frontend/src/lib/types.ts`. `GET /api/review` serves it (an empty list before the first scan). `frontend/server/match.ts` is a port of the checks half of `tools/make_mock_data.py`; `node tools/check_matcher.mjs ../impact-labs-december-2026/data` fails if the two ever disagree.
- **`tools/ask_claude.py`** (standalone version of the offline Claude step, not used by `run_all.py`):
  - `--dry-run` prints exactly what would be sent, with no key and no network.
  - `--verify-log` checks the hash-chained local log.
  - `--lanes` and `--limit` narrow the run.
  - `--model` sets the model, default `claude-sonnet-5-5`.
- **The Claude Code privacy hook** runs `tools/hooks/guard_raw_files.py` with whichever of `python3`, `python` or `py` works, including on Windows. If no Python is found, it blocks the tool call rather than letting it through.
- **Claude's second-opinion review** (`tools/run_all.py`, `tools/claude_review.py`) works on local files only (the `scans/` folder). It isn't wired into the hosted app, so hosted checks show no "Claude's read".

## Rules we built inside

- A person approves every match. Bulk approval asks for confirmation first.
- Exports carry donor IDs, never names.
- The offline Claude review sends only no-names packets. The scan step is different: it sends the full check photos to Claude.
- Check photos, which show bank numbers, are stored only in the private Supabase `check-images` bucket and served through the app API.
- No API keys in the repo. Use an environment variable or a git-ignored `.env`.
- The Impact Lab answer keys are not in this repo.
