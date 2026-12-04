import React, { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import { Notice, Panel, rxStatus } from "./ui";
import Skeleton from "./Skeleton";
import "./MyPatients.css";

// The doctor's own patients, A to Z, so a patient can be picked without remembering the name.
// A letter rail runs down the right edge: touch it and drag (or click a letter, or use the arrow keys) to jump to that
// section; a big letter bubble follows the finger while it is down. A filter box narrows the list as you type.
//
//   <MyPatients patient={chosen} choose={(p) => ...} />      p = { patient_id, name, date_of_birth, gender, ... }
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"];
const ROW = 14;   // height of one letter on the rail, in px (matches the CSS)
const PAD = 6;    // the rail's padding above the first letter (matches the CSS)
const RAIL_MIN = 9; // with fewer patients than this the list is short enough to see whole, so the rail is left out

// A name's section: its first letter with accents removed (É -> E); anything that is not A to Z goes under "#".
const letterOf = (name) => {
  const c = String(name || "").trim().normalize("NFD").replace(/[̀-ͯ]/g, "").charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : "#";
};

// Whole years since a date of birth (YYYY-MM-DD, local).
const ageOf = (dob) => {
  const d = new Date(`${String(dob).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  const n = new Date();
  let a = n.getFullYear() - d.getFullYear();
  if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a -= 1;
  return a;
};
const PEEK_DELAY = 350;   // ms the pointer rests on a row before its card opens (focus opens it at once)

export default function MyPatients({ patient, choose }) {
  const { call } = useAuth();
  const { t } = useI18n();
  // Whole-sentence strings, so each is one piece of text and can be translated as a unit.
  const rxCount = (n) => t(n === 1 ? "{n} prescription" : "{n} prescriptions", { n });
  const bornLine = (p) => `${t("ID {id} · born {dob}", { id: p.patient_id, dob: p.date_of_birth })}${p.gender ? ` · ${t(p.gender)}` : ""}`;
  const seenLine = (p) => `${rxCount(p.prescription_count)}${p.last_seen ? ` · ${t("last seen {date}", { date: p.last_seen })}` : ""}`;
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [current, setCurrent] = useState("A");   // the section at the top of the list now
  const [scrub, setScrub] = useState(null);      // { letter, index } while a finger or key is on the rail
  const box = useRef(null);
  const rail = useRef(null);
  const wrap = useRef(null);
  const peekTimer = useRef(null);
  const recent = useRef(new Map());                  // patient_id -> that patient's latest prescriptions (fetched once per visit)
  const [peek, setPeek] = useState(null);           // { p, top } while a card is open
  const [peekRx, setPeekRx] = useState(null);        // null = loading, [] = none, "err" = failed

  const closePeek = () => { clearTimeout(peekTimer.current); setPeek(null); };
  function openPeek(p, el, delay) {
    clearTimeout(peekTimer.current);
    peekTimer.current = setTimeout(() => {
      if (!wrap.current || !el.isConnected) return;
      const w = wrap.current.getBoundingClientRect(), r = el.getBoundingClientRect();
      setPeek({ p, top: Math.max(0, Math.min(r.bottom - w.top + 4, w.height - 150)) });
    }, delay);
  }
  useEffect(() => () => clearTimeout(peekTimer.current), []);
  // A card that opens asks for that patient's last prescriptions, once; the answer is kept for the rest of the visit.
  const peekId = peek ? peek.p.patient_id : null;
  useEffect(() => {
    if (peekId == null) return undefined;
    if (recent.current.has(peekId)) { setPeekRx(recent.current.get(peekId)); return undefined; }
    let stale = false;
    setPeekRx(null);
    call(`/doctors/patients/${peekId}/prescriptions`)
      .then((r) => { const rows = r.data.slice(0, 3); recent.current.set(peekId, rows); if (!stale) setPeekRx(rows); })
      .catch(() => { if (!stale) setPeekRx("err"); });
    return () => { stale = true; };
  }, [peekId, call]);
  useEffect(() => {
    if (!peek) return undefined;
    const esc = (e) => { if (e.key === "Escape") closePeek(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [peek]);

  useEffect(() => {
    let stale = false;
    call("/doctors/me/patients").then((r) => { if (!stale) setRows(r.data); }).catch((e) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [call]);

  const sections = useMemo(() => {
    const term = q.trim().toLowerCase();
    const shown = (rows || []).filter((p) => !term || p.name.toLowerCase().includes(term) || String(p.patient_id) === term);
    const map = new Map();
    shown.forEach((p) => { const l = letterOf(p.name); if (!map.has(l)) map.set(l, []); map.get(l).push(p); });
    return { shown, groups: LETTERS.filter((l) => map.has(l)).map((l) => [l, map.get(l)]) };
  }, [rows, q]);
  const has = new Set(sections.groups.map(([l]) => l));
  const showRail = sections.shown.length >= RAIL_MIN;

  // Scroll the list so that section's header is at the top. Instant, like the system index.
  function jump(letter) {
    const el = box.current?.querySelector(`[data-letter="${letter}"]`);
    if (el) { box.current.scrollTop = el.offsetTop; setCurrent(letter); }
  }
  // The letter under a pointer on the rail; a letter with no section lands on the nearest one after it, else before.
  function resolve(index) {
    for (let i = index; i < LETTERS.length; i += 1) if (has.has(LETTERS[i])) return i;
    for (let i = index - 1; i >= 0; i -= 1) if (has.has(LETTERS[i])) return i;
    return -1;
  }
  function at(e) {
    const r = rail.current.getBoundingClientRect();
    const index = Math.min(Math.max(Math.floor((e.clientY - r.top - PAD) / ROW), 0), LETTERS.length - 1);
    const hit = resolve(index);
    if (hit < 0) return;
    setScrub((s) => (s && s.index === hit ? s : { letter: LETTERS[hit], index: hit }));
    jump(LETTERS[hit]);
  }
  const down = (e) => { e.currentTarget.setPointerCapture?.(e.pointerId); at(e); };
  const move = (e) => { if (e.buttons || e.pointerType === "touch") at(e); };
  const up = () => setScrub(null);
  const keys = (e) => {
    const list = LETTERS.filter((l) => has.has(l));
    if (!list.length) return;
    const i = list.indexOf(current);
    let next;
    if (e.key === "ArrowDown") next = list[Math.min(i + 1, list.length - 1)];
    else if (e.key === "ArrowUp") next = list[Math.max(i - 1, 0)];
    else if (e.key === "Home") next = list[0];
    else if (e.key === "End") next = list[list.length - 1];
    else if (/^[a-z]$/i.test(e.key) && has.has(e.key.toUpperCase())) next = e.key.toUpperCase();
    else return;
    e.preventDefault();
    jump(next);
    setScrub({ letter: next, index: LETTERS.indexOf(next) });
    clearTimeout(keys.t); keys.t = setTimeout(() => setScrub(null), 700);
  };

  // Keep the highlighted rail letter in step with the list as it scrolls.
  function onScroll() {
    closePeek();
    const top = box.current.scrollTop + 1;
    let now = sections.groups[0]?.[0];
    box.current.querySelectorAll("[data-letter]").forEach((el) => { if (el.offsetTop <= top) now = el.dataset.letter; });
    if (now && now !== current) setCurrent(now);
  }

  return (
    <Panel title="My patients">
      <input className="filter" placeholder="Filter by name or ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter my patients" />
      <Notice error={error} />
      {!rows ? (!error && <Skeleton rows={5} />) : rows.length === 0 ? (
        <p className="muted">No patients yet. People appear here after you prescribe for them or have an appointment with them. Use "Find a patient" for anyone else.</p>
      ) : (
        <>
          <p className="muted small mp-count">{t("{n} of {total} patients", { n: sections.shown.length, total: rows.length })}</p>
          <div className={`mp${showRail ? " has-rail" : ""}`} ref={wrap} onMouseLeave={closePeek}>
            <div className="mp-list" ref={box} onScroll={onScroll} tabIndex={-1}>
              {sections.groups.length === 0 && <p className="muted mp-none">No patients match.</p>}
              {sections.groups.map(([letter, list]) => (
                <section key={letter} data-letter={letter} aria-label={letter}>
                  <h3 className="mp-head">{letter}</h3>
                  {list.map((p) => (
                    <button key={p.patient_id} type="button" className={`mp-row${patient && patient.patient_id === p.patient_id ? " on" : ""}`} onClick={() => { closePeek(); choose(p); }} aria-pressed={patient && patient.patient_id === p.patient_id}
                      onMouseEnter={(e) => openPeek(p, e.currentTarget, PEEK_DELAY)} onFocus={(e) => openPeek(p, e.currentTarget, 0)} onBlur={closePeek}>
                      <span className="mp-avatar" aria-hidden="true">{letterOf(p.name) === "#" ? "·" : letterOf(p.name)}</span>
                      <span className="mp-who">
                        <strong>{p.name}</strong>
                        <span className="muted small">{bornLine(p)}</span>
                        <span className="muted small">{seenLine(p)}</span>
                      </span>
                    </button>
                  ))}
                </section>
              ))}
            </div>

            {/* Quick peek: a small card under the row with the facts a doctor wants before opening the patient. */}
            {peek && (
              <aside className="mp-peek" style={{ top: `${peek.top}px` }} role="tooltip" aria-label={`${peek.p.name}, quick summary`}>
                <strong>{peek.p.name}</strong>
                <span className="muted small">
                  {`${ageOf(peek.p.date_of_birth) != null ? t("{n} years", { n: ageOf(peek.p.date_of_birth) }) : t("born {dob}", { dob: peek.p.date_of_birth })}${peek.p.gender ? ` · ${t(peek.p.gender)}` : ""} · ID ${peek.p.patient_id}`}
                </span>
                <span className="muted small">{`${peek.p.last_seen ? t("Last seen {date}", { date: peek.p.last_seen }) : t("Not seen yet")} · ${rxCount(peek.p.prescription_count)}`}</span>
                <div className="mp-peek-rx">
                  {peekRx === null ? <Skeleton rows={2} avatar={false} /> : peekRx === "err" ? <span className="muted small">Could not load prescriptions.</span> : peekRx.length === 0 ? <span className="muted small">Nothing prescribed by you yet.</span> : peekRx.map((h) => (
                    <span key={h.prescription_id} className="small"><b>{h.diagnosis}</b> <span className="muted">{String(h.prescription_date).slice(0, 10)} · {rxStatus(h.status)}</span></span>
                  ))}
                </div>
              </aside>
            )}

            {/* The letter rail. Letters with no patients are dimmed; touching one lands on the nearest section after it. */}
            {showRail && <div className="mp-rail" ref={rail} role="group" aria-label="Jump to a letter" tabIndex={0}
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keys} onBlur={up}>
              {LETTERS.map((l) => <span key={l} className={`mp-letter${has.has(l) ? "" : " dim"}${l === current && has.has(l) ? " now" : ""}`} aria-hidden="true">{l}</span>)}
              <i className={`mp-bubble${scrub ? " out" : ""}`} style={{ top: `${PAD + (scrub ? scrub.index : LETTERS.indexOf(current)) * ROW + ROW / 2}px` }} aria-hidden="true"><b>{scrub ? scrub.letter : current}</b></i>
            </div>}
          </div>
        </>
      )}
    </Panel>
  );
}
