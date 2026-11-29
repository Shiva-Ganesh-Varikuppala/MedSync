// QR verification of prescriptions.
//
// Every prescription can carry a random 96-bit code. The PDF prints it as a QR code that opens
// FRONTEND_URL/verify-prescription/<code>. Anyone who scans it sees a small, public answer: is this prescription real, is it
// still valid, who wrote it, and a fingerprint of its medicines to compare with the paper. The public answer holds no diagnosis,
// no medicine names and only the patient's initials, so a photographed QR code reveals almost nothing.
//
// The code is created the first time it is needed, so prescriptions written before this feature work too.
const crypto = require("crypto");
const pool = require("../config/database");
const { notFound } = require("../utils/httpError");
const { writeAudit } = require("../utils/audit");
const qr = require("../utils/qr");
const { fingerprint } = require("../utils/rxFingerprint");
const prescriptionService = require("./prescriptionService");

const CODE_FORMAT = /^[a-f0-9]{24}$/;
const NOT_RECOGNISED = "This code is not recognised.";
const baseUrl = () => String(process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/+$/, "");
const urlFor = (code) => `${baseUrl()}/verify-prescription/${code}`;
const ymd = (v) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const initialsOf = (name) => `${String(name || "").split(/\s+/).filter(Boolean).slice(0, 3).map((w) => Array.from(w)[0].toUpperCase()).join(". ")}.`;

async function itemsOf(prescriptionId) {
    const [rows] = await pool.query(
        "SELECT prescription_item_id, medicine_id, dosage, frequency, start_date, end_date FROM prescription_items WHERE prescription_id = ? ORDER BY prescription_item_id",
        [prescriptionId]
    );
    return rows;
}

// The code of a prescription; made on first use. Two requests at the same moment end up with the same code.
async function codeFor(prescriptionId) {
    for (let attempt = 0; attempt < 3; attempt++) {
        const [[row]] = await pool.query("SELECT verify_code FROM prescriptions WHERE prescription_id = ?", [prescriptionId]);
        if (!row) throw notFound("Prescription not found");
        if (row.verify_code) return row.verify_code;
        try {
            await pool.execute("UPDATE prescriptions SET verify_code = ? WHERE prescription_id = ? AND verify_code IS NULL", [crypto.randomBytes(12).toString("hex"), prescriptionId]);
        } catch (err) {
            if (!err || err.code !== "ER_DUP_ENTRY") throw err; // a clash with another prescription's code is astronomically unlikely; just draw again
        }
    }
    throw new Error("Could not create a verification code");
}

// What the PDF and the screens show: the link, the fingerprint and the QR code as a matrix.
async function details(prescriptionId) {
    const code = await codeFor(prescriptionId);
    const url = urlFor(code);
    return { code, url, fingerprint: fingerprint(await itemsOf(prescriptionId)), qr: qr.matrix(url) };
}

// For the people involved: same access rules as viewing the prescription (its doctor, its patient, pharmacy staff). Others get 404.
async function forUser(user, prescriptionId) {
    const rx = await prescriptionService.get(prescriptionId, user);
    return { prescription_id: rx.prescription_id, status: rx.status, ...(await details(rx.prescription_id)) };
}

// The public check behind the QR code. Unknown or malformed codes all answer the same 404.
async function check(rawCode, ip) {
    const code = String(rawCode || "").trim().toLowerCase();
    if (!CODE_FORMAT.test(code)) throw notFound(NOT_RECOGNISED);
    const [[rx]] = await pool.query(
        `SELECT pr.prescription_id, pr.prescription_date, pr.status, pr.dispensed_at, CURDATE() AS today,
                du.name AS doctor_name, d.specialization, d.license_number, pu.name AS patient_name
           FROM prescriptions pr
           JOIN doctors d ON d.doctor_id = pr.doctor_id JOIN users du ON du.user_id = d.user_id
           JOIN patients p ON p.patient_id = pr.patient_id JOIN users pu ON pu.user_id = p.user_id
          WHERE pr.verify_code = ?`, [code]);
    if (!rx) throw notFound(NOT_RECOGNISED);
    const items = await itemsOf(rx.prescription_id);

    // One word the screen can colour: CANCELLED and DISPENSED must not be dispensed again; EXPIRED means every course has ended.
    const today = ymd(rx.today);
    const ended = items.length > 0 && items.every((i) => ymd(i.end_date) < today);
    const state = rx.status === "CANCELLED" ? "CANCELLED" : rx.status === "DISPENSED" || rx.dispensed_at ? "DISPENSED" : ended ? "EXPIRED" : "VALID";

    await writeAudit({ userId: null, action: "PRESCRIPTION_VERIFY", entityType: "prescription", entityId: rx.prescription_id, details: { state }, ip }).catch(() => {});
    return {
        state,
        prescription_number: rx.prescription_id,
        issued_on: ymd(rx.prescription_date),
        doctor: { name: rx.doctor_name, specialization: rx.specialization, license_number: rx.license_number },
        patient_initials: initialsOf(rx.patient_name),
        medicine_count: items.length,
        fingerprint: fingerprint(items),
        dispensed_on: ymd(rx.dispensed_at)
    };
}

module.exports = { check, details, forUser };
