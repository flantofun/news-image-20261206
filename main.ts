// news-image-20261206 — one-page newspaper front page for Sunday 6 December 2026.
// Drawn entirely with Node's standard library: a hand-built 5x7 bitmap font,
// hand-drawn pictograms and a deterministic PNG encoder.
// No network, no clock, no randomness: two runs produce byte-identical PNGs.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

// ---------------------------------------------------------------------------
// Page geometry and palette
// ---------------------------------------------------------------------------

const PAGE_W = 1024;
const PAGE_H = 1024;

type Tint = [number, number, number];

const PAPER: Tint = [246, 239, 221]; // warm newsprint cream
const NAVY_BAND: Tint = [22, 35, 63]; // masthead band
const RULE_RED: Tint = [179, 39, 30]; // red rule above the masthead
const INK: Tint = [26, 26, 26]; // headline ink
const BODY_INK: Tint = [58, 58, 58]; // summary ink
const PANEL: Tint = [255, 255, 255]; // story panel white
const MASTHEAD_INK: Tint = [244, 238, 226]; // date / subline on navy
const FOOT_INK: Tint = [90, 84, 72]; // footer on cream

// ---------------------------------------------------------------------------
// Raster page: a flat RGB buffer plus the drawing verbs used below.
// ---------------------------------------------------------------------------

class Page {
  readonly w: number;
  readonly h: number;
  readonly buf: Uint8Array;

  constructor(w: number, h: number, fill: Tint) {
    this.w = w;
    this.h = h;
    this.buf = new Uint8Array(w * h * 3);
    this.slab(0, 0, w, h, fill);
  }

  dot(x: number, y: number, c: Tint): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.buf[i] = c[0];
    this.buf[i + 1] = c[1];
    this.buf[i + 2] = c[2];
  }

  // Filled rectangle.
  slab(x: number, y: number, w: number, h: number, c: Tint): void {
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(this.w, x + w);
    const y1 = Math.min(this.h, y + h);
    for (let yy = y0; yy < y1; yy++) {
      let i = (yy * this.w + x0) * 3;
      for (let xx = x0; xx < x1; xx++) {
        this.buf[i] = c[0];
        this.buf[i + 1] = c[1];
        this.buf[i + 2] = c[2];
        i += 3;
      }
    }
  }

  // Horizontal run of pixels.
  run(x: number, y: number, len: number, c: Tint): void {
    for (let k = 0; k < len; k++) this.dot(x + k, y, c);
  }

  // Bresenham line, with a square brush of the given thickness.
  stroke(x0: number, y0: number, x1: number, y1: number, c: Tint, thick = 1): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    const half = Math.floor(thick / 2);
    for (;;) {
      for (let a = -half; a <= half; a++) {
        for (let b = -half; b <= half; b++) this.dot(x + a, y + b, c);
      }
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }

  // Filled disc.
  disc(cx: number, cy: number, r: number, c: Tint): void {
    for (let dy = -r; dy <= r; dy++) {
      const half = Math.floor(Math.sqrt(r * r - dy * dy));
      this.run(cx - half, cy + dy, half * 2 + 1, c);
    }
  }

  // Ring (circle outline) drawn as a disc minus a smaller disc.
  ring(cx: number, cy: number, r: number, thick: number, c: Tint, bg: Tint): void {
    this.disc(cx, cy, r, c);
    this.disc(cx, cy, Math.max(0, r - thick), bg);
  }

  // Filled triangle via scanline interpolation between sorted vertices.
  wedge(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, c: Tint): void {
    const pts = [
      [ax, ay],
      [bx, by],
      [cx, cy],
    ].sort((p, q) => p[1] - q[1]);
    const [x0, y0] = pts[0];
    const [x1, y1] = pts[1];
    const [x2, y2] = pts[2];
    const span = (xa: number, ya: number, xb: number, yb: number, y: number): number =>
      yb === ya ? xa : xa + ((xb - xa) * (y - ya)) / (yb - ya);
    for (let y = y0; y <= y2; y++) {
      let left: number;
      let right: number;
      if (y < y1) {
        left = span(x0, y0, x2, y2, y);
        right = span(x0, y0, x1, y1, y);
      } else {
        left = span(x0, y0, x2, y2, y);
        right = span(x1, y1, x2, y2, y);
      }
      const lo = Math.ceil(Math.min(left, right));
      const hi = Math.floor(Math.max(left, right));
      if (hi >= lo) this.run(lo, y, hi - lo + 1, c);
    }
  }
}

// ---------------------------------------------------------------------------
// Bitmap font: every glyph is 7 rows, each row a 5-bit mask (bit 4 = left col).
// Uppercase only; the renderer uppercases everything it is handed.
// ---------------------------------------------------------------------------

const GLYPHS: Record<string, number[]> = {
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
  "0": [14, 17, 19, 21, 25, 17, 14],
  "1": [4, 12, 4, 4, 4, 4, 14],
  "2": [14, 17, 1, 2, 4, 8, 31],
  "3": [31, 2, 4, 2, 1, 17, 14],
  "4": [2, 6, 10, 18, 31, 2, 2],
  "5": [31, 16, 30, 1, 1, 17, 14],
  "6": [6, 8, 16, 30, 17, 17, 14],
  "7": [31, 1, 2, 4, 8, 8, 8],
  "8": [14, 17, 17, 14, 17, 17, 14],
  "9": [14, 17, 17, 15, 1, 2, 12],
  " ": [0, 0, 0, 0, 0, 0, 0],
  ".": [0, 0, 0, 0, 0, 12, 12],
  ",": [0, 0, 0, 0, 12, 4, 8],
  ":": [0, 12, 12, 0, 12, 12, 0],
  ";": [0, 12, 12, 0, 12, 4, 8],
  "-": [0, 0, 0, 14, 0, 0, 0],
  "'": [4, 4, 8, 0, 0, 0, 0],
  "(": [2, 4, 8, 8, 8, 4, 2],
  ")": [8, 4, 2, 2, 2, 4, 8],
  "/": [1, 2, 2, 4, 8, 8, 16],
  "%": [25, 26, 2, 4, 8, 11, 19],
  "&": [12, 18, 20, 8, 21, 18, 13],
  "!": [4, 4, 4, 4, 4, 0, 4],
  "?": [14, 17, 1, 6, 4, 0, 4],
  "+": [0, 4, 4, 31, 4, 4, 0],
  "=": [0, 0, 31, 0, 31, 0, 0],
  '"': [10, 10, 10, 0, 0, 0, 0],
};

// Hollow box for any character the font does not carry (must never appear).
const MISSING: number[] = [31, 17, 17, 17, 17, 17, 31];

const GLYPH_W = 5;
const GLYPH_H = 7;

function glyphRows(ch: string): number[] {
  return GLYPHS[ch] ?? MISSING;
}

// Width in pixels of `text` at the given scale (no trailing tracking).
function textWidth(text: string, scale: number): number {
  if (text.length === 0) return 0;
  return text.length * (GLYPH_W + 1) * scale - scale;
}

// Greedy word wrap: returns lines that fit inside maxChars characters.
function wrapWords(text: string, maxChars: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur === "") {
      cur = w;
    } else if (cur.length + 1 + w.length <= maxChars) {
      cur += " " + w;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

// Draw one line of text at (x, y); returns the x just past the last glyph.
function drawLine(page: Page, text: string, x: number, y: number, scale: number, c: Tint): number {
  let cx = x;
  const up = text.toUpperCase();
  for (const ch of up) {
    const rows = glyphRows(ch);
    for (let r = 0; r < GLYPH_H; r++) {
      const mask = rows[r];
      for (let col = 0; col < GLYPH_W; col++) {
        if (mask & (1 << (GLYPH_W - 1 - col))) {
          page.slab(cx + col * scale, y + r * scale, scale, scale, c);
        }
      }
    }
    cx += (GLYPH_W + 1) * scale;
  }
  return cx;
}

// Draw a wrapped block; returns how many lines were drawn.
function drawBlock(
  page: Page,
  text: string,
  x: number,
  y: number,
  scale: number,
  c: Tint,
  maxWidthPx: number,
  lineH: number,
): number {
  const maxChars = Math.floor(maxWidthPx / ((GLYPH_W + 1) * scale));
  const lines = wrapWords(text.toUpperCase(), maxChars);
  lines.forEach((ln, i) => drawLine(page, ln, x, y + i * lineH, scale, c));
  return lines.length;
}

// ---------------------------------------------------------------------------
// Stories: Sunday 6 December 2026, as reported by Reuters / AP / AFP.
// ---------------------------------------------------------------------------

type ArtKind = "tanker" | "skyline" | "flag" | "mine" | "dam" | "sun";

interface Story {
  kicker: string;
  headline: string;
  summary: string;
  accent: Tint;
  tint: Tint;
  art: ArtKind;
}

const STORIES: Story[] = [
  {
    kicker: "STRAIT OF HORMUZ",
    headline: "FIVE TANKERS ABLAZE",
    summary:
      "IRAN SAYS FIVE OIL TANKERS CAUGHT FIRE AND EXPLODED IN THE STRAIT WHILE TRANSFERRING CRUDE.",
    accent: [14, 124, 123],
    tint: [214, 237, 235],
    art: "tanker",
  },
  {
    kicker: "GAZA",
    headline: "HAMAS MILITARY CHIEF KILLED",
    summary: "ISRAEL SAYS IT KILLED THE MILITARY CHIEF OF HAMAS IN GAZA.",
    accent: [179, 39, 30],
    tint: [246, 221, 216],
    art: "skyline",
  },
  {
    kicker: "UNITED STATES",
    headline: "FIRING SQUAD EXECUTION",
    summary:
      "NIDAL HASAN EXECUTED BY FIRING SQUAD IN TEXAS, THE FIRST US MILITARY EXECUTION SINCE 1961.",
    accent: [31, 58, 110],
    tint: [220, 228, 240],
    art: "flag",
  },
  {
    kicker: "PAKISTAN",
    headline: "MINE ATTACK: 8 KILLED",
    summary:
      "GUNMEN STORM THE REKO DIQ COPPER-GOLD MINE; EIGHT KILLED, SEVEN ATTACKERS DEAD, 1,000 EVACUATED.",
    accent: [185, 127, 16],
    tint: [243, 231, 200],
    art: "mine",
  },
  {
    kicker: "UKRAINE",
    headline: "12 KILLED; DAM TARGETED",
    summary:
      "RUSSIAN STRIKES KILL 12 ACROSS UKRAINE; MISSILES HIT KYIV AND THE KANIV DAM ON THE DNIPRO.",
    accent: [106, 63, 160],
    tint: [232, 223, 242],
    art: "dam",
  },
  {
    kicker: "AUSTRALIA",
    headline: "40C HEATWAVE; FIRE RISK",
    summary:
      "AUSTRALIA WARNS OF A SEVERE BUSHFIRE RISK AS INLAND TEMPERATURES PASS 40 DEGREES CELSIUS.",
    accent: [217, 93, 30],
    tint: [251, 227, 210],
    art: "sun",
  },
];

// ---------------------------------------------------------------------------
// Pictograms, drawn inside an 88x88 tinted box at (bx, by).
// ---------------------------------------------------------------------------

const FLAME_ORANGE: Tint = [232, 110, 20];
const FLAME_RED: Tint = [198, 40, 24];
const DARK_GREY: Tint = [52, 52, 52];
const MID_GREY: Tint = [120, 120, 120];
const WATER_BLUE: Tint = [38, 110, 168];
const SKY_BLUE: Tint = [88, 150, 200];
const SUN_YELLOW: Tint = [240, 178, 32];
const MOUNTAIN: Tint = [122, 96, 66];
const WHITE: Tint = [255, 255, 255];

function drawArt(page: Page, kind: ArtKind, bx: number, by: number, accent: Tint, tint: Tint): void {
  switch (kind) {
    case "tanker": {
      // Flames licking above the deck, spaced clear of the containers.
      page.wedge(bx + 20, by + 36, bx + 27, by + 12, bx + 34, by + 36, FLAME_ORANGE);
      page.wedge(bx + 38, by + 36, bx + 45, by + 8, bx + 52, by + 36, FLAME_RED);
      page.wedge(bx + 56, by + 36, bx + 62, by + 16, bx + 68, by + 36, FLAME_ORANGE);
      // Deck containers and funnel, sitting below the flames.
      page.slab(bx + 16, by + 40, 14, 12, accent);
      page.slab(bx + 32, by + 40, 14, 12, [190, 90, 20]);
      page.slab(bx + 48, by + 40, 14, 12, [40, 90, 120]);
      page.slab(bx + 64, by + 36, 8, 16, DARK_GREY);
      // Flat-bottomed hull: slab body with sloped bow and stern.
      page.slab(bx + 14, by + 52, 60, 12, DARK_GREY);
      page.wedge(bx + 8, by + 52, bx + 14, by + 52, bx + 14, by + 64, DARK_GREY);
      page.wedge(bx + 74, by + 52, bx + 80, by + 52, bx + 74, by + 64, DARK_GREY);
      // One continuous wave line under the hull.
      page.stroke(bx + 8, by + 72, bx + 28, by + 72, accent, 2);
      page.stroke(bx + 28, by + 72, bx + 34, by + 77, accent, 2);
      page.stroke(bx + 34, by + 77, bx + 44, by + 72, accent, 2);
      page.stroke(bx + 44, by + 72, bx + 64, by + 72, accent, 2);
      page.stroke(bx + 64, by + 72, bx + 70, by + 77, accent, 2);
      page.stroke(bx + 70, by + 77, bx + 80, by + 72, accent, 2);
      break;
    }
    case "skyline": {
      // City blocks of different heights.
      page.slab(bx + 8, by + 40, 14, 40, DARK_GREY);
      page.slab(bx + 24, by + 28, 14, 52, MID_GREY);
      page.slab(bx + 40, by + 48, 14, 32, DARK_GREY);
      page.slab(bx + 56, by + 34, 14, 46, MID_GREY);
      page.slab(bx + 72, by + 52, 8, 28, DARK_GREY);
      // Lit windows.
      page.slab(bx + 12, by + 48, 4, 4, SUN_YELLOW);
      page.slab(bx + 28, by + 38, 4, 4, SUN_YELLOW);
      page.slab(bx + 60, by + 44, 4, 4, SUN_YELLOW);
      page.slab(bx + 44, by + 58, 4, 4, SUN_YELLOW);
      // Target crosshair over the skyline.
      page.ring(bx + 44, by + 42, 26, 3, RULE_RED, tint);
      page.stroke(bx + 44, by + 10, bx + 44, by + 74, RULE_RED, 2);
      page.stroke(bx + 12, by + 42, bx + 76, by + 42, RULE_RED, 2);
      page.disc(bx + 44, by + 42, 3, RULE_RED);
      break;
    }
    case "flag": {
      // Thirteen-stripe field: 7 stripes fit the box, red over white.
      const stripeH = 9;
      for (let s = 0; s < 7; s++) {
        const c = s % 2 === 0 ? RULE_RED : WHITE;
        page.slab(bx + 8, by + 10 + s * stripeH, 72, stripeH, c);
      }
      // Blue canton with a grid of white stars.
      page.slab(bx + 8, by + 10, 32, 27, [31, 58, 110]);
      for (let r = 0; r < 3; r++) {
        for (let cIdx = 0; cIdx < 4; cIdx++) {
          page.disc(bx + 14 + cIdx * 8, by + 16 + r * 8, 2, WHITE);
        }
      }
      // Thin frame so the white stripes read against the tint.
      page.stroke(bx + 8, by + 10, bx + 80, by + 10, DARK_GREY, 1);
      page.stroke(bx + 8, by + 73, bx + 80, by + 73, DARK_GREY, 1);
      break;
    }
    case "mine": {
      // Mountain mass.
      page.wedge(bx + 6, by + 80, bx + 44, by + 12, bx + 82, by + 80, MOUNTAIN);
      // Snow cap on the peak.
      page.wedge(bx + 36, by + 28, bx + 44, by + 12, bx + 52, by + 28, WHITE);
      // Dark mine mouth at the foot of the slope.
      page.slab(bx + 34, by + 62, 20, 18, [30, 24, 18]);
      page.disc(bx + 44, by + 62, 10, [30, 24, 18]);
      // Pickaxe leaning on the right flank: handle plus head bar.
      page.stroke(bx + 62, by + 78, bx + 76, by + 46, [90, 60, 30], 3);
      page.stroke(bx + 66, by + 48, bx + 80, by + 56, DARK_GREY, 3);
      break;
    }
    case "dam": {
      // Reservoir waterline above the wall.
      page.slab(bx + 8, by + 8, 72, 10, SKY_BLUE);
      page.run(bx + 8, by + 18, 72, WHITE);
      // Concrete wall with three spillway slots.
      page.slab(bx + 12, by + 18, 64, 46, MID_GREY);
      page.slab(bx + 12, by + 18, 64, 4, DARK_GREY);
      page.slab(bx + 22, by + 30, 8, 34, DARK_GREY);
      page.slab(bx + 40, by + 30, 8, 34, DARK_GREY);
      page.slab(bx + 58, by + 30, 8, 34, DARK_GREY);
      // Outflow water at the base, with white ripples.
      page.slab(bx + 8, by + 64, 72, 16, WATER_BLUE);
      page.run(bx + 14, by + 69, 18, WHITE);
      page.run(bx + 44, by + 69, 20, WHITE);
      page.run(bx + 26, by + 75, 22, WHITE);
      page.run(bx + 56, by + 75, 16, WHITE);
      break;
    }
    case "sun": {
      // Sun with eight rays.
      const cx = bx + 44;
      const cy = by + 32;
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        const x0 = Math.round(cx + Math.cos(a) * 20);
        const y0 = Math.round(cy + Math.sin(a) * 20);
        const x1 = Math.round(cx + Math.cos(a) * 28);
        const y1 = Math.round(cy + Math.sin(a) * 28);
        page.stroke(x0, y0, x1, y1, SUN_YELLOW, 3);
      }
      page.disc(cx, cy, 16, SUN_YELLOW);
      page.disc(cx, cy, 11, FLAME_ORANGE);
      // Flame rising from the ground line.
      page.wedge(bx + 30, by + 78, bx + 44, by + 52, bx + 58, by + 78, FLAME_RED);
      page.wedge(bx + 36, by + 78, bx + 44, by + 60, bx + 52, by + 78, FLAME_ORANGE);
      page.slab(bx + 12, by + 78, 64, 3, DARK_GREY);
      break;
    }
  }
}

// ---------------------------------------------------------------------------
// Front-page layout.
// ---------------------------------------------------------------------------

const GRID_X = [24, 520];
const GRID_Y = [146, 428, 710];
const PANEL_W = 480;
const PANEL_H = 268;

function drawStory(page: Page, story: Story, px: number, py: number): void {
  // Panel card.
  page.slab(px, py, PANEL_W, PANEL_H, PANEL);
  page.slab(px, py, PANEL_W, 10, story.accent);
  // Pictogram box, top-left.
  const bx = px + 14;
  const by = py + 26;
  page.slab(bx, by, 88, 88, story.tint);
  drawArt(page, story.art, bx, by, story.accent, story.tint);
  // Kicker in the accent colour, headline to the right of the pictogram.
  const textX = px + 116;
  drawLine(page, story.kicker, textX, py + 30, 3, story.accent);
  const headLines = drawBlock(page, story.headline, textX, py + 58, 4, INK, 350, 34);
  // Summary across the full panel width.
  const sumLines = drawBlock(page, story.summary, px + 14, py + 168, 3, BODY_INK, 452, 24);
  if (headLines > 3 || sumLines > 4) {
    console.log(`OVERFLOW ${story.kicker}: headline ${headLines} lines, summary ${sumLines} lines`);
  } else {
    console.log(`${story.kicker}: headline ${headLines} lines, summary ${sumLines} lines`);
  }
}

function buildFrontPage(): Page {
  const page = new Page(PAGE_W, PAGE_H, PAPER);

  // Red rule above the masthead.
  page.slab(16, 10, PAGE_W - 32, 6, RULE_RED);

  // Masthead: dark navy band, date large and centred, subline beneath.
  page.slab(16, 20, PAGE_W - 32, 106, NAVY_BAND);
  const date = "6 DECEMBER 2026";
  const dateX = Math.floor((PAGE_W - textWidth(date, 7)) / 2);
  drawLine(page, date, dateX, 34, 7, MASTHEAD_INK);
  const sub = "SUNDAY - SIX STORIES FROM AROUND THE GLOBE";
  const subX = Math.floor((PAGE_W - textWidth(sub, 3)) / 2);
  drawLine(page, sub, subX, 94, 3, MASTHEAD_INK);

  // Six panels: 2 columns x 3 rows.
  STORIES.forEach((story, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    drawStory(page, story, GRID_X[col], GRID_Y[row]);
  });

  // Footer, centred at the bottom.
  const foot = "SOURCES: REUTERS, AP, AFP - ALL EVENTS OF SUNDAY 6 DECEMBER 2026";
  const footX = Math.floor((PAGE_W - textWidth(foot, 2)) / 2);
  drawLine(page, foot, footX, 996, 2, FOOT_INK);

  return page;
}

// ---------------------------------------------------------------------------
// Deterministic PNG encoder (RGB, 8-bit, filter 0 on every row, zlib level 9).
// ---------------------------------------------------------------------------

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(page: Page): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(page.w, 0);
  ihdr.writeUInt32BE(page.h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type 2 = RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const raw = Buffer.alloc(page.h * (1 + page.w * 3));
  for (let y = 0; y < page.h; y++) {
    raw[y * (1 + page.w * 3)] = 0; // filter type 0
    raw.set(page.buf.subarray(y * page.w * 3, (y + 1) * page.w * 3), y * (1 + page.w * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Entry point.
// ---------------------------------------------------------------------------

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
const png = encodePng(buildFrontPage());
const outPath = join(outDir, "entry.png");
writeFileSync(outPath, png);
console.log(`wrote ${outPath} (${png.length} bytes)`);
