/*
 * Pure geometry and tile-selection helpers for strict 2:1 (1:2 H:W)
 * canvas area snapshots (min 1000x500) and interactive canvas map selectors.
 */

export const MIN_SNAPSHOT_WIDTH = 1000;
export const MIN_SNAPSHOT_HEIGHT = 500;
export const MAX_SNAPSHOT_WIDTH = 1600;
export const MAX_SNAPSHOT_HEIGHT = 800;
export const TILE_PIXEL_SIZE = 256;

export function getMaxTileZoomLevel(canvasSize) {
  const safeSize = Math.max(TILE_PIXEL_SIZE, Number(canvasSize) || TILE_PIXEL_SIZE);
  return Math.max(0, Math.round(Math.log2(safeSize / TILE_PIXEL_SIZE)));
}

/**
 * Computes a strict 2:1 (width === 2 * height) world capture box centered on
 * the active zone bounds, guaranteeing:
 * - World capture region is at least 1000x500 canvas pixels (or clamped to
 *   the largest 2:1 region that fits inside smaller canvases like 512x512).
 * - Output image resolution is always >= 1000px wide and >= 500px tall with
 *   exact 2:1 aspect ratio (outW === outH * 2).
 */
export function computeStrictTwoToOneBox(bounds, canvasSize = 65536) {
  const safeCanvasSize = Math.max(TILE_PIXEL_SIZE, Number(canvasSize) || 65536);
  const half = safeCanvasSize / 2;

  const rawMinX = Number.isFinite(bounds?.minX) ? bounds.minX : (Number(bounds?.x) || 0) - 16;
  const rawMaxX = Number.isFinite(bounds?.maxX) ? bounds.maxX : (Number(bounds?.x) || 0) + 16;
  const rawMinY = Number.isFinite(bounds?.minY) ? bounds.minY : (Number(bounds?.y) || 0) - 16;
  const rawMaxY = Number.isFinite(bounds?.maxY) ? bounds.maxY : (Number(bounds?.y) || 0) + 16;

  const minX = Math.min(rawMinX, rawMaxX);
  const maxX = Math.max(rawMinX, rawMaxX);
  const minY = Math.min(rawMinY, rawMaxY);
  const maxY = Math.max(rawMinY, rawMaxY);

  const zoneW = Math.max(1, maxX - minX + 1);
  const zoneH = Math.max(1, maxY - minY + 1);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  // Largest even 2:1 width that fits inside the canvas
  const maxWorldW = Math.max(2, Math.floor(safeCanvasSize / 2) * 2);
  const minWorldW = Math.min(MIN_SNAPSHOT_WIDTH, maxWorldW);

  // Add breathing room around the active battle and enforce strict 2:1
  const paddedZoneW = zoneW * 1.4;
  const paddedZoneH = zoneH * 1.4;
  let worldW = Math.max(minWorldW, paddedZoneW, paddedZoneH * 2);
  worldW = Math.min(maxWorldW, Math.ceil(worldW / 2) * 2);
  const worldH = worldW / 2;

  let wx1 = Math.round(centerX - worldW / 2);
  let wy1 = Math.round(centerY - worldH / 2);

  if (wx1 < -half) wx1 = -half;
  if (wx1 + worldW > half) wx1 = half - worldW;
  if (wy1 < -half) wy1 = -half;
  if (wy1 + worldH > half) wy1 = half - worldH;

  const wx2 = wx1 + worldW;
  const wy2 = wy1 + worldH;

  // Guarantee output PNG is always at least 1000x500 with strict 2:1 ratio
  const clampedOutW = Math.max(
    MIN_SNAPSHOT_WIDTH,
    Math.min(MAX_SNAPSHOT_WIDTH, Math.round(worldW / 2) * 2),
  );
  const outW = clampedOutW % 2 === 0 ? clampedOutW : clampedOutW + 1;
  const outH = outW / 2;

  return {
    wx1,
    wy1,
    wx2,
    wy2,
    worldW,
    worldH,
    outW,
    outH,
    centerX: (wx1 + wx2) / 2,
    centerY: (wy1 + wy2) / 2,
  };
}

/**
 * Picks the optimal pre-rendered WebP tile zoom level (0 .. maxTiledZoom - 1)
 * for covering a given world span on a canvas of targetPixels width.
 */
export function selectTileZoomForSpan(worldSpanW, canvasSize = 65536, targetPixels = 1000) {
  const safeCanvasSize = Math.max(TILE_PIXEL_SIZE, Number(canvasSize) || 65536);
  const maxZoom = getMaxTileZoomLevel(safeCanvasSize);
  const maxWebpZoom = Math.max(0, maxZoom - 1);
  if (maxWebpZoom === 0) return 0;

  const desiredWorldPerPixel = Math.max(0.25, (Number(worldSpanW) || 1000) / Math.max(1, targetPixels));
  let chosen = 0;
  for (let z = 0; z <= maxWebpZoom; z += 1) {
    const tilesPerSide = 2 ** z;
    const tileWorldSize = safeCanvasSize / tilesPerSide;
    const worldPerTilePixel = tileWorldSize / TILE_PIXEL_SIZE;
    chosen = z;
    if (worldPerTilePixel <= desiredWorldPerPixel) {
      break;
    }
  }
  return chosen;
}

/**
 * Computes the list of tile indices intersecting [wx1, wx2] x [wy1, wy2] at zoom level z.
 */
export function getIntersectingTiles(wx1, wy1, wx2, wy2, canvasSize, zoom) {
  const safeCanvasSize = Math.max(TILE_PIXEL_SIZE, Number(canvasSize) || 65536);
  const half = safeCanvasSize / 2;
  const tilesPerSide = 2 ** Math.max(0, zoom);
  const tileWorldSize = safeCanvasSize / tilesPerSide;

  const txMin = Math.max(0, Math.min(tilesPerSide - 1, Math.floor((wx1 + half) / tileWorldSize)));
  const txMax = Math.max(0, Math.min(tilesPerSide - 1, Math.floor((wx2 - 0.001 + half) / tileWorldSize)));
  const tyMin = Math.max(0, Math.min(tilesPerSide - 1, Math.floor((wy1 + half) / tileWorldSize)));
  const tyMax = Math.max(0, Math.min(tilesPerSide - 1, Math.floor((wy2 - 0.001 + half) / tileWorldSize)));

  const tiles = [];
  for (let ty = tyMin; ty <= tyMax; ty += 1) {
    for (let tx = txMin; tx <= txMax; tx += 1) {
      tiles.push({
        tx,
        ty,
        worldX: tx * tileWorldSize - half,
        worldY: ty * tileWorldSize - half,
        tileWorldSize,
      });
    }
  }
  return tiles;
}
