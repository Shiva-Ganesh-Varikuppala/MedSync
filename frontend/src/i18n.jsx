import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import hi from "./locales/hi";
import te from "./locales/te";
import "./i18n.css";

// A small translation layer with no library. The English text itself is the key:
//     const { t } = useI18n();   t("Doses to confirm")   t("Was due {day} at {time}", { day, time })
// A string that has no translation is shown in English, so a missing entry never breaks a screen.
//
// Two ways a string gets translated:
//   1. t("English text") in the code (needed where the text is built from pieces, for example "{n} days left").
//   2. The page translator below: it looks at every piece of text on the screen (and placeholder, title, aria-label and
//      alt attributes) and swaps it for the dictionary entry when the whole text matches a key exactly. Keys may hold
//      {name} holes ("{n} days left"), which match any text in that place. So plain screens need no code changes.
// Dictionaries: locales/hi.js and locales/te.js, plus any extra files named locales/hi.<group>.js / locales/te.<group>.js
// (they are all merged; a later file wins over an earlier one).
export const LANGUAGES = [
  { code: "en", label: "English", locale: "en-IN" },
  { code: "hi", label: "हिन्दी", locale: "hi-IN" },
  { code: "te", label: "తెలుగు", locale: "te-IN" }
];
const extra = (files) => Object.keys(files).sort().reduce((all, k) => ({ ...all, ...files[k] }), {});
const DICTIONARIES = {
  en: {},
  hi: { ...hi, ...extra(import.meta.glob("./locales/hi.*.js", { eager: true, import: "default" })) },
  te: { ...te, ...extra(import.meta.glob("./locales/te.*.js", { eager: true, import: "default" })) }
};
const KEY = "medsync-lang";

function initialLanguage() {
  try {
    const saved = localStorage.getItem(KEY);
    if (LANGUAGES.some((l) => l.code === saved)) return saved;
  } catch { /* storage may be blocked */ }
  const guess = (navigator.language || "en").slice(0, 2);
  return LANGUAGES.some((l) => l.code === guess) ? guess : "en";
}

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined ? m : String(vars[k]))) : s);

// ---- Page translator ----------------------------------------------------------------------------------------------
const ATTRS = ["placeholder", "title", "aria-label", "alt"];
const SKIP = "script, style, textarea, code, pre, [data-no-i18n], .lang-select";
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Turns a dictionary into a lookup: exact keys by Map, keys with {holes} as regular expressions (longest first).
function compile(dict) {
  const exact = new Map();
  const patterns = [];
  Object.entries(dict).forEach(([key, value]) => {
    if (/\{\w+\}/.test(key)) {
      const names = [];
      const source = key.split(/(\{\w+\})/).map((part) => {
        const hole = /^\{(\w+)\}$/.exec(part);
        if (hole) { names.push(hole[1]); return "(.+?)"; }
        return escapeRe(part);
      }).join("");
      patterns.push({ re: new RegExp(`^${source}$`), names, value, length: key.length });
    } else exact.set(key, value);
  });
  patterns.sort((a, b) => b.length - a.length);
  return (text) => {
    if (exact.has(text)) return exact.get(text);
    for (const p of patterns) {
      const m = p.re.exec(text);
      if (m) return fill(p.value, Object.fromEntries(p.names.map((n, i) => [n, m[i + 1]])));
    }
    return null;
  };
}

// Translates one piece of text, keeping the spaces around it (React and the browser add whitespace).
function translateText(lookup, text) {
  const core = text.trim();
  if (!core) return null;
  const hit = lookup(core);
  if (hit == null) return null;
  const lead = text.slice(0, text.indexOf(core.charAt(0)));
  const trail = text.slice(lead.length + core.length);
  return `${lead}${hit}${trail}`;
}

const textMemo = new WeakMap();   // text node -> { orig, shown }
const attrMemo = new WeakMap();   // element -> Map(attr -> { orig, shown })

function applyText(node, lookup) {
  const memo = textMemo.get(node);
  if (memo && node.nodeValue === memo.shown) {
    if (!lookup) { node.nodeValue = memo.orig; textMemo.delete(node); return; }
    const again = translateText(lookup, memo.orig);
    if (again !== null && again !== memo.shown) { node.nodeValue = again; textMemo.set(node, { orig: memo.orig, shown: again }); }
    else if (again === null) { node.nodeValue = memo.orig; textMemo.delete(node); }
    return;
  }
  if (!lookup) return;
  const orig = node.nodeValue;   // React (or anyone) wrote new text: that is the new English original
  const shown = translateText(lookup, orig);
  if (shown !== null) { node.nodeValue = shown; textMemo.set(node, { orig, shown }); }
  else textMemo.delete(node);
}

function applyAttrs(el, lookup) {
  let memos = attrMemo.get(el);
  ATTRS.forEach((attr) => {
    if (!el.hasAttribute(attr)) return;
    const now = el.getAttribute(attr);
    const memo = memos?.get(attr);
    if (memo && now === memo.shown) {
      if (!lookup) { el.setAttribute(attr, memo.orig); memos.delete(attr); return; }
      const again = translateText(lookup, memo.orig);
      if (again !== null && again !== memo.shown) { el.setAttribute(attr, again); memos.set(attr, { orig: memo.orig, shown: again }); }
      return;
    }
    if (!lookup) return;
    const shown = translateText(lookup, now);
    if (shown !== null) {
      if (!memos) { memos = new Map(); attrMemo.set(el, memos); }
      el.setAttribute(attr, shown);
      memos.set(attr, { orig: now, shown });
    } else memos?.delete(attr);
  });
}

function walk(root, lookup) {
  if (root.nodeType === 3) { if (!root.parentElement?.closest(SKIP)) applyText(root, lookup); return; }
  if (root.nodeType !== 1 || root.matches?.(SKIP) || root.closest?.(SKIP)) return;
  applyAttrs(root, lookup);
  const tree = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  let n = tree.nextNode();
  while (n) {
    if (n.nodeType === 1) {
      if (n.matches(SKIP)) { n = skipSubtree(tree, n); continue; }
      applyAttrs(n, lookup);
    } else applyText(n, lookup);
    n = tree.nextNode();
  }
}
// Moves the walker past an element and all it contains.
function skipSubtree(tree, el) {
  let next = null;
  for (let e = el; e && e !== tree.root; e = e.parentNode) { if (e.nextSibling) { next = e.nextSibling; break; } }
  if (!next) return null;
  tree.currentNode = next;
  return next;
}

function usePageTranslator(lang) {
  useEffect(() => {
    const dict = DICTIONARIES[lang] || {};
    const lookup = lang === "en" ? null : compile(dict);
    const base = document.getElementById("root") || document.body;
    walk(base, lookup);
    if (document.title) {
      const memo = usePageTranslator.title || (usePageTranslator.title = { orig: document.title });
      if (document.title !== memo.shown) memo.orig = document.title;
      const shown = lookup ? lookup(memo.orig) : null;
      document.title = shown ?? memo.orig;
      memo.shown = document.title;
    }
    if (!lookup) return undefined;   // English: nothing to watch
    let queued = new Set();
    let timer = null;
    const flush = () => {
      timer = null;
      const batch = [...queued]; queued = new Set();
      batch.forEach((n) => { if (n.isConnected) walk(n, lookup); });
    };
    const observer = new MutationObserver((records) => {
      records.forEach((r) => {
        if (r.type === "childList") r.addedNodes.forEach((n) => queued.add(n));
        else queued.add(r.target);
      });
      if (!timer) timer = setTimeout(flush, 0);
    });
    observer.observe(base, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [lang]);
}

const I18nContext = createContext({ lang: "en", locale: "en-IN", setLang: () => {}, t: (s) => s });

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(initialLanguage);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  usePageTranslator(lang);
  const setLang = useCallback((code) => {
    if (!LANGUAGES.some((l) => l.code === code)) return;
    setLangState(code);
    try { localStorage.setItem(KEY, code); } catch { /* ignore */ }
  }, []);
  const value = useMemo(() => {
    const dict = DICTIONARIES[lang] || {};
    const t = (text, vars) => fill(dict[text] ?? text, vars);
    return { lang, locale: LANGUAGES.find((l) => l.code === lang).locale, setLang, t };
  }, [lang, setLang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);

// A small drop-down for the top bar and the sign-in page.
export function LanguageSwitcher() {
  const { lang, setLang, t } = useI18n();
  return (
    <select className="lang-select" value={lang} onChange={(e) => setLang(e.target.value)} aria-label={t("Language")} title={t("Language")}>
      {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
    </select>
  );
}
