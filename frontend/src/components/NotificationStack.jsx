import React, { useEffect, useRef, useState } from "react";
import "./NotificationStack.css";

// Notifications as a stack of cards: each shows only its header strip, one over the next. Tap one and it opens to
// the whole message while the others slide down into a pile of slivers. Put it back by tapping the pile, tapping the
// round close button, pressing Escape, or dragging the open card down.
//
//   <NotificationStack items={[{ id, tone, title, message, when, fields: [[label, value], ...], fresh, body }]} />
//
// body (optional): JSX shown instead of message and fields once the card is open. It is only created while open, so a
// heavy body (for example a prescription that loads from the server) loads when the card is opened, not for every card.
//
// tone: "violet" | "orange" | "yellow" | "red" (the MedSync tile colours).
const PILE_SHOWN = 4;   // how many slivers the pile draws; the rest wait behind the last one
const DRAG_CLOSE = 110; // pixels of downward drag that put the card back

export default function NotificationStack({ items, label = "Notifications" }) {
  const [open, setOpen] = useState(null);
  const [drag, setDrag] = useState(0);
  const start = useRef(null);
  const root = useRef(null);
  const openIndex = items.findIndex((n) => n.id === open);
  const active = openIndex >= 0 ? open : null;

  // An id that is no longer in the list (it was reloaded away) shows the stack again.
  useEffect(() => { if (open !== null && openIndex < 0) setOpen(null); }, [open, openIndex]);

  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setOpen(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);

  function present(id) {
    setOpen(id); setDrag(0);
    // Bring the stack into view so the opened card is not left off-screen when the list is long.
    requestAnimationFrame(() => root.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }
  const close = () => { setOpen(null); setDrag(0); start.current = null; };

  // Only the header strip starts a drag, so buttons, links and text inside the opened card keep working.
  const down = (e) => { if (!e.target.closest(".ns-head")) return; start.current = e.clientY; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (start.current !== null) setDrag(Math.max(0, e.clientY - start.current)); };
  const up = () => {
    if (start.current === null) return;
    start.current = null;
    if (drag > DRAG_CLOSE) close(); else setDrag(0);
  };

  // Position of each card in the pile (0 = right under the open card).
  let pile = -1;
  return (
    <div ref={root} className={`ns${active ? " is-open" : ""}`} role="list" aria-label={label}>
      {items.map((n, i) => {
        const selected = n.id === active;
        if (active && !selected) pile += 1;
        const hidden = Boolean(active) && !selected && pile >= PILE_SHOWN;
        const cls = ["ns-card", `ns-${n.tone || "violet"}`, selected ? "sel" : "", active && !selected ? "piled" : "", n.fresh ? "fresh" : "", i === items.length - 1 ? "last" : ""].filter(Boolean).join(" ");
        const style = selected ? (drag ? { transform: `translateY(${drag}px)`, transition: "none" } : undefined)
          : active && !hidden ? { "--pile": pile } : undefined;
        return (
          <article key={n.id} className={cls} style={style} role="listitem" hidden={hidden}
            onPointerDown={selected ? down : undefined} onPointerMove={selected ? move : undefined} onPointerUp={selected ? up : undefined} onPointerCancel={selected ? up : undefined}>
            <button type="button" className="ns-head" onClick={() => (active ? (selected ? undefined : close()) : present(n.id))}
              aria-expanded={selected} aria-label={active && !selected ? `${n.title}. Other notification. Puts the notification back` : n.title}
              tabIndex={active && !selected ? -1 : 0}>
              <span className="ns-title">{n.fresh && <i className="ns-dot" aria-label="New" />}{n.title}</span>
              <span className="ns-when">{n.when}</span>
            </button>
            <div className="ns-body" aria-hidden={!selected}>
              <div className="ns-body-in">
                {selected && n.body ? <div className="ns-custom">{n.body}</div> : (
                  <>
                    <p className="ns-msg">{n.message}</p>
                    {n.fields && n.fields.length > 0 && (
                      <dl className="ns-fields">
                        {n.fields.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                      </dl>
                    )}
                  </>
                )}
              </div>
            </div>
            {selected && <button type="button" className="ns-close" aria-label="Done. Puts the notification back" onClick={close}>×</button>}
          </article>
        );
      })}
    </div>
  );
}
