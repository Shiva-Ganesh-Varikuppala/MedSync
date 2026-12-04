import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { Notice, Panel } from "./ui";
import QrCode from "./QrCode";

// Profile panel for two-factor sign-in with an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, ...).
// Setup: scan the QR code, type the code the app shows, then save the 8 recovery codes (shown once).
export default function TwoFactor() {
  const { call } = useAuth();
  const { t } = useI18n();
  const [status, setStatus] = useState(null);       // { enabled, recovery_codes_left }
  const [setup, setSetup] = useState(null);         // { secret, otpauth_url, qr } while setting up
  const [codes, setCodes] = useState(null);         // recovery codes, shown once
  const [manage, setManage] = useState("");         // "" | "off" | "codes": which password+code form is open
  const [f, setF] = useState({ code: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState({});

  const load = useCallback(() => call("/auth/mfa").then((r) => setStatus(r.data)).catch((e) => setNote({ error: e.message })), [call]);
  useEffect(() => { load(); }, [load]);

  const fail = (e) => setNote({ error: e.message });
  const done = (extra = {}) => { setBusy(false); return load().then(() => extra); };

  async function start() {
    setBusy(true); setNote({});
    try { const r = await call("/auth/mfa/setup", { method: "POST" }); setSetup(r.data); setF({ code: "", password: "" }); }
    catch (e) { fail(e); }
    setBusy(false);
  }

  async function enable(e) {
    e.preventDefault();
    setBusy(true); setNote({});
    try {
      const r = await call("/auth/mfa/enable", { method: "POST", body: { code: f.code.trim() } });
      setCodes(r.data.recovery_codes); setSetup(null); setF({ code: "", password: "" });
      await done();
    } catch (err) { fail(err); setBusy(false); }
  }

  async function confirmManage(e) {
    e.preventDefault();
    setBusy(true); setNote({});
    try {
      const body = { password: f.password, code: f.code.trim() };
      if (manage === "off") {
        await call("/auth/mfa/disable", { method: "POST", body });
        setCodes(null); setNote({ success: "Two-factor sign-in is off." });
      } else {
        const r = await call("/auth/mfa/recovery-codes", { method: "POST", body });
        setCodes(r.data.recovery_codes);
      }
      setManage(""); setF({ code: "", password: "" });
      await done();
    } catch (err) { fail(err); setBusy(false); }
  }

  const copy = async () => {
    try { await navigator.clipboard.writeText(codes.join("\n")); setNote({ success: "Recovery codes copied." }); }
    catch { setNote({ error: "Could not copy. Select the codes and copy them by hand." }); }
  };
  const save = () => {
    const blob = new Blob([`MedSync recovery codes\nEach code works once.\n\n${codes.join("\n")}\n`], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "medsync-recovery-codes.txt"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  if (!status) return <Panel title="Two-factor sign-in"><Notice {...note} /><p className="muted">Loading…</p></Panel>;

  return (
    <Panel title="Two-factor sign-in">
      <p className="muted small">An extra step at sign-in: besides your password you type a 6-digit code from an authenticator app on your phone. Optional, and recommended for doctors and pharmacy staff.</p>
      <Notice {...note} />

      {codes && (
        <div role="status">
          <p><strong>Save your recovery codes.</strong> Each works once if you lose your phone. They are not shown again.</p>
          <div className="mfa-codes">{codes.map((c) => <span key={c}>{c}</span>)}</div>
          <div className="actions">
            <button type="button" className="secondary" onClick={copy}>Copy</button>
            <button type="button" className="secondary" onClick={save}>Download</button>
            <button type="button" onClick={() => setCodes(null)}>I saved them</button>
          </div>
        </div>
      )}

      {!codes && !status.enabled && !setup && <button disabled={busy} onClick={start}>{busy ? "Preparing…" : "Set up two-factor"}</button>}

      {!codes && !status.enabled && setup && (
        <form className="form" onSubmit={enable}>
          <div className="mfa-setup">
            <QrCode rows={setup.qr} size={176} label="Scan with your authenticator app" />
            <div>
              <p><b>1.</b> Open your authenticator app and scan the code. Cannot scan? Type this key instead:</p>
              <p className="mfa-secret">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</p>
              <p><b>2.</b> Type the 6-digit code the app shows.</p>
              <label>6-digit code<input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, "").slice(0, 6) })} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required /></label>
            </div>
          </div>
          <button disabled={busy || f.code.length !== 6}>{busy ? "Checking…" : "Turn on"}</button>
          <button type="button" className="link" onClick={() => { setSetup(null); setNote({}); }}>Cancel</button>
        </form>
      )}

      {status.enabled && !manage && (
        <>
          <p className="success" role="status">{status.recovery_codes_left === 1 ? t("On. {n} recovery code left.", { n: 1 }) : t("On. {n} recovery codes left.", { n: status.recovery_codes_left })}</p>
          {status.recovery_codes_left <= 2 && <p className="error">You are running low. Make new recovery codes.</p>}
          <div className="actions">
            <button className="secondary" onClick={() => { setManage("codes"); setNote({}); }}>New recovery codes</button>
            <button className="secondary" onClick={() => { setManage("off"); setNote({}); }}>Turn off</button>
          </div>
        </>
      )}

      {status.enabled && manage && (
        <form className="form" onSubmit={confirmManage}>
          <p className="muted small">{manage === "off" ? "To turn two-factor off," : "To make new recovery codes (the old ones stop working),"} confirm with your password and a current code or a recovery code.</p>
          <label>Password<input required type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
          <label>Code<input required autoComplete="one-time-code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></label>
          <button disabled={busy}>{busy ? "Checking…" : manage === "off" ? "Turn off" : "Make new codes"}</button>
          <button type="button" className="link" onClick={() => { setManage(""); setF({ code: "", password: "" }); }}>Cancel</button>
        </form>
      )}
    </Panel>
  );
}
