import React, { useEffect, useState } from "react";
import { useAuth } from "../auth";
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

// Loads and shows one prescription with its medicines. Shared by doctor and patient screens.
export default function PrescriptionDetail({ id, onCancel, canAttach = false }) {
  const { call } = useAuth();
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
      <VerifyQr id={id} />
      <Attachments prescriptionId={id} canEdit={canAttach} />
      {error && <p className="error">{error}</p>}
      <button className="secondary" disabled={saving} onClick={pdf}>{saving ? "Preparing…" : "Download PDF"}</button>
      {onCancel && rx.status === "ACTIVE" && <button className="danger-soft" onClick={() => onCancel(rx)}>Cancel prescription</button>}
    </div>
  );
}
