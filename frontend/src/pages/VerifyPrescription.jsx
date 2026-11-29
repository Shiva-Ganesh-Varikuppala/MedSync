import React, { useEffect, useState } from "react";
import { api } from "../api";
import Brand from "../components/Brand";
import ThemeToggle from "../components/ThemeToggle";
import "./VerifyPrescription.css";

// Public page opened by scanning the QR code on a printed prescription: /verify-prescription/<code>
// It shows only what a pharmacist needs to compare with the paper: state, who issued it, when, and the fingerprint.
const STATES = {
  VALID: { title: "Genuine and valid", text: "MedSync issued this prescription and it can still be dispensed.", tone: "ok" },
  DISPENSED: { title: "Already dispensed", text: "This prescription was issued by MedSync, but it has already been dispensed.", tone: "warn" },
  EXPIRED: { title: "Expired", text: "This prescription was issued by MedSync, but it is past its end date.", tone: "warn" },
  CANCELLED: { title: "Cancelled", text: "The doctor cancelled this prescription. Do not dispense it.", tone: "bad" }
};

const readCode = () => decodeURIComponent(window.location.pathname.split("/")[2] || "").trim();
const toHome = () => window.location.assign("/");

export default function VerifyPrescription() {
  const [code] = useState(readCode);
  const [view, setView] = useState({ state: "loading" });

  useEffect(() => {
    let alive = true;
    api(`/verify/prescription/${encodeURIComponent(code)}`)
      .then((r) => alive && setView({ state: "done", data: r.data }))
      .catch((err) => alive && setView({ state: "error", message: err.message, notFound: err.status === 404 }));
    return () => { alive = false; };
  }, [code]);

  const d = view.data;
  const s = d ? STATES[d.state] || { title: d.state, text: "", tone: "warn" } : null;
  const fmt = (v) => (v ? String(v).slice(0, 10) : "");

  return (
    <main className="auth">
      <ThemeToggle floating />
      <section className="hero">
        <div className="brand"><Brand size={34} /></div>
        <h1>Prescription <em>check.</em></h1>
        <p className="lead">Compare this page with the paper in your hand. If anything differs, do not dispense.</p>
      </section>
      <section className="card form verify-rx" aria-live="polite">
        {view.state === "loading" && <><h2>Checking…</h2><p className="muted">One moment, please.</p></>}
        {view.state === "error" && (
          <>
            <h2>{view.notFound ? "Not recognised" : "Could not check"}</h2>
            <p className="error" role="alert">{view.notFound ? "MedSync has no prescription with this code. The paper may be forged or the code damaged." : view.message}</p>
          </>
        )}
        {d && (
          <>
            <div className={`verify-state ${s.tone}`} role="status">
              <strong>{s.title}</strong>
              <span>{s.text}</span>
            </div>
            <dl className="verify-facts">
              <div><dt>Prescription</dt><dd>#{d.prescription_number}</dd></div>
              <div><dt>Issued on</dt><dd>{fmt(d.issued_on)}</dd></div>
              <div><dt>Doctor</dt><dd>{d.doctor.name}{d.doctor.specialization ? `, ${d.doctor.specialization}` : ""}</dd></div>
              {d.doctor.license_number && <div><dt>Licence</dt><dd>{d.doctor.license_number}</dd></div>}
              <div><dt>Patient</dt><dd>{d.patient_initials}</dd></div>
              <div><dt>Medicines</dt><dd>{d.medicine_count}</dd></div>
              {d.dispensed_on && <div><dt>Dispensed on</dt><dd>{fmt(d.dispensed_on)}</dd></div>}
            </dl>
            <div className="verify-print">
              <small>Fingerprint</small>
              <code>{d.fingerprint}</code>
              <p className="muted small">It is printed at the bottom of the genuine prescription. If the printed value is different, the medicines on the paper were changed.</p>
            </div>
          </>
        )}
        <button type="button" className="link" onClick={toHome}>Go to MedSync</button>
      </section>
    </main>
  );
}
