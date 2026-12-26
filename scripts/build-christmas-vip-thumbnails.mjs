import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const rootDir = path.resolve(import.meta.dirname, '..');
const srcImagesDir = path.join(rootDir, 'src', 'assets', 'images');
const outDir = path.join(rootDir, 'public', 'assets', 'christmas_vip');
fs.mkdirSync(outDir, { recursive: true });

const SIZE = 1024;

// Crisp 5x7 pixel-art bitmap font (guaranteed sharp retro pixels, zero system font drift)
const FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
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
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  0: ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  3: ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['000', '000', '000', '000', '000', '000', '000'],
};

function measurePixelText(text, px, tracking = 1) {
  let cols = 0;
  const upper = text.toUpperCase();
  for (let i = 0; i < upper.length; i += 1) {
    const g = FONT_5X7[upper[i]] || FONT_5X7[' '];
    cols += g[0].length + (i < upper.length - 1 ? tracking : 0);
  }
  return cols * px;
}

function renderPixelText(text, {
  cx,
  y,
  px = 8,
  tracking = 1,
  fill = '#ffffff',
  shadowFill = '#090d1a',
  shadowOffset = 1,
  outline = false,
}) {
  const upper = text.toUpperCase();
  const totalW = measurePixelText(upper, px, tracking);
  const startX = Math.round(cx - totalW / 2);
  const shadowRects = [];
  const mainRects = [];

  let cursorX = startX;
  for (let i = 0; i < upper.length; i += 1) {
    const g = FONT_5X7[upper[i]] || FONT_5X7[' '];
    const gw = g[0].length;
    for (let r = 0; r < g.length; r += 1) {
      for (let c = 0; c < gw; c += 1) {
        if (g[r][c] === '1') {
          const rx = cursorX + c * px;
          const ry = y + r * px;
          if (outline) {
            shadowRects.push(
              `<rect x="${rx - px}" y="${ry}" width="${px}" height="${px}" fill="${shadowFill}"/>`,
              `<rect x="${rx + px}" y="${ry}" width="${px}" height="${px}" fill="${shadowFill}"/>`,
              `<rect x="${rx}" y="${ry - px}" width="${px}" height="${px}" fill="${shadowFill}"/>`,
              `<rect x="${rx}" y="${ry + px}" width="${px}" height="${px}" fill="${shadowFill}"/>`,
              `<rect x="${rx + px}" y="${ry + px}" width="${px}" height="${px}" fill="${shadowFill}"/>`,
            );
          } else if (shadowOffset > 0) {
            shadowRects.push(
              `<rect x="${rx + shadowOffset * px}" y="${ry + shadowOffset * px}" width="${px}" height="${px}" fill="${shadowFill}"/>`,
            );
          }
          mainRects.push(
            `<rect x="${rx}" y="${ry}" width="${px}" height="${px}" fill="${fill}"/>`,
          );
        }
      }
    }
    cursorX += (gw + tracking) * px;
  }

  return `${shadowRects.join('')}${mainRects.join('')}`;
}

function renderPixelStatesEmblem(x, y, cell = 8) {
  const palette = [
    ['#e6bed1', '#d892d7', '#a4fbff'],
    ['#caa68b', '#323232', '#4fb7ed'],
    ['#ffd485', '#bab5b5', '#ccfa9c'],
  ];
  const tiles = [];
  const half = (3 * cell) / 2;
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 3; c += 1) {
      tiles.push(
        `<rect x="${c * cell}" y="${r * cell}" width="${cell}" height="${cell}" fill="${palette[r][c]}" stroke="#0b1020" stroke-width="1"/>`,
      );
    }
  }
  return `<g transform="translate(${x} ${y}) rotate(45) translate(${-half} ${-half})">${tiles.join('')}</g>`;
}

/**
 * Cleanly extracts an isolated pixel-art sprite from a flat neon-green or neon-magenta chroma-key background
 * with edge de-fringing so there is zero color halo.
 */
async function extractChromaSprite(filePath, keyMode) {
  const { data, info } = await sharp(filePath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width, height } = info;
  const out = Buffer.from(data);
  const removed = new Uint8Array(width * height);

  const isKey = (r, g, b) => {
    if (keyMode === 'green') {
      return g > 88 && g > r + 24 && g > b + 24;
    }
    // magenta
    return r > 110 && b > 110 && r > g + 35 && b > g + 35;
  };

  // Pass 1: mark chroma-key background pixels transparent
  for (let i = 0; i < width * height; i += 1) {
    const idx = i * 4;
    if (isKey(out[idx], out[idx + 1], out[idx + 2])) {
      out[idx + 3] = 0;
      removed[i] = 1;
    }
  }

  // Pass 2: de-fringe 2px border around removed pixels (clamps JPEG chroma spill on dark outlines)
  for (let pass = 0; pass < 2; pass += 1) {
    const newlyRemoved = [];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = y * width + x;
        if (removed[i]) continue;
        let touchesRemoved = false;
        for (let dy = -1; dy <= 1 && !touchesRemoved; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && nx < width && ny >= 0 && ny < height && removed[ny * width + nx]) {
              touchesRemoved = true;
              break;
            }
          }
        }
        if (!touchesRemoved) continue;
        const idx = i * 4;
        const r = out[idx];
        const g = out[idx + 1];
        const b = out[idx + 2];
        if (keyMode === 'green') {
          if (g > Math.max(r, b) + 12 && g > 65) {
            out[idx + 3] = 0;
            newlyRemoved.push(i);
          } else if (g > Math.max(r, b)) {
            out[idx + 1] = Math.max(r, b);
          }
        } else if (r > g + 22 && b > g + 22 && r > 80 && b > 80) {
          out[idx + 3] = 0;
          newlyRemoved.push(i);
        } else if (r > g + 12 && b > g + 12 && (r + b) / 2 < 140) {
          out[idx] = Math.min(r, g + 10);
          out[idx + 2] = Math.min(b, g + 28);
        }
      }
    }
    for (const i of newlyRemoved) removed[i] = 1;
  }

  // Tightly crop non-transparent bounding box
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (out[(y * width + x) * 4 + 3] > 20) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  const cropW = Math.max(1, maxX - minX + 1);
  const cropH = Math.max(1, maxY - minY + 1);

  const trimmedBuf = await sharp(out, { raw: { width, height, channels: 4 } })
    .extract({ left: minX, top: minY, width: cropW, height: cropH })
    .png()
    .toBuffer();

  return { buffer: trimmedBuf, width: cropW, height: cropH };
}

/**
 * Generates a soft dark drop-shadow buffer from an already resized transparent PNG sprite.
 */
async function makeSpriteShadow(spriteBuf, w, h) {
  const { data } = await sharp(spriteBuf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const shadowRaw = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    const a = data[i * 4 + 3];
    shadowRaw[i * 4] = 4;
    shadowRaw[i * 4 + 1] = 8;
    shadowRaw[i * 4 + 2] = 22;
    shadowRaw[i * 4 + 3] = Math.round(a * 0.62);
  }
  return sharp(shadowRaw, { raw: { width: w, height: h, channels: 4 } })
    .blur(7)
    .png()
    .toBuffer();
}

/**
 * Ambient glow + central golden pixel "+" + subtle festive sparkles (behind/around sprites).
 */
function buildAtmosphereSvg(bundle, styleKey) {
  const { primaryColor, secondaryColor, globeCenter, plusCenter, plusSize } = bundle;
  const isClean = styleKey === 'clean';
  const gx = globeCenter.x;
  const gy = globeCenter.y;
  const px = plusCenter.x;
  const py = plusCenter.y;
  const half = Math.round(plusSize / 2);
  const arm = Math.round(plusSize * 0.3);
  const halfArm = Math.round(arm / 2);

  // Subtle concentric pixel ring in Clean Emblem style for crisp icon-card polish
  const cleanRing = isClean ? `
    <circle cx="512" cy="490" r="355" fill="none" stroke="${primaryColor}" stroke-opacity="0.24" stroke-width="6" stroke-dasharray="14 10"/>
    <circle cx="512" cy="490" r="332" fill="none" stroke="${secondaryColor}" stroke-opacity="0.18" stroke-width="3"/>
  ` : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}">
    <defs>
      <radialGradient id="leftGlow" cx="30%" cy="54%" r="40%">
        <stop offset="0%" stop-color="${primaryColor}" stop-opacity="${isClean ? 0.34 : 0.28}"/>
        <stop offset="100%" stop-color="${primaryColor}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="rightGlow" cx="70%" cy="54%" r="40%">
        <stop offset="0%" stop-color="${secondaryColor}" stop-opacity="${isClean ? 0.34 : 0.28}"/>
        <stop offset="100%" stop-color="${secondaryColor}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="globeGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.48"/>
        <stop offset="65%" stop-color="#60a5fa" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/>
      </radialGradient>
    </defs>

    <rect x="0" y="0" width="${SIZE}" height="${SIZE}" fill="url(#leftGlow)"/>
    <rect x="0" y="0" width="${SIZE}" height="${SIZE}" fill="url(#rightGlow)"/>
    ${cleanRing}
    <circle cx="${gx}" cy="${gy}" r="${Math.round(bundle.globeSize * 0.78)}" fill="url(#globeGlow)"/>

    <!-- Crisp pixel-art golden "+" symbol between the A and B crown groups -->
    <g shape-rendering="crispEdges">
      <rect x="${px - halfArm - 6}" y="${py - half - 6}" width="${arm + 12}" height="${plusSize + 12}" fill="#090d1a"/>
      <rect x="${px - half - 6}" y="${py - halfArm - 6}" width="${plusSize + 12}" height="${arm + 12}" fill="#090d1a"/>
      <rect x="${px - halfArm}" y="${py - half}" width="${arm}" height="${plusSize}" fill="#f59e0b"/>
      <rect x="${px - half}" y="${py - halfArm}" width="${plusSize}" height="${arm}" fill="#f59e0b"/>
      <rect x="${px - halfArm + 4}" y="${py - half + 4}" width="${arm - 8}" height="${plusSize - 8}" fill="#fde047"/>
      <rect x="${px - half + 4}" y="${py - halfArm + 4}" width="${plusSize - 8}" height="${arm - 8}" fill="#fde047"/>
    </g>
  </svg>`;
}

/**
 * Labeled store frame + top PixelStates Xmas bar + multiplier badge + bottom bundle plaque.
 */
function buildFrameOverlaySvg(bundle, styleKey) {
  const {
    dealBadge,
    titleLine,
    subtitleLine,
    primaryColor,
    secondaryColor,
    badgeBg,
  } = bundle;

  const isClean = styleKey === 'clean';
  const titlePx = titleLine.length > 16 ? 7 : 9;
  const p = 8;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}" shape-rendering="crispEdges">
    <defs>
      <linearGradient id="accentGrad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="${primaryColor}"/>
        <stop offset="100%" stop-color="${secondaryColor}"/>
      </linearGradient>
      <linearGradient id="bottomFade" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#060a16" stop-opacity="0"/>
        <stop offset="100%" stop-color="#060a16" stop-opacity="${isClean ? 0.72 : 0.88}"/>
      </linearGradient>
    </defs>

    <rect x="0" y="750" width="${SIZE}" height="274" fill="url(#bottomFade)"/>

    <!-- Pixel border frame -->
    <rect x="0" y="0" width="${SIZE}" height="${p}" fill="#0a0f1f"/>
    <rect x="0" y="${SIZE - p}" width="${SIZE}" height="${p}" fill="#0a0f1f"/>
    <rect x="0" y="0" width="${p}" height="${SIZE}" fill="#0a0f1f"/>
    <rect x="${SIZE - p}" y="0" width="${p}" height="${SIZE}" fill="#0a0f1f"/>

    <rect x="${p}" y="${p}" width="${SIZE - 2 * p}" height="${p}" fill="url(#accentGrad)"/>
    <rect x="${p}" y="${SIZE - 2 * p}" width="${SIZE - 2 * p}" height="${p}" fill="url(#accentGrad)"/>
    <rect x="${p}" y="${p}" width="${p}" height="${SIZE - 2 * p}" fill="${primaryColor}"/>
    <rect x="${SIZE - 2 * p}" y="${p}" width="${p}" height="${SIZE - 2 * p}" fill="${secondaryColor}"/>

    <!-- Gold pixel corner bolts -->
    <rect x="${p}" y="${p}" width="22" height="22" fill="#fbbf24"/>
    <rect x="${p + 5}" y="${p + 5}" width="12" height="12" fill="#fef08a"/>
    <rect x="${SIZE - p - 22}" y="${p}" width="22" height="22" fill="#fbbf24"/>
    <rect x="${SIZE - p - 17}" y="${p + 5}" width="12" height="12" fill="#fef08a"/>
    <rect x="${p}" y="${SIZE - p - 22}" width="22" height="22" fill="#fbbf24"/>
    <rect x="${p + 5}" y="${SIZE - p - 17}" width="12" height="12" fill="#fef08a"/>
    <rect x="${SIZE - p - 22}" y="${SIZE - p - 22}" width="22" height="22" fill="#fbbf24"/>
    <rect x="${SIZE - p - 17}" y="${SIZE - p - 17}" width="12" height="12" fill="#fef08a"/>

    <!-- Top-left PixelStates Christmas header bar -->
    <rect x="34" y="34" width="456" height="58" fill="#0b1022" fill-opacity="0.92"/>
    <rect x="34" y="34" width="456" height="6" fill="#dc2626"/>
    <rect x="34" y="86" width="456" height="6" fill="#fbbf24"/>
    <rect x="34" y="34" width="6" height="58" fill="#fbbf24"/>
    <rect x="484" y="34" width="6" height="58" fill="#fbbf24"/>
    ${renderPixelStatesEmblem(66, 63, 8)}
    ${renderPixelText('PIXELSTATES XMAS', { cx: 286, y: 50, px: 4, fill: '#fef3c7', shadowFill: '#1e1b4b', shadowOffset: 1 })}

    <!-- Top-right wholesale multiplier pill -->
    <rect x="760" y="30" width="230" height="84" fill="#090d1a"/>
    <rect x="766" y="36" width="218" height="72" fill="${badgeBg}"/>
    <rect x="766" y="36" width="218" height="8" fill="#fde047"/>
    <rect x="766" y="100" width="218" height="8" fill="#7f1d1d"/>
    ${renderPixelText(dealBadge, { cx: 875, y: 50, px: 7, fill: '#fff9db', shadowFill: '#1c0a0a', outline: true })}

    <!-- Bottom Bundle Title Plaque -->
    <rect x="44" y="836" width="936" height="144" fill="#080c19" fill-opacity="0.93"/>
    <rect x="44" y="836" width="936" height="8" fill="url(#accentGrad)"/>
    <rect x="44" y="972" width="936" height="8" fill="url(#accentGrad)"/>
    <rect x="44" y="836" width="8" height="144" fill="${primaryColor}"/>
    <rect x="972" y="836" width="8" height="144" fill="${secondaryColor}"/>
    <rect x="52" y="844" width="920" height="4" fill="#fef08a" fill-opacity="0.65"/>

    ${renderPixelText(titleLine, { cx: 512, y: titlePx === 9 ? 862 : 868, px: titlePx, fill: '#ffffff', shadowFill: '#0b0918', outline: true })}
    ${renderPixelText(subtitleLine, { cx: 512, y: 938, px: 4, fill: '#fde047', shadowFill: '#090d1a', shadowOffset: 1 })}
  </svg>`;
}

// Unified mathematical crown formations: A+B always displays EXACTLY A crowns + B crowns!
function formation1Plus1(leftType, rightType) {
  return {
    globeCenter: { x: 512, y: 242 },
    globeSize: 214,
    plusCenter: { x: 512, y: 560 },
    plusSize: 64,
    crowns: [
      { type: leftType, cx: 282, cy: 560, maxW: 300, maxH: 265 },
      { type: rightType, cx: 742, cy: 560, maxW: 300, maxH: 265 },
    ],
  };
}

function formation2Plus2(leftType, rightType) {
  return {
    globeCenter: { x: 512, y: 224 },
    globeSize: 184,
    plusCenter: { x: 512, y: 536 },
    plusSize: 60,
    crowns: [
      // Left 2 crowns (clean symmetrical column)
      { type: leftType, cx: 286, cy: 420, maxW: 220, maxH: 192 },
      { type: leftType, cx: 286, cy: 650, maxW: 220, maxH: 192 },
      // Right 2 crowns (clean symmetrical column)
      { type: rightType, cx: 738, cy: 420, maxW: 220, maxH: 192 },
      { type: rightType, cx: 738, cy: 650, maxW: 220, maxH: 192 },
    ],
  };
}

function formation3Plus3(leftType, rightType) {
  return {
    globeCenter: { x: 512, y: 220 },
    globeSize: 180,
    plusCenter: { x: 512, y: 540 },
    plusSize: 56,
    crowns: [
      // Left 3 crowns (clean 1-over-2 triangle)
      { type: leftType, cx: 266, cy: 422, maxW: 176, maxH: 158 },
      { type: leftType, cx: 168, cy: 642, maxW: 176, maxH: 158 },
      { type: leftType, cx: 364, cy: 642, maxW: 176, maxH: 158 },
      // Right 3 crowns (mirrored 1-over-2 triangle)
      { type: rightType, cx: 758, cy: 422, maxW: 176, maxH: 158 },
      { type: rightType, cx: 660, cy: 642, maxW: 176, maxH: 158 },
      { type: rightType, cx: 856, cy: 642, maxW: 176, maxH: 158 },
    ],
  };
}

const BUNDLES = [
  {
    slug: 'emperor_3plus3',
    dealBadge: '3+3',
    titleLine: '3+3 EMPEROR VIP',
    subtitleLine: '6 EMPEROR CROWNS - XMAS BUNDLE',
    primaryColor: '#a855f7',
    secondaryColor: '#f59e0b',
    badgeBg: '#dc2626',
    ...formation3Plus3('emperor', 'emperor'),
  },
  {
    slug: 'emperor_2plus2',
    dealBadge: '2+2',
    titleLine: '2+2 EMPEROR VIP',
    subtitleLine: '4 EMPEROR CROWNS - XMAS BUNDLE',
    primaryColor: '#a855f7',
    secondaryColor: '#c084fc',
    badgeBg: '#dc2626',
    ...formation2Plus2('emperor', 'emperor'),
  },
  {
    slug: 'emperor_1plus1',
    dealBadge: '1+1',
    titleLine: '1+1 EMPEROR VIP',
    subtitleLine: '2 EMPEROR CROWNS - XMAS BUNDLE',
    primaryColor: '#9333ea',
    secondaryColor: '#d946ef',
    badgeBg: '#dc2626',
    ...formation1Plus1('emperor', 'emperor'),
  },
  {
    slug: 'emperor_king_2plus2',
    dealBadge: '2+2',
    titleLine: 'EMPEROR + KING VIP',
    subtitleLine: '2 EMPEROR + 2 KING - XMAS BUNDLE',
    primaryColor: '#a855f7',
    secondaryColor: '#f59e0b',
    badgeBg: '#b91c1c',
    ...formation2Plus2('emperor', 'king'),
  },
  {
    slug: 'emperor_king_1plus1',
    dealBadge: '1+1',
    titleLine: 'EMPEROR + KING VIP',
    subtitleLine: '1 EMPEROR + 1 KING - XMAS BUNDLE',
    primaryColor: '#a855f7',
    secondaryColor: '#f59e0b',
    badgeBg: '#b91c1c',
    ...formation1Plus1('emperor', 'king'),
  },
  {
    slug: 'king_1plus1',
    dealBadge: '1+1',
    titleLine: '1+1 KING VIP',
    subtitleLine: '2 KING CROWNS - XMAS BUNDLE',
    primaryColor: '#f59e0b',
    secondaryColor: '#fbbf24',
    badgeBg: '#dc2626',
    ...formation1Plus1('king', 'king'),
  },
  {
    slug: 'king_prince_1plus1',
    dealBadge: '1+1',
    titleLine: 'KING + PRINCE VIP',
    subtitleLine: '1 KING + 1 PRINCE - XMAS BUNDLE',
    primaryColor: '#f59e0b',
    secondaryColor: '#3b82f6',
    badgeBg: '#dc2626',
    ...formation1Plus1('king', 'prince'),
  },
];

const STYLES = [
  { key: 'scene', bgFile: 'bg_festive_scene_1798140464980.jpg' },
  { key: 'clean', bgFile: 'bg_clean_icon_1798140464382.jpg' },
];

async function run() {
  console.log('Extracting master pixel-art sprites...');
  const sprites = {
    emperor: await extractChromaSprite(path.join(srcImagesDir, 'sprite_emperor_crown_1798140461684.jpg'), 'green'),
    king: await extractChromaSprite(path.join(srcImagesDir, 'sprite_king_crown_1798140461500.jpg'), 'green'),
    prince: await extractChromaSprite(path.join(srcImagesDir, 'sprite_prince_crown_1798140461884.jpg'), 'green'),
    globe: await extractChromaSprite(path.join(srcImagesDir, 'sprite_pixel_globe_1798140464461.jpg'), 'magenta'),
  };

  // Cache resized sprite + shadow pairs by key
  const resizedCache = new Map();
  async function getSpriteAndShadow(type, maxW, maxH) {
    const cacheKey = `${type}_${maxW}_${maxH}`;
    if (resizedCache.has(cacheKey)) return resizedCache.get(cacheKey);
    const sp = sprites[type];
    const scale = Math.min(maxW / sp.width, maxH / sp.height);
    const w = Math.max(1, Math.round(sp.width * scale));
    const h = Math.max(1, Math.round(sp.height * scale));
    const buf = await sharp(sp.buffer)
      .resize(w, h, { kernel: sharp.kernel.nearest })
      .png()
      .toBuffer();
    const shadowBuf = await makeSpriteShadow(buf, w, h);
    const entry = { buf, shadowBuf, w, h };
    resizedCache.set(cacheKey, entry);
    return entry;
  }

  for (const style of STYLES) {
    const bgBuf = await sharp(path.join(srcImagesDir, style.bgFile))
      .resize(SIZE, SIZE, { fit: 'cover' })
      .png()
      .toBuffer();

    for (const bundle of BUNDLES) {
      const composites = [];

      // 1. Atmosphere: tier glows + golden "+" sign
      composites.push({
        input: Buffer.from(buildAtmosphereSvg(bundle, style.key)),
        top: 0,
        left: 0,
      });

      // 2. PixelStates Globe at top-center
      const globe = await getSpriteAndShadow('globe', bundle.globeSize, bundle.globeSize);
      const gx = Math.round(bundle.globeCenter.x - globe.w / 2);
      const gy = Math.round(bundle.globeCenter.y - globe.h / 2);
      composites.push(
        { input: globe.shadowBuf, left: gx + 4, top: gy + 10 },
        { input: globe.buf, left: gx, top: gy },
      );

      // 3. Exact countable crowns with crisp drop-shadows
      for (const c of bundle.crowns) {
        const wBoost = c.type === 'king' ? 1.10 : 1;
        const item = await getSpriteAndShadow(c.type, Math.round(c.maxW * wBoost), c.maxH);
        const left = Math.round(c.cx - item.w / 2);
        const top = Math.round(c.cy - item.h / 2);
        composites.push(
          { input: item.shadowBuf, left: left + 6, top: top + 12 },
          { input: item.buf, left, top },
        );
      }

      // Save art-only (no text plaque) PNG
      const artOnlyBuf = await sharp(bgBuf)
        .composite(composites)
        .png({ compressionLevel: 9 })
        .toBuffer();

      const artPath = path.join(outDir, `${style.key}_${bundle.slug}_art.png`);
      fs.writeFileSync(artPath, artOnlyBuf);

      // Save labeled store thumbnail PNG
      const labeledPath = path.join(outDir, `${style.key}_${bundle.slug}_thumb.png`);
      await sharp(artOnlyBuf)
        .composite([{ input: Buffer.from(buildFrameOverlaySvg(bundle, style.key)), top: 0, left: 0 }])
        .png({ compressionLevel: 9 })
        .toFile(labeledPath);

      console.log(`Generated [${style.key}] ${bundle.slug} (${bundle.crowns.length} crowns)`);
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
