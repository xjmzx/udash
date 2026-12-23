// The dashboard's symbols, drawn rather than typed. The clock face has none
// of these characters, so as text each would come from whatever font the
// system falls back to, or as a colour emoji.

import type { CSSProperties } from "react";

/** The moon at `phase` (0 new, 0.5 full, 1 new again): the whole disc in
 *  `dim` with the lit part over it in `lit`, waxing from the right as it is
 *  seen from the northern hemisphere. */
export function Moon({ phase, size, lit, dim, style }: { phase: number; size: number; lit: string; dim: string; style?: CSSProperties }) {
  const waxing = phase <= 0.5;
  const p = waxing ? phase : 1 - phase;
  // the lit edge is a half circle; the shadow's edge is half an ellipse,
  // which flattens to a straight line at the quarter
  const rx = Math.abs(Math.cos(2 * Math.PI * p));
  const path = `M0,-1 A1,1 0 0 1 0,1 A${rx},1 0 0 ${p < 0.25 ? 0 : 1} 0,-1 Z`;
  return (
    <svg width={size} height={size} viewBox="-1 -1 2 2" aria-label="Moon phase" style={style}>
      <circle r={1} fill={dim} />
      <path d={path} fill={lit} transform={waxing ? undefined : "scale(-1 1)"} />
    </svg>
  );
}

/** A change's direction: a triangle in the colour of the text beside it. */
export function Arrow({ up, size }: { up: boolean; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-label={up ? "up" : "down"} style={{ flex: "none" }}>
      <path d="M8 3 L14 13 H2 Z" fill="currentColor" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" transform={up ? undefined : "rotate(180 8 8)"} />
    </svg>
  );
}
