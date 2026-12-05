const pool = require("../config/database");
const { notFound } = require("../utils/httpError");
const { toInt } = require("../utils/validate");
const { infoFor } = require("../utils/medicineInfo");

// Plain-language information for one medicine, in the asked language (en, hi or te).
// Medicines the catalog has no entry for fall back to the short description stored with the medicine (English only).
async function get(medicineId, lang) {
    const id = toInt(medicineId, "medicineId");
    const [rows] = await pool.execute("SELECT medicine_id, name, generic_name, description FROM medicines WHERE medicine_id = ? AND is_active = 1", [id]);
    if (!rows.length) throw notFound("Medicine not found");
    const m = rows[0];
    const info = infoFor(m, String(lang || "en").toLowerCase());
    if (info.found) return { medicine_id: m.medicine_id, name: m.name, available: true, lang: info.lang, purpose: info.purpose, how: info.how, watch: info.watch };
    return { medicine_id: m.medicine_id, name: m.name, available: false, lang: "en", purpose: m.description || null, how: null, watch: null };
}

module.exports = { get };
