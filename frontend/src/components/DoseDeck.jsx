import React, { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";
import "./DoseDeck.css";

// Doses that are due, as a deck of cards. Swipe the top card right for "Taken" or left for "Skipped"
// (or press the arrow keys, or use the two buttons), and the next card comes forward.
//
//   <DoseDeck doses={due} onAnswer={(id, status) => Promise<boolean>} describe={(dose) => "Was due Mon at 08:00"} />
const SWIPE = 100;   // pixels that count as an answer
const SHOWN = 3;     // cards drawn: the top one and two peeking behind it

export default function DoseDeck({ doses, onAnswer, describe }) {
  const { t } = useI18n();
  const [dx, setDx] = useState(0);
  const [leaving, setLeaving] = useState(null);   // { id, dir }
  const [gone, setGone] = useState(() => new Set()); // answered here; hidden until the server list catches up
  const startX = useRef(null);
  const busy = useRef(false);

  const live = doses.filter((d) => !gone.has(d.reminder_id));
  const top = live[0];

  // Forget answered ids that the server list no longer contains.
  useEffect(() => {
    setGone((cur) => {
      const ids = new Set(doses.map((d) => d.reminder_id));
      const next = new Set([...cur].filter((id) => ids.has(id)));
      return next.size === cur.size ? cur : next;
    });
  }, [doses]);

  async function answer(dose, status) {
    if (busy.current) return;
    busy.current = true;
    setLeaving({ id: dose.reminder_id, dir: status === "TAKEN" ? 1 : -1 });
    await new Promise((r) => setTimeout(r, 220));          // let the card fly off first
    setGone((cur) => new Set(cur).add(dose.reminder_id));
    setLeaving(null); setDx(0);
    const ok = await onAnswer(dose.reminder_id, status);
    if (!ok) setGone((cur) => { const n = new Set(cur); n.delete(dose.reminder_id); return n; });   // it failed: bring the card back
    busy.current = false;
  }

  const down = (e) => { if (busy.current) return; startX.current = e.clientX; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (startX.current !== null) setDx(e.clientX - startX.current); };
  const up = () => {
    if (startX.current === null) return;
    startX.current = null;
    if (top && Math.abs(dx) > SWIPE) answer(top, dx > 0 ? "TAKEN" : "SKIPPED"); else setDx(0);
  };
  const keys = (e) => {
    if (!top) return;
    if (e.key === "ArrowRight") { e.preventDefault(); answer(top, "TAKEN"); }
    if (e.key === "ArrowLeft") { e.preventDefault(); answer(top, "SKIPPED"); }
  };

  if (!live.length) return <p className="muted">{t("You are all caught up. 🎉")}</p>;

  const cards = live.slice(0, SHOWN);
  const lean = leaving ? leaving.dir * 420 : dx;           // where the top card is, sideways
  const hint = Math.min(Math.abs(lean) / SWIPE, 1);
  return (
    <div className="dd" onKeyDown={keys}>
      <div className="dd-stage" tabIndex={0} role="group" aria-label={t("Doses to confirm")} aria-describedby="dd-help">
        {cards.map((d, i) => {
          const isTop = i === 0;
          const style = isTop
            ? { transform: `translateX(${lean}px) rotate(${lean / 22}deg)`, transition: startX.current !== null ? "none" : undefined, opacity: leaving ? 0 : 1 }
            : { transform: `translateY(${i * 12 - hint * (i === 1 ? 12 : 0)}px) scale(${1 - i * 0.05 + (i === 1 ? hint * 0.05 : 0)})` };
          return (
            <article key={d.reminder_id} className={`dd-card${isTop ? " top" : ""}`} style={{ ...style, zIndex: SHOWN - i }}
              onPointerDown={isTop ? down : undefined} onPointerMove={isTop ? move : undefined} onPointerUp={isTop ? up : undefined} onPointerCancel={isTop ? up : undefined}
              aria-hidden={!isTop}>
              {isTop && <>
                <span className="dd-stamp taken" style={{ opacity: lean > 0 ? hint : 0 }}>{t("Taken")}</span>
                <span className="dd-stamp skipped" style={{ opacity: lean < 0 ? hint : 0 }}>{t("Skipped")}</span>
              </>}
              <p className="dd-eyebrow">{describe(d)}</p>
              <h3 className="dd-name">{d.medicine_name}</h3>
              <p className="dd-dose">{d.dosage}</p>
            </article>
          );
        })}
      </div>
      <p id="dd-help" className="muted small dd-help">{t("Swipe right if you took it, left to skip. Arrow keys work too.")}</p>
      <div className="dd-actions">
        <button type="button" className="secondary" onClick={() => answer(top, "SKIPPED")}>← {t("Skipped")}</button>
        <span className="dd-count">{live.length}</span>
        <button type="button" onClick={() => answer(top, "TAKEN")}>{t("Taken")} →</button>
      </div>
    </div>
  );
}
