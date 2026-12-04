import React, { useEffect, useState } from "react";
import { useI18n } from "../i18n";

const KEY = "medsync-theme";

// A four-point sparkle, used for the stars in the night sky.
const Spark = ({ className }) => (
  <svg className={`dn-star ${className}`} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0c.8 6.6 5.4 11.2 12 12-6.6.8-11.2 5.4-12 12-.8-6.6-5.4-11.2-12-12C6.6 11.2 11.2 6.6 12 0z" fill="currentColor" /></svg>
);

// Day / night switch: a sky-coloured pill. By day a sun sits on the left over clouds; tap it and the sun slips away,
// the sky darkens, stars come out and a cratered moon takes its place on the right.
// The first choice follows the system setting; after that the person's choice is remembered.
// `floating` and `round` keep the old placements; only the plain version shows the DAY / NIGHT words.
export default function ThemeToggle({ floating = false, round = false }) {
  const { t } = useI18n();
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    try { localStorage.setItem(KEY, dark ? "dark" : "light"); } catch { /* storage may be blocked */ }
  }, [dark]);
  const next = dark ? "Light mode" : "Dark mode";
  const words = !floating && !round;
  return (
    <button type="button" role="switch" aria-checked={dark}
      className={`daynight${dark ? " is-night" : ""}${floating ? " daynight-fab" : ""}`} onClick={() => setDark(!dark)}
      aria-label={t(`Switch to ${next.toLowerCase()}`)} title={t(next)}>
      <span className="dn-track" aria-hidden="true">
        <span className="dn-clouds"><i /><i /></span>
        <span className="dn-stars"><Spark className="s1" /><Spark className="s2" /><Spark className="s3" /><i className="dot d1" /><i className="dot d2" /></span>
        <span className="dn-rings"><i /><i /><i /></span>
        <span className="dn-knob">
          <span className="dn-sun" />
          <span className="dn-moon"><i className="c1" /><i className="c2" /><i className="c3" /></span>
        </span>
      </span>
      {words && (
        <span className="dn-words" aria-hidden="true">
          <span className={dark ? "" : "on"}>{t("Day")}</span><i>/</i><span className={dark ? "on" : ""}>{t("Night")}</span>
        </span>
      )}
    </button>
  );
}
