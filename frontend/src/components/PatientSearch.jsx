import React, { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";
import "./PatientSearch.css";

// Type-ahead patient search with a liquid feel. The field is a glass pill; what it shows buds out of it:
// the matches pour down out of the field and rest apart from it, the clear (or searching) bubble comes out of its
// end, and each melts back into where it came from. Shapes are drawn on a "goo" layer (an SVG blur-and-threshold filter),
// so two shapes that come close share a neck, and the text sits above that layer, untouched.
//
//   <PatientSearch patient={chosen} choose={(p) => ...} />      p = { patient_id, name, date_of_birth, gender }
//
// Typing searches after a short pause (2 characters or more, which is what the server asks for). Every new keystroke
// cancels the search in flight, so a slow answer for an older query never replaces a newer one.
const FIELD = 54, GAP = 12, ROW = 60, RGAP = 8, MSG = 40, MORE = 30;
const MIN = 2, LIMIT = 6, MELT_MS = 480;
const yOf = (i) => FIELD + GAP + i * (ROW + RGAP);

// Bold the part of a name that matches the search.
function Marked({ text, term }) {
  const i = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1;
  if (i < 0) return text;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + term.length)}</mark>{text.slice(i + term.length)}</>;
}

export default function PatientSearch({ patient, choose }) {
  const { call } = useAuth();
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const [items, setItems] = useState([]);       // rows drawn; kept while they melt away
  const [closing, setClosing] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asked, setAsked] = useState("");       // the text the shown results are for
  const [active, setActive] = useState(-1);     // keyboard highlight
  const [picked, setPicked] = useState(null);   // the row just chosen, which shows a spinner bubble for a moment
  const latest = useRef(0);
  const picking = useRef("");                   // text that was put in the field by picking, not by typing
  const timers = useRef([]);
  const input = useRef(null);

  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.current.push(t); return t; };
  useEffect(() => () => { latest.current += 1; timers.current.forEach(clearTimeout); }, []);

  // Rows melt back into the field, then are removed.
  function dismiss() {
    setClosing(true);
    later(() => { setItems([]); setClosing(false); }, MELT_MS);
  }

  useEffect(() => {
    const term = q.trim();
    if (term === picking.current) return undefined;
    picking.current = "";
    if (term.length < MIN) { latest.current += 1; setBusy(false); setError(""); setAsked(""); setMore(false); dismiss(); return undefined; }
    const id = ++latest.current;
    setBusy(true);
    const timer = setTimeout(() => {
      call(`/doctors/patients?q=${encodeURIComponent(term)}&limit=${LIMIT}&page=1`)
        .then((r) => {
          if (id !== latest.current) return;
          setError(""); setAsked(term); setMore(Boolean(r.meta && r.meta.has_more)); setActive(-1);
          if (r.data.length) { setClosing(false); setItems(r.data); } else dismiss();
        })
        .catch((e) => { if (id === latest.current) { setError(e.message); dismiss(); } })
        .finally(() => { if (id === latest.current) setBusy(false); });
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, call]);

  function pick(p) {
    latest.current += 1; setBusy(false);
    picking.current = p.name; setQ(p.name); setPicked(p.patient_id);
    choose(p);
    later(() => { setPicked(null); dismiss(); }, 650);
  }
  function clear() { latest.current += 1; picking.current = ""; setQ(""); input.current?.focus(); }
  function keys(e) {
    if (e.key === "ArrowDown" && items.length) { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
    else if (e.key === "ArrowUp" && items.length) { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); const p = items[active >= 0 ? active : items.length === 1 ? 0 : -1]; if (p) pick(p); }
    else if (e.key === "Escape") { if (items.length) { e.preventDefault(); dismiss(); } else if (q) clear(); }
  }

  const n = items.length;
  const term = q.trim();
  const empty = !n && !busy && !error && asked && asked === term;   // searched, nothing found
  const note = error || (empty ? t("No patients match “{asked}”.", { asked }) : "");
  const showMore = more && n > 0 && !closing;
  const height = FIELD + (n ? GAP + n * ROW + (n - 1) * RGAP : 0) + (showMore ? MORE : 0) + (note ? MSG : 0);
  const has = q.length > 0;
  const rowStyle = (i) => ({ "--y": `${yOf(i)}px`, "--i": i, "--n": n });
  const cls = `ps${closing ? " closing" : ""}`;
  const fieldW = has ? "calc(100% - 52px)" : "100%";

  return (
    <div className={cls} style={{ height }}>
      <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: "absolute" }}>
        <defs>
          <filter id="ps-goo" x="-5%" y="-10%" width="110%" height="120%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur" />
            <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -9" result="goo" />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* The glass shapes. Only shapes live here, so the filter never touches text. */}
      <div className="ps-goo" aria-hidden="true">
        <i className="ps-shape ps-fieldshape" style={{ width: fieldW }} />
        <i className={`ps-shape ps-bubbleshape${has ? " show" : ""}`} />
        {items.map((p, i) => <i key={p.patient_id} className="ps-shape ps-rowshape" style={rowStyle(i)} />)}
      </div>

      <div className="ps-ui">
        <label className="ps-field" style={{ width: fieldW }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></svg>
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={keys} placeholder="Search a patient by name or ID" maxLength={100} autoComplete="off" spellCheck="false"
            role="combobox" aria-expanded={n > 0} aria-controls="ps-list" aria-autocomplete="list" aria-activedescendant={active >= 0 && items[active] ? `ps-opt-${items[active].patient_id}` : undefined} aria-label="Patient search" />
        </label>
        <button type="button" className={`ps-bubble${has ? " show" : ""}`} onClick={clear} tabIndex={has ? 0 : -1} aria-label={busy ? "Searching. Clear search" : "Clear search"}>
          {busy ? <i className="ps-spin" /> : <span aria-hidden="true">×</span>}
        </button>

        <div id="ps-list" role="listbox" aria-label="Matching patients">
          {items.map((p, i) => (
            <button key={p.patient_id} id={`ps-opt-${p.patient_id}`} type="button" role="option" aria-selected={i === active || (patient && patient.patient_id === p.patient_id)}
              className={`ps-row${i === active ? " on" : ""}${patient && patient.patient_id === p.patient_id ? " chosen" : ""}`} style={rowStyle(i)}
              onMouseEnter={() => setActive(i)} onClick={() => pick(p)}>
              <span className="ps-avatar" aria-hidden="true">{(p.name.trim()[0] || "?").toUpperCase()}</span>
              <span className="ps-who">
                <strong><Marked text={p.name} term={asked} /></strong>
                <span className="muted small">{`${t("ID {id} · born {dob}", { id: p.patient_id, dob: p.date_of_birth })}${p.gender ? ` · ${t(p.gender)}` : ""}`}</span>
              </span>
              {picked === p.patient_id && <i className="ps-spin ps-picked" aria-label="Opening" />}
            </button>
          ))}
        </div>

        {showMore && <p className="ps-more muted small" style={{ top: yOf(n) - RGAP + 6 }}>More patients match. Type more of the name to narrow the list.</p>}
        {note && <p className={`ps-note${error ? " error" : " muted"}`} role={error ? "alert" : "status"} style={{ top: FIELD + 8 }}>{note}</p>}
      </div>
    </div>
  );
}
