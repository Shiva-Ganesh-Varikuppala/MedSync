import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { Notice, Panel } from "./ui";
import { confirmDialog } from "./Dialog";
import QrCode from "./QrCode";
import "./TwoFactor.css";

// Profile panel for two-factor sign-in. Each person chooses how they get their second code:
//   an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, ...) or a code sent to their email.
// Setup: pick a method, prove it works with a code, then save the 8 recovery codes (shown once).
// Turning it off needs the password and a code. Remembered browsers can be forgotten here.
// onStatus (optional) is told the latest status, so a "set this up to continue" screen can close itself.
export default function TwoFactor({ onStatus }) {
  const { call } = useAuth();
  const { t, locale } = useI18n();
  const [status, setStatus] = useState(null);       // { enabled, method, recovery_codes_left, required_by_policy, email_available }
  const [picking, setPicking] = useState(false);    // choosing a method
  const [setup, setSetup] = useState(null);         // { method, ... } while setting up
  const [codes, setCodes] = useState(null);         // recovery codes, shown once
  const [manage, setManage] = useState("");         // "" | "off" | "codes": which password+code form is open
  const [f, setF] = useState({ code: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState({});
  const [devices, setDevices] = useState([]);

  const load = useCallback(() => call("/auth/mfa").then((r) => setStatus(r.data)).catch((e) => setNote({ error: e.message })), [call]);
  const loadDevices = useCallback(() => call("/auth/mfa/devices").then((r) => setDevices(r.data)).catch(() => setDevices([])), [call]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (status && onStatus) onStatus(status); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (status?.enabled) loadDevices(); else setDevices([]); }, [status?.enabled, loadDevices]);

  const fail = (e) => setNote({ error: e.message });
  const done = () => { setBusy(false); return load(); };
  const reset = () => setF({ code: "", password: "" });

  async function start(method) {
    setBusy(true); setNote({});
    try { const r = await call("/auth/mfa/setup", { method: "POST", body: { method } }); setSetup(r.data); setPicking(false); reset(); }
    catch (e) { fail(e); }
    setBusy(false);
  }

  async function enable(e) {
    e.preventDefault();
    setBusy(true); setNote({});
    try {
      const r = await call("/auth/mfa/enable", { method: "POST", body: { code: f.code.trim() } });
      setCodes(r.data.recovery_codes); setSetup(null); reset();
      await done();
    } catch (err) { fail(err); setBusy(false); }
  }

  async function sendConfirmCode() {
    setBusy(true); setNote({});
    try { const r = await call("/auth/mfa/send-code", { method: "POST" }); setNote({ success: t("We emailed a code to {email}.", { email: r.data.email_hint }) }); }
    catch (e) { fail(e); }
    setBusy(false);
  }

  async function confirmManage(e) {
    e.preventDefault();
    setBusy(true); setNote({});
    try {
      const body = { password: f.password, code: f.code.trim() };
      if (manage === "off") {
        await call("/auth/mfa/disable", { method: "POST", body });
        setCodes(null); setNote({ success: t("Two-factor sign-in is off.") });
      } else {
        const r = await call("/auth/mfa/recovery-codes", { method: "POST", body });
        setCodes(r.data.recovery_codes);
      }
      setManage(""); reset();
      await done();
    } catch (err) { fail(err); setBusy(false); }
  }

  async function forget(d) {
    try { await call(`/auth/mfa/devices/${d.id}`, { method: "DELETE" }); setNote({ success: t("That device will ask for a code next time.") }); loadDevices(); }
    catch (e) { fail(e); }
  }
  async function forgetAll() {
    const ok = await confirmDialog({ title: t("Forget all devices?"), message: t("Every browser will ask for a code the next time you sign in."), confirmLabel: t("Forget all") });
    if (!ok) return;
    try { await call("/auth/mfa/devices", { method: "DELETE" }); setNote({ success: t("Every device will ask for a code next time.") }); loadDevices(); }
    catch (e) { fail(e); }
  }

  const copy = async () => {
    try { await navigator.clipboard.writeText(codes.join("\n")); setNote({ success: t("Recovery codes copied.") }); }
    catch { setNote({ error: t("Could not copy. Select the codes and copy them by hand.") }); }
  };
  const save = () => {
    const blob = new Blob([`MedSync recovery codes\nEach code works once.\n\n${codes.join("\n")}\n`], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "medsync-recovery-codes.txt"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const when = (v) => (v ? new Date(v).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" }) : "");

  if (!status) return <Panel title="Two-factor sign-in"><Notice {...note} /><p className="muted">Loading…</p></Panel>;
  const emailMethod = status.method === "EMAIL";

  return (
    <Panel title="Two-factor sign-in">
      <p className="muted small">{t("An extra step at sign-in: besides your password you type a 6-digit code, from an authenticator app on your phone or sent to your email. You choose which. Optional, and recommended for doctors and pharmacy staff.")}</p>
      {status.required_by_policy && <p className="muted small"><b>{t("Your administrator requires two-factor for your role.")}</b></p>}
      <Notice {...note} />

      {codes && (
        <div role="status">
          <p><strong>{t("Save your recovery codes.")}</strong> {t("Each works once if you lose your phone. They are not shown again.")}</p>
          <div className="mfa-codes">{codes.map((c) => <span key={c}>{c}</span>)}</div>
          <div className="actions">
            <button type="button" className="secondary" onClick={copy}>{t("Copy")}</button>
            <button type="button" className="secondary" onClick={save}>{t("Download")}</button>
            <button type="button" onClick={() => setCodes(null)}>{t("I saved them")}</button>
          </div>
        </div>
      )}

      {!codes && !status.enabled && !setup && !picking && <button disabled={busy} onClick={() => { setPicking(true); setNote({}); }}>{t("Set up two-factor")}</button>}

      {!codes && !status.enabled && !setup && picking && (
        <div className="mfa-pick">
          <p><b>{t("How do you want to get your code?")}</b></p>
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => start("APP")}>{t("Authenticator app")}</button>
            <button type="button" disabled={busy || !status.email_available} onClick={() => start("EMAIL")}>{t("Email code")}</button>
            <button type="button" className="link" onClick={() => setPicking(false)}>{t("Cancel")}</button>
          </div>
          <p className="muted small">{t("An app works without internet and is the stronger choice. An email code needs no extra app.")}</p>
          {!status.email_available && <p className="muted small">{t("Email codes are not available because email is not set up on this server.")}</p>}
        </div>
      )}

      {!codes && !status.enabled && setup && setup.method === "APP" && (
        <form className="form" onSubmit={enable}>
          <div className="mfa-setup">
            <QrCode rows={setup.qr} size={176} label="Scan with your authenticator app" />
            <div>
              <p><b>1.</b> {t("Open your authenticator app and scan the code. Cannot scan? Type this key instead:")}</p>
              <p className="mfa-secret">{setup.secret.replace(/(.{4})/g, "$1 ").trim()}</p>
              <p><b>2.</b> {t("Type the 6-digit code the app shows.")}</p>
              <label>{t("6-digit code")}<input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, "").slice(0, 6) })} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required /></label>
            </div>
          </div>
          <button disabled={busy || f.code.length !== 6}>{busy ? t("Checking…") : t("Turn on")}</button>
          <button type="button" className="link" onClick={() => { setSetup(null); setNote({}); }}>{t("Cancel")}</button>
        </form>
      )}

      {!codes && !status.enabled && setup && setup.method === "EMAIL" && (
        <form className="form" onSubmit={enable}>
          <p>{t("We emailed a 6-digit code to {email}. It works for {n} minutes.", { email: setup.email_hint, n: setup.expires_minutes })}</p>
          <label>{t("6-digit code")}<input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.replace(/\D/g, "").slice(0, 6) })} inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus required /></label>
          <button disabled={busy || f.code.length !== 6}>{busy ? t("Checking…") : t("Turn on")}</button>
          <button type="button" className="link" disabled={busy} onClick={() => start("EMAIL")}>{t("Send a new code")}</button>
          <button type="button" className="link" onClick={() => { setSetup(null); setNote({}); }}>{t("Cancel")}</button>
        </form>
      )}

      {status.enabled && !manage && (
        <>
          <p className="success" role="status">{t(emailMethod ? "On, with a code sent to your email." : "On, with an authenticator app.")} {status.recovery_codes_left === 1 ? t("{n} recovery code left.", { n: 1 }) : t("{n} recovery codes left.", { n: status.recovery_codes_left })}</p>
          {status.recovery_codes_left <= 2 && <p className="error">{t("You are running low. Make new recovery codes.")}</p>}
          <div className="actions">
            <button className="secondary" onClick={() => { setManage("codes"); setNote({}); }}>{t("New recovery codes")}</button>
            {!status.required_by_policy && <button className="secondary" onClick={() => { setManage("off"); setNote({}); }}>{t("Turn off")}</button>}
          </div>
        </>
      )}

      {status.enabled && manage && (
        <form className="form" onSubmit={confirmManage}>
          <p className="muted small">{manage === "off" ? t("To turn two-factor off,") : t("To make new recovery codes (the old ones stop working),")} {emailMethod ? t("confirm with your password and a code we email you, or a recovery code.") : t("confirm with your password and a current code or a recovery code.")}</p>
          <label>{t("Password")}<input required type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
          <label>{t("Code")}<input required autoComplete="one-time-code" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></label>
          {emailMethod && <button type="button" className="secondary" disabled={busy} onClick={sendConfirmCode}>{t("Email me a code")}</button>}
          <button disabled={busy}>{busy ? t("Checking…") : manage === "off" ? t("Turn off") : t("Make new codes")}</button>
          <button type="button" className="link" onClick={() => { setManage(""); reset(); }}>{t("Cancel")}</button>
        </form>
      )}

      {status.enabled && devices.length > 0 && (
        <div className="mfa-devices">
          <h3>{t("Remembered devices")}</h3>
          <p className="muted small">{t("These browsers skip the code at sign-in for 30 days. Forget one if you no longer trust it.")}</p>
          <ul className="list">
            {devices.map((d) => (
              <li key={d.id} className="row">
                <strong>{d.label}</strong>
                <span className="muted small">{d.last_used_at ? t("Last used {date}", { date: when(d.last_used_at) }) : t("Added {date}", { date: when(d.created_at) })} · {t("until {date}", { date: when(d.expires_at) })}</span>
                <div className="actions"><button type="button" className="secondary" onClick={() => forget(d)}>{t("Forget")}</button></div>
              </li>
            ))}
          </ul>
          {devices.length > 1 && <button type="button" className="secondary" onClick={forgetAll}>{t("Forget all devices")}</button>}
        </div>
      )}
    </Panel>
  );
}
