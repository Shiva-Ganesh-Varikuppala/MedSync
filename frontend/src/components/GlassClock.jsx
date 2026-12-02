import React, { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import "./GlassClock.css";

// A clock whose digits are frosted glass. Colour blocks drift behind the numerals; inside the glyph outlines the same
// blocks are drawn again, blurred, slightly magnified and lit from above, so the glass seems to bend what is behind it.
// Both copies run the same CSS animation from the same moment, so they stay in step. Drawn as one SVG, no libraries.
//
//   <GlassClock next={{ name: "Metformin", at: "2026-12-02 21:00:00" }} dueCount={2} />
//
// next: the patient's next pending dose (optional). dueCount: doses waiting for an answer (optional).
// Tap the clock to switch between 12-hour and 24-hour time; the choice is remembered in this browser.
const W = 640, H = 230;
const KEY = "medsync-clock-12h";

const read12 = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const save12 = (v) => { try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* storage may be blocked */ } };

// The drifting colour blocks, in MedSync's tile colours: a violet field, an orange sun, a yellow bar and a rose slab.
// The field is much larger than the picture so the stage never shows an edge.
function Blocks() {
  return (
    <g className="gc-blocks">
      <rect x="-3000" y="-300" width="6640" height="830" fill="url(#gc-field)" />
      <circle className="gc-b gc-b1" cx="185" cy="125" r="96" fill="#ff8a4c" />
      <g transform="rotate(-12 480 72)"><rect className="gc-b gc-b2" x="355" y="40" width="250" height="64" rx="32" fill="#ffc145" /></g>
      <rect className="gc-b gc-b3" x="395" y="150" width="200" height="110" rx="26" fill="#f0626f" />
      <circle className="gc-b gc-b4" cx="70" cy="40" r="34" fill="#b9a4ff" />
    </g>
  );
}

function untilText(t, at) {
  const mins = Math.round((new Date(String(at).replace(" ", "T")) - new Date()) / 60000);
  if (mins < 1) return t("now");
  if (mins < 60) return t("in {n} min", { n: mins });
  const h = Math.floor(mins / 60), m = mins % 60;
  return t("in {h} h {m} min", { h, m });
}

export default function GlassClock({ next, dueCount = 0 }) {
  const { t, locale } = useI18n();
  const [now, setNow] = useState(() => new Date());
  const [h12, setH12] = useState(read12);

  // Tick once a second, aligned to the clock so the minute changes on time.
  useEffect(() => {
    let id;
    const tick = () => { setNow(new Date()); id = setTimeout(tick, 1000 - (Date.now() % 1000) + 5); };
    tick();
    return () => clearTimeout(id);
  }, []);

  const parts = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: h12, numberingSystem: "latn" }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type)?.value || "";
  const time = `${part("hour")}:${part("minute")}`;
  const period = h12 ? part("dayPeriod").toUpperCase() : "";
  const seconds = now.getSeconds();
  const date = now.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" });
  const toggle = () => setH12((v) => { save12(!v); return !v; });

  const glyph = { x: W / 2, y: 168, textAnchor: "middle", className: "gc-text" };
  return (
    <section className="card gc" aria-label={t("Clock")}>
      <button type="button" className="gc-stage" onClick={toggle} aria-label={`${time} ${period}. ${h12 ? t("Switch to 24-hour time") : t("Switch to 12-hour time")}`} title={h12 ? t("Switch to 24-hour time") : t("Switch to 12-hour time")}>
        <svg className="gc-svg" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id="gc-field" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5b3fd0" /><stop offset="1" stopColor="#8f72f5" /></linearGradient>
            <linearGradient id="gc-light" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.5" /><stop offset="0.5" stopColor="#fff" stopOpacity="0.05" /><stop offset="1" stopColor="#fff" stopOpacity="0.2" /></linearGradient>
            <linearGradient id="gc-rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0.95" /><stop offset="1" stopColor="#fff" stopOpacity="0.2" /></linearGradient>
            {/* Filters cover only the picture area, so the oversized field is never blurred. */}
            <filter id="gc-frost" filterUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}><feGaussianBlur stdDeviation="6" /><feColorMatrix type="saturate" values="1.3" /></filter>
            <filter id="gc-lift" filterUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}><feGaussianBlur stdDeviation="9" /></filter>
            <clipPath id="gc-glyphs"><text {...glyph}>{time}</text></clipPath>
          </defs>
          <Blocks />
          {/* soft shadow that lifts the digits off the backdrop; the glass below covers its inside */}
          <text {...glyph} fill="#1e1b3a" opacity="0.28" filter="url(#gc-lift)" transform="translate(0 10)">{time}</text>
          <g clipPath="url(#gc-glyphs)">
            <g filter="url(#gc-frost)" transform={`translate(${W / 2} ${H / 2}) scale(1.07) translate(${-W / 2} ${-H / 2})`}><Blocks /></g>
            <rect x="0" y="0" width={W} height={H} fill="url(#gc-light)" />
            <text {...glyph} fill="none" stroke="url(#gc-rim)" strokeWidth="2">{time}</text>
          </g>
        </svg>
        {period && <span className="gc-period">{period}</span>}
      </button>

      <div className="gc-bar" aria-hidden="true"><i style={{ width: `${(seconds / 60) * 100}%`, transition: seconds === 0 ? "none" : undefined }} /></div>

      <div className="gc-info">
        <strong className="gc-date">{date}</strong>
        <span className="gc-next">
          {dueCount > 0 ? <b className="due">{dueCount === 1 ? t("1 dose to confirm") : t("{n} doses to confirm", { n: dueCount })}</b> : null}
          {next ? <span>{t("Next")}: <b>{next.name}</b> · {untilText(t, next.at)}</span> : dueCount === 0 ? <span>{t("No more doses scheduled")}</span> : null}
        </span>
      </div>
    </section>
  );
}
