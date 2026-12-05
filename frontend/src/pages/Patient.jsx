import React, { useCallback, useEffect, useState } from "react";
import { useAuth } from "../auth";
import { List, Notice, Panel, Tiles, rxStatus } from "../components/ui";
import PrescriptionDetail from "../components/PrescriptionDetail";
import { BarChart, Donut } from "../components/Charts";
import { NotificationList } from "../components/Notifications";
import Appointments from "../components/Appointments";
import CareCalendar from "../components/CareCalendar";
import { PatientOverview } from "../components/Overview";
import { pickTab } from "../router";
import { PatientRefills } from "../components/Refills";
import { useI18n } from "../i18n";
import SideTabs from "../components/SideTabs";
import DoseDeck from "../components/DoseDeck";
import DayBoard from "../components/DayBoard";
import PillBox from "../components/PillBox";
import GlassClock from "../components/GlassClock";
import NotificationStack from "../components/NotificationStack";
import Skeleton from "../components/Skeleton";

const hhmm = (s) => s.slice(11, 16);
const day = (s) => s.slice(0, 10);
const prettyDay = (d, locale) => new Date(`${d}T00:00:00`).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });

const TAB_KEYS = ["overview", "today", "calendar", "rx", "refills", "appts", "notifications"];

// The open tab comes from the address bar (see router.js), so links, Back and reload work.
export default function Patient({ tab: shownTab, setTab }) {
  const tab = pickTab(shownTab, TAB_KEYS, "overview");
  const { t } = useI18n();
  return (
    <>
      <SideTabs label="Patient sections">
        {[["overview", "Overview"], ["today", "Today & reminders"], ["calendar", "Calendar"], ["rx", "My prescriptions"], ["refills", "Refills"], ["appts", "Appointments"], ["notifications", "Notifications"]].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "active" : ""} onClick={() => setTab(k)}>{t(l)}</button>
        ))}
      </SideTabs>
      {tab === "overview" ? <PatientOverview go={setTab} /> : tab === "today" ? <Reminders /> : tab === "calendar" ? <CareCalendar /> : tab === "rx" ? <Prescriptions /> : tab === "refills" ? <PatientRefills /> : tab === "appts" ? <Appointments role="PATIENT" /> : <NotificationList />}
    </>
  );
}

function Reminders() {
  const { call } = useAuth();
  const { t, locale } = useI18n();
  const [due, setDue] = useState([]);
  const [all, setAll] = useState([]);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const [d, a] = await Promise.all([call("/reminders/due"), call("/patients/me/reminders")]);
      setDue(d.data); setAll(a.data); setError("");
    } catch (e) { setError(e.message); }
  }, [call]);
  useEffect(() => { load(); }, [load]);

  async function answer(id, status) {
    try { await call(`/reminders/${id}/status`, { method: "PATCH", body: { status } }); load(); return true; }
    catch (e) { setError(e.message); return false; }
  }

  const dueIds = new Set(due.map((r) => r.reminder_id));
  const upcoming = all.filter((r) => r.status === "PENDING" && !dueIds.has(r.reminder_id));
  const nextDose = [...upcoming].sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))[0];
  const taken = all.filter((r) => r.status === "TAKEN").length;
  const skipped = all.filter((r) => r.status === "SKIPPED").length;
  // Doses nobody answered within the grace period are marked MISSED by the server.
  const missed = all.filter((r) => r.status === "MISSED");
  const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 7);
  const missedRecent = missed.filter((r) => new Date(r.scheduled_at.replace(" ", "T")) >= weekAgo).sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at));
  const answered = taken + skipped + missed.length;
  const adherence = answered ? Math.round((taken / answered) * 100) : 0;
  // Doses marked taken on each of the last 7 days, oldest first.
  const last7 = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); const key = d.toLocaleDateString("en-CA"); return { label: d.toLocaleDateString(locale, { weekday: "short" }), value: all.filter((r) => r.status === "TAKEN" && day(r.scheduled_at) === key).length }; });

  return (
    <>
      <Notice error={error} onRetry={load} />
      <GlassClock dueCount={due.length} next={nextDose ? { name: nextDose.medicine_name, at: nextDose.scheduled_at } : null} />
      <Tiles items={[[due.length, t("Doses to confirm"), "orange"], [upcoming.length, t("Upcoming doses"), "yellow"], [`${adherence}%`, t("Adherence so far"), "purple"], [missed.length, t("Missed doses"), "red"]]} />
      <Panel title={t("Doses to confirm")}>
        <DoseDeck doses={due} onAnswer={answer} describe={(r) => t("Was due {day} at {time}", { day: prettyDay(day(r.scheduled_at), locale), time: hhmm(r.scheduled_at) })} />
      </Panel>
      <DayBoard version={`${taken}-${skipped}-${missed.length}-${due.length}`} onAnswer={answer} />
      {missedRecent.length > 0 && (
        <Panel title={t("Missed doses, last 7 days")}>
          <p className="muted small">{t("These doses were not answered in time. If you did take one, mark it so your record is correct.")}</p>
          <List rows={missedRecent} render={(r) => (
            <>
              <strong>{r.medicine_name} — {r.dosage} <span className="badge EXPIRED">{t("Missed")}</span></strong>
              <span>{t("Was due {day} at {time}", { day: prettyDay(day(r.scheduled_at), locale), time: hhmm(r.scheduled_at) })}</span>
              <div className="actions"><button className="secondary" onClick={() => answer(r.reminder_id, "TAKEN")}>{t("I took it late")}</button></div>
            </>
          )} />
        </Panel>
      )}
      {/* Pill box and the adherence ring share one row, so neither leaves an empty half-width gap. */}
      <section className="today-split">
        <PillBox version={`${taken}-${skipped}-${missed.length}-${due.length}`} />
        <Panel title={t("Your adherence so far")}>
          <Donut center={`${adherence}%`} caption={t("taken")} parts={[{ label: t("Taken"), value: taken, color: "#7b5cf0" }, { label: t("Skipped"), value: skipped, color: "#ff8a4c" }, { label: t("Missed"), value: missed.length, color: "#e5484d" }]} />
        </Panel>
      </section>
      <Panel title={t("Doses taken, last 7 days")}><BarChart data={last7} /></Panel>
    </>
  );
}

function Prescriptions() {
  const { call } = useAuth();
  const { t } = useI18n();
  const [mode, setMode] = useState("active");
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);   // "Try again" bumps this to load once more
  useEffect(() => {
    setRows(null); setOpen(null); setError("");
    call(mode === "active" ? "/patients/me/prescriptions/active" : "/patients/me/prescriptions?status=past")
      .then((r) => { setRows(r.data); setError(""); }).catch((e) => setError(e.message));
  }, [mode, call, tick]);
  return (
    <Panel title={t("My prescriptions")}>
      <div className="tabs">
        <button className={mode === "active" ? "" : "secondary"} onClick={() => setMode("active")}>{t("Active")}</button>
        <button className={mode === "past" ? "" : "secondary"} onClick={() => setMode("past")}>{t("History")}</button>
      </div>
      <Notice error={error} onRetry={() => setTick((n) => n + 1)} />
      {!rows && !error && <Skeleton variant="card" rows={3} />}
      {rows && (rows.length === 0 ? <p className="muted">{mode === "active" ? t("No active prescriptions.") : t("No past prescriptions.")}</p> : (
        // A wallet: one card per prescription. Tap to open the medicines and the verification QR code.
        <NotificationStack label={t("My prescriptions")} items={rows.map((p) => ({
          id: p.prescription_id,
          tone: p.status === "CANCELLED" ? "red" : p.status === "DISPENSED" ? "orange" : "violet",
          title: p.diagnosis,
          when: p.prescription_date,
          message: `${p.doctor_name} · ${rxStatus(p.status)}`,
          fields: [[t("Doctor"), p.doctor_name], [t("Status"), rxStatus(p.status)]],
          body: <PrescriptionDetail id={p.prescription_id} />
        }))} />
      ))}
    </Panel>
  );
}
