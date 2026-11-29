# QR-verified prescriptions

Every prescription PDF carries a QR code and a short fingerprint. A pharmacist scans the code and MedSync says whether the prescription is genuine and still valid, so a forged or edited paper copy is caught.

## What is on the PDF

At the bottom: the QR code, the link it opens, a fingerprint such as `3FA9-C21B`, and a note to compare it with the check page.

## What the check shows

The public page `/verify-prescription/<code>` (no sign-in) shows:

- **State:** Genuine and valid, Already dispensed, Expired or Cancelled
- prescription number, issue date
- doctor's name, specialization and licence number
- the patient's **initials only**, and the **number** of medicines
- the fingerprint, and the dispense date if any

It never shows the diagnosis, medicine names or the patient's full name, so a photographed QR code reveals almost nothing.

## Tamper detection

The fingerprint is the first 8 hex characters of a SHA-256 over every medicine's id, dosage, frequency, start and end date. If someone edits the printed dosage or adds a medicine, the printed fingerprint no longer matches the one on the check page. Prescription items cannot be edited after saving, so the value never changes.

## For pharmacy staff

Pharmacy → Dispense → **Check a printed prescription**: paste the link or code, or press **Scan with camera** (browsers with `BarcodeDetector`, such as Chrome on Android). A *Valid* result offers **Review and dispense**.

## For doctors and patients

Open a prescription and expand **Verification QR code** to see the same code, link and fingerprint.

## Design notes

- The code is a random 96-bit value (`prescriptions.verify_code`, 24 hex characters), created the first time it is needed, so old prescriptions work without a backfill.
- The link is `FRONTEND_URL/verify-prescription/<code>`. **Set `FRONTEND_URL`** to the deployed site, or printed QR codes point at `http://localhost:5173`.
- Unknown or malformed codes all return the same 404 text. The endpoint is rate limited (120 per hour per IP), and every check is written to the audit log as `PRESCRIPTION_VERIFY` with no user.
- The QR matrix is produced by the `qrcode` package; the screens draw it as SVG and the PDF writer draws it as filled rectangles, so no image files are involved.

## Endpoints

`GET /verify/prescription/:code` (public), `GET /verify/prescriptions/:id/qr` (signed in, same access rules as viewing the prescription).

## Limits

A QR code proves the prescription exists in MedSync and what state it is in. It does not prove the person holding the paper is the patient. Anyone who photographs a genuine code can reuse it, which is why the state turns to *Dispensed* after the first dispensing.
