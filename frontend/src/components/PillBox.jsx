import React, { useEffect, useState } from "react";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { Notice, Panel } from "./ui";
import "./PillBox.css";

// A weekly pill box: Monday to Sunday across, morning / noon / night down. A compartment fills when its doses were taken,
// so a week reads as a picture of adherence. Tap a compartment to see its doses. `version` changes when a dose is answered.
//   morning: before 12:00    noon: 12:00 to 16:59    night: 17:00 and later
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const mondayOf = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return addDays(x, -((x.getDay() + 6) % 7)); };
const SLOTS = [["morning", "Morning", "☀"], ["noon", "Noon", "◐"], ["night", "Night", "☾"]];
const slotOf = (hhmm) => { const h = Number(hhmm.slice(0, 2)); return h < 12 ? "morning" : h < 17 ? "noon" : "night"; };

// One compartment's look, from its doses.
function stateOf(doses, nowKey) {
  if (!doses.length) return "empty";
  const n = doses.length;
  const c = (s) => doses.filter((d) => d.status === s).length;
  if (c("TAKEN") === n) return "taken";
  if (c("MISSED") > 0) return "missed";
  if (c("SKIPPED") === n) return "skipped";
  if (c("TAKEN") > 0) return "partial";
  // Everything left is pending: due if the time has passed, otherwise still ahead.
  return doses.some((d) => d.scheduled_at <= nowKey) ? "due" : "upcoming";
}

export default function PillBox({ version }) {
  const { call } = useAuth();
  const { t, locale } = useI18n();
  const [monday, setMonday] = useState(() => mondayOf(new Date()));
  const [doses, setDoses] = useState(null);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState(null);   // "YYYY-MM-DD|slot"
  const from = keyOf(monday), to = keyOf(addDays(monday, 6));

  useEffect(() => {
    let stale = false;
    call(`/patients/me/calendar?from=${from}&to=${to}`)
      .then((r) => { if (!stale) { setDoses(r.data.reminders); setError(""); } })
      .catch((e) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [call, from, to, version]);

  const now = new Date();
  const nowKey = `${keyOf(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const today = keyOf(now);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const cell = (day, slot) => (doses || []).filter((d) => d.scheduled_at.slice(0, 10) === day && slotOf(d.scheduled_at.slice(11, 16)) === slot);

  // Adherence for the week so far: taken out of the doses that have been answered or have passed.
  const closed = (doses || []).filter((d) => d.status !== "PENDING" || d.scheduled_at <= nowKey);
  const taken = closed.filter((d) => d.status === "TAKEN").length;
  const pct = closed.length ? Math.round((taken / closed.length) * 100) : null;

  const [pickDay, pickSlot] = picked ? picked.split("|") : [];
  const pickedDoses = picked ? cell(pickDay, pickSlot) : [];
  const title = `${monday.toLocaleDateString(locale, { day: "numeric", month: "short" })} – ${addDays(monday, 6).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <Panel title={t("Weekly pill box")}>
      <div className="pb-bar">
        <div className="pb-nav">
          <button type="button" className="secondary" aria-label={t("Previous week")} onClick={() => { setMonday(addDays(monday, -7)); setPicked(null); }}>‹</button>
          <button type="button" className="secondary" onClick={() => { setMonday(mondayOf(new Date())); setPicked(null); }}>{t("This week")}</button>
          <button type="button" className="secondary" aria-label={t("Next week")} onClick={() => { setMonday(addDays(monday, 7)); setPicked(null); }}>›</button>
        </div>
        <h3 className="pb-title" aria-live="polite">{title}</h3>
        <span className="pb-score" title={t("Taken out of the doses that have passed this week")}>{pct === null ? "–" : `${pct}%`}</span>
      </div>
      <Notice error={error} />
      <div className="pb" role="grid" aria-label={t("Weekly pill box")}>
        <span />
        {days.map((d) => (
          <span key={keyOf(d)} className={`pb-day${keyOf(d) === today ? " today" : ""}`} role="columnheader">
            {d.toLocaleDateString(locale, { weekday: "short" })}<b>{d.getDate()}</b>
          </span>
        ))}
        {SLOTS.map(([slot, label, glyph]) => (
          <React.Fragment key={slot}>
            <span className="pb-slot" role="rowheader"><i aria-hidden="true">{glyph}</i>{t(label)}</span>
            {days.map((d) => {
              const k = keyOf(d), list = cell(k, slot), st = stateOf(list, nowKey), got = list.filter((x) => x.status === "TAKEN").length;
              const name = `${d.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })}, ${t(label)}: ${list.length ? `${got}/${list.length} ${t("taken")}` : t("no doses")}`;
              return (
                <button key={`${k}${slot}`} type="button" role="gridcell" className={`pb-cell ${st}${picked === `${k}|${slot}` ? " on" : ""}`} disabled={!list.length}
                  onClick={() => setPicked(picked === `${k}|${slot}` ? null : `${k}|${slot}`)} aria-label={name} aria-pressed={picked === `${k}|${slot}`}>
                  {st === "taken" ? "✓" : list.length > 1 ? `${got}/${list.length}` : ""}
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </div>
      <ul className="pb-legend" aria-label={t("Legend")}>
        <li><i className="pb-key taken" />{t("Taken")}</li><li><i className="pb-key partial" />{t("Some taken")}</li><li><i className="pb-key skipped" />{t("Skipped")}</li>
        <li><i className="pb-key missed" />{t("Missed")}</li><li><i className="pb-key due" />{t("Due")}</li><li><i className="pb-key upcoming" />{t("Upcoming")}</li>
      </ul>
      {picked && (
        <div className="pb-detail">
          <h4>{new Date(`${pickDay}T00:00:00`).toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })} · {t(SLOTS.find((s) => s[0] === pickSlot)[1])}</h4>
          <ul>{pickedDoses.map((d) => <li key={d.reminder_id}><b>{d.scheduled_at.slice(11, 16)}</b> {d.medicine_name} <span className="muted">· {d.dosage}</span> <span className={`cpill ${d.status.toLowerCase()}`}>{t(d.status === "TAKEN" ? "Taken" : d.status === "SKIPPED" ? "Skipped" : d.status === "MISSED" ? "Missed" : "Pending")}</span></li>)}</ul>
        </div>
      )}
    </Panel>
  );
}
