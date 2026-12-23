// Text measurement, so layout decisions match pong's: pong sizes and
// places text from the font's own box (SDL_ttf's ascent + descent), wraps
// event titles greedily to fit, and ellipsises labels that overrun.

export const FONTS = {
  // pong's UBUNTU_STACK. Nothing draws with it now — every piece of text on
  // the dashboard is the bold face below — but it is the regular-weight
  // stack to reach for if quiet text ever comes back.
  ui: (px: number) => `${px}px Ubuntu, Helvetica, Arial, "Nimbus Sans", "Liberation Sans", sans-serif`,
  // Google Sans Flex Bold (clock, temperatures, date numerals): the bundled
  // static file pong uses ("Udash Clock", src/index.css), then the installed
  // variable font
  clock: (px: number) =>
    `bold ${px}px "Udash Clock", "Google Sans Flex", Roboto, Inter, "IBM Plex Sans", Ubuntu, Helvetica, sans-serif`,
  // pong's SANS_STACK, bold (event chips). pygame resolves "dejavu sans"
  // bold to DejaVuSansCondensed-Bold, so the condensed face is what pong
  // draws.
  event: (px: number) =>
    `bold ${px}px "DejaVu Sans Condensed", "DejaVu Sans", Helvetica, Arial, "Nimbus Sans", "Liberation Sans", sans-serif`,
};

let ctx: CanvasRenderingContext2D | null = null;
function context(): CanvasRenderingContext2D {
  if (!ctx) ctx = document.createElement("canvas").getContext("2d")!;
  return ctx;
}

export function textWidth(font: string, text: string): number {
  const c = context();
  c.font = font;
  return c.measureText(text).width;
}

/** The font's box: ascent + descent, as pygame's get_height(). */
export function fontBox(font: string): { ascent: number; height: number } {
  const c = context();
  c.font = font;
  const m = c.measureText("Hg");
  const ascent = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
  const descent = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
  return { ascent, height: ascent + descent };
}

/** How far the digits' own middle sits above the middle of the font's box,
 *  which leaves room under the baseline for letters digits do not have. */
export function digitRise(font: string): number {
  const c = context();
  c.font = font;
  const m = c.measureText("0");
  const { ascent, height } = fontBox(font);
  return height / 2 - (ascent + (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2);
}

/** Greedy word-wrap to at most `maxLines` lines that each fit `maxW`; an
 *  over-long word is hard-truncated (pong's _wrap_lines). */
export function wrapLines(font: string, text: string, maxW: number, maxLines = 2): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let cur = words[0];
  for (const w of words.slice(1)) {
    if (textWidth(font, `${cur} ${w}`) <= maxW) {
      cur += ` ${w}`;
    } else {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    }
  }
  if (lines.length < maxLines) lines.push(cur);
  return lines.slice(0, maxLines).map((ln) => {
    const chars = Array.from(ln);
    while (chars.length > 1 && textWidth(font, chars.join("")) > maxW) chars.pop();
    return chars.join("");
  });
}
