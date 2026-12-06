import React, { useEffect, useState } from "react";
import { api } from "../api";
import Brand from "../components/Brand";
import ThemeToggle from "../components/ThemeToggle";
import { useI18n } from "../i18n";

// Opened from the link in the "turn off two-factor" email: /reset-two-factor?token=...
// The token is sent with POST (a link that acts on GET could be triggered by mail scanners) and is removed from the
// address bar straight away so it is not kept in history or screenshots.
const attempts = new Map(); // token -> promise, so React StrictMode's second run does not use the link twice

function readToken() {
  const token = new URLSearchParams(window.location.search).get("token") || "";
  if (token) window.history.replaceState(null, "", window.location.pathname);
  return token;
}

const toLogin = () => window.location.assign("/");

export default function ResetTwoFactor() {
  const { t } = useI18n();
  const [token] = useState(readToken);
  const [view, setView] = useState({ state: token ? "ready" : "invalid" });

  // Nothing happens until the person presses the button, so a link that is merely previewed does nothing.
  function confirm() {
    setView({ state: "loading" });
    if (!attempts.has(token)) attempts.set(token, api("/auth/mfa/reset-confirm", { method: "POST", body: { token } }).then(
      () => ({ state: "success" }),
      (err) => ({ state: err.status === 410 ? "expired" : err.status === 409 ? "used" : err.status === 0 ? "error" : "invalid", message: err.message })
    ));
    attempts.get(token).then((result) => { if (result.state === "error") attempts.delete(token); setView(result); });
  }

  useEffect(() => {
    if (view.state !== "success") return undefined;
    const timer = setTimeout(toLogin, 6000);
    return () => clearTimeout(timer);
  }, [view.state]);

  const titles = { ready: "Turn off two-factor sign-in?", loading: "Working…", success: "Two-factor is off", expired: "This link has expired", used: "Link already used", invalid: "This link is not valid", error: "Something went wrong" };
  const texts = {
    ready: "This turns off two-factor sign-in for your account and signs you out everywhere. You can set it up again from your profile after signing in.",
    loading: "One moment, please.",
    success: "Done. You can now sign in with your password. Taking you to sign in…",
    expired: "These links work for one hour. Go back to sign in and ask for a new one.",
    used: "This link was already used. Try signing in with your password.",
    invalid: "The link may be incomplete or replaced by a newer one. Ask for a new one from the sign-in page.",
    error: view.message
  };

  return (
    <main className="auth">
      <ThemeToggle floating />
      <section className="hero">
        <div className="brand"><Brand size={34} /></div>
        <h1>{t("Medication care,")} <em>{t("in sync.")}</em></h1>
      </section>
      <section className="card form" aria-live="polite">
        <h2>{t(titles[view.state])}</h2>
        <p className={view.state === "success" ? "success" : view.state === "ready" || view.state === "loading" || view.state === "used" ? "muted" : "error"} role={view.state === "success" ? "status" : undefined}>{view.state === "error" ? texts.error : t(texts[view.state])}</p>
        {view.state === "ready" && <button type="button" className="danger" onClick={confirm}>{t("Turn off two-factor")}</button>}
        {view.state !== "loading" && <button type="button" className={view.state === "success" ? "" : "link"} onClick={toLogin}>{t("Go to sign in")}</button>}
      </section>
    </main>
  );
}
