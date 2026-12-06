import React, { useEffect, useState } from "react";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import Brand from "./Brand";
import TwoFactor from "./TwoFactor";

// When an administrator requires two-factor for a role, people in that role who have not set it up yet see only this
// screen (the server refuses everything else too). Once it is on, the normal app appears.
export default function MfaGate({ children }) {
  const { call, signOut } = useAuth();
  const { t } = useI18n();
  const [state, setState] = useState("checking"); // "checking" | "required" | "ok"
  const [enabled, setEnabled] = useState(false);     // set up just now: wait for "Continue" so the recovery codes are not hidden before they are saved
  useEffect(() => {
    let alive = true;
    call("/auth/mfa").then((r) => { if (alive) setState(r.data.setup_required ? "required" : "ok"); }).catch(() => { if (alive) setState("ok"); });
    return () => { alive = false; };
  }, [call]);

  if (state === "checking") return null;
  if (state === "ok") return children;
  return (
    <main className="mfa-gate" style={{ maxWidth: 640, margin: "0 auto", padding: "40px 16px" }}>
      <div className="brand"><Brand size={32} /></div>
      <h1>{t("Set up two-factor to continue")}</h1>
      <p className="muted">{t("Your administrator requires two-factor sign-in for your role. It takes about a minute.")}</p>
      <TwoFactor onStatus={(s) => setEnabled(Boolean(s.enabled))} />
      {enabled && <button type="button" onClick={() => setState("ok")}>{t("Continue to MedSync")}</button>}
      <button type="button" className="link" onClick={() => signOut()}>{t("Sign out")}</button>
    </main>
  );
}
