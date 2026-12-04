import React, { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../auth";
import { useI18n } from "../../i18n";
import { List, Notice, Panel } from "../../components/ui";
import { confirmDialog } from "../../components/Dialog";

// Pulls the 24-character code out of a pasted link or the code itself.
const codeFrom = (text) => (String(text || "").match(/[a-f0-9]{24}/i) || [])[0]?.toLowerCase() || "";
const STATE_TEXT = { VALID: "Genuine and valid", DISPENSED: "Already dispensed", EXPIRED: "Expired", CANCELLED: "Cancelled: do not dispense" };

// Checks a printed prescription: paste the link or code under its QR code, or scan it with the camera where the browser can.
function QrCheck({ onOpen }) {
  const { call } = useAuth();
  const [text, setText] = useState("");
  const [res, setRes] = useState(null);
  const [err, setErr] = useState("");
  const [scanning, setScanning] = useState(false);
  const video = useRef(null);
  const canScan = typeof window !== "undefined" && "BarcodeDetector" in window && navigator.mediaDevices?.getUserMedia;

  async function check(value = text) {
    const code = codeFrom(value);
    setRes(null); setErr("");
    if (!code) { setErr("Paste the link or the 24-character code from the QR code."); return; }
    try { const r = await call(`/verify/prescription/${code}`); setRes(r.data); }
    catch (e) { setErr(e.message); }
  }

  useEffect(() => {
    if (!scanning) return undefined;
    let stream; let alive = true; let timer;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!alive) { stream.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = stream; await video.current.play();
        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        timer = setInterval(async () => {
          try {
            const found = await detector.detect(video.current);
            const code = found.length ? codeFrom(found[0].rawValue) : "";
            if (code) { setScanning(false); setText(code); check(code); }
          } catch { /* keep trying */ }
        }, 400);
      } catch { setErr("The camera could not be opened. Paste the link or code instead."); setScanning(false); }
    })();
    return () => { alive = false; clearInterval(timer); if (stream) stream.getTracks().forEach((t) => t.stop()); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scanning]);

  return (
    <Panel title="Check a printed prescription (QR code)">
      <form className="inline" onSubmit={(e) => { e.preventDefault(); check(); }}>
        <input className="filter" placeholder="Paste the link or code under the QR code" value={text} onChange={(e) => setText(e.target.value)} aria-label="Prescription QR link or code" />
        <button>Check</button>
        {canScan && <button type="button" className="secondary" onClick={() => setScanning(!scanning)}>{scanning ? "Stop camera" : "Scan with camera"}</button>}
      </form>
      {scanning && <video ref={video} muted playsInline style={{ width: "100%", maxWidth: 320, borderRadius: 12, marginTop: 8 }} />}
      <Notice error={err} />
      {res && (
        <div role="status" style={{ marginTop: 8 }}>
          <p><span className={`badge ${res.state === "VALID" ? "" : "EXPIRED"}`}>{STATE_TEXT[res.state] || res.state}</span> Rx #{res.prescription_number} · issued {res.issued_on} by {res.doctor.name} · patient {res.patient_initials} · {res.medicine_count} medicine(s)</p>
          <p>Fingerprint <code>{res.fingerprint}</code> <span className="muted small">must match the one printed on the paper.</span></p>
          {res.state === "VALID" && <button onClick={() => onOpen(res.prescription_number)}>Review and dispense</button>}
        </div>
      )}
    </Panel>
  );
}

const FREQUENCY = (n) => ({ 1: "once daily", 2: "twice daily", 3: "three times daily", 4: "four times daily" }[n] || `${n}× daily`);

// Pharmacy staff: find an active prescription, check stock for the whole course, then dispense it.
export default function Dispense({ pid, setFlash }) {
  const { call } = useAuth();
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(null); // prescription_id being reviewed
  const [error, setError] = useState("");

  const load = useCallback(() => {
    const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
    return call(`/pharmacies/${pid}/prescriptions/pending${qs}`).then((r) => { setRows(r.data); setError(""); }).catch((e) => setError(e.message));
  }, [call, pid, q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  return (
    <>
      <QrCheck onOpen={setOpen} />
      <Panel title="Prescriptions waiting to be dispensed">
        <input className="filter" placeholder="Search by patient name or prescription number" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search prescriptions" />
        <Notice error={error} />
        {rows && <List rows={rows} empty="No prescriptions are waiting." render={(p) => (
          <>
            <strong>{p.patient_name} <span className="badge EXPIRING_SOON">Waiting</span></strong>
            <span>Rx #{p.prescription_id} · {p.prescription_date} · {p.diagnosis} · {p.doctor_name} · {p.item_count} medicine(s)</span>
            <div className="actions">
              <button className={open === p.prescription_id ? "secondary" : ""} onClick={() => setOpen(open === p.prescription_id ? null : p.prescription_id)}>{open === p.prescription_id ? "Close" : "Review and dispense"}</button>
            </div>
          </>
        )} />}
      </Panel>
      {open && <Review key={open} pid={pid} id={open} onDone={(m) => { setFlash({ success: m }); setOpen(null); load(); }} />}
    </>
  );
}

function Review({ pid, id, onDone }) {
  const { call } = useAuth();
  const { t } = useI18n();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState(false);   // the pharmacist has read the severe interaction(s)
  const box = useRef(null);
  useEffect(() => { if (data) box.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [data]);
  useEffect(() => { call(`/pharmacies/${pid}/prescriptions/${id}/stock`).then((r) => setData(r.data)).catch((e) => setError(e.message)); }, [call, pid, id]);

  async function dispense() {
    const name = data.prescription.patient_name;
    if (!(await confirmDialog({ title: `Dispense prescription #${id}?`, message: `For ${name}. Stock will be reduced and this cannot be undone.`, confirmLabel: "Dispense" }))) return;
    setBusy(true);
    try { await call(`/pharmacies/${pid}/prescriptions/${id}/dispense`, { method: "POST", body: { acknowledge_interactions: reviewed } }); onDone(`Prescription #${id} for ${name} was dispensed and stock was updated.`); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  if (!data) return <Panel title={`Prescription #${id}`}>{error ? <Notice error={error} /> : <p className="muted">Checking stock…</p>}</Panel>;
  const { prescription: rx, items, can_dispense: ok } = data;
  const interactions = data.interactions || [];
  const needsAck = Boolean(data.requires_interaction_acknowledgement);
  return (
    <div ref={box} style={{ scrollMarginTop: "1rem" }}>
    <Panel title={`Prescription #${id} for ${rx.patient_name}`}>
      <p className="muted">{rx.diagnosis} · written by {rx.doctor_name} on {rx.prescription_date}{rx.notes ? ` · Notes: ${rx.notes}` : ""}</p>
      <div className="detail">
        <table>
          <thead><tr><th>Medicine</th><th>How to take</th><th>Needed</th><th>In stock</th><th>Batches to use</th></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.prescription_item_id}>
                <td><b>{i.medicine_name}</b> {i.strength}<br /><span className="muted small">{i.generic_name}</span></td>
                <td>{i.dosage}, {FREQUENCY(i.frequency_per_day)}<br /><span className="muted small">{i.start_date} to {i.end_date} ({i.course_days} days)</span></td>
                <td>{i.required_quantity}</td>
                <td><span className={`badge ${i.is_sufficient ? "" : "EXPIRED"}`}>{i.available_stock} {i.is_sufficient ? "enough" : "not enough"}</span></td>
                <td>{i.suggested_batches.length ? i.suggested_batches.map((b) => <div key={b.batch_id} className="small">Batch {b.batch_number}: take {b.take} <span className="muted">(expires {b.expiry_date})</span></div>) : <span className="muted small">None in date</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {interactions.length > 0 && (
        <>
          <h3>Interaction warnings</h3>
          {interactions.map((w) => (
            <p key={w.interaction_id} className="warning">
              <b>{w.severity}</b> — {w.medicine_1} + {w.medicine_2}: {w.description}
              {w.is_cross_prescription && w.existing_medication && (
                <> <em>{t("{medicine} is already prescribed to this patient (Dr. {doctor}, prescription #{id}, until {date}).", { medicine: w.existing_medication.medicine_name, doctor: w.existing_medication.doctor_name, id: w.existing_medication.prescription_id, date: String(w.existing_medication.end_date).slice(0, 10) })}</em></>
              )}
            </p>
          ))}
          {data.doctor_override_reason
            ? <p className="muted">Reason given by {rx.doctor_name}: <i>{data.doctor_override_reason}</i></p>
            : <p className="muted">The prescriber gave no written reason.</p>}
          {needsAck && (
            <label><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} /> I have reviewed the severe interaction(s) above and confirm this prescription may be dispensed.</label>
          )}
        </>
      )}
      {data.courses_ended && <p className="warning">Every course on this prescription has already ended. Check with the doctor before dispensing it.</p>}
      {!ok && <p className="warning">There is not enough in-date stock for every medicine. Receive more stock before dispensing.</p>}
      <Notice error={error} />
      <div className="actions">
        <button disabled={!ok || busy || (needsAck && !reviewed)} onClick={dispense}>{busy ? "Dispensing…" : "Dispense prescription"}</button>
      </div>
    </Panel>
    </div>
  );
}
