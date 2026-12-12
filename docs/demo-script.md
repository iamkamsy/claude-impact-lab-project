# Demo video script (about 90 seconds) and submission answers

For whoever records the video and fills in the form. Uses the organizers' shape from `SUBMITTING.md`.

## Before recording

- Open the app (hosted link or `npm run dev`). Click **Start over** (right end of the totals line) to clear old decisions. In Settings, choose **Reset to defaults**. The "How it works" strip shows on a first visit: leave it up for the opening shot, it tells the story in three steps.
- Pick batch **B1**. Names show by default. At the "What Claude sees" step, point out that the names on screen are **not** in what Claude sees.
- Keep the answer-key table from the README ready to show, or just say the number.

## Script

| Time | Say | Show |
|---|---|---|
| 0:00–0:10 | "We're _[team name]_. We took Problem 4, Track B: mailed checks for the Montgomery County Food Bank." | App open on batch B1 |
| 0:10–0:30 | "In December the Development Coordinator gets dozens of checks a day, and one mailing brought 85. Each is matched to a donor by hand and typed into Raiser's Edge. The food bank wants AI to help, but its rule is that **donor names can't go into Claude**. So today, it can't." | Stay on the list, with the 40 checks and dollar total visible |
| 0:30–0:50 | "We match on the coordinator's own computer. These 13 have a barcode or a printed donor ID and everything agrees, so a person approves them in one go." | **Ready to enter** → open one, point at the green evidence chips → **Approve all 13 ready** → **Yes, approve** |
| 0:50–1:05 | "The hard ones go to a person, with the reason in plain words and the likely donors one click away." | **Needs a person** → open a check → point at "Why a person should look" and **Use this donor** |
| 1:05–1:20 | "And this is everything Claude sees: donor IDs, yes/no facts, and notes with names replaced. A guard blocks the send if any name slips through." | Expand **What Claude sees for this check** |
| 1:20–1:30 | "On the answer key, every check we rated high or medium was right: 85 of 85. The coordinator downloads donor IDs only, ready for Raiser's Edge. Next: a pilot on one real deposit." | **Approved CSV** → open the file briefly |

**Optional, if there's time:** in **Settings**, choose Larger text, then press **Read aloud** (3 seconds). Or show it on a phone.

## Draft answers for the submission form

- **Which problem:** Problem 4, Sensitive records, Track B: mailed checks.
- **What it does:** "Matches each mailed check to a donor ID on the staff member's own computer, using the reply-slip barcode, the printed ID, or name plus ZIP code, checked against giving history. Claude then double-checks each match and reads the slip notes. It sees only donor IDs, yes/no facts and notes with names masked, and a guard blocks any send that contains a donor name. Staff review three lanes (Ready, Check quickly, Needs a person), approve each match, and export a CSV of donor IDs for Raiser's Edge. That lets the food bank use AI on this step without breaking its rule that donor names stay out of Claude."
- **Who it's for:** "The Development Coordinator who enters holiday checks into Raiser's Edge, with Accounting reconciling deposit totals. Owner at MCFB: _[name]_."
- **What's real and what's faked:** "All donors and checks are the Impact Lab's invented sample data, and there are no real check images. Real: the matching, the name masking, the privacy guards, the review screen and the CSV export, tested end to end. Claude (claude-opus-5-5) reviewed the sample checks: 61 of 120 carry its review, and the rest fall back to rule-based reasons until rerun. Not built: camera scanning, and a confirmed Raiser's Edge import format."
- **Share publicly:** _[team decides]_
