import React from "react";
import { useI18n } from "../i18n";
import "./Skeleton.css";

// Shimmering placeholder shaped like what is loading, instead of the words "Loading…".
//   <Skeleton />                       three list rows
//   <Skeleton rows={5} avatar={false} />
//   <Skeleton variant="card" rows={3} />   stacked cards
// It is announced once to screen readers as "Loading" and hidden from them otherwise.
export default function Skeleton({ rows = 3, variant = "row", avatar = true, label = "Loading" }) {
  const { t } = useI18n();
  return (
    <div className={`sk sk-${variant}`} role="status" aria-live="polite" aria-label={t(label)}>
      {Array.from({ length: rows }, (_, i) => (
        <div className="sk-item" key={i} style={{ "--i": i }} aria-hidden="true">
          {variant === "row" && avatar && <i className="sk-dot" />}
          <span className="sk-lines"><i className="sk-line" style={{ width: `${62 - (i % 3) * 10}%` }} /><i className="sk-line short" /></span>
        </div>
      ))}
    </div>
  );
}
