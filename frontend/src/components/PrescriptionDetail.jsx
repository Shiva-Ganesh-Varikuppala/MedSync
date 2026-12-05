import React, { useEffect, useState } from "react";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import Attachments from "./Attachments";
import { downloadFile } from "./download";
import QrCode from "./QrCode";
import "../pages/VerifyPrescription.css";

// The prescription's verification QR code, fetched when the section is opened. It is the same code printed on the PDF.
function VerifyQr({ id }) {
  const { call } = useAuth();
  const [v, setV] = useState(null);
  const [err, setErr] = useState("");
  const load = (e) => { if (e.currentTarget.open && !v) call(`/verify/prescriptions/${id}/qr`).then((r) => setV(r.data)).catch((x) => setErr(x.message)); };
  return (
    <details onToggle={load} style={{ margin: "10px 0" }}>
      <summary>Verification QR code</summary>
      {err && <p className="error">{err}</p>}
      {v && (
        <div className="mfa-setup" style={{ marginTop: 8 }}>
          <QrCode rows={v.qr} size={140} label="Prescription verification QR code" />
          <div>
            <p className="muted small">A pharmacist scans this to check the prescription is genuine. It is also printed on the PDF.</p>
            <p>Fingerprint: <code>{v.fingerprint}</code></p>
            <p className="small" style={{ wordBreak: "break-all" }}><a href={v.url} target="_blank" rel="noreferrer">{v.url}</a></p>
          </div>
        </div>
      )}
    </details>
  );
}

// Plain-language guide to one medicine, loaded when opened and again if the language is switched. General information only.
function MedicineInfo({ item }) {
  const { call } = useAuth();
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!open) return undefined;
    let stale = false;
    setInfo(null); setErr("");
    call(`/medicines/${item.medicine_id}/info?lang=${lang}`).then((r) => { if (!stale) setInfo(r.data); }).catch((e) => { if (!stale) setErr(e.message); });
    return () => { stale = true; };
  }, [open, lang, item.medicine_id, call]);
  return (
    <details className="med-info" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t("About {medicine}", { medicine: item.medicine_name })}</summary>
      {err && <p className="error">{err}</p>}
      {open && !info && !err && <p className="muted small">{t("Loading")}…</p>}
      {info && (
        <dl className="med-info-body" data-no-i18n>
          {info.purpose && <><dt>{t("What it is for")}</dt><dd>{info.purpose}</dd></>}
          {info.how && <><dt>{t("How to take it")}</dt><dd>{info.how}</dd></>}
          {info.watch && <><dt>{t("Things to watch for")}</dt><dd>{info.watch}</dd></>}
          {!info.available && <dd className="muted">{t("There is no detailed guide for this medicine yet. Ask your doctor or pharmacist.")}</dd>}
        </dl>
      )}
      {info && <p className="muted small">{t("General information only. Always follow the instructions your doctor gave you.")}</p>}
    </details>
  );
}

const SLOTS = Array.from({ length: 24 }, (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);
const ymd = (d) => d.toLocaleDateString("en-CA");
const addDays = (s, n) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() + n); return d; };

// Doctor: book a follow-up straight from the prescription. The suggested day is the day after the last course ends.
function FollowUp({ rx }) {
  const { call } = useAuth();
  const { t, locale } = useI18n();
  const tomorrow = ymd(addDays(ymd(new Date()), 1));
  const lastEnd = rx.items.reduce((m, i) => (String(i.end_date).slice(0, 10) > m ? String(i.end_date).slice(0, 10) : m), "");
  const suggested = lastEnd && ymd(addDays(lastEnd, 1)) > tomorrow ? ymd(addDays(lastEnd, 1)) : tomorrow;
  const [f, setF] = useState({ date: suggested, time: "10:00", reason: "" });
  const [note, setNote] = useState({});
  const [busy, setBusy] = useState(false);
  async function book(e) {
    e.preventDefault(); setBusy(true); setNote({});
    try {
      const r = await call("/appointments/follow-up", { method: "POST", body: { patient_id: rx.patient_id, scheduled_at: `${f.date} ${f.time}`, reason: f.reason.trim() || undefined } });
      const when = new Date(`${r.data.scheduled_at.slice(0, 10)}T${r.data.scheduled_at.slice(11, 16)}:00`).toLocaleString(locale, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
      setNote({ success: t("Follow-up booked for {name}: {when}.", { name: rx.patient_name, when }) });
    } catch (err) { setNote({ error: err.message }); } finally { setBusy(false); }
  }
  return (
    <details className="follow-up" style={{ margin: "10px 0" }}>
      <summary>{t("Book a follow-up")}</summary>
      <form className="form" onSubmit={book}>
        {lastEnd && <p className="muted small">{t("The last course ends on {date}.", { date: new Date(`${lastEnd}T00:00:00`).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }) })}</p>}
        <div className="inline">
          <input type="date" required aria-label={t("Date")} value={f.date} min={tomorrow} max={ymd(addDays(ymd(new Date()), 90))} onChange={(e) => setF({ ...f, date: e.target.value })} />
          <select aria-label={t("Time")} value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })}>{SLOTS.map((s) => <option key={s}>{s}</option>)}</select>
        </div>
        <label>{t("Reason (optional)")}<input maxLength={230} placeholder={t("e.g. Review blood pressure")} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
        <p className="muted small">{t("It is confirmed straight away and the patient is notified.")}</p>
        <div className="notice-slot">{note.error ? <p className="error" role="alert">{note.error}</p> : note.success ? <p className="success" role="status">{note.success}</p> : null}</div>
        <button disabled={busy}>{busy ? t("Booking…") : t("Book follow-up")}</button>
      </form>
    </details>
  );
}

// Loads and shows one prescription with its medicines. Shared by doctor and patient screens.
export default function PrescriptionDetail({ id, onCancel, canAttach = false }) {
  const { call, role } = useAuth();
  const [rx, setRx] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function pdf() {
    setSaving(true); setError("");
    try { await downloadFile(call, `/export/prescriptions/${id}`, `medsync-prescription-${id}.pdf`); }
    catch (e) { setError(e.message); } finally { setSaving(false); }
  }
  useEffect(() => { call(`/prescriptions/${id}`).then((r) => setRx(r.data)).catch((e) => setError(e.message)); }, [id, call]);
  if (error && !rx) return <p className="error">{error}</p>;
  if (!rx) return <p className="muted">Loading…</p>;
  return (
    <div className="detail">
      {rx.notes && <p><b>Notes:</b> {rx.notes}</p>}
      <table>
        <thead><tr><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>From</th><th>To</th></tr></thead>
        <tbody>{rx.items.map((i) => (
          <tr key={i.prescription_item_id}><td>{i.medicine_name}</td><td>{i.dosage}</td><td>{i.frequency}</td><td>{i.start_date}</td><td>{i.end_date}</td></tr>
        ))}</tbody>
      </table>
      <div className="med-infos">{rx.items.map((i) => <MedicineInfo key={i.prescription_item_id} item={i} />)}</div>
      {role === "DOCTOR" && rx.status !== "CANCELLED" && <FollowUp rx={rx} />}
      <VerifyQr id={id} />
      <Attachments prescriptionId={id} canEdit={canAttach} />
      {error && <p className="error">{error}</p>}
      <button className="secondary" disabled={saving} onClick={pdf}>{saving ? "Preparing…" : "Download PDF"}</button>
      {onCancel && rx.status === "ACTIVE" && <button className="danger-soft" onClick={() => onCancel(rx)}>Cancel prescription</button>}
    </div>
  );
}
