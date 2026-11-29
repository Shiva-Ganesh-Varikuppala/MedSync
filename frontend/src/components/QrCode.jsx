import React from "react";

// Draws a QR code from the rows the server sends (strings of "0" and "1", see backend/src/utils/qr.js).
// Always black on white with a blank border, so scanners read it in the dark theme too.
export default function QrCode({ rows, size = 168, label = "QR code" }) {
  if (!rows || !rows.length) return null;
  const n = rows.length;
  const quiet = 2;
  let d = "";
  rows.forEach((row, r) => {
    let c = 0;
    while (c < n) {
      if (row[c] !== "1") { c += 1; continue; }
      let end = c;
      while (end < n && row[end] === "1") end += 1;
      d += `M${c + quiet} ${r + quiet}h${end - c}v1h-${end - c}z`;
      c = end;
    }
  });
  const box = n + quiet * 2;
  return (
    <svg className="qr-code" width={size} height={size} viewBox={`0 0 ${box} ${box}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={box} height={box} fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}
