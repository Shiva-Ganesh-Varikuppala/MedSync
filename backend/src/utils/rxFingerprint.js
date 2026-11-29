// A short fingerprint of what a prescription says (which medicines, how much, how often, for how long).
// It is printed on the PDF and shown again on the verification page. If someone edits the paper copy, the medicines no longer
// match what MedSync holds, and a pharmacist comparing the two fingerprints sees the difference.
// Prescription items cannot be edited after they are saved (a prescription can only be cancelled), so the value never changes.
const crypto = require("crypto");

const day = (v) => (v === null || v === undefined ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

function fingerprint(items) {
    const lines = [...items]
        .sort((a, b) => Number(a.prescription_item_id) - Number(b.prescription_item_id))
        .map((i) => [i.medicine_id, String(i.dosage || "").trim(), String(i.frequency || "").trim(), day(i.start_date), day(i.end_date)].join("|"));
    const hex = crypto.createHash("sha256").update(lines.join("\n")).digest("hex").slice(0, 8).toUpperCase();
    return `${hex.slice(0, 4)}-${hex.slice(4)}`;
}

module.exports = { fingerprint };
