"""Build the two JSON files the front end reads, from the Impact Lab sample CSVs.

This is a STAND-IN for the backend. It uses simple rules so the screens have
realistic data to show. The backend team can replace it: anything that writes
the same JSON shape (see frontend/src/lib/types.ts) will work.

Usage:
    python tools/make_mock_data.py <path to impact-labs repo>/data frontend/public/data
        [--scans scans/scanned_checks.csv]   also match checks scanned in the app
        [--only-scans]                       leave out the sample checks

Standard library only. Never reads data/answer-keys/.
"""

import csv
import difflib
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

DATA = Path(sys.argv[1])
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)

REPORT_DUE = "2026-12-03"


def rows(name):
    with open(DATA / name, newline="", encoding="utf-8-sig") as fh:
        return list(csv.DictReader(fh))


def n(value):
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return None


def fmt(value):
    return f"{value:,}" if isinstance(value, int) else str(value)


# --------------------------------------------------------------------------
# Track A: partner reports
# --------------------------------------------------------------------------
partners = {p["partner_id"]: p for p in rows("shared_partners.csv")}
zips = {z["zip"]: z["town"] for z in rows("shared_zip_codes.csv")}
reports = rows("p4a_partner_reports_nov.csv")
expected = rows("p4a_expected_reports_nov.csv")
by_zip = defaultdict(list)
for r in rows("p4a_partner_reports_nov_by_zip.csv"):
    by_zip[r["report_id"]].append(r)

seen_keys = Counter((r["partner_id"], r["report_kind"], r["date_of_distribution"]) for r in reports)


def check_report(r):
    """Return a list of flags. Each flag explains itself in plain words."""
    flags = []
    hh, ind = n(r["total_households"]), n(r["total_individuals"])
    ages = [n(r[k]) for k in ("age_0_17", "age_18_64", "age_65_plus")]
    eths = [n(r[k]) for k in ("eth_black", "eth_hispanic", "eth_white", "eth_asian", "eth_other")]
    vets = n(r["veterans"])
    pct = n(r["pct_food_from_mcfb"])

    if hh is None or ind is None:
        flags.append({
            "rule": "missing_totals", "severity": "high",
            "title": "Totals are blank",
            "explanation": "Households or people served is empty, so none of the other numbers can be checked.",
            "fields": [{"label": "Households", "value": r["total_households"] or "blank", "highlight": hh is None},
                       {"label": "People served", "value": r["total_individuals"] or "blank", "highlight": ind is None}],
        })
        return flags

    if ind > 20000 or hh > 10000:
        guess = ind // 100 if ind > 20000 else None
        flags.append({
            "rule": "too_large", "severity": "high",
            "title": "Far larger than any partner serves in a month",
            "explanation": "This looks like extra zeros typed by mistake." + (f" The age groups add up to {fmt(sum(a for a in ages if a))}." if all(a is not None for a in ages) else ""),
            "fields": [{"label": "People served", "value": fmt(ind), "highlight": ind > 20000},
                       {"label": "Households", "value": fmt(hh), "highlight": hh > 10000},
                       {"label": "Ages added up", "value": fmt(sum(a for a in ages if a)), "highlight": False}],
            **({"suggestion": f"Probably {fmt(sum(a for a in ages if a))}"} if guess and all(a is not None for a in ages) else {}),
        })

    if hh > ind:
        flags.append({
            "rule": "households_gt_people", "severity": "high",
            "title": "More households than people",
            "explanation": "Every household has at least one person, so households can't be more than people served. The two numbers may be swapped.",
            "fields": [{"label": "Households", "value": fmt(hh), "highlight": True},
                       {"label": "People served", "value": fmt(ind), "highlight": True}],
        })
    elif hh and ind / hh > 9:
        flags.append({
            "rule": "household_size", "severity": "medium",
            "title": f"About {ind / hh:.0f} people per household",
            "explanation": "That is much larger than a typical household. One of the two totals may be wrong.",
            "fields": [{"label": "Households", "value": fmt(hh), "highlight": True},
                       {"label": "People served", "value": fmt(ind), "highlight": True}],
        })

    if all(a is not None for a in ages) and sum(ages) != ind and abs(sum(ages) - ind) > max(2, ind * 0.02):
        flags.append({
            "rule": "ages_dont_add_up", "severity": "medium",
            "title": "Age groups don't add up to people served",
            "explanation": f"The three age groups add up to {fmt(sum(ages))}, which is {fmt(abs(sum(ages) - ind))} {'more' if sum(ages) > ind else 'fewer'} than the total.",
            "fields": [{"label": "0 to 17", "value": fmt(ages[0]), "highlight": False},
                       {"label": "18 to 64", "value": fmt(ages[1]), "highlight": False},
                       {"label": "65 and over", "value": fmt(ages[2]), "highlight": False},
                       {"label": "Ages added up", "value": fmt(sum(ages)), "highlight": True},
                       {"label": "People served", "value": fmt(ind), "highlight": True}],
        })

    if all(e is not None for e in eths) and abs(sum(eths) - ind) > max(2, ind * 0.02):
        flags.append({
            "rule": "ethnicity_doesnt_add_up", "severity": "low",
            "title": "Ethnicity counts don't add up to people served",
            "explanation": f"The five groups add up to {fmt(sum(eths))}, against {fmt(ind)} people served.",
            "fields": [{"label": "Ethnicity added up", "value": fmt(sum(eths)), "highlight": True},
                       {"label": "People served", "value": fmt(ind), "highlight": True}],
        })

    if vets is not None and vets > ind:
        flags.append({
            "rule": "veterans_gt_people", "severity": "high",
            "title": "More veterans than people served",
            "explanation": "Veterans are counted inside people served, so this number can't be larger.",
            "fields": [{"label": "Veterans", "value": fmt(vets), "highlight": True},
                       {"label": "People served", "value": fmt(ind), "highlight": True}],
        })

    if pct is not None and not 0 <= pct <= 100:
        flags.append({
            "rule": "percent_out_of_range", "severity": "low",
            "title": "Share of food from MCFB isn't a percentage",
            "explanation": "This should be between 0 and 100.",
            "fields": [{"label": "Share from MCFB", "value": f"{pct}%", "highlight": True}],
        })

    zrows = by_zip.get(r["report_id"], [])
    if zrows:
        ztotal = sum(n(z["people"]) or 0 for z in zrows)
        if abs(ztotal - ind) > max(2, ind * 0.02):
            flags.append({
                "rule": "zips_dont_add_up", "severity": "medium",
                "title": "People by ZIP code don't add up to the total",
                "explanation": f"The ZIP code rows add up to {fmt(ztotal)}, against {fmt(ind)} people served. The ZIP file to Houston is due by the 15th.",
                "fields": [{"label": "ZIP rows added up", "value": fmt(ztotal), "highlight": True},
                           {"label": "People served", "value": fmt(ind), "highlight": True}],
            })
        outside = [z["zip"] for z in zrows if z["zip"] not in zips]
        if outside:
            flags.append({
                "rule": "zip_outside_area", "severity": "low",
                "title": "ZIP code outside the service area",
                "explanation": f"{', '.join(outside)} {'is' if len(outside) == 1 else 'are'} not one of the 21 ZIP codes MCFB serves. It may be a typo, or a neighbor from outside the area.",
                "fields": [{"label": "ZIP code", "value": z, "highlight": True} for z in outside],
            })

    if seen_keys[(r["partner_id"], r["report_kind"], r["date_of_distribution"])] > 1:
        flags.append({
            "rule": "duplicate", "severity": "medium",
            "title": "Possible duplicate report",
            "explanation": "This partner sent more than one report of this kind for November. Counting both would double its numbers.",
            "fields": [{"label": "Report kind", "value": r["report_kind"], "highlight": False}],
        })
    return flags


SEV_RANK = {"high": 0, "medium": 1, "low": 2}
out_reports = []
for r in reports:
    flags = check_report(r)
    flags.sort(key=lambda f: SEV_RANK[f["severity"]])
    out_reports.append({
        "report_id": r["report_id"],
        "partner_id": r["partner_id"],
        "partner_label": partners.get(r["partner_id"], {}).get("label", ""),
        "report_kind": r["report_kind"],
        "date_of_distribution": r["date_of_distribution"] or None,
        "source": r["source"],
        "submitted_on": r["submitted_on"],
        "late": r["submitted_on"] > REPORT_DUE,
        "severity": flags[0]["severity"] if flags else None,
        "flags": flags,
        "totals": {
            "households": n(r["total_households"]),
            "individuals": n(r["total_individuals"]),
            "veterans": n(r["veterans"]),
        },
    })

got = {(r["partner_id"], r["report_kind"]) for r in reports}
missing = []
for e in expected:
    if (n(e["reports_due"]) or 0) > 0 and (e["partner_id"], e["report_kind"]) not in got:
        p = partners.get(e["partner_id"], {})
        missing.append({
            "partner_id": e["partner_id"],
            "partner_label": p.get("label", ""),
            "report_kind": e["report_kind"],
            "reports_due": n(e["reports_due"]),
            "on_link2feed": e["on_link2feed"] == "yes",
            "reports_by": p.get("reports_monthly_by", ""),
            "reminder_draft": (
                f"Hi, this is a reminder that your November {e['report_kind'].lower()} report "
                f"for {e['partner_id']} hasn't reached us yet. It was due on Thursday, December 3. "
                "Could you send it in this week? Reply here if anything is getting in the way and we'll help. "
                "Thank you for everything you do for your neighbors."
            ),
        })

visits = rows("p4a_visits_deidentified.csv")
zip_people, zip_visits, zip_anon = defaultdict(set), Counter(), Counter()
for v in visits:
    z = v["home_zip"] or "unknown"
    zip_visits[z] += 1
    if v["person_key"]:
        zip_people[z].add(v["person_key"])
    else:
        zip_anon[z] += 1
zip_reach = []
for z in sorted(zip_visits, key=lambda k: -len(zip_people[k])):
    zip_reach.append({
        "zip": z,
        "town": zips.get(z, "Outside service area" if z != "unknown" else "ZIP not recorded"),
        "in_service_area": z in zips,
        "unique_people": len(zip_people[z]),
        "visits": zip_visits[z],
        "anonymous_visits": zip_anon[z],
    })

reports_doc = {
    "generated_at": date.today().isoformat(),
    "is_mock": True,
    "month": "November 2026",
    "due_date": REPORT_DUE,
    "deadlines": [
        {"label": "Totals to leadership", "date": "2026-12-08"},
        {"label": "Houston Food Bank survey", "date": "2026-12-10"},
        {"label": "ZIP file to Houston", "date": "2026-12-15"},
    ],
    "summary": {
        "owed": sum(1 for e in expected if (n(e["reports_due"]) or 0) > 0),
        "received": len(reports),
        "missing": len(missing),
        "late": sum(1 for r in out_reports if r["late"]),
        "flagged": sum(1 for r in out_reports if r["flags"]),
    },
    "reports": out_reports,
    "missing": missing,
    "zip_reach": {
        "period": "September to November 2026",
        "partners_covered": len({v["partner_id"] for v in visits}),
        "rows": zip_reach,
    },
}
(OUT / "reports_review.json").write_text(json.dumps(reports_doc, indent=2), encoding="utf-8")

# --------------------------------------------------------------------------
# Track B: mailed checks
# --------------------------------------------------------------------------
donors = {c["constituent_id"]: c for c in rows("p2_constituents.csv")}
appeals = {a["appeal_code"]: a["appeal_name"] for a in rows("p2_appeals.csv")}
gifts_by_donor = defaultdict(list)
for g in rows("p2_gifts.csv"):
    gifts_by_donor[g["constituent_id"]].append(g)

STOP = {"and", "the", "of", "mr", "mrs", "ms", "dr", "jr", "sr", "family", "trust", "foundation", "inc", "llc", "church"}


def name_tokens(s):
    s = re.sub(r"[^a-z& ]", " ", s.lower()).replace("&", " ")
    return [t for t in s.split() if len(t) > 1 and t not in STOP]


def name_score(a, b):
    ta, tb = set(name_tokens(a)), set(name_tokens(b))
    if not ta or not tb:
        return 0.0
    overlap = len(ta & tb) / min(len(ta), len(tb))
    seq = difflib.SequenceMatcher(None, " ".join(sorted(ta)), " ".join(sorted(tb))).ratio()
    return round(max(overlap, seq), 2)


def names_agree(a, b):
    """Every word of the shorter name appears in the other: same person, written differently."""
    ta, tb = set(name_tokens(a)), set(name_tokens(b))
    return bool(ta and tb) and (ta <= tb or tb <= ta)


def amount_fits(cid, amount):
    past = [float(g["amount"]) for g in gifts_by_donor.get(cid, []) if float(g["amount"] or 0) > 0]
    if not past or amount is None:
        return None, ""
    lo, hi = min(past), max(past)
    return (lo * 0.5 <= amount <= hi * 2), f"past gifts ${lo:,.0f} to ${hi:,.0f}"


def gave_to_appeal(cid, code):
    return any(g["appeal_code"] == code for g in gifts_by_donor.get(cid, []))


def evidence_for(cid, scan, method):
    d = donors[cid]
    amount = float(scan["amount_written"] or scan["amount_numeric"] or 0) or None
    ev = []
    if method == "barcode":
        ev.append({"label": "Barcode", "ok": True, "detail": f"Reply slip barcode reads {cid}"})
    elif method == "printed_id":
        ev.append({"label": "Donor ID on slip", "ok": True, "detail": f"Printed ID {cid}"})
    else:
        s = name_score(scan["payer_name_printed"], d["display_name"])
        ev.append({"label": "Name", "ok": s >= 0.75, "detail": "Close match" if s >= 0.75 else ("Partly matches" if s >= 0.5 else "Different")})
    ev.append({"label": "ZIP code", "ok": d["zip"] == scan["payer_zip"], "detail": "Same as donor record" if d["zip"] == scan["payer_zip"] else f"Check has {scan['payer_zip']}, record has {d['zip']}"})
    fits, detail = amount_fits(cid, amount)
    if fits is not None:
        ev.append({"label": "Amount", "ok": fits, "detail": ("Near their usual gift" if fits else "Unusual for this donor") + f" ({detail})"})
    code = scan["reply_slip_appeal_code"]
    if code:
        ev.append({"label": "Appeal", "ok": True, "detail": appeals.get(code, code)})
    if d["do_not_solicit"] == "yes":
        ev.append({"label": "Do not solicit", "ok": False, "detail": "Thank them, but don't add them to new asks"})
    return ev


NOTE_RULES = [
    ("monthly", re.compile(r"monthly", re.I), "Asked about monthly giving"),
    ("stop_mail", re.compile(r"no more mail|stop (the )?mail|remove", re.I), "Wants less mail"),
    ("new_address", re.compile(r"new address|moved", re.I), "New address"),
    ("restricted", re.compile(r"backpack|use for|designate", re.I), "Gift for a specific program"),
    ("tribute", re.compile(r"in memory|in honor|memorial", re.I), "Tribute gift, may need a card"),
]


def notes_for(scan):
    out = []
    for kind, pattern, label in NOTE_RULES:
        for field in ("reply_slip_handwritten", "memo_line"):
            text = scan[field]
            if text and pattern.search(text):
                out.append({"kind": kind, "label": label, "text": text, "where": "Reply slip" if field == "reply_slip_handwritten" else "Memo line"})
                break
    return out


# Every word that appears in any donor name, used to mask free text before it
# could ever be sent to Claude. Over-masking is fine; under-masking is not.
NAME_WORDS = {t for d in donors.values() for t in re.findall(r"[a-z]+", d["display_name"].lower()) if len(t) > 1}


def mask_names(text, extra_names=()):
    if not text:
        return None
    words = NAME_WORDS | {t for e in extra_names for t in re.findall(r"[a-z]+", e.lower()) if len(t) > 1}
    return re.sub(r"[A-Za-z]+", lambda m: "[NAME]" if m.group(0).lower() in words else m.group(0), text)


def candidate_packet(cid, scan, method, amount):
    """Facts about one candidate donor, by ID only. No names leave this function."""
    fits, _ = amount_fits(cid, amount)
    return {
        "constituent_id": cid,
        "id_on_slip": method in ("barcode", "printed_id"),
        "name_similarity": name_score(scan["payer_name_printed"], donors[cid]["display_name"]),
        "zip_match": donors[cid]["zip"] == scan["payer_zip"],
        "amount_fits_past_gifts": fits,
        "gave_to_this_appeal_before": bool(scan["reply_slip_appeal_code"]) and gave_to_appeal(cid, scan["reply_slip_appeal_code"]),
        "do_not_solicit": donors[cid]["do_not_solicit"] == "yes",
    }


def claude_packet(scan, cid, method, alternatives, amount, amount_mismatch):
    """Exactly what would be sent to Claude: IDs, scores and masked notes. Never a name."""
    extra = [scan["payer_name_printed"]]
    return {
        "scan_id": scan["scan_id"],
        "amount_to_record": amount,
        "amount_boxes_disagree": amount_mismatch,
        "appeal_code": scan["reply_slip_appeal_code"] or DEFAULT_APPEAL,
        "reply_slip_present": scan["reply_slip_present"] == "yes",
        "match_method": method,
        "candidates": ([candidate_packet(cid, scan, method, amount)] if cid else [])
        + [candidate_packet(a["constituent_id"], scan, "name", amount) for a in alternatives],
        "slip_note_masked": mask_names(scan["reply_slip_handwritten"], extra),
        "memo_line_masked": mask_names(scan["memo_line"], extra),
    }


CONFIDENCE = {"ready": "high", "check": "medium", "person": "low"}

NAME_NEAR = 0.5  # similar enough to list as a near miss for a person to consider
DEFAULT_APPEAL = "UNSOL"  # no appeal code on the slip: record as unsolicited / general

def scanned_checks():
    """The sample checks, plus any scanned in the app (--scans FILE). --only-scans leaves out the sample."""
    out = [] if "--only-scans" in sys.argv else rows("p4b_check_scans.csv")
    if "--scans" in sys.argv:
        extra = Path(sys.argv[sys.argv.index("--scans") + 1])
        if extra.exists():
            with open(extra, newline="", encoding="utf-8-sig") as fh:
                out += list(csv.DictReader(fh))
    return out


checks = []
for s in scanned_checks():
    reasons = []
    method, cid = "none", None
    bc = s["reply_slip_barcode"].strip("*")
    if bc and bc.split("|")[0] in donors:
        method, cid = "barcode", bc.split("|")[0]
    elif s["reply_slip_id_printed"] in donors:
        method, cid = "printed_id", s["reply_slip_id_printed"]

    alternatives = []
    ambiguous = False
    if method == "none":
        # Name matching. Spelling that is merely similar is not evidence of the same person,
        # so a donor is proposed only when the words of the names agree (ignoring titles,
        # middle initials and an initial standing in for a first name). Lookalikes are kept
        # as near misses for a person to consider: a name change, a misspelling, a trust.
        strong, near = [], []
        for d in donors.values():
            sc = name_score(s["payer_name_printed"], d["display_name"])
            if sc < NAME_NEAR:
                continue
            same_zip = d["zip"] == s["payer_zip"]
            appeal = bool(s["reply_slip_appeal_code"]) and gave_to_appeal(d["constituent_id"], s["reply_slip_appeal_code"])
            rank = (same_zip, appeal, sc)
            (strong if names_agree(s["payer_name_printed"], d["display_name"]) else near).append((rank, d["constituent_id"]))
        strong.sort(reverse=True)
        near.sort(reverse=True)
        if strong:
            method, cid = "name", strong[0][1]
            # Two donors with this name and nothing (ZIP code) to tell them apart.
            ambiguous = len(strong) > 1 and strong[1][0][0] == strong[0][0][0]
        rest = [c for _, c in (strong[1:] + near)][:3]
        alternatives = [{"constituent_id": c, "display_name": donors[c]["display_name"], "zip": donors[c]["zip"]} for c in rest]

    try:
        num, wr = float(s["amount_numeric"]), float(s["amount_written"])
    except ValueError:
        num = wr = None
    amount_mismatch = num is not None and wr is not None and abs(num - wr) > 0.005
    if amount_mismatch:
        reasons.append(f"The number box says ${num:,.2f} but the written amount says ${wr:,.2f}. Record the written amount.")
    if s["reply_slip_present"] != "yes":
        reasons.append("No reply slip came back, so there's no appeal code or printed donor ID.")

    if cid is None:
        lane = "person"
        reasons.insert(0, "No donor in the file is a close enough match. It may be a first-time donor.")
        if alternatives:
            reasons.append("The closest names are listed below, in case the donor changed their name or used an initial.")
        evidence = []
    else:
        evidence = evidence_for(cid, s, method)
        misses = [e for e in evidence if not e["ok"] and e["label"] != "Do not solicit"]
        if method in ("barcode", "printed_id") and not misses and not amount_mismatch:
            lane = "ready"
        elif amount_mismatch or ambiguous or (method == "name" and any(e["label"] in ("Name", "ZIP code") for e in misses)):
            lane = "person"
        else:
            lane = "check"
        if ambiguous:
            reasons.insert(0, "More than one donor has this name, and the ZIP code doesn't tell them apart. Pick the right one below.")
        elif method == "name" and any(e["label"] == "ZIP code" for e in misses):
            reasons.insert(0, "Same name, but a different ZIP code. It could be a donor who moved, a trust or business account, or a different person.")
        elif method == "name" and lane != "ready":
            reasons.insert(0, "Matched on name and ZIP code only. Confirm it's the right person.")
        if alternatives and lane != "ready":
            reasons.append(f"{len(alternatives)} other donor{'s' if len(alternatives) > 1 else ''} also look similar.")

    d = donors.get(cid) if cid else None
    checks.append({
        "scan_id": s["scan_id"],
        "batch": s["deposit_batch"],
        "deposit_date": s["deposit_date"],
        "check_number": s["check_number"],
        "check_date": s["check_date"],
        "amount_numeric": num,
        "amount_written": wr,
        "amount_to_record": wr if wr is not None else num,
        "appeal_code": s["reply_slip_appeal_code"] or DEFAULT_APPEAL,
        "appeal_name": appeals.get(s["reply_slip_appeal_code"] or DEFAULT_APPEAL),
        "payer_name_printed": s["payer_name_printed"],
        "payer_zip": s["payer_zip"],
        "memo_line": s["memo_line"] or None,
        "slip_note": s["reply_slip_handwritten"] or None,
        "reply_slip_present": s["reply_slip_present"] == "yes",
        "lane": lane,
        "method": method,
        "match": None if d is None else {
            "constituent_id": cid,
            "display_name": d["display_name"],
            "constituent_type": d["constituent_type"],
            "zip": d["zip"],
            "evidence": evidence,
        },
        "alternatives": alternatives,
        "reasons": reasons,
        "notes": notes_for(s),
        "confidence": CONFIDENCE[lane],
        "claude_packet": claude_packet(s, cid, method, alternatives, wr if wr is not None else num, amount_mismatch),
        # Filled in by the backend when it asks Claude: {confidence, reason, note_actions, model}
        "claude": None,
    })

batches = []
for b in sorted({c["batch"] for c in checks}):
    cs = [c for c in checks if c["batch"] == b]
    batches.append({"id": b, "deposit_date": cs[0]["deposit_date"], "count": len(cs),
                    "total": round(sum(c["amount_to_record"] or 0 for c in cs), 2)})

checks_doc = {
    "generated_at": date.today().isoformat(),
    "is_mock": True,
    "batches": batches,
    "checks": checks,
}
(OUT / "checks_review.json").write_text(json.dumps(checks_doc, indent=2), encoding="utf-8")

print("reports:", reports_doc["summary"], "| flags by rule:",
      dict(Counter(f["rule"] for r in out_reports for f in r["flags"])))
print("checks lanes:", dict(Counter(c["lane"] for c in checks)), "| methods:", dict(Counter(c["method"] for c in checks)),
      "| notes:", dict(Counter(nn["kind"] for c in checks for nn in c["notes"])))
