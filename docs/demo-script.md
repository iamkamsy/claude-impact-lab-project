# Demo video script (about 90 seconds) and submission answers

For whoever records the video and fills in the form. Uses the organizers' shape from `SUBMITTING.md`.

## Before recording

- Run the app with `npm run dev` (it needs the dev server to scan and match; see the README). The app opens on the dashboard with **no checks yet**, so the video shows checks being scanned in. Click **Start over** to clear old decisions, and in Settings choose **Reset to defaults**. The "How it works" strip shows on a first visit: leave it up for the opening shot, it tells the story in three steps.
- Have the printed dummy checks from `dummy-checks/images/` ready, and rehearse the scan once. Scan these three so every tab the script uses has a check: `SCAN-0002` (lands in Ready to enter: barcode), `SCAN-0007` (Check quickly: name match) and `SCAN-0005` (Needs a person: several donors share the name). **Read with Claude** takes a few seconds, so scan only 2 or 3 checks on camera, or scan them beforehand and record from **Back to review**. Trim any waiting in editing so the video stays under 2 minutes.
- Names show on the staff screen. At the "What Claude sees" step, point out that the names on screen are **not** in what Claude sees.
- Keep the answer-key table from the README ready to show, or just say the number.
- Check every number you say against the README's "How well it matches" table before recording.

## Script

| Time | Say | Show |
|---|---|---|
| 0:00–0:10 | "We're _[team name]_. We took Problem 4, Track B: mailed checks for the Montgomery County Food Bank." | App open and empty, "How it works" strip showing |
| 0:10–0:30 | "In December the Development Coordinator gets dozens of checks a day, and one mailing brought 85. Each is matched to a donor by hand and typed into Raiser's Edge. The food bank wants AI to help, but its rule is that **donor names can't go into Claude**. So today, it can't." | Stay on the empty app, or show a stack of the printed dummy checks |
| 0:30–0:50 | "We match on the coordinator's own computer. The coordinator photographs a check and its reply slip, and the checks land in lanes. Where there's a barcode or printed donor ID and everything agrees, it's ready to enter, and a person approves it." | **Scan checks** → add batch B1 → photograph a dummy check and slip → **Read with Claude** → **Save** → **Back to review** → **Ready to enter** → open one, point at the green evidence chips → **Approve** |
| 0:50–1:05 | "The hard ones go to a person, with the reason in plain words and the likely donors one click away." | **Needs a person** → open a check → point at "Why a person should look" and **Use this donor** |
| 1:05–1:20 | "Claude read the photo to fill in the fields. For matching and review, this is everything Claude sees: donor IDs, yes/no facts, and notes with names replaced. A guard blocks the send if any name slips through." | Expand **What Claude sees for this check** |
| 1:20–1:30 | "On the answer key, every check we rated high or medium was right: 84 of 84. The coordinator downloads donor IDs only, ready for Raiser's Edge. Next: a pilot on one real deposit." | **Approved CSV** → open the file briefly |

**Optional, if there's time:** in **Settings**, choose Larger text, then press **Read aloud** (3 seconds). Or show it on a phone.

## Draft answers for the submission form

- **Which problem:** Problem 4, Sensitive records, Track B: mailed checks.
- **What it does:** "Matches each mailed check to a donor ID on the staff member's own computer, using the reply-slip barcode, the printed ID, or name plus ZIP code, checked against giving history. Claude reads each check photo to fill in the fields. Then Claude double-checks the match and reads the slip notes, seeing only donor IDs, yes/no facts and notes with names masked. A guard blocks any send that contains a donor name. Staff review three lanes (Ready, Check quickly, Needs a person), approve each match, and export a CSV of donor IDs for Raiser's Edge. That lets the food bank use AI on this step without breaking its rule that donor names stay out of Claude."
- **Who it's for:** "The Development Coordinator who enters holiday checks into Raiser's Edge, with Accounting reconciling deposit totals. Owner at MCFB: _[name]_."
- **What's real and what's faked:** "All donors and checks are the Impact Lab's invented sample data, and the checks we scan are printed dummy images, not real ones. Real: the matching, the name masking, the privacy guards, the review screen, the camera scanning flow and the CSV export, tested end to end. Claude (claude-opus-5-5) reviewed all 120 sample checks. Not built: scanning real mail, and a confirmed Raiser's Edge import format."
- **Share publicly:** _[team decides]_
