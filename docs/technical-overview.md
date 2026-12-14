# ReviewMe: technical overview

A technical deep dive into ReviewMe, the mailed-check review app built for the Montgomery County Food Bank (MCFB) Development team at the Houston Claude Code Impact Lab, December 2026. Every statement here comes from the code in this repo on the `cleanup` branch. File paths are relative to the repo root.

**What it does.** Staff photograph each mailed check, plus its back and the reply slip if one came back. Claude reads the photos into fields, and a person confirms them. The server matches the check to a donor in the donor file and sorts it into a review lane. A person then approves the match, marks a new donor or skips. The export carries donor IDs only, ready to key into Raiser's Edge.

---

## 1. Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser (React + Vite SPA)"]
    Scan["ScanPage<br/>#scan"]
    Review["Review screen<br/>App.tsx"]
    LS[("localStorage<br/>decisions, settings,<br/>last batch, old Claude answers")]
  end
  subgraph Vercel["Vercel functions (frontend/api)"]
    RC["POST /api/read-check"]
    SV["POST /api/scans"]
    RV["GET /api/review"]
    CI["GET /api/check-image"]
  end
  subgraph Server["frontend/server (shared TS)"]
    readCheck["readCheck.ts"]
    match["match.ts (pure)"]
    scans["scans.ts (Supabase I/O)"]
  end
  subgraph Supabase
    T[("scans · donors · gifts · appeals")]
    B[("bucket: check-images")]
  end
  Claude(["Claude API"])
  Scan --> RC --> readCheck --> Claude
  Scan --> SV --> scans --> T & B
  SV --> match
  Review --> RV --> scans
  RV --> match
  Review --> CI --> scans
  Review <--> LS
```

### 1.1 Frontend: `frontend/src`

- **Stack:** React 19, Vite 8, TypeScript 7, Tailwind CSS 4, shadcn/ui components on top of `radix-ui`, `lucide-react` icons, `sonner` toasts and `zod` schemas (`frontend/package.json`).
- **One page, two views.** `App.tsx` shows `ScanPage` when the URL hash is `#scan` and the review screen otherwise. There is no router.
- **Review screen (`App.tsx`):**
  - Header: logo, title, batch picker, Scan checks, New donors CSV, the Approved download menu (CSV or Excel) and Settings.
  - Batch totals bar: approved, new donors and left, which add up to the deposit for Accounting to reconcile.
  - Four lane tabs: Ready to enter, Check quickly, Needs a person, Done.
  - Check list (`components/checks/CheckList.tsx`) and check detail (`components/checks/CheckDetail.tsx`).
- **Check detail:** photos, read fields, the proposed donor with evidence chips, "why a person should look" reasons, look-alike donors and the decision buttons. It also has `ClaudePacket.tsx`, which now shows only a Claude answer saved earlier in this browser, if there is one.
- **Data layer (`src/lib/data.ts`):**
  - `useChecks()` fetches `/api/review`.
  - `useDecisions()` keeps staff decisions in `localStorage` (`mcfb-check-decisions-v2`).
  - CSV and Excel exports, using a dependency-free `.xlsx` writer in `src/lib/xlsx.ts`.
- **Accessibility and ergonomics:**
  - A skip link and a polite live region that announces decisions.
  - Keyboard shortcuts: J/K move, A approve, N new donor, S skip, R read aloud, U undo.
  - Read-aloud using only the browser's local voices (`src/lib/speech.ts` filters to `localService` voices).
  - Text size, high contrast and reduce motion, saved in `localStorage` (`src/lib/settings.tsx`).

### 1.2 API: `frontend/api` (Vercel functions)

Each file exports a Web `Request → Response` handler through `route()` in `server/http.ts`. `route()` checks the HTTP method, returns JSON and turns errors into plain-English messages, including Anthropic auth, rate-limit and API errors.

| Route | File | What it does |
|---|---|---|
| `POST /api/read-check` | `api/read-check.ts` | Sends the photos to Claude and returns the fields for a person to confirm. |
| `POST /api/scans` | `api/scans.ts` | Validates the request with `zod`, saves the row and its JPEGs, runs the matcher on that one check, and returns its lane. |
| `GET /api/review` | `api/review.ts` | Loads every scan and the whole donor file, then runs `matchChecks`. |
| `GET /api/check-image?name=` | `api/check-image.ts` | Streams one photo from the private bucket. The name must match `SCAN-NNNN-(check\|back\|slip).jpg`. |

**Local development.** In local dev, `vite.config.ts` registers an `api-routes` plugin that loads the same `api/*.ts` files through Vite's SSR loader. `npm run dev` therefore runs the same server code as Vercel. Environment variables (`ANTHROPIC_*`, `CLAUDE_*`, `SUPABASE_*`) are read from `.env` at the repo root and in `frontend/`. They go only to `process.env`, never into the browser bundle.

### 1.3 Server modules: `frontend/server`

- **`readCheck.ts`:** the Claude vision call.
  - It uses `client.beta.messages.parse` with a `zod` output format (`ScanFields`) and `effort: 'medium'`.
  - The model is `CLAUDE_MODEL`, defaulting to `claude-opus-5-5`. Server-side fallback is on (`betas: ['server-side-fallback-2026-07-01']`, `fallbacks: 'default'`).
  - A long system prompt says field by field what to copy. It tells Claude to leave out bank routing and account numbers, to copy the amount in words even when it disagrees with the box, and to flag blank endorsements.
- **`scans.ts`:** all Supabase I/O.
  - It uses a server-only client with `SUPABASE_SECRET_KEY`.
  - `saveScan` is all-or-nothing: if a photo upload fails, it removes the uploaded photos and deletes the row.
  - Reads page through tables 1,000 rows at a time.
  - It also checks photo names before serving them.
- **`match.ts`:** the matcher, a pure function with no I/O (`matchChecks(scans, donorFile) → ChecksReview`).
  - It is a line-for-line port of the checks half of `tools/make_mock_data.py`. That includes Python's `round()` half-to-even rounding and `difflib.SequenceMatcher` with its autojunk rule.
  - `tools/check_matcher.mjs` runs both versions on the same checks and fails if any output differs.
- **`http.ts`:** `route()`, `readJson()` with a 4 MB body cap (Vercel's limit is 4.5 MB), and `HttpError`.

### 1.4 Data store: Supabase (`supabase/schema.sql`)

| Object | Contents |
|---|---|
| `scans` | One row per saved scan, with exactly the `p4b_check_scans.csv` columns. `scan_id` is generated by the database from an identity column (`SCAN-0001`, …). |
| `donors` | `constituent_id, display_name, constituent_type, zip, do_not_solicit`: the columns the matcher uses from a Raiser's Edge export. |
| `gifts` | `gift_id, constituent_id, amount, appeal_code`, indexed on `constituent_id`. |
| `appeals` | `appeal_code, appeal_name`. |
| bucket `check-images` | Private, JPEG only, 5 MB per file. Holds `SCAN-xxxx-check.jpg`, `-back.jpg` and `-slip.jpg`. |

- **Access.** Row-level security is on for all four tables, with no policies. Only the secret key, used by the API functions, can read or write them.
- **The donor file is the demo's stand-in CRM.** `tools/load_donors.py` fills `donors`, `gifts` and `appeals` from the Impact Lab's invented `p2_constituents.csv`, `p2_gifts.csv` and `p2_appeals.csv`. Each run replaces what was there.

### 1.5 Offline tools: `tools/`

| Script | Role |
|---|---|
| `make_mock_data.py` | The Python reference matcher. It reads the sample CSVs, plus scanned checks from `scans/scanned_checks.csv` if given, and writes `checks_review.json`. |
| `claude_review.py` | Batch Claude review of `checks_review.json` packets, 20 per batch. Claude can only move a check to a stricter lane. |
| `ask_claude.py` | A standard-library version of the same step. It owns the allowlist and the hash-chained log (`tools/out/claude_sent_log.jsonl`), and has `--dry-run` and `--verify-log`. |
| `run_all.py` | Runs `make_mock_data.py`, then `claude_review.py`, over the local `scans/` folder. |
| `score.py` | Scores a matcher run against the Impact Lab answer key. The key is not in the repo. |
| `check_matcher.mjs` | Checks that `server/match.ts` and `make_mock_data.py` give the same output. |
| `load_donors.py` | Loads the donor CSVs into Supabase and prints counts only. |
| `hooks/guard_raw_files.py` | The Claude Code privacy hook (see §4.3). |

---

## 2. End-to-end workflow

```mermaid
sequenceDiagram
  actor Staff
  participant UI as ScanPage
  participant API as Vercel API
  participant C as Claude
  participant DB as Supabase
  Staff->>UI: photograph front, back, slip
  UI->>UI: shrink to ≤1568px JPEG (q 0.85)
  UI->>API: POST /api/read-check (data URLs)
  API->>C: images + field prompt (structured output)
  C-->>API: fields + unsure[] + flags[]
  API-->>UI: fields
  Staff->>UI: confirm / fix fields (unsure ones highlighted)
  UI->>API: POST /api/scans (fields + JPEGs + batch)
  API->>DB: insert row → scan_id; upload photos
  API->>API: matchChecks([row], donor file)
  API-->>UI: scan_id + lane
  Staff->>UI: open review screen
  UI->>API: GET /api/review
  API->>DB: all scans + donors + gifts + appeals
  API-->>UI: ChecksReview (lanes, evidence, reasons)
  Staff->>UI: approve / new donor / skip (localStorage)
  Staff->>UI: export CSV / Excel (IDs only)
```

### 2.1 Capture (`components/scan/ScanPage.tsx`)

- The staff member picks an existing deposit batch or starts a new one. A new batch gets the next `B<n>` ID and today's date. The last choice is remembered in `localStorage` (`mcfb-scan-batch-v2`).
- Each photo comes from `<input type="file" accept="image/*" capture="environment">`. That opens the back camera on phones and a file picker on laptops.
- `shrink()` scales each photo so its longest side is at most 1568 px. That is the size Claude reads without resizing. The photo is then re-encoded as JPEG at quality 0.85.

### 2.2 Claude reads the check (`/api/read-check` → `server/readCheck.ts`)

- **What Claude is sent:** the front and back photos, each with a text label, and the slip photo or the line "No reply slip came with this check."
- **What comes back:** a `ScanFields` object (`src/lib/scanFields.ts`):
  - check number and check date
  - amount in the box and amount in words
  - payer name as printed, and payer ZIP
  - memo line
  - reply slip present, its appeal code, printed donor ID, barcode text and handwritten note
  - `unsure[]`: the field names that were hard to read
  - `flags[]`: plain sentences for a person to check
- A refusal or a missing structured output becomes a clear error, so the person can type the fields by hand.

### 2.3 Confirm and save (`/api/scans`)

- The scan page shows every field in an editable input. Fields Claude was unsure about are highlighted, and its flags appear above them.
- Saving sends the confirmed fields with the JPEGs.
- `SaveRequest` (zod) checks the batch ID (`[A-Za-z0-9_-]{1,30}`) and the deposit date (`YYYY-MM-DD`), and removes `unsure` and `flags` before saving.
- The server accepts only JPEG photos. It inserts the row, uploads the photos, then matches that single check so the page can say which lane it landed in. If matching fails, the scan is still saved and the page shows a warning.

### 2.4 Matching (`server/match.ts`)

For each scan, the matcher works through these steps:

1. **Barcode.** The slip's barcode text, with surrounding `*` removed and split on `|`, is looked up as a donor ID.
2. **Printed ID.** If there is no barcode match, the ID printed on the slip is looked up.
3. **Name.** If there is still no match, every donor is scored on the name:
   - `nameScore` is the higher of word overlap and a `SequenceMatcher` ratio, after removing stop words (`mr`, `family`, `trust`, `church`, …).
   - Donors scoring under 0.5 are dropped.
   - A donor counts as a **strong** match only when `namesAgree`: every word of the shorter name appears in the other. Similar spelling alone only makes a **near miss**.
   - Matches are ranked by same ZIP, then gave to this appeal before, then score, then ID.
   - The top strong match is proposed. If the top two strong matches can't be told apart by ZIP, the match is **ambiguous**.
   - Up to three other strong or near-miss donors are kept as "Other donors who look similar".
4. **Amounts.** The two amount fields are compared. If they differ by more than half a cent, that's a mismatch, and the reason says to record the written amount.
5. **Evidence chips** for the proposed donor:
   - how it was found: barcode, printed ID, or name (close, partial or different)
   - ZIP code: same as the donor record, or not
   - amount: within 0.5× the donor's smallest past gift and 2× their largest
   - appeal name
   - do not solicit
6. **Lane:**
   - **Ready to enter:** found by barcode or printed ID, with no failed evidence and no amount mismatch.
   - **Needs a person:** no match, an amount mismatch, an ambiguous name, or a name match whose name or ZIP chip failed.
   - **Check quickly:** everything else.
7. **Follow-up notes.** Regexes (`NOTE_RULES`) look for monthly giving, stop mail, new address, a restricted gift or a tribute in the slip note or memo line.
8. **`claude_packet`.** For every check, the matcher also builds the no-names packet (§3.2). Nothing sends it from the hosted app now.

Lanes map to the confidence shown on screen: ready is high, check is medium, person is low. `is_mock` is always `true`.

**Measured quality.** The README reports this from the offline pipeline (Python matcher plus `claude_review.py`) on the 120 Impact Lab sample checks:

- 105 of 120 handled right (88%).
- 84 of 84 right in Ready to enter and Check quickly. All 15 misses landed in Needs a person.
- Amount and appeal right on all 120.

These numbers have not been re-measured on the hosted path, which has no Claude review step.

### 2.5 Review and decide (`App.tsx`)

- **What the tabs show.** Lanes are filtered by batch. A check with a final decision (approved or new donor) moves to Done. Skipped checks stay at the end of their tab.
- **Deciding.** Approve takes the proposed donor or a look-alike picked from the list. A person can also mark a new donor or skip. Every decision gets a toast with Undo, a screen-reader announcement, and focus moves to the next check.
- **Bulk approval.** "Approve all N ready" asks for confirmation first.
- **Start over** clears every decision, after a confirmation.
- **Storage.** Decisions are kept only in that browser's `localStorage`.

### 2.6 Export (`src/lib/data.ts`)

- **Approved** (CSV or Excel, from the Approved menu):
  - check details: `scan_id`, batch, dates, check number, amount, payment method, appeal code
  - the match: `constituent_id`, `match_method`, `confidence`, `claude_confidence`, `changed_from_proposed`
  - `follow_ups`, `reviewer_note`, `approved_at`
- **New donors CSV:** the same check fields plus `payer_zip`. No donor ID and no name.
- **Excel workbook:** one "Approved" sheet and one "New donors" sheet, with the amount column stored as numbers.
- None of these files contain a name.

---

## 3. Data model

### 3.1 Core types (`src/lib/types.ts`)

- `ChecksReview`: `{ generated_at, is_mock, batches[], checks[] }`.
- `Check`:
  - the read fields
  - `amount_to_record` (the amount in words, else the amount in the box) and `appeal_code` (`UNSOL` when there is no slip)
  - `lane`, `method`, `match` (donor plus evidence) and `alternatives[]`
  - `reasons[]` and `notes[]`
  - `confidence`, `claude_packet` and `claude`, which the hosted API always returns as `null`
- `Decision`: `{ kind: approved | new_donor | skipped, constituent_id, note, decided_at }`.

### 3.2 The no-names packet (`ClaudePacket`)

Each packet holds:

- the scan ID and the amount
- whether the amount boxes disagree, the appeal code and whether a reply slip came back
- the match method
- the candidates, each by `constituent_id` with: `id_on_slip`, `name_similarity`, `zip_match`, `amount_fits_past_gifts`, `gave_to_this_appeal_before` and `do_not_solicit`
- the slip note and memo line, with every word that appears in any donor name or in the payer name replaced by `[NAME]`

### 3.3 Browser storage

| Key | Holds |
|---|---|
| `mcfb-check-decisions-v2` | Staff decisions. |
| `mcfb-claude-answers-v1` | Claude answers from the old Ask Claude button. Read-only now. |
| `mcfb-scan-batch-v2` | The last batch chosen on the scan page. |
| `mcfb-settings-v1` | Display, speech and shortcut preferences. |

---

## 4. Privacy design, as built

### 4.1 What is protected

- **Exports** carry donor IDs, never names.
- **The review packet** (§3.2) carries IDs, scores and yes/no facts only. The hosted app no longer sends it anywhere.
- **The offline Claude review** (`tools/claude_review.py`, `tools/ask_claude.py`) guards every packet before sending: a field allowlist, a name scan against every donor and payer name, and a hash-chained local log (`tools/out/claude_sent_log.jsonl`).
- **Supabase tables** have row-level security on and no policies, so the browser can't reach them directly. Photos come only through `/api/check-image`, which checks the file name.
- **Read-aloud** uses only local voices, so names are never sent to an online speech service.

### 4.2 What is not

- **Full photos go to Claude.** `server/readCheck.ts` sends the full check, back and slip photos. That means the payer's name, address, signature and printed routing and account numbers all reach the Claude API. The prompt only asks Claude not to copy bank numbers into the fields. Masking protects the review packet, not the read step.
- **Photos at rest.** The same photos, bank details included, sit in the Supabase `check-images` bucket. The bucket is private and served only through the API, but the API has no login (next point).
- **Payer names are stored and shown in full.** They are in the `scans` table, in the `/api/review` response and on screen.
- **The API has no authentication.** Anyone who can reach the deployed URL can list every scan with donor names (`/api/review`), fetch photos once they know the guessable `SCAN-NNNN` names (`/api/check-image`), and spend Claude credits (`/api/read-check`). The README says only sample data should be loaded for that reason, and the staff passcode was removed in commit `d6073f4`.

### 4.3 The Claude Code privacy hook

`.claude/settings.json` runs `tools/hooks/guard_raw_files.py` before every `Read`, `Grep`, `Glob`, `Bash`, `Edit`, `Write` and `MultiEdit`.

- **What it blocks:** any access to `p2_constituents.csv`, `p4b_check_scans.csv` or `checks_review.json`.
- **The one exception:** running `tools/make_mock_data.py` or `tools/ask_claude.py` directly, with no command chaining.
- **If no Python is found,** it blocks the call rather than letting it through.

The hook keeps the developers' own AI assistant away from the files with names. It does not cover what the app itself sends to Claude (§4.2).

---

## 5. Improvements

### 5.1 PII: what really goes to Claude and where it is kept

- **Reality today.** Full check images go to Claude (§4.2). Name masking protects only the review packet.
- **Anthropic's terms:**
  - API data is not used for training.
  - It is kept for a default retention window, not zero.
  - Zero Data Retention needs a separate agreement.
  - Content flagged for policy review can be kept longer.
- **Other copies of the data:** Vercel function logs, Supabase (rows and photos) and each browser's `localStorage` all hold it too.
- **To do:**
  - Decide whether a Zero Data Retention agreement is needed before real checks are used.
  - Set retention or deletion for the `check-images` bucket and for Vercel logs.

### 5.2 Planned design: less data to Claude

The team chose to list this as a future improvement rather than build it now.

- **Local OCR plus a barcode library** for printed and identifying fields: check number, printed name and address, ZIP, routing line, slip ID and barcode. These would no longer go to Claude.
- **Claude only on cropped handwriting:** the amount box, the amount in words and the date.
- **Claude on name-masked notes** (slip note and memo), replacing the `NOTE_RULES` regexes with real reading of the note.
- **An automatic ID-only verdict on every check**, using the existing `claude_packet`. That brings back the "Claude can only make it stricter" rule from `claude_review.py` in the hosted app.
- **A batch summary** for the deposit.
- **Caveats:**
  - Cropping needs a known check and slip template. Banks' checks vary.
  - Masking only catches names that are in the donor file or on the check. A name that is in neither, such as a tribute name in a note, gets through.

### 5.3 The Claude review step has no trigger now

- The Ask Claude button and its browser code were removed. The hosted app has no way to get Claude's second opinion, although `match.ts` still builds a `claude_packet` for every check.
- **Options:**
  - Call Claude automatically from `/api/scans` or `/api/review`, with the offline tools' guards (§4.1) ported to TypeScript.
  - Stop building the packet in the hosted app.
- Also: the `claude_confidence` export column and `ClaudePacket.tsx` now only show answers saved earlier in a browser.

### 5.4 The donor CRM question is still open

- Supabase `donors`, `gifts` and `appeals` already work as the demo's stand-in CRM, loaded from the Impact Lab's invented data. Code matches against them; Claude does not.
- **Still to decide:** whether Claude should review each check against full CRM records (names included, which breaks the no-names rule for the review step; names already reach Claude through the check photos, §4.2), or code matching stays as it is and the tables are labelled as the CRM in the UI and README.

### 5.5 Security and operations

- **Add authentication** in front of `/api/*`, for example Supabase Auth or Vercel deployment protection, and rate-limit `/api/read-check`.

### 5.6 Data and scale

- **Decisions live only in `localStorage`.** They aren't shared between staff or devices, they are lost if the browser data is cleared, and they can attach to the wrong check if scan IDs restart (that's why the key is versioned `-v2`). Store them in a Supabase `decisions` table.
- **`/api/review` reloads everything.** Every request loads every scan and the whole donor file, then re-matches all checks, with a name pass over every donor for checks without an ID. That's fine for the 120-check demo but will slow down as the data grows. Options: match once at save time and store the result, page by batch, and pre-filter donors by ZIP or a name index.
- **Matching runs twice:** once on save to report the lane, and again on every review load.
- **`is_mock` is hardcoded `true`** and the sample-data banner it drove is gone. Remove the flag, or base it on the data's source.

### 5.7 Code health

- **Two matchers to keep in step.** `make_mock_data.py` and `match.ts` must agree, and `check_matcher.mjs` checks that. Once the hosted path is the main one, retire the Python one or generate one from the other.
- **The offline pipeline is out of date.** `run_all.py` and `claude_review.py` read the local `scans/` folder, but saved scans now live in Supabase.
- **No automated tests or CI.** `check_matcher.mjs` and `score.py` are run by hand. A CI job could run them, plus `tsc -b` and `oxlint`.
- **Stale docs.** `docs/lovable-prompt.md` describes the original "Mailed checks review" UI, and `docs/banner.png` may still show the old name.
