/*
 * Pure war-territory controlled-region extraction, smoothing, hole-filling,
 * point-in-territory checks, and war-side classification.
 *
 * Rules:
 * - A faction controls a template pixel iff the live canvas pixel matches the
 *   faction's loaded active template color at that coordinate.
 * - Contiguous (4-connected) regions of matched pixels strictly larger than
 *   MIN_CONTROLLED_REGION_PIXELS (2000) qualify for an exterior shape halo.
 * - Interior gaps/holes smaller than MIN_HOLE_PIXELS (50) contiguous pixels
 *   are filled and tiny 1-2px perimeter cracks are gently smoothed so the halo
 *   reads cleanly without noisy pixel-speckle clutter.
 * - Regions do not need to be rectangular or a single connected landmass.
 * - Friendly (Blue) side = own faction + active Union, Coalition, and
 *   Bilateral allies (excluding direct war enemies).
 * - Enemy (Red) side = direct war enemies + their active Union, Coalition,
 *   and Bilateral allies (excluding own faction and direct friendly allies).
 */

export const MIN_CONTROLLED_REGION_PIXELS = 2000;
export const MIN_HOLE_PIXELS = 50;
export const MAX_TRANSPORT_MASK_DIM = 1024;
export const DEFAULT_SMOOTH_RADIUS = 3;

/**
 * Separable 2D morphological dilation (1-pass horizontal + 1-pass vertical)
 * using prefix-sum sliding windows in O(W * H).
 */
function morphDilate(mask, w, h, radius) {
  const r = Math.max(0, Math.floor(radius));
  if (r === 0) return new Uint8Array(mask);
  const horiz = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    let sum = 0;
    const initEnd = Math.min(w - 1, r);
    for (let x = 0; x <= initEnd; x += 1) {
      sum += mask[row + x];
    }
    for (let x = 0; x < w; x += 1) {
      horiz[row + x] = sum > 0 ? 1 : 0;
      const outX = x - r;
      if (outX >= 0) sum -= mask[row + outX];
      const inX = x + r + 1;
      if (inX < w) sum += mask[row + inX];
    }
  }

  const out = new Uint8Array(w * h);
  for (let x = 0; x < w; x += 1) {
    let sum = 0;
    const initEnd = Math.min(h - 1, r);
    for (let y = 0; y <= initEnd; y += 1) {
      sum += horiz[y * w + x];
    }
    for (let y = 0; y < h; y += 1) {
      out[y * w + x] = sum > 0 ? 1 : 0;
      const outY = y - r;
      if (outY >= 0) sum -= horiz[outY * w + x];
      const inY = y + r + 1;
      if (inY < h) sum += horiz[inY * w + x];
    }
  }
  return out;
}

/**
 * Separable 2D morphological erosion in O(W * H).
 * Pixels outside [0..w-1] x [0..h-1] are treated as 0 so closing stays strictly
 * inside the padded mask without artificially expanding the outer boundary.
 */
function morphErode(mask, w, h, radius) {
  const r = Math.max(0, Math.floor(radius));
  if (r === 0) return new Uint8Array(mask);
  const span = 2 * r + 1;
  const horiz = new Uint8Array(w * h);

  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    let sum = 0;
    const initEnd = Math.min(w - 1, r);
    for (let x = 0; x <= initEnd; x += 1) {
      sum += mask[row + x];
    }
    for (let x = 0; x < w; x += 1) {
      horiz[row + x] = sum === span ? 1 : 0;
      const outX = x - r;
      if (outX >= 0) sum -= mask[row + outX];
      const inX = x + r + 1;
      if (inX < w) sum += mask[row + inX];
    }
  }

  const out = new Uint8Array(w * h);
  for (let x = 0; x < w; x += 1) {
    let sum = 0;
    const initEnd = Math.min(h - 1, r);
    for (let y = 0; y <= initEnd; y += 1) {
      sum += horiz[y * w + x];
    }
    for (let y = 0; y < h; y += 1) {
      out[y * w + x] = sum === span ? 1 : 0;
      const outY = y - r;
      if (outY >= 0) sum -= horiz[outY * w + x];
      const inY = y + r + 1;
      if (inY < h) sum += horiz[inY * w + x];
    }
  }
  return out;
}

/**
 * Gently smooths 1-2px perimeter grief scratches and tiny concave notches via
 * padded morphological closing (dilate -> erode), preserving overall landmass
 * footprint while removing harsh pixel-level jaggedness.
 */
export function smoothTerritoryMask(
  mask,
  width,
  height,
  radius = DEFAULT_SMOOTH_RADIUS,
) {
  const w = Math.floor(Number(width) || 0);
  const h = Math.floor(Number(height) || 0);
  const r = Math.max(0, Math.floor(Number(radius) || 0));
  if (w <= 0 || h <= 0 || !mask || mask.length < w * h) {
    return new Uint8Array(0);
  }
  if (r === 0) return new Uint8Array(mask.subarray(0, w * h));

  // Pad by `r` on every side so border erosion never clips real outer edges
  const pad = r + 1;
  const pw = w + pad * 2;
  const ph = h + pad * 2;
  const padded = new Uint8Array(pw * ph);
  for (let y = 0; y < h; y += 1) {
    padded.set(mask.subarray(y * w, (y + 1) * w), (y + pad) * pw + pad);
  }

  const closed = morphErode(morphDilate(padded, pw, ph, r), pw, ph, r);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    const srcStart = (y + pad) * pw + pad;
    const dstStart = y * w;
    for (let x = 0; x < w; x += 1) {
      // Preserve every original controlled pixel while bridging tiny scratches
      out[dstStart + x] = (closed[srcStart + x] === 1 || mask[dstStart + x] === 1) ? 1 : 0;
    }
  }
  return out;
}

/**
 * Fills every enclosed 4-connected interior hole whose contiguous pixel count
 * is strictly smaller than `minHolePixels` (default 50).
 * Exterior background (any 0-component touching the outer bounding border)
 * is never filled. Holes >= 50 contiguous pixels are preserved.
 */
export function fillSmallInteriorHoles(
  mask,
  width,
  height,
  minHolePixels = MIN_HOLE_PIXELS,
) {
  const w = Math.floor(Number(width) || 0);
  const h = Math.floor(Number(height) || 0);
  if (w <= 0 || h <= 0 || !mask || mask.length < w * h) {
    return new Uint8Array(0);
  }

  const total = w * h;
  const threshold = Math.max(0, Math.floor(Number(minHolePixels) || 0));
  const out = new Uint8Array(mask.subarray(0, total));
  if (threshold <= 1) return out;

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);

  for (let startIdx = 0; startIdx < total; startIdx += 1) {
    if (out[startIdx] !== 0 || visited[startIdx]) continue;

    let head = 0;
    let tail = 0;
    let touchesBorder = false;
    visited[startIdx] = 1;
    queue[tail] = startIdx;
    tail += 1;

    while (head < tail) {
      const idx = queue[head];
      head += 1;
      const x = idx % w;
      const y = (idx - x) / w;

      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
        touchesBorder = true;
      }

      if (x > 0) {
        const left = idx - 1;
        if (out[left] === 0 && !visited[left]) {
          visited[left] = 1;
          queue[tail] = left;
          tail += 1;
        }
      }
      if (x + 1 < w) {
        const right = idx + 1;
        if (out[right] === 0 && !visited[right]) {
          visited[right] = 1;
          queue[tail] = right;
          tail += 1;
        }
      }
      if (y > 0) {
        const up = idx - w;
        if (out[up] === 0 && !visited[up]) {
          visited[up] = 1;
          queue[tail] = up;
          tail += 1;
        }
      }
      if (y + 1 < h) {
        const down = idx + w;
        if (out[down] === 0 && !visited[down]) {
          visited[down] = 1;
          queue[tail] = down;
          tail += 1;
        }
      }
    }

    if (!touchesBorder && tail < threshold) {
      for (let i = 0; i < tail; i += 1) {
        out[queue[i]] = 1;
      }
    }
  }

  return out;
}

/**
 * Finds all 4-connected components of `1`s in `matchedMask` (Uint8Array of
 * length `width * height`) whose pixel count is strictly greater than
 * `minPixels` (> 2000 by default), smooths tiny perimeter cracks, fills
 * enclosed interior holes smaller than `minHolePixels` (50 by default),
 * and returns a tight-cropped binary mask containing ONLY those qualifying
 * regions.
 *
 * Returns `null` if no contiguous region exceeds `minPixels`.
 */
export function extractControlledRegionsMask(
  matchedMask,
  width,
  height,
  minPixels = MIN_CONTROLLED_REGION_PIXELS,
  options = {},
) {
  const w = Math.floor(Number(width) || 0);
  const h = Math.floor(Number(height) || 0);
  if (w <= 0 || h <= 0 || !matchedMask || matchedMask.length < w * h) {
    return null;
  }

  const total = w * h;
  const threshold = Math.max(0, Math.floor(Number(minPixels) || 0));
  const minHolePixels = options.minHolePixels !== undefined
    ? Math.max(0, Math.floor(Number(options.minHolePixels) || 0))
    : MIN_HOLE_PIXELS;
  const smoothRadius = options.smoothRadius !== undefined
    ? Math.max(0, Math.floor(Number(options.smoothRadius) || 0))
    : DEFAULT_SMOOTH_RADIUS;

  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  const keptFull = new Uint8Array(total);
  const regions = [];

  let globalMinX = w;
  let globalMinY = h;
  let globalMaxX = -1;
  let globalMaxY = -1;
  let totalMatchedPixels = 0;

  for (let startIdx = 0; startIdx < total; startIdx += 1) {
    if (matchedMask[startIdx] !== 1 || visited[startIdx]) continue;

    let head = 0;
    let tail = 0;
    visited[startIdx] = 1;
    queue[tail] = startIdx;
    tail += 1;

    let rMinX = w;
    let rMinY = h;
    let rMaxX = -1;
    let rMaxY = -1;

    while (head < tail) {
      const idx = queue[head];
      head += 1;
      const x = idx % w;
      const y = (idx - x) / w;

      if (x < rMinX) rMinX = x;
      if (x > rMaxX) rMaxX = x;
      if (y < rMinY) rMinY = y;
      if (y > rMaxY) rMaxY = y;

      if (x > 0) {
        const left = idx - 1;
        if (matchedMask[left] === 1 && !visited[left]) {
          visited[left] = 1;
          queue[tail] = left;
          tail += 1;
        }
      }
      if (x + 1 < w) {
        const right = idx + 1;
        if (matchedMask[right] === 1 && !visited[right]) {
          visited[right] = 1;
          queue[tail] = right;
          tail += 1;
        }
      }
      if (y > 0) {
        const up = idx - w;
        if (matchedMask[up] === 1 && !visited[up]) {
          visited[up] = 1;
          queue[tail] = up;
          tail += 1;
        }
      }
      if (y + 1 < h) {
        const down = idx + w;
        if (matchedMask[down] === 1 && !visited[down]) {
          visited[down] = 1;
          queue[tail] = down;
          tail += 1;
        }
      }
    }

    if (tail > threshold) {
      for (let i = 0; i < tail; i += 1) {
        keptFull[queue[i]] = 1;
      }
      regions.push({
        pixelCount: tail,
        minX: rMinX,
        minY: rMinY,
        maxX: rMaxX,
        maxY: rMaxY,
      });
      totalMatchedPixels += tail;
      if (rMinX < globalMinX) globalMinX = rMinX;
      if (rMaxX > globalMaxX) globalMaxX = rMaxX;
      if (rMinY < globalMinY) globalMinY = rMinY;
      if (rMaxY > globalMaxY) globalMaxY = rMaxY;
    }
  }

  if (!regions.length || globalMaxX < globalMinX || globalMaxY < globalMinY) {
    return null;
  }

  const cropW = globalMaxX - globalMinX + 1;
  const cropH = globalMaxY - globalMinY + 1;
  let keptMask = new Uint8Array(cropW * cropH);
  for (let cy = 0; cy < cropH; cy += 1) {
    const srcRow = (globalMinY + cy) * w + globalMinX;
    const dstRow = cy * cropW;
    keptMask.set(keptFull.subarray(srcRow, srcRow + cropW), dstRow);
  }

  // Smooth tiny 1-2px perimeter noise and fill enclosed holes < 50 contiguous pixels
  if (smoothRadius > 0) {
    keptMask = smoothTerritoryMask(keptMask, cropW, cropH, smoothRadius);
  }
  if (minHolePixels > 1) {
    keptMask = fillSmallInteriorHoles(keptMask, cropW, cropH, minHolePixels);
  }

  return {
    keptMask,
    bbox: {
      offsetX: globalMinX,
      offsetY: globalMinY,
      width: cropW,
      height: cropH,
    },
    regions,
    totalMatchedPixels,
  };
}

/**
 * Downsamples a binary mask with OR-pooling ONLY if either dimension exceeds
 * `maxDim`, preserving every thin peninsula and boundary pixel.
 */
export function downsampleMaskForTransport(
  mask,
  width,
  height,
  maxDim = MAX_TRANSPORT_MASK_DIM,
) {
  const w = Math.floor(Number(width) || 0);
  const h = Math.floor(Number(height) || 0);
  if (w <= maxDim && h <= maxDim) {
    return { mask, width: w, height: h };
  }
  const scale = Math.min(maxDim / w, maxDim / h);
  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));
  const out = new Uint8Array(outW * outH);
  for (let y = 0; y < h; y += 1) {
    const dy = Math.min(outH - 1, Math.floor((y * outH) / h));
    const srcRow = y * w;
    const dstRow = dy * outW;
    for (let x = 0; x < w; x += 1) {
      if (mask[srcRow + x] === 1) {
        const dx = Math.min(outW - 1, Math.floor((x * outW) / w));
        out[dstRow + dx] = 1;
      }
    }
  }
  return { mask: out, width: outW, height: outH };
}

/**
 * Fast point-in-territory check against a cached controlled territory mask
 * (supports 1:1 or downsampled mask coordinates).
 */
export function isPointInTerritoryMask(territory, wx, wy) {
  if (!territory || !territory.mask) return false;
  const x0 = Number(territory.x);
  const y0 = Number(territory.y);
  const w = Number(territory.width) || 0;
  const h = Number(territory.height) || 0;
  if (w <= 0 || h <= 0) return false;
  if (wx < x0 || wy < y0 || wx >= x0 + w || wy >= y0 + h) {
    return false;
  }
  const mw = Number(territory.maskWidth) || w;
  const mh = Number(territory.maskHeight) || h;
  const lx = Math.min(mw - 1, Math.max(0, Math.floor(((wx - x0) * mw) / w)));
  const ly = Math.min(mh - 1, Math.max(0, Math.floor(((wy - y0) * mh) / h)));
  return territory.mask[ly * mw + lx] === 1;
}

/**
 * Classifies factions into Friendly (Blue) and Enemy (Red) war sides from the
 * viewer's perspective:
 * - Own faction + active Bilateral, Union, and Coalition allies -> Friendly (Blue)
 * - Direct war enemies + enemies' active Bilateral, Union, and Coalition allies -> Enemy (Red)
 * - Direct war enemies ALWAYS take precedence over shared alliances; own faction
 *   is ALWAYS Friendly.
 */
export function classifyWarSideFactions({
  myFactionId = 0,
  activeWars = [],
  activeAllianceRows = [],
} = {}) {
  const myId = Number(myFactionId) || 0;
  if (!myId) {
    return { isAtWar: false, friendlyFactionIds: [], enemyFactionIds: [] };
  }

  const byAlliance = new Map();
  for (let i = 0; i < activeAllianceRows.length; i += 1) {
    const row = activeAllianceRows[i];
    const aid = Number(row?.allianceId);
    const fid = Number(row?.factionId);
    if (!aid || !fid) continue;
    if (!byAlliance.has(aid)) byAlliance.set(aid, []);
    byAlliance.get(aid).push(fid);
  }

  const allyMap = new Map();
  for (const members of byAlliance.values()) {
    for (let i = 0; i < members.length; i += 1) {
      const a = members[i];
      if (!allyMap.has(a)) allyMap.set(a, new Set());
      const setA = allyMap.get(a);
      for (let j = 0; j < members.length; j += 1) {
        const b = members[j];
        if (b !== a) setA.add(b);
      }
    }
  }

  const directEnemies = new Set();
  for (let i = 0; i < activeWars.length; i += 1) {
    const w = activeWars[i];
    const fa = Number(w?.factionA);
    const fb = Number(w?.factionB);
    if (!fa || !fb) continue;
    if (fa === myId) directEnemies.add(fb);
    else if (fb === myId) directEnemies.add(fa);
  }

  if (directEnemies.size === 0) {
    return { isAtWar: false, friendlyFactionIds: [], enemyFactionIds: [] };
  }

  const friendlySet = new Set([myId]);
  const myAllies = allyMap.get(myId);
  if (myAllies) {
    myAllies.forEach((allyId) => {
      if (!directEnemies.has(allyId)) {
        friendlySet.add(allyId);
      }
    });
  }

  const enemySet = new Set(directEnemies);
  directEnemies.forEach((enemyId) => {
    const enemyAllies = allyMap.get(enemyId);
    if (enemyAllies) {
      enemyAllies.forEach((ea) => {
        if (ea !== myId && !friendlySet.has(ea)) {
          enemySet.add(ea);
        }
      });
    }
  });

  directEnemies.forEach((eid) => friendlySet.delete(eid));
  enemySet.delete(myId);

  return {
    isAtWar: true,
    friendlyFactionIds: [...friendlySet],
    enemyFactionIds: [...enemySet],
  };
}
