"""Render fake check and reply-slip images from the Impact Lab's p4b_check_scans.csv.

Every name, address, bank and number on these images is invented. Each image
carries a SAMPLE / NOT NEGOTIABLE mark, and routing numbers fail the ABA checksum.

    pip install -r dummy-checks/requirements.txt
    python dummy-checks/make_checks.py ../impact-labs-december-2026/data dummy-checks/images

Writes SCAN-xxxx-check.jpg for every row and SCAN-xxxx-slip.jpg when a reply slip came back.
"""
import csv
import math
import random
import sys
from functools import lru_cache
from pathlib import Path

from barcode import Code128
from barcode.writer import ImageWriter
from PIL import Image, ImageChops, ImageDraw, ImageFont

DPI = 250
FONT_DIRS = [Path("C:/Windows/Fonts"), Path("/Library/Fonts"), Path("/System/Library/Fonts/Supplemental")]
HAND_FONTS = ["segoesc.ttf", "Inkfree.ttf", "segoepr.ttf", "BRADHITC.TTF"]
INKS = [(22, 38, 120), (20, 20, 28), (30, 55, 140)]
PAPERS = [((226, 238, 246), (196, 216, 232)), ((236, 244, 228), (206, 224, 196)),
          ((246, 238, 226), (228, 212, 190)), ((240, 234, 246), (216, 204, 232))]
BANKS = ["Loblolly Ridge Bank", "Sweetgum Federal Credit Union", "Caney Creek Savings",
         "Piney Woods Community Bank", "Bluebonnet Prairie Bank"]
STREETS = ["Loblolly Ln", "Sweetgum Dr", "Cedar Bend Rd", "Pinehurst Trl", "Magnolia Way",
           "Live Oak Ct", "Riverbirch St", "Indian Paintbrush Dr", "Hickory Hollow Rd", "Yaupon Cir"]
PAYEES = ["Montgomery County Food Bank", "Montgomery County Food Bank", "Montgomery Co. Food Bank", "MCFB"]
# ZIPs on the checks that are outside the service-area file
OTHER_TOWNS = {"75201": "Dallas", "77024": "Houston", "77449": "Katy", "77339": "Kingwood", "77345": "Kingwood"}

ONES = ("zero one two three four five six seven eight nine ten eleven twelve thirteen "
        "fourteen fifteen sixteen seventeen eighteen nineteen").split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()


def words(n):
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + (f"-{ONES[n % 10]}" if n % 10 else "")
    if n < 1000:
        return f"{ONES[n // 100]} hundred" + (f" {words(n % 100)}" if n % 100 else "")
    return f"{words(n // 1000)} thousand" + (f" {words(n % 1000)}" if n % 1000 else "")


def amount_words(amount):
    dollars, cents = divmod(round(float(amount) * 100), 100)
    return f"{words(dollars).capitalize()} and {cents:02d}/100"


def bad_routing(rng):
    """Nine digits that fail the ABA checksum, so they can never be a real routing number."""
    while True:
        d = [rng.randint(0, 9) for _ in range(9)]
        if sum(w * x for w, x in zip([3, 7, 1] * 3, d)) % 10:
            return "".join(map(str, d))


@lru_cache(None)
def font(name, size):
    for d in FONT_DIRS:
        if (d / name).exists():
            return ImageFont.truetype(str(d / name), size)
    return ImageFont.load_default(size)


def hand(img, xy, text, fnt, ink, rng, max_w=None):
    """Draw text as handwriting: slight tilt, shrunk to fit max_w."""
    if max_w:
        while fnt.getlength(text) > max_w and fnt.size > 20:
            fnt = font(Path(fnt.path).name, fnt.size - 2)
    l, t, r, b = fnt.getbbox(text)
    layer = Image.new("RGBA", (r + 20, b + 20), (0, 0, 0, 0))
    ImageDraw.Draw(layer).text((10, 10), text, font=fnt, fill=ink + (235,))
    layer = layer.rotate(rng.uniform(-1.8, 1.8), resample=Image.BICUBIC, expand=True)
    img.alpha_composite(layer, (int(xy[0]), int(xy[1])))


def paper(w, h, rng, colors):
    base, line = colors
    img = Image.new("RGBA", (w, h), base + (255,))
    d = ImageDraw.Draw(img)
    # security-pattern waves
    phase, amp, period = rng.uniform(0, 6), rng.uniform(6, 12), rng.uniform(90, 160)
    for y0 in range(-20, h + 20, 14):
        pts = [(x, y0 + amp * math.sin(x / period + phase + y0 / 40)) for x in range(0, w + 10, 10)]
        d.line(pts, fill=line + (110,), width=1)
    return img, d


def finish(img, rng, mark=True):
    w, h = img.size
    if mark:
        layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(layer).text((w // 2, h // 2), "SAMPLE  ·  NOT NEGOTIABLE", font=font("arialbd.ttf", 74),
                                   fill=(150, 40, 40, 34), anchor="mm")
        img.alpha_composite(layer.rotate(14, resample=Image.BICUBIC))
    rgb = img.convert("RGB")
    grain = Image.effect_noise((w, h), 10).point(lambda v: 255 - abs(v - 128) // 3).convert("RGB")
    # drawn at 250 DPI, saved at 200 DPI: plenty for OCR, half the file size
    return ImageChops.multiply(rgb, grain).resize((w * 4 // 5, h * 4 // 5), Image.LANCZOS)


def draw_check(row, town, rng):
    W, H = int(6 * DPI), int(2.75 * DPI)
    img, d = paper(W, H, rng, rng.choice(PAPERS))
    ink, hf = rng.choice(INKS), rng.choice(HAND_FONTS)
    dark, label = (35, 45, 60), font("arial.ttf", 19)
    d.rounded_rectangle((10, 10, W - 11, H - 11), 14, outline=(90, 110, 130), width=3)
    d.text((W // 2, 22), "SAMPLE CHECK · INVENTED DATA FOR TESTING · NOT A REAL ACCOUNT", font=font("arial.ttf", 11),
           fill=(110, 120, 135), anchor="mt")

    # payer block
    name = row["payer_name_printed"]
    d.text((50, 45), name, font=font("arialbd.ttf", 28 if len(name) < 30 else 23), fill=dark)
    d.text((50, 85), f"{rng.randint(100, 29999)} {rng.choice(STREETS)}", font=font("arial.ttf", 22), fill=dark)
    d.text((50, 113), f"{town}, TX {row['payer_zip']}", font=font("arial.ttf", 22), fill=dark)

    # check number, fraction code, date
    d.text((W - 60, 45), row["check_number"], font=font("arialbd.ttf", 30), fill=dark, anchor="ra")
    d.text((W - 60, 85), f"{rng.randint(11, 99)}-{rng.randint(1000, 9999)}/{rng.randint(1110, 1140)}",
           font=font("arial.ttf", 16), fill=dark, anchor="ra")
    d.text((960, 150), "DATE", font=label, fill=dark)
    d.line((1030, 172, W - 60, 172), fill=dark, width=2)
    y, m, dd = row["check_date"].split("-")
    date = rng.choice([f"{int(m)}/{int(dd)}/{y}", f"{int(m)}-{int(dd)}-{y[2:]}",
                       f"{['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][int(m)]} {int(dd)}, {y}"])
    hand(img, (1050, 110), date, font(hf, 40), ink, rng, max_w=380)

    # pay to the order of + amount box
    d.text((50, 215), "PAY TO THE", font=label, fill=dark)
    d.text((50, 238), "ORDER OF", font=label, fill=dark)
    d.line((175, 262, 1140, 262), fill=dark, width=2)
    hand(img, (195, 200), rng.choice(PAYEES), font(hf, 46), ink, rng, max_w=920)
    d.text((1170, 222), "$", font=font("arialbd.ttf", 34), fill=dark)
    d.rectangle((1200, 205, W - 60, 272), outline=dark, width=2, fill=(255, 255, 255, 150))
    hand(img, (1215, 205), f"{float(row['amount_numeric']):,.2f}", font(hf, 44), ink, rng, max_w=210)

    # amount in words, read from amount_written (it doesn't always agree with the box)
    d.line((50, 352, 1270, 352), fill=dark, width=2)
    text = amount_words(row["amount_written"] or row["amount_numeric"])
    hand(img, (70, 288), text, font(hf, 44), ink, rng, max_w=1000)
    end = 70 + font(hf, 44).getlength(text) + 30
    if end < 1240:
        d.line((end, 335, 1250, 335), fill=ink, width=3)
    d.text((1285, 330), "DOLLARS", font=label, fill=dark)

    # bank
    d.text((50, 390), rng.choice(BANKS), font=font("georgiab.ttf", 26), fill=(40, 60, 90))
    d.text((50, 424), "Member FDIC · Sample bank for testing", font=font("arial.ttf", 15), fill=dark)

    # memo + signature
    d.text((50, 525), "MEMO", font=label, fill=dark)
    d.line((125, 548, 640, 548), fill=dark, width=2)
    if row["memo_line"]:
        hand(img, (145, 488), row["memo_line"], font(hf, 40), ink, rng, max_w=470)
    d.line((800, 548, W - 60, 548), fill=dark, width=2)
    signer = name.split(" & ")[0].title()
    hand(img, (830, 462), signer, font(rng.choice(["segoesc.ttf", "BRADHITC.TTF", "MISTRAL.TTF"]), 58), ink, rng,
         max_w=560)

    # MICR line: routing (fails checksum), account, check number
    micr, sym = font("OCRAEXT.TTF", 34), font("seguisym.ttf", 38)
    x, y = 150, 600
    for part, f in [("⑆", sym), (bad_routing(rng), micr), ("⑆  ", sym), (f"{rng.randint(10**8, 10**9 - 1)}", micr),
                    ("⑈  ", sym), (row["check_number"], micr)]:
        d.text((x, y), part, font=f, fill=(15, 15, 15))
        x += f.getlength(part) + 4
    return finish(img, rng)


def barcode_image(text):
    return Code128(text, writer=ImageWriter()).render(
        {"module_width": 0.33, "module_height": 12, "quiet_zone": 4, "dpi": DPI, "write_text": False})


def draw_slip(row, rng):
    W, H = int(7 * DPI), int(3.25 * DPI)
    img = Image.new("RGBA", (W, H), (253, 251, 245, 255))
    d = ImageDraw.Draw(img)
    ink, hf = rng.choice(INKS), rng.choice(HAND_FONTS)
    red, dark = (170, 35, 45), (35, 35, 40)
    for x in range(0, W, 24):  # perforation
        d.line((x, 6, x + 12, 6), fill=(160, 160, 160), width=2)
    d.rectangle((0, 18, W, 96), fill=red)
    d.text((40, 32), "MONTGOMERY COUNTY FOOD BANK", font=font("arialbd.ttf", 36), fill="white")
    d.text((W - 40, 40), "Holiday Appeal 2026 · Reply Card", font=font("ariali.ttf", 26), fill="white", anchor="ra")
    d.text((40, 120), "Yes! I want to help neighbors in need this holiday season.", font=font("georgiab.ttf", 28),
           fill=dark)

    # gift boxes: tick the matching amount, else write it in "Other"
    amt = float(row["amount_numeric"])
    x = 40
    for v in [25, 50, 100, 250]:
        d.rectangle((x, 185, x + 30, 215), outline=dark, width=2)
        d.text((x + 42, 184), f"${v}", font=font("arial.ttf", 28), fill=dark)
        if amt == v:
            hand(img, (x - 6, 165), "X", font(hf, 44), ink, rng)
        x += 150
    d.rectangle((x, 185, x + 30, 215), outline=dark, width=2)
    d.text((x + 42, 184), "Other $", font=font("arial.ttf", 28), fill=dark)
    d.line((x + 145, 215, x + 330, 215), fill=dark, width=2)
    if amt not in (25, 50, 100, 250):
        hand(img, (x - 6, 165), "X", font(hf, 44), ink, rng)
        hand(img, (x + 155, 162), f"{amt:,.2f}", font(hf, 40), ink, rng, max_w=170)
    d.rectangle((40, 250, 70, 280), outline=dark, width=2)
    d.text((82, 249), "Make my gift monthly", font=font("arial.ttf", 26), fill=dark)
    d.text((40, 305), "Please make checks payable to Montgomery County Food Bank.", font=font("ariali.ttf", 22),
           fill=dark)

    # handwritten notes
    d.text((40, 360), "Notes / changes to your information:", font=font("arial.ttf", 22), fill=dark)
    for yy in (450, 520, 590):
        d.line((40, yy, 1080, yy), fill=(170, 170, 170), width=1)
    if row["reply_slip_handwritten"]:
        hand(img, (60, 390), row["reply_slip_handwritten"], font(hf, 42), ink, rng, max_w=980)

    # right column: codes and barcode
    d.rounded_rectangle((1140, 345, W - 40, H - 40), 10, outline=(150, 150, 150), width=2)
    d.text((1165, 365), f"Appeal: {row['reply_slip_appeal_code']}", font=font("consolab.ttf", 30), fill=dark)
    if row["reply_slip_id_printed"]:
        d.text((1165, 410), f"Donor ID: {row['reply_slip_id_printed']}", font=font("consolab.ttf", 30), fill=dark)
    if row["reply_slip_barcode"]:
        bc = barcode_image(row["reply_slip_barcode"].strip("*"))
        bc.thumbnail((W - 1230, 180))
        img.paste(bc, (1165, 465))
        d.text((1165, 470 + bc.height), row["reply_slip_barcode"], font=font("consola.ttf", 20), fill=dark)
    return finish(img, rng)


def main(data_dir, out_dir):
    assert amount_words("65.00") == "Sixty-five and 00/100"
    assert amount_words("1,250.50".replace(",", "")) == "One thousand two hundred fifty and 50/100"
    assert words(680) == "six hundred eighty"

    data, out = Path(data_dir), Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    towns = {r["zip"]: r["town"] for r in csv.DictReader(open(data / "shared_zip_codes.csv"))} | OTHER_TOWNS
    rows = list(csv.DictReader(open(data / "p4b_check_scans.csv")))
    for row in rows:
        rng = random.Random(row["scan_id"])  # same look every run
        sid = row["scan_id"]
        draw_check(row, towns.get(row["payer_zip"], "Conroe"), rng).save(out / f"{sid}-check.jpg", quality=82, optimize=True)
        if row["reply_slip_present"] == "yes":
            draw_slip(row, rng).save(out / f"{sid}-slip.jpg", quality=82, optimize=True)
    print(f"wrote {len(rows)} checks to {out}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
