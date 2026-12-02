import React, { useEffect, useState } from "react";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { Notice, Panel } from "./ui";
import "./DayBoard.css";

// Two views of "today" for the patient, from one call to the calendar endpoint (today only):
//   DayTimeline: a vertical line from morning to night with every dose as a bubble and a marker for the current time.
//   CourseRings: one ring per medicine being taken, filling as the course goes, with the days left.
// `version` changes whenever a dose is answered, so both reload.
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const minutesOf = (s) => Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16));
const dayNumber = (s) => Math.round(Date.parse(`${s}T00:00:00Z`) / 86400000);   // whole days, no time-zone drift

const STATE = { TAKEN: "Taken", SKIPPED: "Skipped", MISSED: "Missed", PENDING: "Pending" };

function useToday(version) {
  const { call } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [today, setToday] = useState(() => keyOf(new Date()));
  useEffect(() => {
    let stale = false;
    const day = keyOf(new Date());
    call(`/patients/me/calendar?from=${day}&to=${day}`)
      .then((r) => { if (!stale) { setData(r.data); setToday(day); setError(""); } })
      .catch((e) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [call, version]);
  return { data, error, today };
}

function useNowMinutes() {
  const [now, setNow] = useState(() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); });
  useEffect(() => {
    const id = setInterval(() => { const d = new Date(); setNow(d.getHours() * 60 + d.getMinutes()); }, 60000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function DayTimeline({ data }) {
  const { t } = useI18n();
  const now = useNowMinutes();
  const doses = data.reminders;
  if (!doses.length) return <p className="muted">{t("No doses today.")}</p>;
  // Put the "now" marker where the current time falls among the doses.
  const entries = [];
  let placed = false;
  doses.forEach((r) => {
    if (!placed && minutesOf(r.scheduled_at) > now) { entries.push({ now: true }); placed = true; }
    entries.push(r);
  });
  if (!placed) entries.push({ now: true });
  return (
    <ol className="dt" aria-label={t("Today's timeline")}>
      {entries.map((e) => {
        if (e.now) {
          const h = `${pad(Math.floor(now / 60))}:${pad(now % 60)}`;
          return <li key="now" className="dt-now" aria-label={`${t("Now")} ${h}`}><span>{t("Now")} · {h}</span></li>;
        }
        const late = e.status === "PENDING" && minutesOf(e.scheduled_at) <= now;   // due and not answered yet
        const state = late ? "due" : e.status.toLowerCase();
        return (
          <li key={e.reminder_id} className={`dt-item ${state}`}>
            <span className="dt-time">{e.scheduled_at.slice(11, 16)}</span>
            <i className="dt-dot" aria-hidden="true" />
            <div className="dt-card">
              <strong>{e.medicine_name}</strong>
              <span className="muted small">{e.dosage}</span>
              <span className={`dt-pill ${state}`}>{late ? t("Due now") : t(STATE[e.status] || e.status)}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Ring({ course, today }) {
  const { t } = useI18n();
  const total = Math.max(dayNumber(course.end_date) - dayNumber(course.start_date) + 1, 1);
  const done = Math.min(Math.max(dayNumber(today) - dayNumber(course.start_date) + 1, 0), total);
  const left = Math.max(dayNumber(course.end_date) - dayNumber(today), 0);
  const tone = left === 0 ? "last" : left <= 7 ? "soon" : "ok";
  const r = 26, c = 2 * Math.PI * r;
  return (
    <li className={`cr ${tone}`}>
      <svg viewBox="0 0 64 64" width="64" height="64" role="img" aria-label={`${course.medicine_name}: ${t("day {n} of {total}", { n: done, total })}`}>
        <circle cx="32" cy="32" r={r} className="cr-track" />
        <circle cx="32" cy="32" r={r} className="cr-fill" strokeDasharray={`${(done / total) * c} ${c}`} transform="rotate(-90 32 32)" />
        <text x="32" y="37" textAnchor="middle" className="cr-num">{left}</text>
      </svg>
      <div>
        <strong>{course.medicine_name}</strong>
        <span className="muted small">{course.dosage}{course.count > 1 ? ` · ${t("{n} prescriptions", { n: course.count })}` : ""}</span>
        <span className="cr-left">{left === 0 ? t("Last day") : t("{n} days left", { n: left })}</span>
      </div>
    </li>
  );
}

export function CourseRings({ data, today }) {
  const { t } = useI18n();
  if (!data.courses.length) return <p className="muted">{t("No medicines in progress.")}</p>;
  // The same medicine and dose from several prescriptions is one ring: it runs from the earliest start to the latest end.
  const merged = new Map();
  data.courses.forEach((c) => {
    const key = `${c.medicine_name}|${c.dosage}`;
    const m = merged.get(key);
    if (!m) merged.set(key, { ...c, count: 1 });
    else {
      if (c.start_date < m.start_date) m.start_date = c.start_date;
      if (c.end_date > m.end_date) m.end_date = c.end_date;
      m.count += 1;
    }
  });
  return <ul className="crs" aria-label={t("Courses")}>{[...merged.values()].map((c) => <Ring key={c.prescription_item_id} course={c} today={today} />)}</ul>;
}

// Both panels together.
export default function DayBoard({ version }) {
  const { t } = useI18n();
  const { data, error, today } = useToday(version);
  return (
    <section className="day-board">
      <Panel title={t("Today's timeline")}>
        <Notice error={error} />
        {data ? <DayTimeline data={data} /> : !error && <p className="muted">{t("Loading…")}</p>}
      </Panel>
      <Panel title={t("My courses")}>
        {data ? <CourseRings data={data} today={today} /> : !error && <p className="muted">{t("Loading…")}</p>}
      </Panel>
    </section>
  );
}
