# Dummy checks

Fake check (front and back) and reply-slip images for testing camera scanning, one per row of the Impact Lab's `p4b_check_scans.csv`.

- `images/SCAN-xxxx-check.jpg`: the check (all 120 rows).
- `images/SCAN-xxxx-back.jpg`: the back of the check (all 120 rows). About 4 in 5 carry a FOR DEPOSIT ONLY stamp in the endorsement area; the rest are unendorsed.
- `images/SCAN-xxxx-slip.jpg`: the reply slip, only when `reply_slip_present` is `yes`. Slips with a barcode carry a Code 128 barcode of the donor ID and appeal (`C104775|26HOL-DM`).

The images match the CSV field for field, so the CSV is the answer sheet for what a scan should read. Planted problems carry through: the written amount sometimes disagrees with the box, some slips are missing or have no ID.

**Everything is invented.** Names come from the sample data, addresses and banks are made up, every image says SAMPLE / NOT NEGOTIABLE, and routing numbers are generated to fail the bank checksum.

## Regenerate

```bash
pip install -r dummy-checks/requirements.txt
python dummy-checks/make_checks.py ../impact-labs-december-2026/data dummy-checks/images
```

Output is the same every run (seeded by scan ID). Fonts are taken from Windows; on other systems it falls back to a plain font.
