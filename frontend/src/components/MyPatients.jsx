import React, { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../auth";
import { Notice, Panel } from "./ui";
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

export default function MyPatients({ patient, choose }) {
  const { call } = useAuth();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [current, setCurrent] = useState("A");   // the section at the top of the list now
  const [scrub, setScrub] = useState(null);      // { letter, index } while a finger or key is on the rail
  const box = useRef(null);
  const rail = useRef(null);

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
    const top = box.current.scrollTop + 1;
    let now = sections.groups[0]?.[0];
    box.current.querySelectorAll("[data-letter]").forEach((el) => { if (el.offsetTop <= top) now = el.dataset.letter; });
    if (now && now !== current) setCurrent(now);
  }

  return (
    <Panel title="My patients">
      <input className="filter" placeholder="Filter by name or ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter my patients" />
      <Notice error={error} />
      {!rows ? (!error && <p className="muted">Loading…</p>) : rows.length === 0 ? (
        <p className="muted">No patients yet. People appear here after you prescribe for them or have an appointment with them. Use "Find a patient" for anyone else.</p>
      ) : (
        <>
          <p className="muted small mp-count">{sections.shown.length} of {rows.length} patients</p>
          <div className={`mp${showRail ? " has-rail" : ""}`}>
            <div className="mp-list" ref={box} onScroll={onScroll} tabIndex={-1}>
              {sections.groups.length === 0 && <p className="muted mp-none">No patients match.</p>}
              {sections.groups.map(([letter, list]) => (
                <section key={letter} data-letter={letter} aria-label={letter}>
                  <h3 className="mp-head">{letter}</h3>
                  {list.map((p) => (
                    <button key={p.patient_id} type="button" className={`mp-row${patient && patient.patient_id === p.patient_id ? " on" : ""}`} onClick={() => choose(p)} aria-pressed={patient && patient.patient_id === p.patient_id}>
                      <span className="mp-avatar" aria-hidden="true">{letterOf(p.name) === "#" ? "·" : letterOf(p.name)}</span>
                      <span className="mp-who">
                        <strong>{p.name}</strong>
                        <span className="muted small">ID {p.patient_id} · born {p.date_of_birth}{p.gender ? ` · ${p.gender}` : ""}</span>
                        <span className="muted small">{p.prescription_count} prescription{p.prescription_count === 1 ? "" : "s"}{p.last_seen ? ` · last seen ${p.last_seen}` : ""}</span>
                      </span>
                    </button>
                  ))}
                </section>
              ))}
            </div>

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
