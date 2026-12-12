# Presenter and communications notes

Owner: **@qiqisell22** (communications and marketing strategist; Presenter role). This is the one file for the demo script, the plain-language wording for flags, and the questions to ask the food bank. Update it here as things change.

Last checked against the README: December 12, 2026. If the app or README changes, re-check the numbers below.

## The message in one line

We match mailed checks to donor IDs without sending a donor name to Claude, and a person approves every match.

## Who the demo is for

The **Development Coordinator** who enters holiday checks into Raiser's Edge by hand, with Accounting reconciling deposit totals. Anchor story: one mailing brought 85 checks. End the demo on that person.

## Demo video script (about 90 seconds, 2 minutes at most)

Two ways to run it. Pick one and rehearse it once.

- **A. Hosted demo (most reliable for recording):** https://donor-check-matchmaker.lovable.app opens the review screen with the 120 sample checks already loaded.
- **B. Local scan demo:** run `npm run dev` per the README, then scan dummy checks from `dummy-checks/images/`. It is more impressive, but **Read with Claude** takes a few seconds per check, so scan only 2 or 3 on camera and trim the waiting.

| Time | Say | Show |
|---|---|---|
| 0:00–0:10 | "We're _[team name]_. We took Problem 4, Track B: mailed checks for the Montgomery County Food Bank." | App open |
| 0:10–0:30 | "In December the Development Coordinator gets dozens of checks a day, and one mailing brought 85. Each is matched to a donor by hand and typed into Raiser's Edge. The food bank wants AI to help, but its rule is that **donor names can't go into Claude**. So today, it can't." | Stay on the app, or a stack of printed dummy checks |
| 0:30–0:50 | "We match on the coordinator's own computer. Where there's a barcode or a printed donor ID and everything agrees, the check is ready to enter, and a person approves it." | **Ready to enter** → open one, point at the green evidence chips → **Approve**. For option B, scan one check first. |
| 0:50–1:05 | "The hard ones go to a person, with the reason in plain words and the likely donors one click away." | **Needs a person** → open a check → point at "Why a person should look" and **Use this donor** |
| 1:05–1:20 | "And this is everything Claude sees: donor IDs, yes/no facts, and notes with names replaced. A guard blocks the send if any name slips through." | Expand **What Claude sees for this check** |
| 1:20–1:30 | "On the answer key, every check we rated high or medium was right: 84 of 84. The coordinator downloads donor IDs only, ready for Raiser's Edge. Next: a pilot on one real deposit." | **Approved CSV** → open the file briefly |

Before recording:
- Click **Start over** to clear old decisions, and reset Settings to defaults.
- Check every number you say against the README's "How well it matches" table (84 of 84 in Ready and Check quickly, 105 of 120 overall).
- Say what is real and what is faked. Everything is invented sample data.
- Not tested by the author of this file: I have not run the live app to confirm button names and order. Rehearse once.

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
