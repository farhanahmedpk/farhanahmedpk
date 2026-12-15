import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const config = JSON.parse(await fs.readFile(path.join(__dirname, 'config.json'), 'utf8'));
const cardsDir = path.join(__dirname, 'cards');
await fs.mkdir(cardsDir, { recursive: true });

// Load fetched data or deterministic sample fallback
let isSample = false;
let ghData;
try {
  ghData = JSON.parse(await fs.readFile(path.join(__dirname, 'data', 'github.json'), 'utf8'));
} catch {
  isSample = true;
  ghData = buildSampleData(config.username);
}

// Optional font buffers for subsetting
let fontRegularBuf = null;
let fontBoldBuf = null;
try {
  fontRegularBuf = await fs.readFile(path.join(__dirname, 'assets', 'JetBrainsMono-Regular.ttf'));
  fontBoldBuf = await fs.readFile(path.join(__dirname, 'assets', 'JetBrainsMono-Bold.ttf'));
} catch {
  console.warn('JetBrainsMono TTFs not found in profile/assets/ — falling back to system monospace metrics.');
}

async function embedSubsetFont(text, bold = false) {
  const buf = bold ? (fontBoldBuf || fontRegularBuf) : fontRegularBuf;
  if (!buf) return '';
  const uniqueChars = [...new Set(text + '0123456789%->().:,/@#')].join('');
  const subset = await subsetFont(buf, uniqueChars, { targetFormat: 'woff2' });
  const b64 = Buffer.from(subset).toString('base64');
  return `@font-face {
    font-family: 'JetBrains Mono';
    font-style: normal;
    font-weight: ${bold ? 700 : 400};
    src: url(data:font/woff2;base64,${b64}) format('woff2');
  }`;
}

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getIconSvg(slug, size, color) {
  const key = 'si' + slug.charAt(0).toUpperCase() + slug.slice(1).toLowerCase();
  const icon = simpleIcons[key];
  if (icon && icon.path) {
    return `<svg x="0" y="0" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}"><path d="${icon.path}"/></svg>`;
  }
  // Fallback clean line icon (terminal/cube)
  return `<svg x="0" y="0" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="3" width="18" height="18" rx="3"/>
    <path d="M8 9l3 3-3 3M13 15h3"/>
  </svg>`;
}

// 5x7 Pixel Font Map for Header Name
const PIXEL_FONT = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10001', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10001', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000']
};

// Build 40x40 portrait grid using sharp (7 shades of accent)
async function buildPortraitGrid() {
  const size = 40;
  try {
    const imgPath = path.join(rootDir, config.avatarPath);
    const { data } = await sharp(imgPath)
      .resize(size, size, { fit: 'cover', position: 'attention' })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // Sample corners to detect plain background tone
    const corners = [data[0], data[size - 1], data[(size - 1) * size], data[size * size - 1]];
    const bgMean = corners.reduce((a, b) => a + b, 0) / 4;

    const grid = [];
    for (let y = 0; y < size; y++) {
      const row = [];
      for (let x = 0; x < size; x++) {
        const lum = data[y * size + x];
        if (Math.abs(lum - bgMean) < 22 && (x < 5 || x > 34 || y < 4)) {
          row.push(0); // empty background square
        } else {
          // Quantize into 1..6 (0 reserved for empty)
          const level = Math.min(6, Math.max(1, Math.round(((255 - lum) / 255) * 5) + 1));
          row.push(level);
        }
      }
      grid.push(row);
    }
    return grid;
  } catch {
    // Fallback geometric avatar bust on 40x40 grid
    const grid = Array.from({ length: size }, () => Array(size).fill(0));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - 19.5;
        const dyHead = y - 14;
        const distHead = Math.sqrt(dx * dx + dyHead * dyHead);
        const distBody = Math.sqrt((dx * 0.75) ** 2 + ((y - 34) * 1.1) ** 2);
        if (distHead < 8.5) {
          grid[y][x] = distHead < 5 ? 5 : 4;
        } else if (distBody < 12 && y >= 24) {
          grid[y][x] = distBody < 8 ? 6 : 3;
        }
      }
    }
    return grid;
  }
}

const portraitGrid = await buildPortraitGrid();

// Expand 5-stop palette into 7 portrait shades (0 = empty, 1..6 = light->deep or flipped in dark mode)
function getPortraitShades(theme, mode) {
  const s = theme.squares; // [empty, c1, c2, c3, c4]
  const ramps = [
    s[0],
    s[1],
    mixHex(s[1], s[2], 0.5),
    s[2],
    s[3],
    mixHex(s[3], s[4], 0.5),
    s[4]
  ];
  // Flip shades in dark mode so highlights read as bright illuminated pixels
  if (mode === 'dark') {
    return [ramps[0], ramps[6], ramps[5], ramps[4], ramps[3], ramps[2], ramps[1]];
  }
  return ramps;
}

function mixHex(h1, h2, t) {
  const a = [1, 3, 5].map((i) => parseInt(h1.slice(i, i + 2), 16));
  const b = [1, 3, 5].map((i) => parseInt(h2.slice(i, i + 2), 16));
  const m = a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0'));
  return `#${m.join('')}`;
}

function wrapSvg({ width, height, theme, fontCss, styles, body }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img">
  <style>
    ${fontCss}
    svg { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    ${styles}
    @media (prefers-reduced-motion: reduce) {
      * {
        animation: none !important;
        transition: none !important;
        opacity: 1 !important;
        transform: none !important;
        stroke-dashoffset: 0 !important;
      }
    }
  </style>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="14" fill="${theme.card}" stroke="${theme.border}" />
  ${body}
</svg>`;
}

// ---------------------------------------------------------------------------
// 1. HEADER CARD (1280x420)
// ---------------------------------------------------------------------------
async function renderHeader(mode) {
  const theme = config.palette[mode];
  const shades = getPortraitShades(theme, mode);
  const nameUpper = (config.headerName || config.username).toUpperCase().slice(0, 8);
  const fontCss = await embedSubsetFont(`${nameUpper}${config.role}${config.location}@${config.username}`, true);

  // Left: 40x40 portrait grid
  const cell = 8;
  const gap = 1.2;
  const startX = 36;
  const startY = 26;
  const portraitRects = [];

  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 40; x++) {
      const level = portraitGrid[y][x];
      const delay = ((x + y) * 0.018).toFixed(3);
      portraitRects.push(
        `<rect class="px" x="${(startX + x * (cell + gap)).toFixed(1)}" y="${(startY + y * (cell + gap)).toFixed(1)}" width="${cell}" height="${cell}" rx="2" fill="${shades[level]}" style="animation-delay:${delay}s"/>`
      );
    }
  }

  // Right: 5x7 Pixel Name Matrix on background contribution grid
  const cols = 48;
  const rows = 9;
  const pSize = 13;
  const pGap = 3;
  const gridX = 446;
  const gridY = 58;

  // Map characters onto grid
  const activeMap = new Set();
  const charWidth = 5;
  const charSpacing = 1;
  const totalNameCols = nameUpper.length * (charWidth + charSpacing) - charSpacing;
  const offsetCol = Math.max(1, Math.floor((cols - totalNameCols) / 2));

  for (let idx = 0; idx < nameUpper.length; idx++) {
    const glyph = PIXEL_FONT[nameUpper[idx]] || PIXEL_FONT[' '];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (glyph[r][c] === '1') {
          activeMap.add(`${r + 1},${offsetCol + idx * (charWidth + charSpacing) + c}`);
        }
      }
    }
  }

  const nameRects = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const isLetter = activeMap.has(`${r},${c}`);
      const pseudoRand = ((r * 31 + c * 17) % 3);
      const baseColor = theme.squares[pseudoRand];
      const x = gridX + c * (pSize + pGap);
      const y = gridY + r * (pSize + pGap);
      const delay = (c * 0.035).toFixed(3);
      if (isLetter) {
        nameRects.push(
          `<rect x="${x}" y="${y}" width="${pSize}" height="${pSize}" rx="3" fill="${baseColor}"/>` +
          `<rect class="lit" x="${x}" y="${y}" width="${pSize}" height="${pSize}" rx="3" fill="${theme.squares[3]}" style="animation-delay:${delay}s"/>`
        );
      } else {
        nameRects.push(
          `<rect class="bg-px" x="${x}" y="${y}" width="${pSize}" height="${pSize}" rx="3" fill="${baseColor}" style="animation-delay:${(c * 0.015).toFixed(3)}s"/>`
        );
      }
    }
  }

  const styles = `
    @keyframes popIn {
      0% { opacity: 0; transform: scale(0.4); }
      14%, 84% { opacity: 1; transform: scale(1); }
      94%, 100% { opacity: 0; transform: scale(0.4); }
    }
    @keyframes letterLight {
      0%, 10% { opacity: 0; transform: scale(0.7); }
      22%, 82% { opacity: 1; transform: scale(1); }
      92%, 100% { opacity: 0; transform: scale(0.7); }
    }
    @keyframes sweep {
      0%, 24% { transform: translateX(-180px); opacity: 0; }
      32% { opacity: 0.35; }
      52% { transform: translateX(820px); opacity: 0.35; }
      56%, 100% { transform: translateX(820px); opacity: 0; }
    }
    .px { transform-box: fill-box; transform-origin: center; animation: popIn 12s infinite ease-out both; }
    .bg-px { animation: popIn 12s infinite ease-out both; }
    .lit { transform-box: fill-box; transform-origin: center; animation: letterLight 12s infinite ease-out both; }
    .sweep-bar { animation: sweep 12s infinite ease-in-out; }
  `;

  const body = `
    <defs>
      <clipPath id="nameClip">
        <rect x="${gridX}" y="${gridY}" width="${cols * (pSize + pGap)}" height="${rows * (pSize + pGap)}" rx="8"/>
      </clipPath>
      <linearGradient id="sweepGrad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0"/>
        <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.9"/>
        <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${portraitRects.join('')}
    ${nameRects.join('')}
    <g clip-path="url(#nameClip)">
      <rect class="sweep-bar" x="${gridX}" y="${gridY}" width="140" height="${rows * (pSize + pGap)}" fill="url(#sweepGrad)"/>
    </g>
    <text x="${gridX}" y="256" font-size="23" font-weight="700" fill="${theme.text}">${esc(config.role)}</text>
    <g transform="translate(${gridX}, 288)">
      <rect x="0" y="2" width="14" height="14" rx="3" fill="${theme.squares[3]}"/>
      <text x="24" y="14" font-size="16" fill="${theme.secondary}">${esc(config.location)}  ·  @${esc(config.username)}</text>
    </g>
    <g transform="translate(${gridX}, 338)">
      ${[0, 1, 2, 3, 4].map((i) => `<rect x="${i * 22}" y="0" width="16" height="16" rx="3" fill="${theme.squares[i]}"/>`).join('')}
      <text x="122" y="13" font-size="13" fill="${theme.secondary}">COMMITTED TO CRAFTING PIXEL-SHARP SYSTEMS</text>
    </g>
  `;

  return wrapSvg({ width: 1280, height: 420, theme, fontCss, styles, body });
}

// ---------------------------------------------------------------------------
// 2. ABOUT CARD — git log --graph (1280x270)
// ---------------------------------------------------------------------------
async function renderAbout(mode) {
  const theme = config.palette[mode];
  const commits = config.about.slice(0, 4);
  const allText = commits.map((c) => `${c.message}${c.date}`).join('') + 'git log --graph --oneline (HEAD -> main)';
  const fontCss = await embedSubsetFont(allText, true);

  const rowHeight = 46;
  const startY = 76;
  const lineEndY = startY + (commits.length - 1) * rowHeight;

  const rowsSvg = commits.map((item, idx) => {
    const hash = crypto.createHash('sha1').update(`${idx}:${item.message}`).digest('hex').slice(0, 7);
    const y = startY + idx * rowHeight;
    const delay = (0.4 + idx * 0.45).toFixed(2);
    const headBadge = idx === 0
      ? `<text x="215" y="${y + 5}" font-size="14" font-weight="700" fill="${theme.squares[3]}">(HEAD -&gt; main)</text>`
      : '';
    const msgX = idx === 0 ? 372 : 215;

    return `
      <g class="commit-row" style="animation-delay:${delay}s">
        <rect x="64" y="${y - 7}" width="14" height="14" rx="3" fill="${idx === 0 ? theme.squares[4] : theme.squares[3]}"/>
        <text x="98" y="${y + 5}" font-size="15" font-weight="700" fill="${theme.squares[3]}">${hash}</text>
        ${headBadge}
        <text x="${msgX}" y="${y + 5}" font-size="15" fill="${theme.text}">${esc(item.message)}</text>
        <text x="1236" y="${y + 5}" text-anchor="end" font-size="14" fill="${theme.secondary}">${esc(item.date)}</text>
      </g>
    `;
  }).join('');

  const styles = `
    @keyframes drawBranch {
      0% { stroke-dashoffset: 220; }
      25%, 85% { stroke-dashoffset: 0; }
      95%, 100% { stroke-dashoffset: 220; }
    }
    @keyframes fadeRow {
      0%, 5% { opacity: 0; transform: translateX(-8px); }
      18%, 85% { opacity: 1; transform: translateX(0); }
      95%, 100% { opacity: 0; transform: translateX(-8px); }
    }
    .branch-line { stroke-dasharray: 220; animation: drawBranch 12s infinite ease-in-out; }
    .commit-row { animation: fadeRow 12s infinite ease-out both; }
  `;

  const body = `
    <text x="40" y="38" font-size="14" font-weight="700" fill="${theme.secondary}">$ git log --graph --oneline</text>
    <line class="branch-line" x1="71" y1="${startY}" x2="71" y2="${lineEndY}" stroke="${theme.squares[2]}" stroke-width="3" stroke-linecap="round"/>
    ${rowsSvg}
  `;

  return wrapSvg({ width: 1280, height: 270, theme, fontCss, styles, body });
}

// ---------------------------------------------------------------------------
// 3. STACK CARD — 8 square tiles per row, flipping in (1280x350)
// ---------------------------------------------------------------------------
async function renderStack(mode) {
  const theme = config.palette[mode];
  const items = config.stack.slice(0, 16);
  const fontCss = await embedSubsetFont(items.map((i) => i.name).join('') + 'TECH STACK', true);

  const cols = 8;
  const tileW = 136;
  const tileH = 118;
  const gap = 16;
  const startX = 40;
  const startY = 66;

  const tiles = items.map((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = startX + col * (tileW + gap);
    const y = startY + row * (tileH + gap);
    const delay = (idx * 0.14).toFixed(2);
    const iconSvg = getIconSvg(item.slug, 34, theme.squares[3]);

    return `
      <g class="tile" style="animation-delay:${delay}s">
        <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="10" fill="${theme.squares[0]}" stroke="${theme.border}"/>
        <g transform="translate(${x + (tileW - 34) / 2}, ${y + 24})">
          ${iconSvg}
        </g>
        <text x="${x + tileW / 2}" y="${y + 92}" text-anchor="middle" font-size="13" font-weight="700" fill="${theme.text}">${esc(item.name)}</text>
      </g>
    `;
  }).join('');

  const styles = `
    @keyframes flipTile {
      0% { opacity: 0; transform: scaleY(0.1); }
      14%, 85% { opacity: 1; transform: scaleY(1); }
      95%, 100% { opacity: 0; transform: scaleY(0.1); }
    }
    .tile { transform-box: fill-box; transform-origin: center; animation: flipTile 12s infinite cubic-bezier(0.22, 1, 0.36, 1) both; }
  `;

  const body = `
    <text x="40" y="38" font-size="14" font-weight="700" fill="${theme.secondary}">TECH STACK</text>
    ${tiles}
  `;

  return wrapSvg({ width: 1280, height: 350, theme, fontCss, styles, body });
}

// ---------------------------------------------------------------------------
// 4. STATS CARD — Half width (630x360), log-scale stacked block towers
// ---------------------------------------------------------------------------
async function renderStats(mode) {
  const theme = config.palette[mode];
  const s = ghData.stats;
  const metrics = [
    { label: 'COMMITS', value: s.commits },
    { label: 'PRs', value: s.prs },
    { label: 'ISSUES', value: s.issues },
    { label: 'STARS', value: s.stars },
    { label: 'REPOS', value: s.repos }
  ];
  const fontCss = await embedSubsetFont('GITHUB STATS COMMITS PRs ISSUES STARS REPOS Sample data', true);

  const maxBlocks = 12;
  const maxLog = Math.max(...metrics.map((m) => Math.log10(m.value + 1)), 1);
  const blockW = 54;
  const blockH = 14;
  const blockGap = 4;
  const baseLineY = 296;
  const colSpacing = 112;
  const startX = 64;

  const towers = metrics.map((m, idx) => {
    const blocks = m.value === 0
      ? 1
      : Math.max(2, Math.min(maxBlocks, Math.round((Math.log10(m.value + 1) / maxLog) * maxBlocks)));
    const x = startX + idx * colSpacing;
    const stack = [];

    for (let b = 0; b < blocks; b++) {
      const y = baseLineY - (b + 1) * (blockH + blockGap);
      const shadeIdx = Math.min(4, Math.floor((b / maxBlocks) * 4) + 1);
      const delay = (idx * 0.25 + b * 0.08).toFixed(2);
      stack.push(
        `<rect class="drop-block" x="${x}" y="${y}" width="${blockW}" height="${blockH}" rx="3" fill="${theme.squares[shadeIdx]}" style="animation-delay:${delay}s"/>`
      );
    }

    const topY = baseLineY - blocks * (blockH + blockGap) - 10;
    const numDelay = (idx * 0.25 + blocks * 0.08).toFixed(2);

    return `
      ${stack.join('')}
      <text class="drop-num" x="${x + blockW / 2}" y="${topY}" text-anchor="middle" font-size="14" font-weight="700" fill="${theme.text}" style="animation-delay:${numDelay}s">${m.value.toLocaleString('en-US')}</text>
      <text x="${x + blockW / 2}" y="${baseLineY + 24}" text-anchor="middle" font-size="12" font-weight="700" fill="${theme.secondary}">${m.label}</text>
    `;
  }).join('');

  const styles = `
    @keyframes dropIn {
      0% { opacity: 0; transform: translateY(-28px); }
      14%, 85% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; transform: translateY(-28px); }
    }
    .drop-block, .drop-num { animation: dropIn 12s infinite cubic-bezier(0.34, 1.56, 0.64, 1) both; }
  `;

  const sampleBadge = isSample
    ? `<text x="594" y="38" text-anchor="end" font-size="11" fill="${theme.secondary}">Sample data</text>`
    : '';

  const body = `
    <text x="36" y="38" font-size="14" font-weight="700" fill="${theme.secondary}">GITHUB STATS (LOG SCALE)</text>
    ${sampleBadge}
    <line x1="36" y1="${baseLineY + 2}" x2="594" y2="${baseLineY + 2}" stroke="${theme.border}" stroke-width="2"/>
    ${towers}
  `;

  return wrapSvg({ width: 630, height: 360, theme, fontCss, styles, body });
}

// ---------------------------------------------------------------------------
// 5. LANGUAGES CARD — Half width (630x360), 10x10 waffle grid (1% per square)
// ---------------------------------------------------------------------------
async function renderLanguages(mode) {
  const theme = config.palette[mode];
  const raw = ghData.languages.slice(0, 5);
  const totalBytes = raw.reduce((acc, l) => acc + l.size, 0) || 1;
  const langShades = [theme.squares[4], theme.squares[3], theme.squares[2], theme.squares[1], theme.secondary];

  // Allocate exact 100 squares
  const items = raw.map((l, idx) => ({
    name: l.name,
    pct: Math.round((l.size / totalBytes) * 100),
    color: langShades[idx % langShades.length]
  }));
  const diff = 100 - items.reduce((a, b) => a + b.pct, 0);
  if (items.length > 0) items[0].pct = Math.max(1, items[0].pct + diff);

  const fontCss = await embedSubsetFont('LANGUAGES' + items.map((i) => i.name).join('') + 'Sample data', true);

  const cellColors = [];
  for (const item of items) {
    for (let k = 0; k < item.pct; k++) {
      if (cellColors.length < 100) cellColors.push(item.color);
    }
  }
  while (cellColors.length < 100) cellColors.push(theme.squares[0]);

  const sq = 20;
  const gap = 4;
  const gridX = 36;
  const gridY = 74;
  const cells = [];

  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const delay = (i * 0.025).toFixed(3);
    cells.push(
      `<rect class="waffle" x="${gridX + c * (sq + gap)}" y="${gridY + r * (sq + gap)}" width="${sq}" height="${sq}" rx="4" fill="${cellColors[i]}" style="animation-delay:${delay}s"/>`
    );
  }

  const legend = items.map((item, idx) => {
    const y = 94 + idx * 42;
    return `
      <g transform="translate(310, ${y})">
        <rect x="0" y="0" width="16" height="16" rx="4" fill="${item.color}"/>
        <text x="26" y="13" font-size="14" font-weight="700" fill="${theme.text}">${esc(item.name)}</text>
        <text x="284" y="13" text-anchor="end" font-size="14" fill="${theme.secondary}">${item.pct}%</text>
      </g>
    `;
  }).join('');

  const styles = `
    @keyframes fillSq {
      0% { opacity: 0.12; transform: scale(0.7); }
      12%, 85% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0.12; transform: scale(0.7); }
    }
    .waffle { transform-box: fill-box; transform-origin: center; animation: fillSq 12s infinite ease-out both; }
  `;

  const sampleBadge = isSample
    ? `<text x="594" y="38" text-anchor="end" font-size="11" fill="${theme.secondary}">Sample data</text>`
    : '';

  const body = `
    <text x="36" y="38" font-size="14" font-weight="700" fill="${theme.secondary}">LANGUAGES (1 SQUARE = 1%)</text>
    ${sampleBadge}
    ${cells.join('')}
    ${legend}
  `;

  return wrapSvg({ width: 630, height: 360, theme, fontCss, styles, body });
}

// ---------------------------------------------------------------------------
// 6. STREAK CARD — Full-year graph + illuminated longest streak (1280x260)
// ---------------------------------------------------------------------------
async function renderStreak(mode) {
  const theme = config.palette[mode];
  const weeks = ghData.weeks.slice(-53);
  const longest = ghData.longestStreak;
  const current = ghData.currentStreak;
  const total = ghData.totalContributions;

  const textPool = `CONTRIBUTION GRAPH TOTAL CURRENT STREAK LONGEST ${total} ${current.count} ${longest.count} ${longest.start} ${longest.end} ${current.start} ${current.end} days Sample data`;
  const fontCss = await embedSubsetFont(textPool, true);

  const sq = 13;
  const gap = 3;
  const startX = 36;
  const startY = 72;

  const levelMap = {
    NONE: 0,
    FIRST_QUARTILE: 1,
    SECOND_QUARTILE: 2,
    THIRD_QUARTILE: 3,
    FOURTH_QUARTILE: 4
  };

  let streakSeq = 0;
  const gridCells = [];

  weeks.forEach((week, wIdx) => {
    week.contributionDays.forEach((day, dIdx) => {
      const x = startX + wIdx * (sq + gap);
      const y = startY + dIdx * (sq + gap);
      const lvl = levelMap[day.contributionLevel] ?? (day.contributionCount > 0 ? 2 : 0);
      const inLongest = longest.start && day.date >= longest.start && day.date <= longest.end;

      gridCells.push(
        `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${theme.squares[lvl]}"/>`
      );

      if (inLongest) {
        const delay = (1.2 + streakSeq * 0.09).toFixed(2);
        streakSeq += 1;
        gridCells.push(
          `<rect class="streak-hi" x="${x}" y="${y}" width="${sq}" height="${sq}" rx="2.5" fill="${theme.squares[4]}" stroke="${theme.text}" stroke-width="1" style="animation-delay:${delay}s"/>`
        );
      }
    });
  });

  const statsX = 918;
  const styles = `
    @keyframes streakLit {
      0%, 15% { opacity: 0; transform: scale(0.6); }
      28%, 85% { opacity: 1; transform: scale(1.08); }
      95%, 100% { opacity: 0; transform: scale(0.6); }
    }
    .streak-hi { transform-box: fill-box; transform-origin: center; animation: streakLit 13s infinite ease-out both; }
  `;

  const sampleBadge = isSample
    ? `<text x="1244" y="38" text-anchor="end" font-size="11" fill="${theme.secondary}">Sample data</text>`
    : '';

  const body = `
    <text x="36" y="38" font-size="14" font-weight="700" fill="${theme.secondary}">CONTRIBUTION GRAPH &amp; LONGEST STREAK</text>
    ${sampleBadge}
    ${gridCells.join('')}
    <line x1="896" y1="54" x2="896" y2="224" stroke="${theme.border}" stroke-width="1.5"/>
    <g transform="translate(${statsX}, 78)">
      <text x="0" y="0" font-size="12" font-weight="700" fill="${theme.secondary}">TOTAL CONTRIBUTIONS</text>
      <text x="0" y="24" font-size="22" font-weight="700" fill="${theme.text}">${total.toLocaleString('en-US')}</text>

      <text x="0" y="58" font-size="12" font-weight="700" fill="${theme.secondary}">CURRENT STREAK</text>
      <text x="0" y="80" font-size="18" font-weight="700" fill="${theme.squares[3]}">${current.count} days</text>
      <text x="0" y="96" font-size="11" fill="${theme.secondary}">${current.start || '—'} → ${current.end || '—'}</text>

      <text x="0" y="126" font-size="12" font-weight="700" fill="${theme.secondary}">LONGEST STREAK</text>
      <text x="0" y="148" font-size="18" font-weight="700" fill="${theme.squares[4]}">${longest.count} days</text>
      <text x="0" y="164" font-size="11" fill="${theme.secondary}">${longest.start || '—'} → ${longest.end || '—'}</text>
    </g>
  `;

  return wrapSvg({ width: 1280, height: 260, theme, fontCss, styles, body });
}

// ---------------------------------------------------------------------------
// 7. PROJECTS HEADING & 4 HALF-WIDTH REPO CARDS
// ---------------------------------------------------------------------------
async function renderProjectsHeading(mode) {
  const theme = config.palette[mode];
  const fontCss = await embedSubsetFont('FEATURED PROJECTS', true);

  const squares = [0, 1, 2, 3, 4].map((i) =>
    `<rect class="hd-sq" x="${1090 + i * 24}" y="22" width="16" height="16" rx="3" fill="${theme.squares[i]}" style="animation-delay:${(i * 0.15).toFixed(2)}s"/>`
  ).join('');

  const styles = `
    @keyframes pulseSq {
      0% { opacity: 0.2; }
      20%, 85% { opacity: 1; }
      95%, 100% { opacity: 0.2; }
    }
    .hd-sq { animation: pulseSq 12s infinite ease-in-out both; }
  `;

  const body = `
    <text x="36" y="36" font-size="15" font-weight="700" fill="${theme.text}">FEATURED PROJECTS</text>
    ${squares}
  `;

  return wrapSvg({ width: 1280, height: 60, theme, fontCss, styles, body });
}

async function renderProjectCard(project, index, mode) {
  const theme = config.palette[mode];
  const textPool = `${project.name}${project.description}${project.language}${project.tags.join('')}`;
  const fontCss = await embedSubsetFont(textPool, true);

  // Word-wrap description cleanly across 2 lines
  const words = project.description.split(' ');
  let line1 = '';
  let line2 = '';
  for (const w of words) {
    if ((line1 + ' ' + w).trim().length <= 54) {
      line1 = (line1 + ' ' + w).trim();
    } else {
      line2 = (line2 + ' ' + w).trim();
    }
  }

  let tagX = 36;
  const tagsSvg = project.tags.slice(0, 3).map((tag, tIdx) => {
    const w = tag.length * 8.5 + 22;
    const el = `
      <g class="tag-pill" style="animation-delay:${(0.4 + index * 0.2 + tIdx * 0.12).toFixed(2)}s">
        <rect x="${tagX}" y="138" width="${w}" height="24" rx="5" fill="${theme.squares[0]}" stroke="${theme.border}"/>
        <text x="${tagX + w / 2}" y="154" text-anchor="middle" font-size="12" fill="${theme.secondary}">#${esc(tag)}</text>
      </g>
    `;
    tagX += w + 10;
    return el;
  }).join('');

  const styles = `
    @keyframes slideCard {
      0% { opacity: 0; transform: translateY(8px); }
      15%, 85% { opacity: 1; transform: translateY(0); }
      95%, 100% { opacity: 0; transform: translateY(8px); }
    }
    .tag-pill { animation: slideCard 12s infinite ease-out both; }
  `;

  const body = `
    <rect x="36" y="28" width="14" height="14" rx="3" fill="${theme.squares[3]}"/>
    <text x="60" y="40" font-size="17" font-weight="700" fill="${theme.text}">${esc(project.name)}</text>
    <g transform="translate(594, 28)">
      <circle cx="-${project.language.length * 8.5 + 14}" cy="7" r="5" fill="${theme.squares[3]}"/>
      <text x="0" y="12" text-anchor="end" font-size="13" font-weight="700" fill="${theme.secondary}">${esc(project.language)}</text>
    </g>
    <text x="36" y="76" font-size="14" fill="${theme.secondary}">${esc(line1)}</text>
    <text x="36" y="98" font-size="14" fill="${theme.secondary}">${esc(line2)}</text>
    ${tagsSvg}
  `;

  return wrapSvg({ width: 630, height: 186, theme, fontCss, styles, body });
}

// ---------------------------------------------------------------------------
// 8. LINKS — 4 individual button SVGs (290x72 each)
// ---------------------------------------------------------------------------
async function renderLinkCard(link, index, mode) {
  const theme = config.palette[mode];
  const fontCss = await embedSubsetFont(link.label.toUpperCase(), true);
  const iconSvg = getIconSvg(link.slug, 24, theme.squares[3]);

  const styles = `
    @keyframes btnPop {
      0% { opacity: 0.25; transform: scale(0.95); }
      15%, 85% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0.25; transform: scale(0.95); }
    }
    .btn-inner { transform-box: fill-box; transform-origin: center; animation: btnPop 12s infinite ease-out ${(index * 0.2).toFixed(2)}s both; }
  `;

  const body = `
    <g class="btn-inner">
      <rect x="18" y="16" width="40" height="40" rx="8" fill="${theme.squares[0]}"/>
      <g transform="translate(26, 24)">
        ${iconSvg}
      </g>
      <text x="74" y="42" font-size="16" font-weight="700" fill="${theme.text}">${esc(link.label)}</text>
      <rect x="256" y="28" width="14" height="14" rx="3" fill="${theme.squares[2]}"/>
    </g>
  `;

  return wrapSvg({ width: 290, height: 72, theme, fontCss, styles, body });
}

// ---------------------------------------------------------------------------
// 9. FOOTER CARD — git push origin main progress squares (1280x96)
// ---------------------------------------------------------------------------
async function renderFooter(mode) {
  const theme = config.palette[mode];
  const fontCss = await embedSubsetFont('$ git push origin main Everything up-to-date', true);

  const barCount = 28;
  const sq = 16;
  const gap = 5;
  const startX = 330;

  const squares = Array.from({ length: barCount }, (_, i) => {
    const shade = i < 7 ? 1 : i < 16 ? 2 : i < 24 ? 3 : 4;
    const delay = (0.3 + i * 0.08).toFixed(2);
    return `<rect class="bar-sq" x="${startX + i * (sq + gap)}" y="40" width="${sq}" height="${sq}" rx="3" fill="${theme.squares[shade]}" style="animation-delay:${delay}s"/>`;
  }).join('');

  const styles = `
    @keyframes barFill {
      0% { opacity: 0.12; transform: scale(0.75); }
      14%, 85% { opacity: 1; transform: scale(1); }
      95%, 100% { opacity: 0.12; transform: scale(0.75); }
    }
    @keyframes statusShow {
      0%, 26% { opacity: 0; }
      34%, 85% { opacity: 1; }
      95%, 100% { opacity: 0; }
    }
    .bar-sq { transform-box: fill-box; transform-origin: center; animation: barFill 12s infinite ease-out both; }
    .status-txt { animation: statusShow 12s infinite ease-out both; }
  `;

  const body = `
    <text x="36" y="54" font-size="15" font-weight="700" fill="${theme.text}">$ git push origin main</text>
    ${squares}
    <text class="status-txt" x="1244" y="54" text-anchor="end" font-size="15" font-weight="700" fill="${theme.squares[3]}">Everything up-to-date</text>
  `;

  return wrapSvg({ width: 1280, height: 96, theme, fontCss, styles, body });
}

// ---------------------------------------------------------------------------
// SAMPLE DATA GENERATOR (used only when no github.json exists)
// ---------------------------------------------------------------------------
function buildSampleData(username) {
  const weeks = [];
  const levels = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];
  const start = new Date('2025-12-14T00:00:00Z');
  let total = 0;

  for (let w = 0; w < 53; w++) {
    const contributionDays = [];
    for (let d = 0; d < 7; d++) {
      const dateObj = new Date(start.getTime() + (w * 7 + d) * 86400000);
      const iso = dateObj.toISOString().slice(0, 10);
      const inLongest = w >= 22 && w <= 26;
      const lvlIdx = inLongest ? 3 + ((w + d) % 2) : ((w * 7 + d * 3) % 5);
      const count = lvlIdx === 0 ? 0 : lvlIdx * 2;
      total += count;
      contributionDays.push({
        date: iso,
        contributionCount: count,
        contributionLevel: levels[lvlIdx]
      });
    }
    weeks.push({ contributionDays });
  }

  return {
    username,
    followers: 142,
    stats: {
      commits: 1284,
      prs: 96,
      issues: 48,
      stars: 312,
      repos: 34
    },
    totalContributions: total,
    weeks,
    currentStreak: { count: 14, start: '2026-12-02', end: '2026-12-15' },
    longestStreak: { count: 35, start: '2026-05-17', end: '2026-06-20' },
    languages: [
      { name: 'TypeScript', size: 460000 },
      { name: 'JavaScript', size: 240000 },
      { name: 'Python', size: 150000 },
      { name: 'Rust', size: 90000 },
      { name: 'CSS', size: 60000 }
    ]
  };
}

// ---------------------------------------------------------------------------
// RENDER ALL CARDS & VALIDATE SVGs
// ---------------------------------------------------------------------------
function validateSvg(svg, filename) {
  if (!svg.startsWith('<?xml') || !svg.includes('<svg') || !svg.trim().endsWith('</svg>')) {
    throw new Error(`Invalid SVG structure in ${filename}`);
  }
  if (svg.includes('<script') || svg.includes('javascript:')) {
    throw new Error(`Disallowed script detected in ${filename}`);
  }
}

const cardJobs = [
  ['header', (m) => renderHeader(m)],
  ['about', (m) => renderAbout(m)],
  ['stack', (m) => renderStack(m)],
  ['stats', (m) => renderStats(m)],
  ['languages', (m) => renderLanguages(m)],
  ['streak', (m) => renderStreak(m)],
  ['projects-heading', (m) => renderProjectsHeading(m)],
  ...config.projects.slice(0, 4).map((proj, i) => [`project-${i + 1}`, (m) => renderProjectCard(proj, i, m)]),
  ...config.links.slice(0, 4).map((lnk, i) => [`link-${i + 1}`, (m) => renderLinkCard(lnk, i, m)]),
  ['footer', (m) => renderFooter(m)]
];

for (const [name, fn] of cardJobs) {
  for (const mode of ['light', 'dark']) {
    const svg = await fn(mode);
    const outName = `${name}-${mode}.svg`;
    validateSvg(svg, outName);
    await fs.writeFile(path.join(cardsDir, outName), svg, 'utf8');
  }
}

// ---------------------------------------------------------------------------
// GENERATE README.md
// ---------------------------------------------------------------------------
function pictureTag(baseName, alt, widthAttr) {
  return `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/cards/${baseName}-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="profile/cards/${baseName}-light.svg" />
  <img alt="${esc(alt)}" src="profile/cards/${baseName}-light.svg" width="${widthAttr}" />
</picture>`;
}

const readme = `${pictureTag('header', `${config.headerName} — ${config.role}`, '100%')}

${pictureTag('about', 'Git commit history and developer timeline', '100%')}

${pictureTag('stack', 'Technology stack grid', '100%')}

<p align="center">
  ${pictureTag('stats', 'GitHub statistics tower chart', '49%')}
  ${pictureTag('languages', 'Programming language distribution waffle grid', '49%')}
</p>

${pictureTag('streak', 'Full year contribution graph and longest streak', '100%')}

${pictureTag('projects-heading', 'Featured projects heading', '100%')}

<p align="center">
  <a href="${esc(config.projects[0].url)}">
    ${pictureTag('project-1', `${config.projects[0].name}: ${config.projects[0].description}`, '49%')}
  </a>
  <a href="${esc(config.projects[1].url)}">
    ${pictureTag('project-2', `${config.projects[1].name}: ${config.projects[1].description}`, '49%')}
  </a>
</p>

<p align="center">
  <a href="${esc(config.projects[2].url)}">
    ${pictureTag('project-3', `${config.projects[2].name}: ${config.projects[2].description}`, '49%')}
  </a>
  <a href="${esc(config.projects[3].url)}">
    ${pictureTag('project-4', `${config.projects[3].name}: ${config.projects[3].description}`, '49%')}
  </a>
</p>

<p align="center">
  ${config.links.slice(0, 4).map((l, idx) => `<a href="${esc(l.url)}">
    ${pictureTag(`link-${idx + 1}`, `${l.label} profile link`, '23%')}
  </a>`).join('\n  ')}
</p>

${pictureTag('footer', 'git push origin main — Everything up-to-date', '100%')}
`;

await fs.writeFile(path.join(rootDir, 'README.md'), readme, 'utf8');
console.log(`Rendered ${cardJobs.length * 2} validated SVG cards and updated README.md.`);