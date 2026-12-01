/*
 * Pure war-territory controlled-region extraction and war-side classification.
 *
 * Rules:
 * - A faction controls a template pixel iff the live canvas pixel matches the
 *   faction's loaded active template color at that coordinate.
 * - Contiguous (4-connected) regions of matched pixels strictly larger than
 *   MIN_CONTROLLED_REGION_PIXELS (2000) qualify for an exterior shape halo.
 * - Regions do not need to be rectangular or a single connected landmass.
 * - Friendly (Blue) side = own faction + active Union, Coalition, and
 *   Bilateral allies (excluding direct war enemies).
 * - Enemy (Red) side = direct war enemies + their active Union, Coalition,
 *   and Bilateral allies (excluding own faction and direct friendly allies).
 */

export const MIN_CONTROLLED_REGION_PIXELS = 2000;
export const MAX_TRANSPORT_MASK_DIM = 1024;
export const MIN_HALO_HOLE_PIXELS = 50;

/**
 * Finds all 4-connected components of `1`s in `matchedMask` (Uint8Array of
 * length `width * height`) whose pixel count is strictly greater than
 * `minPixels` (> 2000 by default), and returns a tight-cropped binary mask
 * containing ONLY those qualifying regions.
 *
 * Returns `null` if no contiguous region exceeds `minPixels`.
 */
export function extractControlledRegionsMask(
  matchedMask,
  width,
  height,
  minPixels = MIN_CONTROLLED_REGION_PIXELS,
) {
  const w = Math.floor(Number(width) || 0);
  const h = Math.floor(Number(height) || 0);
  if (w <= 0 || h <= 0 || !matchedMask || matchedMask.length < w * h) {
    return null;
  }

  const total = w * h;
  const threshold = Math.max(0, Math.floor(Number(minPixels) || 0));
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

      // 4-connected neighbors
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
  const keptMask = new Uint8Array(cropW * cropH);
  for (let cy = 0; cy < cropH; cy += 1) {
    const srcRow = (globalMinY + cy) * w + globalMinX;
    const dstRow = cy * cropW;
    keptMask.set(keptFull.subarray(srcRow, srcRow + cropW), dstRow);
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
 * Fills any 4-connected interior hole (not touching the mask outer boundary)
 * whose pixel count is <= `minHolePixels` (default 50). Only contiguous gaps
 * strictly larger than 50 pixels remain open in the halo silhouette.
 */
export function fillSmallMaskHoles(
  mask,
  width,
  height,
  minHolePixels = MIN_HALO_HOLE_PIXELS,
) {
  const w = Math.floor(Number(width) || 0);
  const h = Math.floor(Number(height) || 0);
  if (w <= 2 || h <= 2 || !mask || mask.length < w * h) {
    return mask ? new Uint8Array(mask) : new Uint8Array(0);
  }

  const total = w * h;
  const threshold = Math.max(0, Math.floor(Number(minHolePixels) || 0));
  const out = new Uint8Array(mask.subarray(0, total));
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

      if (x === 0 || x === w - 1 || y === 0 || y === h - 1) {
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

    if (!touchesBorder && tail <= threshold) {
      for (let i = 0; i < tail; i += 1) {
        out[queue[i]] = 1;
      }
    }
  }

  return out;
}

/**
 * Applies a gentle single-pass majority filter to soften 1px jagged notches
 * and isolated 1px spikes without altering large contours or >50px gaps.
 */
export function smoothHaloMask(mask, width, height) {
  const w = Math.floor(Number(width) || 0);
  const h = Math.floor(Number(height) || 0);
  if (w <= 2 || h <= 2 || !mask || mask.length < w * h) {
    return mask ? new Uint8Array(mask) : new Uint8Array(0);
  }

  const total = w * h;
  const out = new Uint8Array(mask.subarray(0, total));

  for (let y = 1; y < h - 1; y += 1) {
    const row = y * w;
    for (let x = 1; x < w - 1; x += 1) {
      const idx = row + x;
      const neighbors = (
        mask[idx - 1]
        + mask[idx + 1]
        + mask[idx - w]
        + mask[idx + w]
      );
      if (mask[idx] === 0 && neighbors >= 3) {
        out[idx] = 1;
      } else if (mask[idx] === 1 && neighbors <= 1) {
        out[idx] = 0;
      }
    }
  }

  return out;
}

/**
 * Prepares a smoothed territory silhouette for halo rendering:
 * 1) Fills interior gaps <= 50 contiguous pixels.
 * 2) Softens 1px jagged border noise for a cleaner organic glow.
 */
export function prepareSmoothedHaloMask(
  mask,
  width,
  height,
  minHolePixels = MIN_HALO_HOLE_PIXELS,
) {
  const filled = fillSmallMaskHoles(mask, width, height, minHolePixels);
  return smoothHaloMask(filled, width, height);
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

  // Build alliance adjacency graph across all active Unions, Coalitions, and Bilateral Pacts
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

  // Collect direct war enemies of my faction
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

  // Also include other factions that are directly fighting against the same directEnemies
  // AND share an alliance with any friendly faction (handled above via allyMap).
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

  // Safety guarantee: direct enemies never appear on friendly side
  directEnemies.forEach((eid) => friendlySet.delete(eid));
  enemySet.delete(myId);

  return {
    isAtWar: true,
    friendlyFactionIds: [...friendlySet],
    enemyFactionIds: [...enemySet],
  };
}
