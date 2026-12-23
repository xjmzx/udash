// The dashboard, drawn as pong draws it: a fixed 1920×1080 canvas of
// absolutely placed pieces, scaled to fit the window. Pieces are in pong's
// drawing order. See docs/plan.md, step 3.

import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { BitcoinItem, CalendarState, DayEvent, Snapshot, Tone } from "../lib/data";
import type { Identity } from "../lib/tauri";
import {
  A,
  AGENDA_COLS,
  AGENDA_DAYS,
  BAND_ROWS,
  CLIMATE_EDGES,
  SUN_COL,
  CLOCK_BAND_FADE,
  CLOCK_BAND_FADE_ROWS,
  CLOCK_FIGURES_SKIP_ROWS,
  CLOCK_SKIP_ROWS,
  CLOCK_STRIP_H,
  DATE_COLS,
  DATE_INSET,
  DATE_ROWS,
  DOW_H,
  DOW_Y,
  GROUP_COLS,
  GROUP_H,
  GROUP_W,
  HL_RADIUS,
  LABEL_GAP,
  LAT_COLS,
  LAT_H,
  LAT_ROWS,
  LAT_W,
  LIST_BTN_CX,
  LAT_X,
  LAT_Y,
  LOGICAL_H,
  LOGICAL_W,
  MINI,
  OUTLINED,
  PADDLE_H,
  PADDLE_MARGIN,
  PADDLE_W,
  PITCH,
  RECTS,
  THEME_SWATCHES,
  TILE_INSET,
  VIEW_BTN_CX,
  VIEW_BTN_CY,
  VIEW_BTN_R,
  agendaCell,
  bandHeadRect,
  bandRowCY,
  bandRowRect,
  dayWashAlpha,
  figureRect,
  half,
  pastFgAlpha,
  type Rect,
} from "./geometry";
import { Arrow, Moon } from "./icons";
import { over, rgba, type Palette, type Rgb } from "./palette";
import { FONTS, digitRise, fontBox, textWidth, wrapLines } from "./text";

export type View = "clock" | "calendar" | "calendars";

const box = (r: Rect): CSSProperties => ({ position: "absolute", left: r.x, top: r.y, width: r.w, height: r.h });

// ---------------------------------------------------------------------------
// Stage: the logical canvas, scaled to the window

function useWindowSize() {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return size;
}

function Stage({ bg, children }: { bg: Rgb; children: ReactNode }) {
  const { w, h } = useWindowSize();
  const scale = Math.min(w / LOGICAL_W, h / LOGICAL_H);
  return (
    <div style={{ position: "fixed", inset: 0, background: rgba(bg), overflow: "hidden" }}>
      <div
        style={{
          position: "absolute",
          left: (w - LOGICAL_W * scale) / 2,
          top: (h - LOGICAL_H * scale) / 2,
          width: LOGICAL_W,
          height: LOGICAL_H,
          transform: `scale(${scale})`,
          transformOrigin: "0 0",
        }}
      >
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Static layer: mini-tile lattice, group outlines

/** Each mini-tile is its own element with its own wash, so a tile-flash
 *  effect can come back later without reworking the layout. */
const Lattice = memo(function Lattice({
  pal,
  skipRows,
  fadeRows,
}: {
  pal: Palette;
  skipRows?: readonly number[];
  fadeRows?: readonly number[];
}) {
  const tiles = [];
  for (let r = 0; r < LAT_ROWS; r++) {
    if (skipRows?.includes(r)) continue;
    const faded = fadeRows?.includes(r);
    for (let c = 0; c < LAT_COLS; c++) {
      tiles.push(
        <div
          key={`${c}-${r}`}
          data-tile={`${c},${r}`}
          style={{
            ...box({ x: LAT_X + c * PITCH, y: LAT_Y + r * PITCH, w: MINI, h: faded ? CLOCK_STRIP_H : MINI }),
            boxSizing: "border-box",
            background: rgba(pal.mauve, A.tileFaint),
            border: `1px solid ${rgba(pal.net)}`,
            borderRadius: HL_RADIUS,
            ...(faded ? { opacity: CLOCK_BAND_FADE } : null),
          }}
        />,
      );
    }
  }
  // pong's weekend brackets — a faded tile-wide column each side of the
  // lattice — are gone: Saturday and Sunday have columns of their own.
  return <>{tiles}</>;
});

/** The group frames, drawn with the clock view's cards: they outline those
 *  cards, and in the calendar view they would cut across the day grid for
 *  nothing. */
const GroupOutlines = memo(function GroupOutlines({ pal }: { pal: Palette }) {
  return (
    <>
      {OUTLINED.map((k) => (
        <div
          key={`ol-${k}`}
          style={{ ...box(RECTS[k]), boxSizing: "border-box", border: `1px solid ${rgba(pal.net)}`, borderRadius: HL_RADIUS }}
        />
      ))}
    </>
  );
});

// ---------------------------------------------------------------------------
// Clock-view cards

/** The bottom band's cards, drawn as three tile-high rows each rather than
 *  as one tinted rectangle with the lattice showing through. A row of data
 *  then sits on a row of colour its own height, which is what makes the
 *  band legible; the lattice leaves these rows out (CLOCK_SKIP_ROWS), so
 *  nothing is drawn twice. */
function CardTints({ pal }: { pal: Palette }) {
  const tints: [keyof typeof RECTS, Rgb][] = [
    ["climate", pal.auburn],
    ["services", pal.mauve],
  ];
  return (
    <>
      {tints.map(([k, c]) => (
        <div
          key={`${k}-head`}
          data-band-head={k}
          style={{ ...box(bandHeadRect(RECTS[k])), background: rgba(c, A.paddle), borderRadius: HL_RADIUS }}
        />
      ))}
      {tints.map(([k, c]) =>
        Array.from({ length: BAND_ROWS }, (_, i) => (
          <div
            key={`${k}-${i}`}
            style={{
              ...box(bandRowRect(RECTS[k], i)),
              boxSizing: "border-box",
              background: rgba(c, A.cardTint),
              border: `1px solid ${rgba(pal.net)}`,
              borderRadius: HL_RADIUS,
            }}
          />
        )),
      )}
    </>
  );
}

/** Both themes' signature tones, one solid swatch per mini-tile. */
function PaletteCard() {
  const { x, y } = RECTS.identity;
  return (
    <>
      {THEME_SWATCHES.flatMap((row, ri) =>
        row.map((c, ci) => (
          <div
            key={`${ri}-${ci}`}
            style={{ ...box({ x: x + ci * PITCH, y: y + ri * PITCH, w: MINI, h: MINI }), background: rgba(c), borderRadius: HL_RADIUS }}
          />
        )),
      )}
    </>
  );
}

function HostCard({ pal, ident }: { pal: Palette; ident: Identity | null }) {
  const font = FONTS.clock(24);
  const lh = fontBox(font).height;
  return (
    <div
      style={{
        ...box(RECTS.hostcard),
        background: rgba([0, 0, 0], A.hostcard),
        borderRadius: HL_RADIUS,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        font,
        lineHeight: `${lh}px`,
        whiteSpace: "pre",
      }}
    >
      <span style={{ color: rgba(pal.text) }}>{ident ? `${ident.user}@${ident.host}` : ""}</span>
      <span style={{ color: rgba(pal.mauveFade) }}>{ident ? `v${ident.version}` : ""}</span>
    </div>
  );
}

/** Large focal time on the host card's black; the colon is pinned to the clock region's centre and
 *  blinks once a second (lit for the first half), so the screen visibly
 *  ticks between minute changes.
 *
 *  The time stays one run of text: Google Sans Flex raises the colon only
 *  when it sits between digits, so splitting it out would drop it onto the
 *  baseline. The blink is a mask over the colon's strip instead. */
function Clock({ pal, now }: { pal: Palette; now: Date }) {
  // the largest that keeps 00:00, the widest time, TILE_INSET inside the card
  const font = FONTS.clock(240);
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const lead = textWidth(font, hh);
  const through = textWidth(font, `${hh}:`);
  const colon = (lead + through) / 2;
  const { height } = fontBox(font);
  const r = RECTS.clock;

  // dim the colon for the second half of each second
  const [dim, setDim] = useState(false);
  useEffect(() => {
    setDim(false);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setTimeout(() => setDim(true), 500);
    return () => window.clearTimeout(id);
  }, [now]);
  const mask = dim
    ? `linear-gradient(to right, #000 ${lead}px, rgba(0,0,0,0.2) ${lead}px, rgba(0,0,0,0.2) ${through}px, #000 ${through}px)`
    : "none";

  return (
    <div
      style={{
        position: "absolute",
        left: r.x + r.w / 2 - colon,
        top: r.y + (r.h - height) / 2 + digitRise(font),
        font,
        lineHeight: `${height}px`,
        color: rgba(pal.accent),
        whiteSpace: "pre",
        maskImage: mask,
        WebkitMaskImage: mask,
      }}
    >
      {`${hh}:${mm}`}
    </div>
  );
}

interface CardRow {
  label: string;
  value: string;
  color: Rgb;
}

/** Ellipsise `text` to fit `maxW` (pong's _render_fitted). */
function fitted(font: string, text: string, maxW: number): string {
  if (maxW <= 0) return "";
  if (textWidth(font, text) <= maxW) return text;
  let t = Array.from(text);
  while (t.length && textWidth(font, `${t.join("")}…`) > maxW) t = t.slice(0, -1);
  return `${t.join("")}…`;
}

/** The bottom band's type. Each row owns a whole tile row now, so every
 *  size went up and the small ones went up furthest: the gap between a
 *  figure and its unit was set when a row was two thirds of this height. */
const BAND = { value: 44, label: 32, unit: 24 };
const MOON_SIZE = 36;

/** A bottom-band card: label left in white, value right in its colour, each
 *  pair centred on its tile row (pong's _row_card). */
function RowCard({ rect, rows, unit, pal }: { rect: Rect; rows: CardRow[]; unit?: string; pal: Palette }) {
  // every face in the band is the page's bold one: label, value and unit
  const labelFont = FONTS.clock(BAND.label);
  const valueFont = FONTS.clock(BAND.value);
  const unitFont = FONTS.clock(BAND.unit);
  const lb = fontBox(labelFont);
  const vb = fontBox(valueFont);
  const ub = fontBox(unitFont);
  const unitW = unit ? textWidth(unitFont, unit) + LABEL_GAP : 0;

  return (
    <div style={box(rect)}>
      {rows.map((row, i) => {
        const cy = Math.floor(bandRowCY(i));
        let value = row.value;
        // a wide value (the block height) drops its commas rather than
        // push its label out of the row
        if (textWidth(valueFont, value) + unitW > rect.w - 2 * TILE_INSET && value.includes(",")) {
          value = value.replace(/,/g, "");
        }
        const valW = textWidth(valueFont, value);
        const valX = rect.w - TILE_INSET - unitW - valW;
        const valY = cy - Math.floor(vb.height / 2);
        const label = fitted(labelFont, row.label, valX - TILE_INSET - LABEL_GAP);
        const text: CSSProperties = { position: "absolute", whiteSpace: "pre" };
        return (
          <div key={i}>
            <span style={{ ...text, left: TILE_INSET, top: cy - Math.floor(lb.height / 2), font: labelFont, lineHeight: `${lb.height}px`, color: rgba(pal.text) }}>
              {label}
            </span>
            <span style={{ ...text, left: valX, top: valY, font: valueFont, lineHeight: `${vb.height}px`, color: rgba(row.color) }}>
              {value}
            </span>
            {unit && (
              <span
                style={{
                  ...text,
                  left: rect.w - TILE_INSET - textWidth(unitFont, unit),
                  top: valY + vb.ascent - ub.ascent,
                  font: unitFont,
                  lineHeight: `${ub.height}px`,
                  color: rgba(pal.muted),
                }}
              >
                {unit}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Everything the weather knows, in one card: a row per city, named once by
 *  its airport code, then the current temperature, the air quality and
 *  today's high and low.
 *
 *  It was two cards — these readings, then a three-day forecast for the
 *  primary city alone. Three forecast rows beside three city rows read as
 *  one per city, which they were not; today's high and low really is per
 *  city, and Open-Meteo returns the daily block for every point in the same
 *  request, so the honest card costs nothing.
 *
 *  The second column is the sky: the primary city's sunrise and sunset and
 *  tonight's moon, one per row. Those are not the city's on that row, so
 *  each time is named — RISE, SET — in the same small grey face the units
 *  use, which is what keeps the column from reading as a fourth reading.
 *
 *  Each reading carries its unit in that face too, which is what tells
 *  three right-aligned number columns apart. The AQI is Open-Meteo's us_aqi
 *  — the US EPA index, a 0-500 number with no unit of its own, so "AQI" is
 *  the whole of what can be said there. */
function ClimateCard({ weather, pal, bands }: { weather: Snapshot["weather"]; pal: Palette; bands: Rgb[] }) {
  const rect = RECTS.climate;
  const codeFont = FONTS.clock(BAND.label);
  const valueFont = FONTS.clock(BAND.value);
  const unitFont = FONTS.clock(BAND.unit);
  const sunFont = FONTS.clock(BAND.label);
  const cb = fontBox(codeFont);
  const vb = fontBox(valueFont);
  const ub = fontBox(unitFont);
  const sb = fontBox(sunFont);
  const [rise, set] = weather.sun ?? ["--:--", "--:--"];
  // the sky column: the primary city's two times, one per row, then
  // tonight's moon on the third. Each time is named, so none of it reads as the city beside it
  const sky: { value: string; unit: string }[] = [
    { value: rise, unit: "RISE" },
    { value: set, unit: "SET" },
  ];

  return (
    <div style={box(rect)}>
      {weather.cities.map((city, i) => {
        const air = weather.aqi[i];
        const cy = Math.floor(bandRowCY(i));
        const aqiColor = !air || air.band === null ? pal.muted : bands[Math.min(air.band, bands.length - 1)];
        const readings: { value: string; unit: string; color: Rgb }[] = [
          { value: city.temp || "--", unit: "°C", color: pal.auburn },
          { value: city.hilo || "--", unit: "°C", color: pal.auburn },
          { value: air?.text || "--", unit: "AQI", color: aqiColor },
        ];
        const text: CSSProperties = { position: "absolute", whiteSpace: "pre" };
        const valY = cy - Math.floor(vb.height / 2);
        return (
          <div key={i}>
            <span style={{ ...text, left: TILE_INSET, top: cy - Math.floor(cb.height / 2), font: codeFont, lineHeight: `${cb.height}px`, color: rgba(pal.text) }}>
              {fitted(codeFont, city.code || city.label, SUN_COL - TILE_INSET)}
            </span>
            {readings.map((r, ri) => {
              const unitW = textWidth(unitFont, r.unit);
              const unitX = CLIMATE_EDGES[ri] - unitW;
              return (
                <div key={ri}>
                  <span style={{ ...text, left: unitX - LABEL_GAP - textWidth(valueFont, r.value), top: valY, font: valueFont, lineHeight: `${vb.height}px`, color: rgba(r.color) }}>
                    {r.value}
                  </span>
                  <span style={{ ...text, left: unitX, top: valY + vb.ascent - ub.ascent, font: unitFont, lineHeight: `${ub.height}px`, color: rgba(pal.muted) }}>
                    {r.unit}
                  </span>
                </div>
              );
            })}
          </div>
        );
      })}
      {sky.map((s, i) => {
        const cy = Math.floor(bandRowCY(i));
        const top = cy - Math.floor(sb.height / 2);
        const text: CSSProperties = { position: "absolute", whiteSpace: "pre" };
        return (
          <div key={`sky-${i}`}>
            <span style={{ ...text, left: SUN_COL, top, font: sunFont, lineHeight: `${sb.height}px`, color: rgba(pal.mauveFade) }}>{s.value}</span>
            <span
              style={{
                ...text,
                left: SUN_COL + textWidth(sunFont, s.value) + LABEL_GAP,
                top: top + sb.ascent - ub.ascent,
                font: unitFont,
                lineHeight: `${ub.height}px`,
                color: rgba(pal.muted),
              }}
            >
              {s.unit}
            </span>
          </div>
        );
      })}
      <Moon
        phase={weather.moon}
        size={MOON_SIZE}
        lit={rgba(pal.mauve)}
        dim={rgba(pal.mauve, A.cardTint)}
        style={{ position: "absolute", left: SUN_COL, top: bandRowCY(2) - MOON_SIZE / 2 }}
      />
    </div>
  );
}

function toneColor(t: Tone, pal: Palette): Rgb {
  return { ok: pal.ok, accent: pal.accent, auburn: pal.auburn, muted: pal.muted }[t];
}

/** Chain and network in one card, a column each: two sets of three rows
 *  that were a card apiece, with the narrower of the two squeezed into two
 *  columns. One outline, one tint, and both halves the same width. */
function ServicesCard({ services, pal }: { services: Snapshot["services"]; pal: Palette }) {
  const row = (r: { caption: string; value: string; tone: Tone }) => ({ label: r.caption, value: r.value, color: toneColor(r.tone, pal) });
  return (
    <>
      <RowCard rect={half(RECTS.services, 0)} pal={pal} rows={services.chain.map(row)} />
      <RowCard rect={half(RECTS.services, 1)} pal={pal} rows={services.net.map(row)} />
    </>
  );
}

function Cards({ snap, pal }: { snap: Snapshot; pal: Palette }) {
  const { weather, services } = snap;
  const bands = [pal.ok, pal.accent, pal.auburn, pal.alert];
  return (
    <>
      <ClimateCard weather={weather} pal={pal} bands={bands} />
      <ServicesCard services={services} pal={pal} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Bitcoin row

/** Seven figures above the clock, one under each weekday: a small label
 *  over the value. */
function BitcoinRow({ items, pal }: { items: BitcoinItem[]; pal: Palette }) {
  return (
    <>
      {items.map((it, i) => (
        <div
          key={it.label}
          data-figure={it.label}
          style={{
            ...box(figureRect(i)),
            boxSizing: "border-box",
            background: rgba(pal.mauve, A.tileBg),
            border: `1px solid ${rgba(pal.net)}`,
            borderRadius: HL_RADIUS,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            whiteSpace: "pre",
          }}
        >
          <span style={{ font: FONTS.clock(16), lineHeight: "20px", color: rgba(pal.mauveFade) }}>{it.label}</span>
          <span style={{ font: FONTS.clock(30), lineHeight: "34px", display: "flex", alignItems: "center", color: rgba(it.up === null ? pal.text : it.up ? pal.ok : pal.alert) }}>
            {it.up !== null && <span style={{ display: "flex", marginRight: 6 }}><Arrow up={it.up} size={18} /></span>}
            <span>
              {it.text}
              {it.unit && <span style={{ font: FONTS.clock(16), color: rgba(pal.muted) }}>{` ${it.unit}`}</span>}
            </span>
          </span>
        </div>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Week strip, Monday to Sunday (clock view: this week; calendar view: four weeks)

const pad2 = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const dayNumber = (d: Date) => Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);

/** This week's Monday. pong skipped to next Monday over the weekend, since
 *  Saturday and Sunday had nowhere to go; they have cells now, so the strip
 *  always holds today. */
function calendarAnchor(today: Date): Date {
  const wd = (today.getDay() + 6) % 7; // Monday = 0
  return new Date(today.getFullYear(), today.getMonth(), today.getDate() - wd);
}

const CHIP = { padX: 11, padY: 7, radius: 9, padRight: 12, padLeft: 12, dateGap: 16, eventGap: 6, lineGap: 2, maxLabels: 4 };

function WeekStrip({ cal, pal, view, washPriority, now }: { cal: CalendarState; pal: Palette; view: View; washPriority: string[]; now: Date }) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const anchor = calendarAnchor(today);
  const rows = view === "clock" ? DATE_ROWS.slice(0, 1) : DATE_ROWS;

  const numFont = FONTS.clock(30);
  const numBox = fontBox(numFont);
  // the month reads as part of the date, so it is the numeral's own face,
  // weight and size — only dimmer
  const monGap = 10;
  const evFont = FONTS.event(24);
  const lineH = fontBox(evFont).height;
  const textWMax = GROUP_W - CHIP.padRight - CHIP.padLeft - 2 * CHIP.padX;

  const washes: ReactNode[] = [];
  const fronts: ReactNode[] = [];

  rows.forEach((rr, ri) => {
    DATE_COLS.forEach((cc, ci) => {
      const d = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + ri * 7 + ci);
      const key = isoDate(d);
      const delta = dayNumber(d) - dayNumber(today);
      const tx = LAT_X + cc * PITCH;
      const ty = LAT_Y + rr * PITCH;
      const evs = cal.by_date[key] ?? [];

      // day wash: the first priority calendar with an event that day,
      // else mauve for any event, else the background; today always has one
      let wash: Rgb | null = null;
      for (const name of washPriority) {
        const hit = evs.find((e) => e.name === name);
        if (hit) {
          wash = hit.color ?? pal.mauve;
          break;
        }
      }
      wash ??= evs.length || delta === 0 ? pal.mauve : pal.bg;
      washes.push(
        <div
          key={`w-${key}`}
          style={{
            ...box({ x: tx - (GROUP_COLS - 1) * PITCH, y: ty, w: GROUP_W, h: GROUP_H }),
            // today is solid, so it is the one cell no mini-tiles show through
            background: delta === 0 ? rgba(over(wash, pal.bg, A.todaySolid)) : rgba(wash, dayWashAlpha(delta)),
            borderRadius: HL_RADIUS,
          }}
        />,
      );

      // The date: the numeral the same distance from the cell's top and
      // right edges, and the month beside it on the same line — "NOV 30" —
      // printed only where the month turns, on the first cell of the grid
      // and on any 1st. Beside rather than above, so the numerals keep one
      // line across the whole grid and the event chips keep their room.
      const fg = pastFgAlpha(delta);
      const num = pad2(d.getDate());
      const numY = ty + DATE_INSET;
      const numX = Math.round(tx + MINI - DATE_INSET - textWidth(numFont, num));
      if (d.getDate() === 1 || (ri === 0 && ci === 0)) {
        const label = MON[d.getMonth()];
        fronts.push(
          <span
            key={`mo-${key}`}
            style={{
              position: "absolute",
              left: Math.round(numX - monGap - textWidth(numFont, label)),
              top: numY,
              font: numFont,
              lineHeight: `${numBox.height}px`,
              color: rgba(pal.mauveFade),
              opacity: fg / 255,
              whiteSpace: "pre",
            }}
          >
            {label}
          </span>,
        );
      }
      fronts.push(
        <span
          key={`n-${key}`}
          style={{
            position: "absolute",
            left: numX,
            top: numY,
            font: numFont,
            lineHeight: `${numBox.height}px`,
            color: rgba(delta === 0 ? pal.text : pal.accent),
            opacity: fg / 255,
            whiteSpace: "pre",
          }}
        >
          {num}
        </span>,
      );

      // event chips, right-aligned under the date, stacked while they fit
      if (!evs.length) return;
      const show = evs.length > CHIP.maxLabels ? CHIP.maxLabels - 1 : evs.length;
      const paneRight = tx + MINI - CHIP.padRight;
      const paneBottom = ty + GROUP_H;
      const chipAlpha = Math.floor((A.chip * fg) / 255);
      let y = numY + numBox.height + CHIP.dateGap;
      let drawn = 0;
      const chip = (k: string, lines: string[], color: Rgb) => {
        const w = Math.max(...lines.map((l) => textWidth(evFont, l))) + 2 * CHIP.padX;
        const h = lines.length * lineH + (lines.length - 1) * CHIP.lineGap + 2 * CHIP.padY;
        return { w, h, el: (top: number) => (
          <div
            key={k}
            style={{
              position: "absolute",
              left: paneRight - w,
              top,
              width: w,
              height: h,
              boxSizing: "border-box",
              padding: `${CHIP.padY}px ${CHIP.padX}px`,
              background: rgba(color, chipAlpha),
              borderRadius: CHIP.radius,
              font: evFont,
              lineHeight: `${lineH}px`,
              color: rgba([0, 0, 0], fg),
              textAlign: "right",
              whiteSpace: "pre",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              gap: CHIP.lineGap,
            }}
          >
            {lines.map((l, i) => (
              <span key={i}>{l}</span>
            ))}
          </div>
        ) };
      };
      for (const [i, e] of evs.slice(0, show).entries()) {
        const lines = wrapLines(evFont, (e.summary || e.name).toUpperCase(), textWMax);
        if (!lines.length) continue;
        const c = chip(`c-${key}-${i}`, lines, e.color ?? pal.muted);
        if (drawn > 0 && y + c.h > paneBottom) break;
        fronts.push(c.el(y));
        y += c.h + CHIP.eventGap;
        drawn++;
      }
      const leftover = evs.length - drawn;
      if (leftover > 0) {
        const c = chip(`m-${key}`, [`+${leftover}`], pal.muted);
        if (y + c.h <= paneBottom) fronts.push(c.el(y));
      }
    });
  });

  return (
    <>
      {washes}
      {fronts}
    </>
  );
}

// ---------------------------------------------------------------------------
// Header and view toggle

const DOW = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** The seven day columns, named, in a box each above the strip: Monday
 *  first, like the cells under them, with today's box filled. It replaced a
 *  single centred "SAT 24 OCT", which named today without saying which
 *  column today was — and the middle box is Thursday's, not today's. The
 *  date itself is in the cells; the month goes there too, where it turns. */
function WeekHeader({ pal, now }: { pal: Palette; now: Date }) {
  // the same face, weight and size as the date numeral and the month beside
  // it, so the whole calendar reads in one type
  const font = FONTS.clock(30);
  const todayCol = (now.getDay() + 6) % 7; // Monday = 0
  return (
    <>
      {DATE_COLS.map((cc, i) => {
        const today = i === todayCol;
        return (
          <div
            key={`dow-${i}`}
            style={{
              ...box({ x: LAT_X + (cc - (GROUP_COLS - 1)) * PITCH, y: DOW_Y, w: GROUP_W, h: DOW_H }),
              background: rgba(today ? pal.accent : pal.mauve, today ? A.chip : A.tileBg),
              borderRadius: HL_RADIUS,
              font,
              lineHeight: `${DOW_H}px`,
              color: today ? rgba([0, 0, 0], A.chip) : rgba(pal.mauveFade),
              textAlign: "center",
              boxSizing: "border-box",
              whiteSpace: "pre",
            }}
          >
            {DOW[(i + 1) % 7]}
          </div>
        );
      })}
    </>
  );
}

/** Clock view (and the calendars page): a 2×2 grid icon in accent, which
 *  opens the calendar view. Calendar view: a calendar icon in mauve, which
 *  goes back to the clock. */
function ViewToggle({ pal, view, onToggle }: { pal: Palette; view: View; onToggle: () => void }) {
  const hit = VIEW_BTN_R + 6;
  const toCalendar = view !== "calendar";
  const color = rgba(toCalendar ? pal.accent : pal.mauve);
  return (
    <button
      aria-label={toCalendar ? "Show calendar view" : "Show clock view"}
      onClick={onToggle}
      style={{
        position: "absolute",
        left: VIEW_BTN_CX - hit,
        top: VIEW_BTN_CY - hit,
        width: 2 * hit,
        height: 2 * hit,
        padding: 0,
        border: 0,
        borderRadius: "50%",
        background: "transparent",
        cursor: "pointer",
      }}
    >
      <svg width={2 * hit} height={2 * hit} viewBox={`${-hit} ${-hit} ${2 * hit} ${2 * hit}`} style={{ display: "block" }}>
        {toCalendar ? (
          [-10, 1].flatMap((x) => [-10, 1].map((y) => <rect key={`${x}${y}`} x={x} y={y} width={9} height={9} rx={2} fill={color} />))
        ) : (
          <g fill="none" stroke={color} strokeWidth={2}>
            <rect x={-10} y={-6} width={20} height={18} rx={3} />
            <line x1={-9} y1={0} x2={9} y2={0} />
            <rect x={-7} y={-11} width={3} height={5} fill={color} stroke="none" />
            <rect x={4} y={-11} width={3} height={5} fill={color} stroke="none" />
          </g>
        )}
      </svg>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Calendars page: each calendar's coming week, and which colour is whose

/** The left margin's toggle, the view toggle's mirror: three swatch-and-line
 *  rows, a legend in miniature. Accent opens the calendars page; mauve, on
 *  it, goes back to the clock. */
function ListToggle({ pal, view, onToggle }: { pal: Palette; view: View; onToggle: () => void }) {
  const hit = VIEW_BTN_R + 6;
  const open = view === "calendars";
  const color = rgba(open ? pal.mauve : pal.accent);
  return (
    <button
      aria-label={open ? "Show clock view" : "Show calendars"}
      onClick={onToggle}
      style={{
        position: "absolute",
        left: LIST_BTN_CX - hit,
        top: VIEW_BTN_CY - hit,
        width: 2 * hit,
        height: 2 * hit,
        padding: 0,
        border: 0,
        borderRadius: "50%",
        background: "transparent",
        cursor: "pointer",
      }}
    >
      <svg width={2 * hit} height={2 * hit} viewBox={`${-hit} ${-hit} ${2 * hit} ${2 * hit}`} style={{ display: "block" }}>
        {[-9, -1, 7].map((y) => (
          <g key={y} fill={color}>
            <rect x={-11} y={y - 2.5} width={5} height={5} rx={1.5} />
            <rect x={-3} y={y - 1.5} width={14} height={3} rx={1.5} />
          </g>
        ))}
      </svg>
    </button>
  );
}

/** The calendars page's header: one bar the lattice's width where the
 *  weekday boxes sit, since the columns under it are not days. With more
 *  calendars than columns it says which are showing, and a click turns to
 *  the next page. */
function CalendarsHeader({ pal, count, page, pages, onPage }: { pal: Palette; count: number; page: number; pages: number; onPage: () => void }) {
  const style: CSSProperties = {
    ...box({ x: LAT_X, y: DOW_Y, w: LAT_W, h: DOW_H }),
    padding: 0,
    border: 0,
    background: rgba(pal.mauve, A.tileBg),
    borderRadius: HL_RADIUS,
    font: FONTS.clock(30),
    lineHeight: `${DOW_H}px`,
    color: rgba(pal.mauveFade),
    textAlign: "center",
    whiteSpace: "pre",
  };
  if (pages <= 1) return <div style={style}>{`CALENDARS  ${count}`}</div>;
  const first = page * AGENDA_COLS + 1;
  const last = Math.min(count, first + AGENDA_COLS - 1);
  return (
    <button aria-label="Show more calendars" onClick={onPage} style={{ ...style, cursor: "pointer" }}>
      {`CALENDARS  ${first}–${last} OF ${count}`}
      <span style={{ color: rgba(pal.accent) }}>{"  ›"}</span>
    </button>
  );
}

/** A day, short: "TODAY", "TOMORROW", "THU", or "DEC 30" past the coming
 *  week. */
function dayLabel(day: Date, now: Date): string {
  const delta = dayNumber(day) - dayNumber(now);
  if (delta === 0) return "TODAY";
  if (delta === 1) return "TOMORROW";
  return delta < 7 ? DOW[day.getDay()] : `${MON[day.getMonth()]} ${pad2(day.getDate())}`;
}

/** The local date in an RFC 3339 `start`, read as written rather than
 *  through the browser's zone. */
function startDay(start: string): Date {
  const [y, m, d] = start.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

const rgbKey = (c: Rgb) => c.join(",");

const AGENDA_SWATCH_W = 48;
/** Added to the day wash, so a dark calendar's event still stands out from
 *  the empty tiles around it. */
const AGENDA_BOOST = 45;

/** A column per calendar: its days with events in the coming week, soonest
 *  at the top and no gaps, so at most seven tiles. Each tile names its own
 *  day, since a row is not one day across the page. A calendar with none
 *  says NOTHING AHEAD, and when its next event is if there is one later.
 *  The header row has a solid swatch of the colour the calendar's event
 *  chips are drawn in, numbered as `--delete-calendar` numbers them, then
 *  the name and its marks: TINT n when it tints days (n its place in
 *  wash_priority), SHARED when another calendar has the same colour, which
 *  the chips cannot tell apart; or the feed's error. */
function CalendarsPage({ cal, pal, now, page }: { cal: CalendarState; pal: Palette; now: Date; page: number }) {
  const list = cal.calendars;
  const numFont = FONTS.clock(30);
  const nameFont = FONTS.event(24);
  const nameH = fontBox(nameFont).height;
  const smallFont = FONTS.event(18);
  const smallH = fontBox(smallFont).height;
  // the chips' own fallback, so the swatch is the colour the chip shows
  const colorOf = (c: Rgb | null) => c ?? pal.muted;

  const counts = new Map<string, number>();
  for (const c of list) counts.set(rgbKey(colorOf(c.color)), (counts.get(rgbKey(colorOf(c.color))) ?? 0) + 1);

  if (!list.length) {
    return (
      <div
        style={{
          ...box({ x: LAT_X, y: LAT_Y, w: LAT_W, h: GROUP_H }),
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          font: nameFont,
          color: rgba(pal.mauveFade),
          whiteSpace: "pre",
        }}
      >
        {cal.status === "starting" ? "LOADING…" : "NO CALENDARS YET — ADD ONE WITH  udash --add-calendar"}
      </div>
    );
  }

  const line = (key: string, children: ReactNode, font: string, h: number, color: Rgb): ReactNode => (
    <div key={key} style={{ font, lineHeight: `${h}px`, color: rgba(color), whiteSpace: "pre", overflow: "hidden", textOverflow: "ellipsis" }}>
      {children}
    </div>
  );
  const tile = (r: Rect, wash: Rgb, alpha: number): CSSProperties => ({
    ...box(r),
    boxSizing: "border-box",
    background: rgba(wash, alpha),
    border: `1px solid ${rgba(pal.net)}`,
    borderRadius: HL_RADIUS,
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    padding: `0 ${DATE_INSET}px`,
  });

  const days = Array.from({ length: AGENDA_DAYS }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));
  const shown = list.slice(page * AGENDA_COLS, (page + 1) * AGENDA_COLS);

  /** The day, then its events. One event has its time beside the day and
   *  its title on up to two lines; several take a line each, the last line
   *  counting any left over. */
  const dayTile = (d: Date, evs: DayEvent[], textW: number): ReactNode[] => {
    const title = (e: DayEvent) => (e.summary || e.name).toUpperCase();
    const label = dayLabel(d, now);
    if (evs.length === 1) {
      const [e] = evs;
      return [
        line("day", e.time ? `${label} ${e.time}` : label, smallFont, smallH, pal.accent),
        ...wrapLines(nameFont, title(e), textW).map((l, i) => line(`l${i}`, l, nameFont, nameH, pal.text)),
      ];
    }
    const max = Math.floor((MINI - 2) / smallH) - 1; // the day has a line
    const fit = evs.length > max ? max - 1 : evs.length;
    const rows = evs.slice(0, fit).map((e, i) =>
      line(`e${i}`, e.time ? `${e.time} ${title(e)}` : title(e), smallFont, smallH, pal.text),
    );
    if (evs.length > fit) rows.push(line("more", `+${evs.length - fit}`, smallFont, smallH, pal.text));
    return [line("day", label, smallFont, smallH, pal.accent), ...rows];
  };

  return (
    <>
      {Array.from({ length: AGENDA_COLS }, (_, col) => {
        const c = shown[col];
        const head = agendaCell(col, 0);
        if (!c) {
          return Array.from({ length: AGENDA_DAYS + 1 }, (_, row) => (
            <div key={`blank-${col}-${row}`} style={tile(agendaCell(col, row), pal.mauve, A.tileFaint)} />
          ));
        }
        const index = page * AGENDA_COLS + col;
        const color = colorOf(c.color);
        const tint = cal.wash_priority.findIndex((w) => w.trim() === c.name.trim());
        const shared = (counts.get(rgbKey(color)) ?? 0) > 1;
        const busy = days
          .map((d, delta) => ({ d, delta, evs: (cal.by_date[isoDate(d)] ?? []).filter((e) => e.name === c.name) }))
          .filter((b) => b.evs.length > 0);
        // a feed that failed or has not arrived is not known to be empty
        const nothing = !busy.length && !c.error && cal.status !== "starting";
        return (
          <div key={`cal-${index}`}>
            <div style={{ ...tile(head, color, A.cardTint), paddingLeft: AGENDA_SWATCH_W + DATE_INSET }}>
              <div
                style={{
                  ...box({ x: 0, y: 0, w: AGENDA_SWATCH_W, h: MINI }),
                  background: rgba(color),
                  font: numFont,
                  color: rgba([0, 0, 0], A.chip),
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {pad2(index + 1)}
              </div>
              {line("name", c.name.toUpperCase(), nameFont, nameH, pal.text)}
              {(tint >= 0 || shared) &&
                line(
                  "marks",
                  <>
                    {tint >= 0 && `TINT ${tint + 1}  `}
                    {shared && <span style={{ color: rgba(pal.alert) }}>SHARED</span>}
                  </>,
                  smallFont,
                  smallH,
                  pal.mauveFade,
                )}
              {c.error
                ? line("error", "FEED FAILED", smallFont, smallH, pal.alert)
                : cal.status === "starting" && line("loading", "LOADING…", smallFont, smallH, pal.mauveFade)}
            </div>
            {days.map((_, row) => {
              const cell = agendaCell(col, row + 1);
              const b = busy[row];
              // an empty tile is bare, so the colour marks the events
              return (
                <div key={`d-${row}`} style={b ? tile(cell, color, dayWashAlpha(b.delta) + AGENDA_BOOST) : tile(cell, pal.mauve, A.tileFaint)}>
                  {b && dayTile(b.d, b.evs, cell.w - 2 * DATE_INSET - 2)}
                  {nothing && row === 0 && line("nothing", "NOTHING AHEAD", smallFont, smallH, pal.mauveFade)}
                  {nothing && row === 0 && c.next && line("next", `NEXT ${dayLabel(startDay(c.next.start), now)}`, smallFont, smallH, pal.accent)}
                </div>
              );
            })}
          </div>
        );
      })}
    </>
  );
}

/** Paddle travel: resting with its foot on the lattice's bottom edge, a
 *  full hop rises until its head meets the lattice's top edge. */
const PADDLE_REST_Y = LAT_Y + LAT_H - PADDLE_H;
const PADDLE_RISE = PADDLE_REST_Y - LAT_Y; // 732
/** A full hop's duration (up and back). Smaller hops take less time, in
 *  proportion to the square root of their height, as a real throw does. */
const PADDLE_HOP_MS = 2400;

/** How high the right paddle hops when the clock reaches minute `m`, as a
 *  fraction of the full rise: the hour to the top, the half hour halfway,
 *  the quarters a quarter, other 5-minute marks a small bounce. */
function markHeight(m: number): number {
  if (m === 0) return 1;
  if (m === 30) return 0.5;
  if (m % 15 === 0) return 0.25;
  if (m % 5 === 0) return 0.08;
  return 0;
}

/** One rise and fall to `fraction` of the full height: eases out going up,
 *  eases in coming down, so it reads as a throw against gravity. */
function hopPaddle(el: HTMLElement | null, fraction: number) {
  if (!el || fraction <= 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.animate(
    [
      { transform: "translateY(0)", easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" },
      { transform: `translateY(${-Math.round(PADDLE_RISE * fraction)}px)`, offset: 0.5, easing: "cubic-bezier(0.6, 0, 0.8, 0.3)" },
      { transform: "translateY(0)" },
    ],
    { duration: Math.round(PADDLE_HOP_MS * Math.sqrt(fraction)) },
  );
}

/** Both paddles rest on the lattice baseline. On each minute change the
 *  left one hops to the top; the right one marks the clock face (see
 *  markHeight), so on the hour both go to the top. Nothing moves at launch,
 *  only on a change. */
function Paddles({ pal, now }: { pal: Palette; now: Date }) {
  const left = useRef<HTMLDivElement>(null);
  const right = useRef<HTMLDivElement>(null);
  const minute = Math.floor(now.getTime() / 60_000);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    const prev = seen.current;
    seen.current = minute;
    if (prev === null || minute === prev) return;
    hopPaddle(left.current, 1);
    hopPaddle(right.current, markHeight(new Date(minute * 60_000).getMinutes()));
  }, [minute]);

  const style = (x: number): CSSProperties => ({
    ...box({ x, y: PADDLE_REST_Y, w: PADDLE_W, h: PADDLE_H }),
    background: rgba(pal.mauve, A.paddle),
    borderRadius: PADDLE_W / 2,
    willChange: "transform",
  });
  return (
    <>
      <div ref={left} data-paddle="left" style={style(PADDLE_MARGIN)} />
      <div ref={right} data-paddle="right" style={style(LOGICAL_W - PADDLE_MARGIN - PADDLE_W)} />
    </>
  );
}

// ---------------------------------------------------------------------------

/** The current time, updated just after each whole second, so the colon
 *  blink and the minute change land on the real tick. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let id = 0;
    const tick = () => {
      const t = new Date();
      setNow(t);
      id = window.setTimeout(tick, 1000 - t.getMilliseconds() + 5);
    };
    id = window.setTimeout(tick, 1000 - new Date().getMilliseconds() + 5);
    return () => window.clearTimeout(id);
  }, []);
  return now;
}

export default function Dashboard({ snap, pal, ident }: { snap: Snapshot | null; pal: Palette; ident: Identity | null }) {
  const [view, setView] = useState<View>("clock");
  const [calPage, setCalPage] = useState(0);
  const now = useNow();
  // fonts can arrive after first paint; re-measure once they are ready
  const [, setFontsReady] = useState(0);
  useEffect(() => {
    document.fonts.ready.then(() => setFontsReady((n) => n + 1));
  }, []);
  const washPriority = useMemo(() => snap?.calendar.wash_priority ?? [], [snap]);
  const clockView = view === "clock";
  const listView = view === "calendars";
  const calCount = snap?.calendar.calendars.length ?? 0;
  const calPages = Math.ceil(calCount / AGENDA_COLS);
  // calendars can be removed while the last page is showing
  const page = Math.min(calPage, Math.max(0, calPages - 1));
  // the calendars page draws its own tiles, two columns wide
  const ownTiles = listView && calCount > 0;
  const figures = snap?.bitcoin.items ?? [];

  return (
    <Stage bg={pal.bg}>
      {!ownTiles && (
        <Lattice
          pal={pal}
          skipRows={clockView ? (figures.length ? CLOCK_FIGURES_SKIP_ROWS : CLOCK_SKIP_ROWS) : undefined}
          fadeRows={clockView ? CLOCK_BAND_FADE_ROWS : undefined}
        />
      )}
      {clockView && <GroupOutlines pal={pal} />}
      {clockView && <CardTints pal={pal} />}
      {clockView && <PaletteCard />}
      {clockView && <HostCard pal={pal} ident={ident} />}
      {clockView && <div data-clock-card style={{ ...box(RECTS.clock), background: rgba([0, 0, 0], A.hostcard), borderRadius: HL_RADIUS }} />}
      {clockView && <Clock pal={pal} now={now} />}
      {clockView && snap && <Cards snap={snap} pal={pal} />}
      {clockView && figures.length > 0 && <BitcoinRow items={figures} pal={pal} />}
      {!listView && snap && <WeekStrip cal={snap.calendar} pal={pal} view={view} washPriority={washPriority} now={now} />}
      {listView && snap && <CalendarsPage cal={snap.calendar} pal={pal} now={now} page={page} />}
      {listView ? (
        <CalendarsHeader pal={pal} count={calCount} page={page} pages={calPages} onPage={() => setCalPage((page + 1) % calPages)} />
      ) : (
        <WeekHeader pal={pal} now={now} />
      )}
      <ListToggle pal={pal} view={view} onToggle={() => setView((v) => (v === "calendars" ? "clock" : "calendars"))} />
      <ViewToggle pal={pal} view={view} onToggle={() => setView((v) => (v === "calendar" ? "clock" : "calendar"))} />
      <Paddles pal={pal} now={now} />
    </Stage>
  );
}
