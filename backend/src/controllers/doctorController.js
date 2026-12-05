const pool = require("../config/database");
const { notFound, conflict } = require("../utils/httpError");
const { likeEscape, pagination, toInt, toText } = require("../utils/validate");
const { writeAudit } = require("../utils/audit");
const prescriptions = require("../services/prescriptionService");
const { currentMedicines } = require("../services/patientMedicineService");
const risk = require("../services/riskService");
const notifications = require("../services/notificationService");

const NUDGE_GAP_HOURS = 12;   // one nudge per patient per doctor in this time, so nobody is pestered
const NUDGE_TEXT = "Your doctor is checking in. Please keep taking your medicines on time, and open MedSync to confirm your doses.";

async function me(req, res) {
    const [rows] = await pool.execute("SELECT d.doctor_id, u.user_id, u.name, u.email, u.phone, d.license_number, d.specialization FROM doctors d JOIN users u ON u.user_id = d.user_id WHERE d.doctor_id = ?", [req.user.doctorId]);
    if (!rows.length) throw notFound("Doctor profile not found");
    res.json({ success: true, message: "Profile retrieved successfully", data: rows[0] });
}
async function patients(req, res) {
    // At least 2 characters, so the whole patient registry cannot be listed with an empty search.
    const q = toText(req.query.q, "q", { min: 2, max: 100 });
    const term = `%${likeEscape(q)}%`;
    const { limit, offset } = pagination(req.query, { defaultLimit: 50, maxLimit: 50 });
    // one extra row tells us whether a next page exists
    const [rows] = await pool.query("SELECT p.patient_id, u.name, p.date_of_birth, p.gender FROM patients p JOIN users u ON u.user_id = p.user_id WHERE u.is_active = 1 AND (CAST(p.patient_id AS CHAR) = ? OR u.name LIKE ?) ORDER BY u.name, p.patient_id LIMIT ? OFFSET ?", [q, term, limit + 1, offset]);
    res.json({ success: true, message: "Patients retrieved successfully", data: rows.slice(0, limit), meta: { has_more: rows.length > limit } });
}
// The doctor's own patients (anyone they prescribed for or have an appointment with), A to Z, so a doctor can pick a patient
// without remembering the name. Only this doctor's patients: it never lists the whole registry (that stays search-only).
async function myPatients(req, res) {
    const d = req.user.doctorId;
    const [rows] = await pool.execute(
        `SELECT p.patient_id, u.name, p.date_of_birth, p.gender,
                (SELECT COUNT(*) FROM prescriptions x WHERE x.patient_id = p.patient_id AND x.doctor_id = ?) AS prescription_count,
                GREATEST(COALESCE((SELECT MAX(x.prescription_date) FROM prescriptions x WHERE x.patient_id = p.patient_id AND x.doctor_id = ?), '1000-01-01'),
                         COALESCE((SELECT MAX(DATE(a.scheduled_at)) FROM appointments a WHERE a.patient_id = p.patient_id AND a.doctor_id = ? AND a.status IN ('CONFIRMED', 'COMPLETED')), '1000-01-01')) AS last_seen
           FROM patients p JOIN users u ON u.user_id = p.user_id
          WHERE u.is_active = 1
            AND (EXISTS (SELECT 1 FROM prescriptions x WHERE x.patient_id = p.patient_id AND x.doctor_id = ?)
              OR EXISTS (SELECT 1 FROM appointments a WHERE a.patient_id = p.patient_id AND a.doctor_id = ? AND a.status IN ('REQUESTED', 'CONFIRMED', 'COMPLETED')))
          ORDER BY u.name, p.patient_id LIMIT 1000`,
        [d, d, d, d, d]
    );
    const data = rows.map((r) => ({ ...r, last_seen: r.last_seen && !String(r.last_seen).startsWith("1000") ? String(r.last_seen).slice(0, 10) : null }));
    res.json({ success: true, message: "Patients retrieved successfully", data });
}
async function patient(req, res) {
    const id = toInt(req.params.patientId, "patientId");
    const [rows] = await pool.execute("SELECT p.patient_id, u.name, u.email, u.phone, p.date_of_birth, p.gender, p.address FROM patients p JOIN users u ON u.user_id = p.user_id WHERE p.patient_id = ?", [id]);
    if (!rows.length) throw notFound("Patient not found");
    res.json({ success: true, message: "Patient retrieved successfully", data: rows[0] });
}
async function patientPrescriptions(req, res) {
    const patientId = toInt(req.params.patientId, "patientId");
    const [exists] = await pool.execute("SELECT patient_id FROM patients WHERE patient_id = ?", [patientId]);
    if (!exists.length) throw notFound("Patient not found");
    const [rows] = await pool.execute("SELECT pr.prescription_id, pr.prescription_date, pr.diagnosis, pr.notes, pr.status, du.name AS doctor_name FROM prescriptions pr JOIN doctors d ON d.doctor_id = pr.doctor_id JOIN users du ON du.user_id = d.user_id WHERE pr.patient_id = ? AND pr.doctor_id = ? ORDER BY pr.prescription_date DESC", [patientId, req.user.doctorId]);
    await writeAudit({ userId: req.user.id, action: "PATIENT_HISTORY_VIEW", entityType: "patient", entityId: patientId, ip: req.ip });
    res.json({ success: true, message: "Prescriptions retrieved successfully", data: rows });
}
async function patientExists(id) {
    const [rows] = await pool.execute("SELECT patient_id FROM patients WHERE patient_id = ?", [id]);
    if (!rows.length) throw notFound("Patient not found");
}
async function patientCurrentMedicines(req, res) {
    const patientId = toInt(req.params.patientId, "patientId");
    await patientExists(patientId);
    const data = await currentMedicines(patientId, req.user.doctorId);
    await writeAudit({ userId: req.user.id, action: "PATIENT_MEDICINES_VIEW", entityType: "patient", entityId: patientId, ip: req.ip });
    res.json({ success: true, message: "Current medicines retrieved successfully", data });
}
// Patients of this doctor ranked by the estimated risk of poor adherence over the next 7 days. Advisory only.
async function atRisk(req, res) {
    const data = await risk.atRiskForDoctor(req.user.doctorId);
    await writeAudit({ userId: req.user.id, action: "RISK_LIST_VIEW", entityType: "doctor", entityId: req.user.doctorId, ip: req.ip });
    res.json({ success: true, message: "Adherence risk retrieved successfully", data });
}
// A short note from the doctor to one of their patients who has a current prescription (shown in the patient's notifications,
// and sent by email when email is set up). Meant for the risk list: "this patient is slipping, remind them".
async function nudge(req, res) {
    const patientId = toInt(req.params.patientId, "patientId");
    const doctorId = req.user.doctorId;
    const message = toText(req.body && req.body.message, "message", { required: false, min: 3, max: 300 }) || NUDGE_TEXT;
    const [rows] = await pool.execute(
        `SELECT u.user_id, u.name, u.email
           FROM patients p JOIN users u ON u.user_id = p.user_id AND u.is_active = 1
          WHERE p.patient_id = ?
            AND EXISTS (SELECT 1 FROM prescriptions x
                         WHERE x.patient_id = p.patient_id AND x.doctor_id = ? AND x.status IN ('ACTIVE', 'DISPENSED')
                           AND EXISTS (SELECT 1 FROM prescription_items pi WHERE pi.prescription_id = x.prescription_id AND pi.end_date >= CURDATE()))`,
        [patientId, doctorId]
    );
    // Someone who is not this doctor's patient looks exactly like a patient that does not exist.
    if (!rows.length) throw notFound("Patient not found");
    const patient = rows[0];
    const title = `A note from Dr. ${String(req.user.name || "your doctor").replace(/^Dr\.?\s*/i, "")}`;
    const [recent] = await pool.execute(
        "SELECT 1 FROM notifications WHERE user_id = ? AND title = ? AND sent_at >= DATE_SUB(NOW(), INTERVAL ? HOUR) LIMIT 1",
        [patient.user_id, title, NUDGE_GAP_HOURS]
    );
    if (recent.length) throw conflict(`You already sent ${patient.name} a reminder in the last ${NUDGE_GAP_HOURS} hours.`);
    const sent = await notifications.dispatch({ userId: patient.user_id, channel: "EMAIL", recipient: patient.email, title, message });
    await writeAudit({ userId: req.user.id, action: "ADHERENCE_NUDGE", entityType: "patient", entityId: patientId, ip: req.ip });
    res.status(201).json({ success: true, message: "Reminder sent", data: { notification_id: sent.notification_id, patient_id: patientId, status: sent.status } });
}
async function myPrescriptions(req, res) { res.json({ success: true, message: "Prescriptions retrieved successfully", data: await prescriptions.forDoctor(req.user.doctorId) }); }
module.exports = { atRisk, me, myPatients, nudge, myPrescriptions, patient, patientCurrentMedicines, patientPrescriptions, patients };
