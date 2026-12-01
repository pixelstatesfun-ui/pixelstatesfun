/*
 * Server-side pixel-accurate war territory mask builder.
 * Compares each warring faction's active uploaded template against live canvas
 * chunks in Redis, extracts contiguous (> 2,000 px) correctly painted regions,
 * gently smooths tiny perimeter cracks, fills enclosed holes < 50 px, and
 * encodes a compact 2-color transparent PNG silhouette.
 *
 * Caching & load protection:
 * - Long 90s TTL cache (`RESULT_CACHE_TTL_MS`) so chaotic combat fronts never
 *   hammer Redis or sharp with constant recomputations.
 * - Per-key in-flight promise deduplication so concurrent requests share one
 *   computation when a cache entry expires.
 * - Exposes cached binary hit-masks via `getControlledTerritoriesForFactions`
 *   for O(1) RAM enemy-territory checks during Active War pixel tracking.
 */

import path from 'path';
import { readFile } from 'fs/promises';
import sharp from 'sharp';

import canvases from './canvases.js';
import Palette from './Palette.js';
import { TILE_SIZE } from './constants.js';
import { getChunkOfPixel } from './utils.js';
import pool from '../data/sql/mariadb.js';
import RedisCanvas from '../data/redis/RedisCanvas.js';
import { FACTION_TEMPLATES_DIR } from '../utils/factionFiles.js';
import {
  DEFAULT_SMOOTH_RADIUS,
  MAX_TRANSPORT_MASK_DIM,
  MIN_CONTROLLED_REGION_PIXELS,
  MIN_HOLE_PIXELS,
  downsampleMaskForTransport,
  extractControlledRegionsMask,
} from '../utils/warTerritoryMask.js';

export const RESULT_CACHE_TTL_MS = 90_000;
const FACTION_TPL_QUERY_TTL_MS = 45_000;
const MAX_RESULT_CACHE = 300;
const MAX_TEMPLATE_INDEX_CACHE = 200;
const MAX_FACTION_TPL_CACHE = 300;
const MAX_CHUNKS_PER_TEMPLATE = 196;

const paletteCache = new Map();
const templateIndexCache = new Map();
const territoryResultCache = new Map();
const inFlightComputations = new Map();
const factionTemplatesCache = new Map();

function getCanvasPalette(canvasId) {
  const id = Number(canvasId);
  if (paletteCache.has(id)) return paletteCache.get(id);
  const canvas = canvases[id];
  if (!canvas?.colors) return null;
  const pal = new Palette(canvas.colors);
  paletteCache.set(id, pal);
  return pal;
}

function setBoundedCache(map, key, value, maxSize) {
  if (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, value);
}

/**
 * Loads a faction template image from disk and quantizes each opaque pixel to
 * the canvas's palette index (0..63; 255 = transparent). Cached per template.
 */
async function getTemplatePaletteMap(canvasId, templateId, fileName) {
  if (!fileName) return null;
  const safeName = path.basename(fileName);
  const cacheKey = `${canvasId}:${templateId}:${safeName}`;
  if (templateIndexCache.has(cacheKey)) {
    return templateIndexCache.get(cacheKey);
  }

  const palette = getCanvasPalette(canvasId);
  if (!palette) return null;

  try {
    const imagePath = path.join(FACTION_TEMPLATES_DIR, safeName);
    const rawBuf = await readFile(imagePath);
    const { data, info } = await sharp(rawBuf)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const width = info.width || 0;
    const height = info.height || 0;
    if (width <= 0 || height <= 0) return null;

    const total = width * height;
    const indices = new Uint8Array(total);
    const rgbMemo = new Map();
    let opaqueCount = 0;

    for (let i = 0; i < total; i += 1) {
      const off = i * 4;
      const alpha = data[off + 3];
      if (alpha < 128) {
        indices[i] = 255;
      } else {
        opaqueCount += 1;
        const r = data[off];
        const g = data[off + 1];
        const b = data[off + 2];
        const key = (r << 16) | (g << 8) | b;
        let idx = rgbMemo.get(key);
        if (idx === undefined) {
          idx = palette.getClosestIndexOfColor(r, g, b) & 0x3F;
          rgbMemo.set(key, idx);
        }
        indices[i] = idx;
      }
    }

    const parsed = { width, height, indices, opaqueCount };
    setBoundedCache(templateIndexCache, cacheKey, parsed, MAX_TEMPLATE_INDEX_CACHE);
    return parsed;
  } catch {
    return null;
  }
}

async function computeTerritoryEntryInternal(tpl, canvasId, cacheKey) {
  const canvas = canvases[canvasId];
  const now = Date.now();
  const tplId = Number(tpl.id);
  const fid = Number(tpl.factionId);
  const tx = Number(tpl.x) || 0;
  const ty = Number(tpl.y) || 0;

  const tplMap = await getTemplatePaletteMap(canvasId, tplId, tpl.fileName);
  if (!tplMap || tplMap.opaqueCount <= MIN_CONTROLLED_REGION_PIXELS) {
    const empty = { expiresAt: now + RESULT_CACHE_TTL_MS, publicValue: null, hitMask: null };
    setBoundedCache(territoryResultCache, cacheKey, empty, MAX_RESULT_CACHE);
    return empty;
  }

  const { width, height, indices } = tplMap;
  const size = canvas.size || 65536;
  const canvasMinXY = -(size / 2);
  const expectedChunkLen = TILE_SIZE * TILE_SIZE;

  const [ucx, ucy] = getChunkOfPixel(size, tx, ty);
  const [lcx, lcy] = getChunkOfPixel(size, tx + width - 1, ty + height - 1);

  const chunkCols = Math.max(0, lcx - ucx + 1);
  const chunkRows = Math.max(0, lcy - ucy + 1);
  if (chunkCols * chunkRows > MAX_CHUNKS_PER_TEMPLATE) {
    const empty = { expiresAt: now + RESULT_CACHE_TTL_MS, publicValue: null, hitMask: null };
    setBoundedCache(territoryResultCache, cacheKey, empty, MAX_RESULT_CACHE);
    return empty;
  }

  const matchedMask = new Uint8Array(width * height);
  const chunkCoords = [];
  for (let cx = ucx; cx <= lcx; cx += 1) {
    for (let cy = ucy; cy <= lcy; cy += 1) {
      chunkCoords.push([cx, cy]);
    }
  }

  const chunks = await Promise.all(
    chunkCoords.map(([cx, cy]) => RedisCanvas.getChunk(canvasId, cx, cy, expectedChunkLen)
      .catch(() => null)),
  );

  for (let c = 0; c < chunkCoords.length; c += 1) {
    const rawChunk = chunks[c];
    if (!rawChunk || !rawChunk.length) continue;
    const chunk = new Uint8Array(rawChunk.buffer, rawChunk.byteOffset, rawChunk.byteLength);
    const [cx, cy] = chunkCoords[c];
    const chunkWorldX = cx * TILE_SIZE + canvasMinXY;
    const chunkWorldY = cy * TILE_SIZE + canvasMinXY;

    const overlapStartX = Math.max(tx, chunkWorldX);
    const overlapEndX = Math.min(tx + width, chunkWorldX + TILE_SIZE);
    const overlapStartY = Math.max(ty, chunkWorldY);
    const overlapEndY = Math.min(ty + height, chunkWorldY + TILE_SIZE);

    for (let wy = overlapStartY; wy < overlapEndY; wy += 1) {
      const ly = wy - ty;
      const py = wy - chunkWorldY;
      const tplRow = ly * width;
      const chkRow = py * TILE_SIZE;
      for (let wx = overlapStartX; wx < overlapEndX; wx += 1) {
        const lx = wx - tx;
        const tplIdx = tplRow + lx;
        const expectedColor = indices[tplIdx];
        if (expectedColor === 255) continue;
        const px = wx - chunkWorldX;
        const canvasColor = chunk[chkRow + px] & 0x3F;
        if (canvasColor === expectedColor) {
          matchedMask[tplIdx] = 1;
        }
      }
    }
  }

  const extracted = extractControlledRegionsMask(
    matchedMask,
    width,
    height,
    MIN_CONTROLLED_REGION_PIXELS,
    {
      minHolePixels: MIN_HOLE_PIXELS,
      smoothRadius: DEFAULT_SMOOTH_RADIUS,
    },
  );

  if (!extracted) {
    const empty = { expiresAt: now + RESULT_CACHE_TTL_MS, publicValue: null, hitMask: null };
    setBoundedCache(territoryResultCache, cacheKey, empty, MAX_RESULT_CACHE);
    return empty;
  }

  const transport = downsampleMaskForTransport(
    extracted.keptMask,
    extracted.bbox.width,
    extracted.bbox.height,
    MAX_TRANSPORT_MASK_DIM,
  );

  // Encode compact 2-color transparent RGBA PNG (white = controlled, alpha 0 = empty)
  const rgba = Buffer.alloc(transport.width * transport.height * 4);
  const tMask = transport.mask;
  for (let i = 0; i < tMask.length; i += 1) {
    if (tMask[i] === 1) {
      const off = i * 4;
      rgba[off] = 255;
      rgba[off + 1] = 255;
      rgba[off + 2] = 255;
      rgba[off + 3] = 255;
    }
  }

  let maskDataUrl = null;
  try {
    const pngBuf = await sharp(rgba, {
      raw: { width: transport.width, height: transport.height, channels: 4 },
    })
      .png({ compressionLevel: 9, palette: true, colours: 2 })
      .toBuffer();
    maskDataUrl = `data:image/png;base64,${pngBuf.toString('base64')}`;
  } catch {
    maskDataUrl = null;
  }

  const worldX = tx + extracted.bbox.offsetX;
  const worldY = ty + extracted.bbox.offsetY;
  const hitMask = {
    factionId: fid,
    x: worldX,
    y: worldY,
    width: extracted.bbox.width,
    height: extracted.bbox.height,
    maskWidth: transport.width,
    maskHeight: transport.height,
    mask: transport.mask,
  };

  let publicValue = null;
  if (maskDataUrl) {
    publicValue = {
      id: tplId,
      factionId: fid,
      tag: tpl.tag || '',
      name: tpl.name || '',
      canvasId: Number(canvasId),
      x: worldX,
      y: worldY,
      width: extracted.bbox.width,
      height: extracted.bbox.height,
      maskDataUrl,
      totalMatchedPixels: extracted.totalMatchedPixels,
      regionCount: extracted.regions.length,
    };
  }

  const entry = {
    expiresAt: now + RESULT_CACHE_TTL_MS,
    publicValue,
    hitMask,
  };
  setBoundedCache(territoryResultCache, cacheKey, entry, MAX_RESULT_CACHE);
  return entry;
}

async function getOrComputeTerritoryEntry(tpl, canvasId) {
  const canvas = canvases[canvasId];
  if (!canvas || !tpl?.fileName) return null;

  const tplId = Number(tpl.id);
  const fid = Number(tpl.factionId);
  const tx = Number(tpl.x) || 0;
  const ty = Number(tpl.y) || 0;
  const cacheKey = `${canvasId}:${fid}:${tplId}:${tx}:${ty}:${path.basename(tpl.fileName)}`;

  const now = Date.now();
  const cached = territoryResultCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  if (inFlightComputations.has(cacheKey)) {
    return inFlightComputations.get(cacheKey);
  }

  const promise = computeTerritoryEntryInternal(tpl, canvasId, cacheKey)
    .finally(() => {
      inFlightComputations.delete(cacheKey);
    });
  inFlightComputations.set(cacheKey, promise);
  return promise;
}

/**
 * Computes (with 90s TTL cache + in-flight deduplication) the client-ready
 * pixel-matched controlled regions (> 2,000 contiguous pixels, smoothed,
 * < 50px holes filled) for a single faction template on `canvasId`.
 */
export async function computeControlledTerritoryMask(tpl, canvasId) {
  const entry = await getOrComputeTerritoryEntry(tpl, canvasId);
  return entry ? entry.publicValue : null;
}

/**
 * Returns cached binary hit-masks of controlled (> 2,000px) territories on
 * `canvasId` for a list of faction IDs. Backed by the 90s territory cache +
 * 45s template metadata cache so pixel-placement war checks stay O(1) in RAM.
 */
export async function getControlledTerritoriesForFactions(canvasId, factionIds = []) {
  const cid = Number(canvasId);
  const ids = [...new Set(
    (factionIds || []).map((id) => Number(id)).filter((id) => Number.isSafeInteger(id) && id > 0),
  )];
  if (!ids.length || !canvases[cid]) return [];

  const now = Date.now();
  const missingIds = [];
  const tplRows = [];

  for (let i = 0; i < ids.length; i += 1) {
    const fid = ids[i];
    const key = `${cid}:${fid}`;
    const cached = factionTemplatesCache.get(key);
    if (cached && cached.expiresAt > now) {
      for (let j = 0; j < cached.rows.length; j += 1) {
        tplRows.push(cached.rows[j]);
      }
    } else {
      missingIds.push(fid);
    }
  }

  if (missingIds.length > 0) {
    try {
      const rows = await pool.query(
        'SELECT ft.id, ft.factionId, ft.fileName, ft.canvasId, ft.x, ft.y '
        + 'FROM FactionTemplates ft '
        + 'WHERE ft.factionId IN (?) AND ft.canvasId = ? AND ft.isActive = 1 '
        + 'AND ft.fileName IS NOT NULL',
        [missingIds, cid],
      );
      const grouped = new Map();
      missingIds.forEach((fid) => grouped.set(fid, []));
      for (let i = 0; i < rows.length; i += 1) {
        const row = rows[i];
        const fid = Number(row.factionId);
        if (!grouped.has(fid)) grouped.set(fid, []);
        grouped.get(fid).push(row);
        tplRows.push(row);
      }
      grouped.forEach((list, fid) => {
        setBoundedCache(
          factionTemplatesCache,
          `${cid}:${fid}`,
          { expiresAt: now + FACTION_TPL_QUERY_TTL_MS, rows: list },
          MAX_FACTION_TPL_CACHE,
        );
      });
    } catch {
      // Non-fatal DB error while loading enemy templates
    }
  }

  if (!tplRows.length) return [];

  const entries = await Promise.all(
    tplRows.map((row) => getOrComputeTerritoryEntry(row, cid).catch(() => null)),
  );

  const hitMasks = [];
  for (let i = 0; i < entries.length; i += 1) {
    const hm = entries[i]?.hitMask;
    if (hm) hitMasks.push(hm);
  }
  return hitMasks;
}
