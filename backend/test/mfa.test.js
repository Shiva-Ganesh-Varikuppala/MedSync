// Tests for two-factor sign-in and QR verification that need no database: the one-time-code maths, the secret box,
// the QR matrix, the QR block in the PDF writer and the prescription fingerprint.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

process.env.JWT_SECRET = process.env.JWT_SECRET || "unit-test-secret-unit-test-secret-1234";
const totp = require("../src/utils/totp");
const box = require("../src/utils/secretBox");
const qr = require("../src/utils/qr");
const { Pdf } = require("../src/utils/simplePdf");
const { fingerprint } = require("../src/utils/rxFingerprint");

// The key used by the standard's own examples: the ASCII text "12345678901234567890".
const RFC_SECRET = totp.base32Encode(Buffer.from("12345678901234567890"));

test("one-time codes match the published values of RFC 4226 and RFC 6238", () => {
    const key = Buffer.from("12345678901234567890");
    assert.deepEqual([0, 1, 2, 3, 4].map((n) => totp.hotp(key, n)), ["755224", "287082", "359152", "969429", "338314"]);
    assert.equal(totp.codeAt(RFC_SECRET, 59 * 1000), "287082");              // RFC 6238, time 59
    assert.equal(totp.codeAt(RFC_SECRET, 1111111109 * 1000), "081804");     // RFC 6238, time 1111111109 (leading zero kept)
});

test("base32 round-trips any bytes and ignores spaces and dashes", () => {
    for (let n = 1; n <= 40; n++) {
        const bytes = crypto.randomBytes(n);
        assert.deepEqual(totp.base32Decode(totp.base32Encode(bytes)), bytes);
    }
    assert.deepEqual(totp.base32Decode("mfrg gzdf"), Buffer.from("abcde"));
    assert.deepEqual(totp.base32Decode("MFRG-GZDF"), Buffer.from("abcde"));
    assert.throws(() => totp.base32Decode("not*valid"));
    assert.match(totp.generateSecret(), /^[A-Z2-7]{32}$/);
});

test("a code is accepted within one step either way, refused beyond that, and works only once", () => {
    const secret = totp.generateSecret();
    const now = Date.UTC(2026, 10, 28, 12, 0, 10);
    const step = totp.stepAt(now);
    const at = (s) => totp.codeAt(secret, s * 30 * 1000);
    assert.equal(totp.verify(secret, at(step), { now }), step);
    assert.equal(totp.verify(secret, at(step - 1), { now }), step - 1);     // a phone clock a little slow
    assert.equal(totp.verify(secret, at(step + 1), { now }), step + 1);     // or a little fast
    assert.equal(totp.verify(secret, at(step - 2), { now }), null);
    assert.equal(totp.verify(secret, at(step + 2), { now }), null);
    assert.equal(totp.verify(secret, at(step), { now, after: step }), null);          // already used
    assert.equal(totp.verify(secret, at(step - 1), { now, after: step }), null);      // older than the last one used
    assert.equal(totp.verify(secret, at(step + 1), { now, after: step }), step + 1);  // a newer one is fine
    for (const bad of ["", "12345", "1234567", "abcdef", "12 3456", null, undefined, 123456]) assert.equal(totp.verify(secret, bad, { now }), null);
});

test("the setup link names the issuer and the account and carries the secret", () => {
    const url = totp.otpauthUrl({ secret: "ABCDEFGHIJKLMNOP", account: "dr.rao@medsync.dev" });
    assert.match(url, /^otpauth:\/\/totp\/MedSync:dr\.rao%40medsync\.dev\?/);
    assert.match(url, /secret=ABCDEFGHIJKLMNOP/);
    assert.match(url, /digits=6&period=30$/);
});

test("the secret box hides the secret, detects tampering and keeps purposes apart", () => {
    const sealed = box.seal("JBSWY3DPEHPK3PXP");
    assert.ok(!sealed.includes("JBSWY3DPEHPK3PXP"));
    assert.equal(box.open(sealed), "JBSWY3DPEHPK3PXP");
    assert.notEqual(box.seal("JBSWY3DPEHPK3PXP"), sealed, "a fresh random start value each time");
    assert.ok(sealed.length < 255, "fits the database column");
    const parts = sealed.split(":");
    const flipped = Buffer.from(parts[3], "base64"); flipped[0] ^= 1;
    assert.throws(() => box.open([parts[0], parts[1], parts[2], flipped.toString("base64")].join(":")));
    assert.throws(() => box.open("garbage"));
    assert.equal(box.keyedHash("mfa-recovery", "ABCDE12345"), box.keyedHash("mfa-recovery", "ABCDE12345"));
    assert.notEqual(box.keyedHash("mfa-recovery", "ABCDE12345"), box.keyedHash("other", "ABCDE12345"));
    assert.notEqual(box.deriveKey("mfa-login").toString("hex"), Buffer.from(process.env.JWT_SECRET).toString("hex"));
});

test("a QR matrix is square, uses only 0 and 1, starts with the finder pattern and depends on the text", () => {
    const a = qr.matrix("https://medsync.example/verify-prescription/0123456789abcdef01234567");
    assert.ok(a.length >= 21 && a.every((row) => row.length === a.length && /^[01]+$/.test(row)));
    assert.ok(a[0].startsWith("1111111") && a[0].endsWith("1111111"), "top corners have the 7-square finder pattern");
    assert.ok(a[a.length - 1].startsWith("1111111"));
    assert.deepEqual(a, qr.matrix("https://medsync.example/verify-prescription/0123456789abcdef01234567"));
    assert.notDeepEqual(a, qr.matrix("https://medsync.example/verify-prescription/ffffffffffffffffffffffff"));
});

test("the PDF writer draws a QR code with text beside it and keeps the block on one page", () => {
    const rows = qr.matrix("https://medsync.example/verify-prescription/0123456789abcdef01234567");
    const pdf = new Pdf({ title: "QR test" });
    pdf.text("Before");
    pdf.qr(rows, { size: 96, lines: [{ text: "Verify this prescription", bold: true, size: 10 }, { text: "https://medsync.example/verify-prescription/0123456789abcdef01234567", size: 8 }] });
    pdf.text("After");
    const text = pdf.toBuffer().toString("latin1");
    assert.ok(text.startsWith("%PDF-1.4"));
    const squares = (text.match(/ re f/g) || []).length;
    const dark = rows.reduce((n, r) => n + (r.match(/1+/g) || []).length, 0);   // one rectangle per run of dark squares
    assert.equal(squares, dark);
    assert.ok(text.includes("Verify this prescription"));
    assert.equal(pdf.pages.length, 1);

    // near the bottom of a page the whole block moves to the next page instead of being split
    const late = new Pdf();
    late.y = 700;
    late.qr(rows, { size: 96 });
    assert.equal(late.pages.length, 2);
    assert.equal(late.pages[0].length, 0);
    assert.ok(late.pages[1].length > 1);
});

test("the prescription fingerprint is stable, ignores row order and changes when anything printed changes", () => {
    const items = [
        { prescription_item_id: 1, medicine_id: 1, dosage: "500 mg", frequency: "Twice daily", start_date: "2026-11-28", end_date: "2026-12-01" },
        { prescription_item_id: 2, medicine_id: 3, dosage: "400 mg", frequency: "Once daily", start_date: new Date("2026-11-28T00:00:00Z"), end_date: "2026-11-29" }
    ];
    const base = fingerprint(items);
    assert.match(base, /^[0-9A-F]{4}-[0-9A-F]{4}$/);
    assert.equal(fingerprint([...items].reverse()), base);
    assert.notEqual(fingerprint([{ ...items[0], dosage: "650 mg" }, items[1]]), base);
    assert.notEqual(fingerprint([{ ...items[0], medicine_id: 2 }, items[1]]), base);
    assert.notEqual(fingerprint([items[0], { ...items[1], end_date: "2026-12-29" }]), base);
    assert.notEqual(fingerprint([items[0]]), base);
});
