Build "Mailed checks review" for Montgomery County Food Bank (Development team). React + Vite + Tailwind + shadcn/ui, single page, no backend. A yellow top banner reads: "Sample data. Every donor and check here is invented. Nothing is written to Raiser's Edge."

PURPOSE: a Development Coordinator matches each scanned mailed check to a donor ID and approves it. Donor names must never be sent to any AI; the screen shows names locally only.

DATA: generate about 40 invented checks in one batch (B1, deposited 2026-12-07, total about $4,655) as a typed const in src/lib/data.ts, using exactly these types:

type Lane='ready'|'check'|'person'; type MatchMethod='barcode'|'printed_id'|'name'|'none'; type Confidence='high'|'medium'|'low'; type NoteKind='monthly'|'stop_mail'|'new_address'|'restricted'|'tribute'
Batch{id,deposit_date,count,total}
Evidence{label:string ("Barcode","Name","ZIP code","Amount","Appeal","Do not solicit"),ok:boolean,detail:string}
Match{constituent_id (like C104775),display_name (invented),constituent_type,zip,evidence:Evidence[]}
Alternative{constituent_id,display_name,zip}
FollowUpNote{kind:NoteKind,label,text,where:'Reply slip'|'Memo line'}
PacketCandidate{constituent_id,id_on_slip,name_similarity,zip_match,amount_fits_past_gifts:boolean|null,gave_to_this_appeal_before,do_not_solicit}
ClaudePacket{scan_id,amount_to_record,amount_boxes_disagree,appeal_code,reply_slip_present,match_method,candidates:PacketCandidate[],slip_note_masked,memo_line_masked}  // contains NO names
ClaudeReview{confidence,reason,note_actions:string[],model}
Check{scan_id (SCAN-0001...),batch,deposit_date,check_number,check_date,amount_numeric,amount_written,amount_to_record,appeal_code (e.g. 26HOL-DM),appeal_name,payer_name_printed (invented),payer_zip,memo_line,slip_note,reply_slip_present,lane,method,match:Match|null,alternatives:Alternative[],reasons:string[],notes:FollowUpNote[],confidence?,claude_packet?,claude?}
Distribution: about 13 lane "ready" (barcode or printed donor ID, everything agrees), 21 "check" (likely right donor, one thing to confirm), 6 "person" (no match, or amount boxes disagree).

LAYOUT:
- Header: title "Mailed checks review", subtitle "Montgomery County Food Bank · Development · match each check to a donor ID, then approve". A batch select ("Batch B1 · 2026-12-07 · 40 checks"), a toggle button "Names never leave this computer" / "Show names" (names hidden by default, show "hidden" in italics), and two buttons: "New donors CSV" and "Approved CSV".
- Summary line: Batch B1, deposited date, count and dollar total, "Approved N · $X", "Left to review N", and a key hint: "J/K move · A approve · N new donor · S skip · U undo".
- Tabs: "Ready to enter" (13), "Check quickly" (21), "Needs a person" (6), "Done" (0), each with the lane's one-line meaning to the right. Ready tab has a button "Approve all 13 ready".
- Left: table of checks (Scan, Amount, Appeal, Donor ID, Confidence badge). Right: detail panel for the selected check: scan id and amount with confidence badge, batch and check number and date, amount in numbers vs in words, appeal, payer ZIP, reply slip yes/no, note on slip, "Proposed donor" card with evidence chips (green ok / amber not ok), other similar donors, follow-ups for the team (monthly interest, wants less mail, new address, tribute card, restricted gift), a "What Claude sees" panel that prints the exact claude_packet JSON, and the Claude review (confidence, reason, note actions) when present.
- Actions: Approve (A), New donor (N), Skip (S), Undo (U). Decisions {kind:'approved'|'new_donor'|'skipped', constituent_id, note, decided_at} persist in localStorage. "Approved CSV" downloads rows with scan_id, donor ID, amount, appeal, check number and NO names. "New donors CSV" downloads checks marked new donor (scan_id, amount, appeal, ZIP).

STYLE: calm, dense, accessible, light theme, green/amber/gray status colors, keyboard-first. Publish-ready.
