/*
 * Pure helpers for brush same-color filtering and optimistic rollback.
 * Ensures brushes never charge cooldown for pixels that already match the
 * target color, and ensures rejected brush pixels roll back cleanly in reverse
 * order without leaving phantom pixels on the canvas.
 */

export function isSameBrushPixelColor(
  existingColor,
  targetColor,
  clrIgnore = 0,
  palette = null,
) {
  if (existingColor === targetColor) {
    return true;
  }
  if (
    palette?.rgb
    && existingColor !== null
    && existingColor !== undefined
    && targetColor !== null
    && targetColor !== undefined
    && existingColor >= 0
    && targetColor >= 0
  ) {
    const existingOffset = existingColor * 3;
    const targetOffset = targetColor * 3;
    if (
      existingOffset + 2 < palette.rgb.length
      && targetOffset + 2 < palette.rgb.length
      && palette.rgb[existingOffset] === palette.rgb[targetOffset]
      && palette.rgb[existingOffset + 1] === palette.rgb[targetOffset + 1]
      && palette.rgb[existingOffset + 2] === palette.rgb[targetOffset + 2]
    ) {
      return true;
    }
    if (typeof palette.getIndexOfColor === 'function') {
      if (
        targetColor < clrIgnore
        && targetOffset + 2 < palette.rgb.length
      ) {
        const r = palette.rgb[targetOffset];
        const g = palette.rgb[targetOffset + 1];
        const b = palette.rgb[targetOffset + 2];
        if (palette.getIndexOfColor(r, g, b) === existingColor) {
          return true;
        }
      }
      if (
        existingColor < clrIgnore
        && existingOffset + 2 < palette.rgb.length
      ) {
        const r = palette.rgb[existingOffset];
        const g = palette.rgb[existingOffset + 1];
        const b = palette.rgb[existingOffset + 2];
        if (palette.getIndexOfColor(r, g, b) === targetColor) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Builds a lookup array mapping each palette index to an alternative index
 * sharing the exact same RGB triple (or `-1` if unique).
 * Used on the server so painting a duplicate visual color (e.g. ocean blue
 * index 24 onto unset ocean index 0, both [202, 227, 255]) is treated as a
 * same-color no-op with 0ms cooldown and 0 rank increment.
 */
export function buildEquivalentColorLookup(colors) {
  if (!Array.isArray(colors) || colors.length === 0) {
    return [];
  }
  const byRgb = new Map();
  for (let idx = 0; idx < colors.length; idx += 1) {
    const entry = colors[idx];
    if (!Array.isArray(entry) || entry.length < 3) continue;
    const key = `${entry[0]},${entry[1]},${entry[2]}`;
    let group = byRgb.get(key);
    if (!group) {
      group = [];
      byRgb.set(key, group);
    }
    group.push(idx);
  }
  const lookup = new Array(colors.length).fill(-1);
  for (const group of byRgb.values()) {
    if (group.length < 2) continue;
    // Map each index in the duplicate RGB group to the other equivalent index
    // (preferring the lowest/unset index for placed colors and vice versa).
    const canonical = group[0];
    const placedAlias = group[group.length - 1];
    for (let i = 0; i < group.length; i += 1) {
      const idx = group[i];
      lookup[idx] = idx === canonical ? placedAlias : canonical;
    }
  }
  return lookup;
}

/**
 * Filters a solid-color brush stamp to ONLY pixels whose current canvas color
 * differs from `selectedColor`, encoding them into the existing 13-byte mask +
 * 100-byte color buffer used by `PIXEL_TEMPLATE_BRUSH_BATCH_OP`.
 *
 * Returns `null` if every pixel in the brush area already has `selectedColor`.
 */
export function buildFilteredColorBrushStamp({
  brushCells,
  brushColors = null,
  getPixelColor = null,
  centerX,
  centerY,
  brushSize,
  selectedColor,
  clrIgnore = 0,
  palette = null,
}) {
  if (!Array.isArray(brushCells) || brushCells.length === 0) {
    return null;
  }

  const templateColors = new Uint8Array(100);
  const templateMask = new Uint8Array(13);
  const brushPixels = [];
  const radius = Math.floor(brushSize / 2);

  for (let index = 0; index < brushCells.length; index += 1) {
    const [pixelI, pixelJ, pixelOffset, pixelX, pixelY] = brushCells[index];
    let existingColor = null;
    if (brushColors) {
      existingColor = brushColors[index];
    } else if (typeof getPixelColor === 'function') {
      existingColor = getPixelColor(pixelX, pixelY);
    }

    if (
      existingColor !== null
      && existingColor !== undefined
      && isSameBrushPixelColor(existingColor, selectedColor, clrIgnore, palette)
    ) {
      continue;
    }

    const templateSlot = (pixelY - centerY + radius) * brushSize
      + (pixelX - centerX + radius);
    if (templateSlot < 0 || templateSlot >= brushSize * brushSize || templateSlot >= 100) {
      continue;
    }

    templateColors[templateSlot] = selectedColor;
    templateMask[templateSlot >> 3] |= 1 << (templateSlot & 7);
    brushPixels.push([
      pixelI,
      pixelJ,
      pixelOffset,
      existingColor,
      selectedColor,
    ]);
  }

  if (brushPixels.length === 0) {
    return null;
  }

  return {
    brushPixels,
    templateColors,
    templateMask,
  };
}

/**
 * Splits a 13x13 brush stroke centered at `(centerX, centerY)` into up to 4
 * non-overlapping masked 7x7 stamps (49 + 42 + 42 + 36 = 169 pixels total).
 * Each quadrant stays well under the 100-pixel Lua/packet cap and uses the
 * exact existing 13-byte mask / 100-byte color format.
 */
export function buildTiled13x13BrushStamps({
  canvasSize,
  centerX,
  centerY,
  getChunkOfPixel,
  getOffsetOfPixel,
  getTargetAndExistingColor,
  clrIgnore = 0,
  palette = null,
}) {
  const minCoord = -canvasSize / 2;
  const maxCoord = canvasSize / 2;
  const subSize = 7;
  const subRadius = 3;

  // Four disjoint quadrants covering dx in [-6, 6] and dy in [-6, 6]:
  // Q1: dx [-6..0], dy [-6..0] centered at (cx-3, cy-3) -> 7x7 = 49px
  // Q2: dx [1..6],  dy [-6..0] centered at (cx+3, cy-3) -> 6x7 = 42px
  // Q3: dx [-6..0], dy [1..6]  centered at (cx-3, cy+3) -> 7x6 = 42px
  // Q4: dx [1..6],  dy [1..6]  centered at (cx+3, cy+3) -> 6x6 = 36px
  const quadrants = [
    { qx: centerX - 3, qy: centerY - 3, minDx: -6, maxDx: 0, minDy: -6, maxDy: 0 },
    { qx: centerX + 3, qy: centerY - 3, minDx: 1, maxDx: 6, minDy: -6, maxDy: 0 },
    { qx: centerX - 3, qy: centerY + 3, minDx: -6, maxDx: 0, minDy: 1, maxDy: 6 },
    { qx: centerX + 3, qy: centerY + 3, minDx: 1, maxDx: 6, minDy: 1, maxDy: 6 },
  ];

  const stamps = [];
  for (let q = 0; q < quadrants.length; q += 1) {
    const quad = quadrants[q];
    const clampedQx = Math.max(minCoord, Math.min(maxCoord - 1, quad.qx));
    const clampedQy = Math.max(minCoord, Math.min(maxCoord - 1, quad.qy));
    const templateColors = new Uint8Array(100);
    const templateMask = new Uint8Array(13);
    const brushPixels = [];

    for (let dy = quad.minDy; dy <= quad.maxDy; dy += 1) {
      const py = centerY + dy;
      if (py < minCoord || py >= maxCoord) continue;
      for (let dx = quad.minDx; dx <= quad.maxDx; dx += 1) {
        const px = centerX + dx;
        if (px < minCoord || px >= maxCoord) continue;
        const localX = px - clampedQx + subRadius;
        const localY = py - clampedQy + subRadius;
        if (localX < 0 || localX >= subSize || localY < 0 || localY >= subSize) {
          continue;
        }
        const resolved = getTargetAndExistingColor(px, py);
        if (!resolved || resolved.targetColor === null || resolved.targetColor === undefined) {
          continue;
        }
        const { targetColor, existingColor } = resolved;
        if (
          existingColor !== null
          && existingColor !== undefined
          && isSameBrushPixelColor(existingColor, targetColor, clrIgnore, palette)
        ) {
          continue;
        }
        const slot = localY * subSize + localX;
        templateColors[slot] = targetColor;
        templateMask[slot >> 3] |= 1 << (slot & 7);
        const [pixelI, pixelJ] = getChunkOfPixel(canvasSize, px, py);
        const pixelOffset = getOffsetOfPixel(canvasSize, px, py);
        brushPixels.push([pixelI, pixelJ, pixelOffset, existingColor, targetColor]);
      }
    }

    if (brushPixels.length > 0) {
      const [ci, cj] = getChunkOfPixel(canvasSize, clampedQx, clampedQy);
      const centerOffset = getOffsetOfPixel(canvasSize, clampedQx, clampedQy);
      stamps.push({
        i: ci,
        j: cj,
        offset: centerOffset,
        size: subSize,
        brushPixels,
        templateColors,
        templateMask,
      });
    }
  }

  return stamps;
}

/**
 * Computes the rollback plan when a pixel or brush request is rejected or
 * partially accepted (`pxlCnt < pixelLocations.length`).
 *
 * - Searches for the first rejected pixel in `clientPredictions`, falling back
 *   to any subsequent rejected pixel if the first one was already cleared by an
 *   incoming WebSocket broadcast.
 * - Walks predictions in reverse order from the tail down to `spliceIndex`,
 *   ensuring overlapping stamps restore the earliest (true pre-stroke) color.
 */
export function resolveBrushRevertPlan(
  clientPredictions,
  pixelLocations,
  pxlCnt = 0,
) {
  if (
    !Array.isArray(clientPredictions)
    || clientPredictions.length === 0
    || !Array.isArray(pixelLocations)
    || pxlCnt >= pixelLocations.length
  ) {
    return {
      spliceIndex: clientPredictions?.length || 0,
      restoredPixels: [],
    };
  }

  const rejectedSet = new Set();
  const [firstI, firstJ, firstOffset] = pixelLocations[pxlCnt];
  for (let k = pxlCnt; k < pixelLocations.length; k += 1) {
    const [rI, rJ, rOffset] = pixelLocations[k];
    rejectedSet.add(`${rI}:${rJ}:${rOffset}`);
  }

  let spliceIndex = -1;
  let fallbackIndex = -1;
  for (let p = 0; p < clientPredictions.length; p += 1) {
    const predPxl = clientPredictions[p];
    if (
      predPxl[0] === firstI
      && predPxl[1] === firstJ
      && predPxl[2] === firstOffset
    ) {
      spliceIndex = p;
      break;
    }
    if (
      fallbackIndex === -1
      && rejectedSet.has(`${predPxl[0]}:${predPxl[1]}:${predPxl[2]}`)
    ) {
      fallbackIndex = p;
    }
  }

  if (spliceIndex === -1) {
    spliceIndex = fallbackIndex;
  }

  if (spliceIndex === -1) {
    return {
      spliceIndex: clientPredictions.length,
      restoredPixels: [],
    };
  }

  // Walk in reverse so the earliest prediction for each coordinate wins
  // when multiple overlapping brush stamps are rolled back together.
  const earliestColorByKey = new Map();
  for (let p = clientPredictions.length - 1; p >= spliceIndex; p -= 1) {
    const [i, j, offset, oldColor] = clientPredictions[p];
    earliestColorByKey.set(`${i}:${j}:${offset}`, [i, j, offset, oldColor]);
  }

  return {
    spliceIndex,
    restoredPixels: Array.from(earliestColorByKey.values()),
  };
}

/**
 * Pure JS reference implementation matching `placePixelBrush.lua` semantics
 * for fast deterministic unit testing of server-side brush cooldown math.
 */
export function evaluateBrushCooldownBatch({
  points,
  canvasMap,
  initialCd = 0,
  cdIfNull = 0,
  cds = 60000,
  cli = 1,
  blankColorIndex = 1,
  bcd = 500,
  pcd = 1000,
  canSkipBlankCooldown = false,
  canSkipPixelCooldown = false,
  equivColorLookup = null,
}) {
  const existingCd = initialCd > 0 ? initialCd : 0;
  let cd = initialCd >= 0 ? initialCd : cdIfNull;
  let pxlcd = 0;
  let processedCnt = 0;
  let changedCnt = 0;
  let retCode = 0;
  let limitHit = false;
  let remainingCd = 0;
  const seen = new Map();

  for (let idx = 0; idx < points.length; idx += 1) {
    const { key, offset, color } = points[idx];
    const equivColor = equivColorLookup?.[color] ?? -1;
    const cellKey = `${key}:${offset}`;
    let sclr;
    if (seen.has(cellKey)) {
      sclr = seen.get(cellKey);
    } else {
      sclr = canvasMap.get(cellKey) ?? 0;
    }

    if (sclr >= 128) {
      retCode = 8;
      break;
    }

    if (sclr === color || (equivColor >= 0 && sclr === equivColor)) {
      processedCnt += 1;
      continue;
    }

    let canSkipCooldown = canSkipBlankCooldown;
    let pixelCooldown = bcd;
    if (sclr >= cli && sclr !== blankColorIndex) {
      pixelCooldown = pcd;
      canSkipCooldown = canSkipPixelCooldown;
    }
    if (pixelCooldown === 0 && !canSkipCooldown) {
      retCode = 5;
      break;
    }
    if (cd + pixelCooldown > cds) {
      retCode = 9;
      limitHit = true;
      remainingCd = Math.max(0, cds - cd);
      break;
    }

    cd += pixelCooldown;
    pxlcd = pixelCooldown;
    seen.set(cellKey, color);
    changedCnt += 1;
    processedCnt += 1;
  }

  return {
    retCode,
    processedCnt,
    cd: changedCnt > 0 ? cd : existingCd,
    pxlcd: limitHit ? remainingCd : pxlcd,
    changedCnt,
  };
}
