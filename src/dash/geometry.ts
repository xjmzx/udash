// The dashboard's layout, computed from pong's constants exactly as
// pong_lock.py does. Everything is in pong's logical 1920×1080 canvas,
// which the window scales to fit (letterboxed, aspect kept).

export const LOGICAL_W = 1920;
export const LOGICAL_H = 1080;

// Paddles (static in udash; reserved for a future effect)
export const PADDLE_W = 48;
export const PADDLE_H = 144;
export const PADDLE_MARGIN = 60;
const PADDLE_GAP = 20;
const PADDLE_CLEAR = PADDLE_MARGIN + PADDLE_W + PADDLE_GAP; // 128

// Lattice of square mini-tiles
const DASH_INSET_Y = 60;
const HL_INSET = 10;
export const HL_RADIUS = 14;
/** Tile size. pong's DASH_MINI_SIZE is 92, which gives a 15-column lattice —
 *  five 3-column day groups, Monday to Friday. The calendar shows a full
 *  seven-day week, so the tile grew to 100: that is a 14-column lattice,
 *  seven 2-column day groups, and the same outer rectangle to the pixel
 *  (7 x 220 + 6 x 20 = 1660 = pong's lattice width). */
export const MINI = 100;
export const GAP = 2 * HL_INSET; // DASH_MINI_GAP = 20
export const PITCH = MINI + GAP; // 120

const activeL = PADDLE_CLEAR;
const activeW = LOGICAL_W - 2 * PADDLE_CLEAR;
const activeH = LOGICAL_H - 2 * DASH_INSET_Y;

export const LAT_COLS = Math.floor((activeW + GAP) / PITCH); // 14
export const LAT_ROWS = Math.floor((activeH + GAP) / PITCH); // 8
export const LAT_W = LAT_COLS * MINI + (LAT_COLS - 1) * GAP; // 1660
export const LAT_H = LAT_ROWS * MINI + (LAT_ROWS - 1) * GAP; // 940
export const LAT_X = activeL + Math.floor((activeW - LAT_W) / 2); // 130

/** The weekday header's band, above the lattice: one gap, the boxes, one
 *  gap — GAP throughout, the same gap the tiles keep from each other, so the
 *  row reads as part of the grid. The three come to exactly MINI, one tile
 *  height, which is what the lattice is pushed down by.
 *
 *  pong centred the lattice in the active area (70px clear top and bottom).
 *  The header needs that room, so the lattice sits 100 from the top and 40
 *  from the bottom now. */
export const DOW_H = 60; // twice the 30 it started at
export const DOW_Y = GAP; // 20
export const LAT_Y = GAP + DOW_H + GAP; // 100, one MINI

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A span of lattice tiles, as pong's _lat_rect. */
export function latRect(c: number, r: number, cspan = 1, rspan = 1): Rect {
  return {
    x: LAT_X + c * PITCH,
    y: LAT_Y + r * PITCH,
    w: cspan * MINI + (cspan - 1) * GAP,
    h: rspan * MINI + (rspan - 1) * GAP,
  };
}

// Dashboard arrangement (pong's dashboard-mode rects)
//
// Everything sits on the tile grid. The bottom band is two cards of seven
// columns: everything the weather knows on the left, every service on the
// right. It was four cards of 6/3/3/2, which made the weather half two
// cards (the readings, then a three-day forecast for the primary city
// alone) and the services half two more — four outlines and four tints for
// two subjects, and the odd 2-column card had to be the narrowest because
// five cards do not divide fourteen.
const CLOCK_COLS = 6; // 4 + 6 + 4 = 14, so the clock band centres exactly
const CLOCK_ROWS = 2;
const clockC = Math.floor((LAT_COLS - CLOCK_COLS) / 2); // 4
const clockR = Math.floor((LAT_ROWS - CLOCK_ROWS) / 2); // 3
const clockBandRows = Array.from({ length: CLOCK_ROWS }, (_, i) => clockR + i);

/** How far the clock band sits above its own tile rows, which puts the
 *  clock on the canvas's centre line: the weekday header pushes the lattice,
 *  and the band in the middle of it, that much below centre. */
export const CLOCK_LIFT = LAT_Y + LAT_H / 2 - LOGICAL_H / 2; // 30

/** The row above the band gives up that height, so the gap between the two
 *  stays GAP. The gap under the band grows by it instead. */
export const CLOCK_STRIP_H = MINI - CLOCK_LIFT; // 70

/** That row is also at half opacity, so the lattice steps down into
 *  the gap rather than ending on a hard edge. There is no matching row
 *  below: the bottom band starts in the row under the clock now. */
export const CLOCK_BAND_FADE_ROWS: readonly number[] = [clockR - 1];
/** How far down: both the wash and the hairline, so the whole tile fades. */
export const CLOCK_BAND_FADE = 0.5;

/** The bitcoin row fills that row when there are figures: seven tiles, each
 *  under a weekday column. */
const FIGURES_ROW = clockR - 1;
export function figureRect(col: number): Rect {
  return { ...latRect(col * GROUP_COLS, FIGURES_ROW, GROUP_COLS, 1), h: CLOCK_STRIP_H };
}

/** The bottom band is the three bottom tile rows, so each card row owns a
 *  whole tile row rather than a third of two. */
export const BAND_ROWS = 3;
const BAND = LAT_ROWS - BAND_ROWS; // rows 5-7
const GRP = 4; // columns per clock-band card
const HALF = LAT_COLS / 2; // 7

/** Rows the clock view draws no mini-tiles in. The clock band, because the
 *  time, the palette card and the host card fill it and the tiles behind
 *  show through as dead texture — the palette card's eight solid swatches are
 *  the only tiles left there. And the bottom band, because each card draws
 *  its own tile-high rows instead, one per row of data. The calendar view
 *  keeps every row: there the tiles are day cells. */
export const CLOCK_SKIP_ROWS: readonly number[] = [
  ...clockBandRows,
  ...Array.from({ length: BAND_ROWS }, (_, i) => BAND + i),
];

/** The same with the bitcoin row showing, which draws its own tiles. */
export const CLOCK_FIGURES_SKIP_ROWS: readonly number[] = [...CLOCK_SKIP_ROWS, FIGURES_ROW];

const lifted = (r: Rect): Rect => ({ ...r, y: r.y - CLOCK_LIFT });

export const RECTS = {
  clock: lifted(latRect(clockC, clockR, CLOCK_COLS, CLOCK_ROWS)),
  identity: lifted(latRect(0, clockR, GRP, 2)), // palette card
  hostcard: lifted(latRect(LAT_COLS - GRP, clockR, GRP, 2)),
  climate: latRect(0, BAND, HALF, BAND_ROWS),
  services: latRect(HALF, BAND, HALF, BAND_ROWS),
};

/** The centre of a card's nth row, which is the centre of the nth tile row
 *  inside it: the figures sit on the grid rather than on an even division
 *  of the card's height. */
export function bandRowCY(i: number): number {
  return i * PITCH + MINI / 2;
}

/** A thin strip heading each of the bottom band's cards, in the space the
 *  lifted clock band leaves above them: GAP clear on both sides, like every
 *  other row, which leaves it 10px. */
export function bandHeadRect(r: Rect): Rect {
  const h = GAP + CLOCK_LIFT - 2 * GAP;
  return { x: r.x, y: r.y - GAP - h, w: r.w, h };
}

/** A card's nth row as a rectangle: the card's full width, one tile high,
 *  on the tile row's own line. Drawing these instead of tinting the whole
 *  card is what gives the band its rows — each is a mini-tile stretched the
 *  width of the card, so the row reads as one band of colour rather than as
 *  seven tiles with a wash over them. */
export function bandRowRect(r: Rect, i: number): Rect {
  return { x: r.x, y: r.y + i * PITCH, w: r.w, h: MINI };
}

/** Group outlines drawn on the static layer. The bottom band's two cards
 *  are not here: they are outlined a row at a time, with their tint. */
export const OUTLINED: (keyof typeof RECTS)[] = ["identity", "hostcard"];

/** The bottom band's cards, drawn as rows rather than as one rectangle. */
export const BANDED: (keyof typeof RECTS)[] = ["climate", "services"];

// Text and card insets
export const TILE_INSET = 20;
export const LABEL_GAP = 8;

/** The climate card's columns. The airport code is the first tile, the sun
 *  and moon the second (SUN_COL is both that column's left edge and the
 *  width the code has to fit in); the three readings share what is left, each
 *  right-aligned on its own edge so the figures line up down the card
 *  however wide they run. */
export const SUN_COL = PITCH; // 120, the second tile's left edge
const READINGS_X = 2 * PITCH; // 240, the third tile's left edge
export const CLIMATE_EDGES = [0, 1, 2].map((i) =>
  Math.round(READINGS_X + ((i + 1) * (HALF * PITCH - GAP - TILE_INSET - READINGS_X)) / 3),
);

/** A vertical half of a card, for the two halves of the services card. Each
 *  half is pulled a GAP back from the centre line, so the gutter between a
 *  right-aligned value and the next half's label is wider than the card's
 *  own inset — without it "UP NGNX" reads as one run of text. */
export function half(r: Rect, i: number): Rect {
  return { x: r.x + i * (r.w / 2 + GAP), y: r.y, w: r.w / 2 - GAP, h: r.h };
}

// Week strip: Monday to Sunday, each date in the top-right tile of a 2×2
// group. Seven groups fill the lattice exactly (14 columns), four week rows
// fill it top to bottom (8 rows).
export const GROUP_COLS = 2;
export const DATE_COLS = [1, 3, 5, 7, 9, 11, 13];
export const DATE_ROWS = [0, 2, 4, 6];
export const GROUP_W = GROUP_COLS * MINI + (GROUP_COLS - 1) * GAP; // 220
export const GROUP_H = 2 * MINI + GAP; // 220

// The view toggle
export const VIEW_BTN_R = 14;
/** Centred in the right margin, on the weekday row's own line. It sat at the
 *  lattice's right edge, which is inside Sunday's box now, and there is no
 *  room above the box either — but the margin beside the row is empty: the
 *  paddles only reach the bottom of the lattice. */
export const VIEW_BTN_CX = LAT_X + LAT_W + Math.round((LOGICAL_W - LAT_X - LAT_W) / 2);
export const VIEW_BTN_CY = DOW_Y + DOW_H / 2;

/** The calendars page's toggle: the view toggle's mirror, centred in the
 *  left margin on the same line. The left paddle, like the right, only
 *  travels the lattice's height, so the margin beside the weekday row is
 *  free on this side too. */
export const LIST_BTN_CX = Math.round(LAT_X / 2);

/** The calendars page: a column per calendar, the width of a day cell. The
 *  first tile row names the calendar; the seven under it hold its days with
 *  events, stacked from the top, so a full week fills the lattice's eight
 *  rows exactly. Calendars past the seventh go on further pages. */
export const AGENDA_COLS = DATE_COLS.length; // 7
export const AGENDA_DAYS = LAT_ROWS - 1; // 7

/** Column `col`'s tile in row `row`; row 0 is the header. */
export function agendaCell(col: number, row: number): Rect {
  return latRect(col * GROUP_COLS, row, GROUP_COLS, 1);
}

/** The date block sits the same distance from its cell's top and right
 *  edges, rather than centred in its tile. */
export const DATE_INSET = 12;

// Alphas (0-255, as pong)
export const A = {
  tileFaint: 25, // mini-tile wash
  tileBg: 38, // day-group wash baseline
  todayBoost: 51,
  todaySolid: 105, // today's cell in the calendar: its wash and the tiles that showed through, as one tone
  tomorrowBoost: 26,
  past1Drop: 13,
  past2Drop: 26,
  cardTint: 40,
  hostcard: 150,
  paddle: 25 + 90, // a mini-tile at peak flash
  chip: 235,
};

/** Glyph alpha for past days in the week strip. */
export function pastFgAlpha(deltaDays: number): number {
  if (deltaDays >= 0) return 255;
  if (deltaDays === -1) return 230;
  if (deltaDays === -2) return 204;
  if (deltaDays === -3) return 179;
  return 153;
}

/** Day-group wash alpha: today > tomorrow > others > yesterday > older. */
export function dayWashAlpha(deltaDays: number): number {
  if (deltaDays === 0) return Math.min(255, A.tileBg + A.todayBoost);
  if (deltaDays === 1) return Math.min(255, A.tileBg + A.tomorrowBoost);
  if (deltaDays === -1) return Math.max(0, A.tileBg - A.past1Drop);
  if (deltaDays < -1) return Math.max(0, A.tileBg - A.past2Drop);
  return A.tileBg;
}

/** pong's palette card: both themes' signature tones, fixed, and a grey to
 *  finish each row. */
export const THEME_SWATCHES: [number, number, number][][] = [
  // fizx: accent, mauve, auburn; light grey
  [
    [122, 240, 205],
    [189, 168, 251],
    [178, 96, 138],
    [201, 209, 217],
  ],
  // upleb; dark grey
  [
    [255, 182, 158],
    [255, 198, 117],
    [178, 96, 58],
    [55, 60, 67],
  ],
];
