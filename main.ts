// news-image-20261206 — "Sum up 6 December's world news in one image".
// A program that draws one 1024x1024 newspaper front page summarising the
// world's news of Sunday 6 December 2026. Node 22, standard library only:
// no network, no clock, no randomness — the same bytes on every run.
//
// The six stories were chosen from the day's reporting (Reuters, AP, AFP)
// for breadth across regions and fields: the Strait of Hormuz, Gaza, the
// United States, Pakistan, Ukraine, and Australia. Every fact in the image
// is as reported on 6 December 2026; claims are labelled as claims.
//
// Run: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Writes <MAKEFUN_OUTPUT_DIR>/entry.png (or /output/entry.png).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

// ---------------------------------------------------------------------------
// Raster canvas (1024x1024 RGB, written row by row into a PNG)
// ---------------------------------------------------------------------------

const W = 1024;
const H = 1024;
const px = new Uint8Array(W * H * 3);

function rgb(hex) {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

function setPixel(x, y, c) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
}

function fillRect(x, y, w, h, c) {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w);
  const y1 = Math.min(H, y + h);
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * W + x0) * 3;
    for (let xx = x0; xx < x1; xx++) {
      px[i] = c[0];
      px[i + 1] = c[1];
      px[i + 2] = c[2];
      i += 3;
    }
  }
}

function fillCircle(cx, cy, r, c) {
  for (let y = -r; y <= r; y++) {
    const dx = Math.floor(Math.sqrt(r * r - y * y));
    for (let x = -dx; x <= dx; x++) setPixel(cx + x, cy + y, c);
  }
}

// Thick line via Bresenham with a square brush.
function thickLine(x0, y0, x1, y1, t, c) {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    fillRect(x - Math.floor(t / 2), y - Math.floor(t / 2), t, t, c);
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

function fillTriangle(x0, y0, x1, y1, x2, y2, c) {
  const minY = Math.max(0, Math.min(y0, y1, y2));
  const maxY = Math.min(H - 1, Math.max(y0, y1, y2));
  for (let y = minY; y <= maxY; y++) {
    const xs = [];
    for (const [ax, ay, bx, by] of [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]]) {
      if ((ay <= y && by > y) || (by <= y && ay > y)) {
        xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
    }
    if (xs.length < 2) continue;
    const a = Math.max(0, Math.floor(Math.min(...xs)));
    const b = Math.min(W - 1, Math.ceil(Math.max(...xs)));
    for (let x = a; x <= b; x++) setPixel(x, y, c);
  }
}

// ---------------------------------------------------------------------------
// 5x7 bitmap font (uppercase, digits, punctuation). Rows are 5 chars wide.
// ---------------------------------------------------------------------------

const FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ',': ['00000', '00000', '00000', '00000', '01100', '00100', '01000'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  ';': ['00000', '01100', '01100', '00000', '01100', '00100', '01000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00010', '00100', '00000', '00100'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '+': ['00000', '00100', '00100', '01110', '00100', '00100', '00000'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '"': ['01010', '01010', '00000', '00000', '00000', '00000', '00000'],
  _: ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '*': ['00000', '00100', '10101', '01110', '10101', '00100', '00000'],
  '#': ['01010', '01010', '11111', '01010', '11111', '01010', '01010'],
};

function textWidth(s, scale) {
  return s.length * 6 * scale - scale;
}

function drawText(x, y, s, scale, c) {
  let cx = x;
  for (const ch of s.toUpperCase()) {
    const g = FONT[ch] || FONT['?'];
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === '1') fillRect(cx + col * scale, y + r * scale, scale, scale, c);
      }
    }
    cx += 6 * scale;
  }
}

function drawTextCentered(x, y, w, s, scale, c) {
  drawText(x + Math.floor((w - textWidth(s, scale)) / 2), y, s, scale, c);
}

// Greedy word wrap: returns lines that fit maxW pixels at this scale.
function wrapText(s, maxW, scale) {
  const words = s.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const trial = cur ? cur + ' ' + w : w;
    if (textWidth(trial, scale) <= maxW || !cur) {
      cur = trial;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------------------
// PNG encoder (filter 0 per row, zlib level 9 — fully deterministic)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
  return out;
}

function encodePNG() {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Colours
// ---------------------------------------------------------------------------

const PAPER = rgb(0xf6f1e7);
const NAVY = rgb(0x16233f);
const INK = rgb(0x1a1a1a);
const WHITE = rgb(0xffffff);
const GREY = rgb(0x5a5a55);
const LIGHTGREY = rgb(0xd8d2c4);
const RED = rgb(0xb3261e);
const ORANGE = rgb(0xd96c00);

// ---------------------------------------------------------------------------
// Pictograms (112x112 boxes, drawn in the story accent colour)
// ---------------------------------------------------------------------------

function picTanker(x, y, accent) {
  // Oil tanker on waves, flames rising from the deck cargo.
  // Flames above the deck tanks.
  fillTriangle(x + 28, y + 12, x + 16, y + 44, x + 40, y + 44, ORANGE);
  fillTriangle(x + 28, y + 24, x + 20, y + 44, x + 36, y + 44, RED);
  fillTriangle(x + 62, y + 8, x + 50, y + 44, x + 74, y + 44, ORANGE);
  fillTriangle(x + 62, y + 20, x + 54, y + 44, x + 70, y + 44, RED);
  // Deck tanks and bridge tower.
  fillRect(x + 16, y + 44, 22, 16, accent);
  fillRect(x + 44, y + 44, 22, 16, accent);
  fillRect(x + 76, y + 34, 16, 26, accent);
  fillRect(x + 80, y + 38, 8, 5, WHITE);
  // Hull with a pointed bow.
  fillRect(x + 8, y + 60, 88, 18, accent);
  fillTriangle(x + 96, y + 60, x + 96, y + 78, x + 110, y + 69, accent);
  fillRect(x + 8, y + 60, 88, 4, WHITE);
  // Waves.
  thickLine(x + 8, y + 90, x + 36, y + 90, 4, accent);
  thickLine(x + 44, y + 98, x + 72, y + 98, 4, accent);
  thickLine(x + 80, y + 90, x + 104, y + 90, 4, accent);
}

function picTarget(x, y, accent) {
  // City skyline with a crosshair over the middle tower.
  fillRect(x + 10, y + 52, 24, 48, accent);
  fillRect(x + 40, y + 34, 26, 66, accent);
  fillRect(x + 72, y + 60, 24, 40, accent);
  for (let r = 0; r < 3; r++) {
    fillRect(x + 15, y + 58 + r * 12, 5, 5, WHITE);
    fillRect(x + 24, y + 58 + r * 12, 5, 5, WHITE);
  }
  for (let r = 0; r < 4; r++) {
    fillRect(x + 45, y + 40 + r * 12, 5, 5, WHITE);
    fillRect(x + 55, y + 40 + r * 12, 5, 5, WHITE);
  }
  for (let r = 0; r < 2; r++) {
    fillRect(x + 77, y + 66 + r * 12, 5, 5, WHITE);
    fillRect(x + 86, y + 66 + r * 12, 5, 5, WHITE);
  }
  // Crosshair ring centred on the middle tower.
  const cx = x + 53;
  const cy = y + 52;
  fillCircle(cx, cy, 24, accent);
  fillCircle(cx, cy, 18, WHITE);
  fillCircle(cx, cy, 5, accent);
  thickLine(cx - 32, cy, cx - 24, cy, 4, accent);
  thickLine(cx + 24, cy, cx + 32, cy, 4, accent);
  thickLine(cx, cy - 32, cx, cy - 24, 4, accent);
  thickLine(cx, cy + 24, cx, cy + 32, 4, accent);
  thickLine(x + 10, y + 100, x + 100, y + 100, 4, accent);
}

function picFlag(x, y, accent) {
  // US flag: 13 stripes, blue canton, dot stars.
  const fx = x + 8;
  const fy = y + 22;
  const stripeH = 5;
  for (let i = 0; i < 13; i++) {
    fillRect(fx, fy + i * stripeH, 96, stripeH, i % 2 === 0 ? RED : WHITE);
  }
  // Canton covers the top 7 stripes.
  fillRect(fx, fy, 40, 7 * stripeH, accent);
  // Stars: 5 rows, alternating 5 and 4.
  for (let r = 0; r < 5; r++) {
    const n = r % 2 === 0 ? 5 : 4;
    const xoff = r % 2 === 0 ? 0 : 4;
    for (let c = 0; c < n; c++) {
      fillRect(fx + 4 + xoff + c * 8, fy + 4 + r * 6, 3, 3, WHITE);
    }
  }
  // Flagpole.
  thickLine(x + 6, y + 18, x + 6, y + 96, 4, accent);
  fillCircle(x + 6, y + 16, 4, accent);
  thickLine(x + 8, y + 92, x + 104, y + 92, 4, accent);
}

function picMine(x, y, accent) {
  // Mountain with a mine entrance and a pickaxe.
  fillTriangle(x + 8, y + 96, x + 56, y + 18, x + 104, y + 96, accent);
  fillTriangle(x + 44, y + 60, x + 56, y + 30, x + 68, y + 60, WHITE);
  fillCircle(x + 56, y + 82, 15, rgb(0x2b2b2b));
  fillRect(x + 42, y + 82, 28, 14, rgb(0x2b2b2b));
  // Pickaxe leaning on the mountain's left slope: handle + head bar.
  thickLine(x + 16, y + 22, x + 40, y + 56, 5, RED);
  thickLine(x + 6, y + 30, x + 26, y + 14, 5, RED);
}

function picDam(x, y, accent) {
  // Dam wall with spillway gates, reservoir line above, water below.
  // Reservoir waterline behind the wall.
  thickLine(x + 10, y + 24, x + 102, y + 24, 4, accent);
  // Wall: wide at the base, narrower at the crest.
  fillTriangle(x + 16, y + 30, x + 96, y + 30, x + 88, y + 80, accent);
  fillTriangle(x + 16, y + 30, x + 24, y + 80, x + 88, y + 80, accent);
  fillRect(x + 16, y + 30, 80, 5, accent);
  // Spillway gates: white vertical slots on the wall.
  fillRect(x + 32, y + 42, 6, 30, WHITE);
  fillRect(x + 52, y + 42, 6, 30, WHITE);
  fillRect(x + 72, y + 42, 6, 30, WHITE);
  // Water released at the base: a solid band with white ripples.
  fillRect(x + 18, y + 82, 76, 10, accent);
  fillRect(x + 26, y + 85, 14, 3, WHITE);
  fillRect(x + 48, y + 85, 14, 3, WHITE);
  fillRect(x + 70, y + 85, 14, 3, WHITE);
  thickLine(x + 10, y + 100, x + 34, y + 100, 4, accent);
  thickLine(x + 78, y + 100, x + 102, y + 100, 4, accent);
}

function picSun(x, y, accent) {
  // Blazing sun with rays and a flame.
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const cx = x + 48;
    const cy = y + 46;
    thickLine(
      Math.round(cx + Math.cos(a) * 30),
      Math.round(cy + Math.sin(a) * 30),
      Math.round(cx + Math.cos(a) * 42),
      Math.round(cy + Math.sin(a) * 42),
      5,
      accent,
    );
  }
  fillCircle(x + 48, y + 46, 24, accent);
  fillCircle(x + 48, y + 46, 16, ORANGE);
  // Flame at the lower right.
  fillTriangle(x + 84, y + 62, x + 70, y + 96, x + 98, y + 96, ORANGE);
  fillTriangle(x + 84, y + 74, x + 76, y + 96, x + 92, y + 96, RED);
  thickLine(x + 10, y + 100, x + 60, y + 100, 4, accent);
}

// ---------------------------------------------------------------------------
// Stories of 6 December 2026
// ---------------------------------------------------------------------------

const STORIES = [
  {
    kicker: 'STRAIT OF HORMUZ',
    accent: 0x0e6b8f,
    headline: 'FIVE TANKERS ABLAZE',
    summary:
      'Iran says five oil tankers caught fire and exploded in the strait while transferring crude.',
    pic: picTanker,
  },
  {
    kicker: 'GAZA',
    accent: 0xb3261e,
    headline: 'HAMAS MILITARY CHIEF KILLED',
    summary:
      'Israel says it killed the military chief of Hamas in Gaza.',
    pic: picTarget,
  },
  {
    kicker: 'UNITED STATES',
    accent: 0x1f3a5f,
    headline: 'FIRING SQUAD EXECUTION',
    summary:
      'Fort Hood gunman Nidal Hasan executed by firing squad in Texas, the first since 1961.',
    pic: picFlag,
  },
  {
    kicker: 'PAKISTAN',
    accent: 0x8a6d00,
    headline: 'MINE ATTACK: 8 KILLED',
    summary:
      'Gunmen storm the Reko Diq copper-gold mine; eight killed, seven attackers dead.',
    pic: picMine,
  },
  {
    kicker: 'UKRAINE',
    accent: 0x6a3fb5,
    headline: '12 KILLED; DAM TARGETED',
    summary:
      'Russian strikes kill 12 across Ukraine; missiles hit Kyiv and the Kaniv dam.',
    pic: picDam,
  },
  {
    kicker: 'AUSTRALIA',
    accent: 0xd96c00,
    headline: '40C HEATWAVE; FIRE RISK',
    summary:
      'Australia warns of a severe bushfire risk as inland temperatures pass 40 degrees Celsius.',
    pic: picSun,
  },
];

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

function drawPanel(x0, y0, w, h, story) {
  const accent = rgb(story.accent);
  fillRect(x0, y0, w, h, WHITE);
  fillRect(x0, y0, w, 6, accent);
  // thin frame
  fillRect(x0, y0 + h - 2, w, 2, LIGHTGREY);
  fillRect(x0 + w - 2, y0, 2, h, LIGHTGREY);
  fillRect(x0, y0, 2, h, LIGHTGREY);
  // icon box
  fillRect(x0 + 16, y0 + 16, 112, 112, rgb(0xf2ede1));
  story.pic(x0 + 16, y0 + 16, accent);
  // kicker + headline, right of the icon
  drawText(x0 + 144, y0 + 22, story.kicker, 2, accent);
  const headLines = wrapText(story.headline, w - 144 - 16, 4);
  let hy = y0 + 50;
  for (const line of headLines.slice(0, 3)) {
    drawText(x0 + 144, hy, line, 4, INK);
    hy += 32;
  }
  // summary, full width below the icon
  const sumLines = wrapText(story.summary, w - 32, 3);
  let sy = y0 + 146;
  for (const line of sumLines.slice(0, 4)) {
    drawText(x0 + 16, sy, line, 3, rgb(0x333333));
    sy += 24;
  }
}

function draw() {
  fillRect(0, 0, W, H, PAPER);
  // top red rule
  fillRect(0, 0, W, 10, RED);
  // masthead
  fillRect(0, 10, W, 132, NAVY);
  drawTextCentered(0, 30, W, '6 DECEMBER 2026', 8, WHITE);
  drawTextCentered(0, 104, W, 'SUNDAY - SIX STORIES FROM AROUND THE GLOBE', 3, rgb(0xc9d4e8));
  // panels: 2 columns x 3 rows
  const gap = 12;
  const pw = 480;
  const ph = 268;
  const x0 = 24;
  const y0 = 154;
  STORIES.forEach((story, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    drawPanel(x0 + col * (pw + gap), y0 + row * (ph + gap), pw, ph, story);
  });
  // footer
  drawTextCentered(0, 992, W, 'SOURCES: REUTERS, AP, AFP - ALL EVENTS OF SUNDAY 6 DECEMBER 2026', 2, GREY);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

draw();
const png = encodePNG();
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), png);
console.log(`wrote entry.png ${png.length} bytes (${W}x${H})`);
