# Presenter and communications notes

Owner: **@qiqisell22** (communications and marketing strategist; Presenter role). This is the one file for the demo script, the plain-language wording for flags, and the questions to ask the food bank. Update it here as things change.

Last checked against the README: December 12, 2026. If the app or README changes, re-check the numbers below.

## The message in one line

We match mailed checks to donor IDs without sending a donor name to Claude, and a person approves every match.

## Who the demo is for

The **Development Coordinator** who enters holiday checks into Raiser's Edge by hand, with Accounting reconciling deposit totals. Anchor story: one mailing brought 85 checks. End the demo on that person.

## Demo video script (about 90 seconds, 2 minutes at most)

Built from the Vercel app, https://claude-impact-lab-project.vercel.app/. It **starts empty** ("No checks yet"), so the video shows checks being scanned in, then reviewed. The screen labels below come from the app's source code on `main`, not from clicking through the site, so rehearse once.

### Before recording
- **Pre-scan three dummy checks** so each lane has something to show. Use `SCAN-0002` (Ready to enter: barcode), `SCAN-0007` (Check quickly: name match) and `SCAN-0005` (Needs a person: several donors share the name). The images are in `dummy-checks/images/` in the repo.
- **Do one scan live on camera**, since **Read with Claude** takes a few seconds. Cut or speed up the wait in editing.
- The donor file must already be loaded into Supabase, or nothing will match (see the README).
- The Vercel demo is open to anyone with the link, so use sample data only. To start over from `SCAN-0001`, the README says to empty the table and bucket.
- Close the "How it works" strip only after the opening shot. It tells the story in three steps.
- Names show on the staff screen (invented). At the "What Claude sees" step, say those names are **not** what Claude sees.

### Script

| Time | Say | Show |
|---|---|---|
| 0:00–0:10 | "We're _[team name]_. We took Problem 4, Track B: mailed checks for the Montgomery County Food Bank." | The Vercel app on the empty screen: "No checks yet", with the "How it works" strip showing |
| 0:10–0:30 | "In December the Development Coordinator gets dozens of checks a day, and one mailing brought 85. Each is matched to a donor by hand and typed into Raiser's Edge. The food bank wants AI to help, but its rule is that **donor names can't go into Claude**. So today, it can't." | Stay on the empty screen, or hold up a printed dummy check |
| 0:30–0:50 | "So the coordinator photographs a check and its reply slip. Claude reads the photo, and the coordinator confirms what it read." | **Scan checks** → pick or add the deposit batch (B1) → photograph a dummy check and slip → **Read with Claude** → **Confirm what Claude read** (point at any "Claude wasn't sure" field) → **Save** |
| 0:50–1:05 | "The check lands in a lane. We match it on the coordinator's own computer. Here there's a barcode and everything agrees, so it's ready to enter, and a person approves it." | **Back to review** → **Ready to enter** → open the check, point at the evidence (barcode, ZIP, amount, appeal) → **Approve** |
| 1:05–1:15 | "The harder ones go to a person, with the reason in plain words and the likely donors one click away." | **Needs a person** → open a check → **Use this donor** |
| 1:15–1:25 | "And this is everything Claude sees when it double-checks the match: donor IDs, yes/no facts, and notes with names replaced. A guard blocks the send if any name slips through." | Expand **What Claude sees for this check** |
| 1:25–1:40 | "On the answer key, every check we rated high or medium was right: 84 of 84. The coordinator downloads donor IDs only, ready for Raiser's Edge. Next: a pilot on one real deposit." | **Approved CSV** → open the file briefly |

If the video runs past 2 minutes, cut the "Needs a person" row (1:05–1:15) first.

### Check before you say it
- The numbers (84 of 84 in Ready and Check quickly, 105 of 120 overall) come from the README's "How well it matches" table, which scores the 120 sample checks. Say "on the sample checks", since only a few are scanned in the demo.
- Say what is real and what is faked: invented donors and checks, and printed dummy checks, not real mail.
- If a field is read wrong during the live scan, that is fine to show. It is the "Claude wasn't sure" and "confirm" step working as designed.

## Wording for flags (draft, to test with food bank staff)

Each flag should say what was found, how sure the tool is, and what the person should do. Always add: "Nothing was entered into Raiser's Edge."

| Lane | Plain-language wording |
|---|---|
| Ready to enter | "Matches donor D-1042. The reply slip ID, the appeal code and the ZIP all agree. Safe to enter after a quick look." |
| Check quickly | "Likely donor D-0877. The slip ID is missing, but the name, ZIP and past gift amount agree. Please confirm." |
| Needs a person | "Two donors share this name and amount, and the ZIP differs. A person needs to choose." |
| New donor? | "No close match in the donor file. This may be a new donor. Please check before creating a record." |
| Amount mismatch | "The numeric amount and the written amount disagree. Please check the check itself." |

Test question for staff: "Would you trust this wording, and what would you change?" The brief lists "how do leaders want a flag explained?" as unknown, so the answer is worth recording here.

## Questions for the food bank staff in the room

- What do you check first when a match feels uncertain?
- What does a real slip and check look like together?
- Who would own this tool on Monday, and what data may they let it see?
- What columns does the Raiser's Edge gift import expect?

## Open placeholders to fill in (README and submission form)

- Team name
- Food bank owner name (README: "name to confirm with MCFB staff")
- Team roles, including mine
- "Share publicly" choice
- Demo video link

## Submission checklist (from `SUBMITTING.md`)

- Submissions close at 3:30 PM.
- The repo and the video open for anyone, not only signed-in users.
- The README says what is real and what is faked.
- No API keys and no real personal data anywhere.
- Video: about 90 seconds, 2 minutes at most.
