/*
 * Server-side pixel-accurate war territory mask builder & spatial hit-mask cache.
 * Compares each warring faction's active uploaded template against live canvas
 * chunks in Redis, extracts contiguous (> 2,000 px) correctly painted regions,
 * fills interior gaps <= 50 px and smooths jagged 1px noise, and caches compact
 * PNG silhouettes + spatial hit-masks with longer TTLs (especially in combat).
 */

import path from 'path';
import { readFile } from 'fs/promises';
import sharp from 'sharp';

import pool from '../data/sql/mariadb.js';
import canvases from './canvases.js';
import Palette from './Palette.js';
import { TILE_SIZE } from './constants.js';
import { getChunkOfPixel } from './utils.js';
import RedisCanvas from '../data/redis/RedisCanvas.js';
import { FACTION_TEMPLATES_DIR } from '../utils/factionFiles.js';
import {
  MAX_TRANSPORT_MASK_DIM,
  MIN_CONTROLLED_REGION_PIXELS,
  MIN_HALO_HOLE_PIXELS,
  downsampleMaskForTransport,
  extractControlledRegionsMask,
  prepareSmoothedHaloMask,
} from '../utils/warTerritoryMask.js';
import { boxesOverlap } from '../utils/warCombatRules.js';
import { createSingleFlight } from '../utils/pixelDrawReliability.js';
import {
  createBoundedByteCache,
  pruneExpiringMap,
} from '../utils/memoryBudget.js';
import { runWithConcurrencyLimit } from '../utils/serverPerf.js';

// Keep libvips/Sharp native RSS bounded outside V8 heap
sharp.cache({ memory: 32, files: 10, items: 50 });

const NORMAL_CACHE_TTL_MS = 90_000;
const COMBAT_CACHE_TTL_MS = 180_000;
const FACTION_TPL_QUERY_TTL_MS = 60_000;
const MAX_RESULT_CACHE = 120;
const MAX_TEMPLATE_INDEX_CACHE = 48;
const MAX_TEMPLATE_INDEX_BYTES = 48 * 1024 * 1024;
const MAX_FACTION_TPL_CACHE = 120;
const MAX_CHUNKS_PER_TEMPLATE = 196;

const paletteCache = new Map();
const templateIndexCache = createBoundedByteCache({
  maxEntries: MAX_TEMPLATE_INDEX_CACHE,
  maxBytes: MAX_TEMPLATE_INDEX_BYTES,
  getByteLength: (val) => val?.indices?.byteLength || 0,
});
const territoryResultCache = new Map();
const factionTemplatesCache = new Map();
const territoryComputeFlight = createSingleFlight();

function getCanvasPalette(canvasId) {
  const id = Number(canvasId);
  if (paletteCache.has(id)) return paletteCache.get(id);
  const canvas = canvases[id];
  if (!canvas?.colors) return null;
  const pal = new Palette(canvas.colors);
  paletteCache.set(id, pal);
  return pal;
}

function setBoundedCache(map, key, value, maxSize, now = Date.now()) {
  if (map.has(key)) {
    map.delete(key);
  }
  if (map.size >= maxSize) {
    pruneExpiringMap(map, now, Math.max(1, maxSize - 1));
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
    templateIndexCache.set(cacheKey, parsed);
    return parsed;
  } catch {
    return null;
  }
}

async function computeTerritoryCacheEntryUncached(
  tpl,
  canvasId,
  combatZones,
  cacheKey,
) {
  const tplId = Number(tpl.id);
  const fid = Number(tpl.factionId);
  const tx = Number(tpl.x) || 0;
  const ty = Number(tpl.y) || 0;
  const now = Date.now();
  const cached = territoryResultCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.entry;
  }

  const tplMap = await getTemplatePaletteMap(canvasId, tplId, tpl.fileName);
  if (!tplMap || tplMap.opaqueCount <= MIN_CONTROLLED_REGION_PIXELS) {
    setBoundedCache(
      territoryResultCache,
      cacheKey,
      { expiresAt: now + NORMAL_CACHE_TTL_MS, entry: null },
      MAX_RESULT_CACHE,
    );
    return null;
  }

  const canvas = canvases[canvasId];
  const { width, height, indices } = tplMap;
  const size = canvas.size || 65536;
  const canvasMinXY = -(size / 2);
  const expectedChunkLen = TILE_SIZE * TILE_SIZE;

  const [ucx, ucy] = getChunkOfPixel(size, tx, ty);
  const [lcx, lcy] = getChunkOfPixel(size, tx + width - 1, ty + height - 1);

  const chunkCols = Math.max(0, lcx - ucx + 1);
  const chunkRows = Math.max(0, lcy - ucy + 1);
  if (chunkCols * chunkRows > MAX_CHUNKS_PER_TEMPLATE) {
    setBoundedCache(
      territoryResultCache,
      cacheKey,
      { expiresAt: now + NORMAL_CACHE_TTL_MS, entry: null },
      MAX_RESULT_CACHE,
    );
    return null;
  }

  const matchedMask = new Uint8Array(width * height);
  const chunkCoords = [];
  for (let cx = ucx; cx <= lcx; cx += 1) {
    for (let cy = ucy; cy <= lcy; cy += 1) {
      chunkCoords.push([cx, cy]);
    }
  }

  const chunks = await runWithConcurrencyLimit(
    chunkCoords,
    12,
    ([cx, cy]) => RedisCanvas.getChunk(canvasId, cx, cy, expectedChunkLen)
      .catch(() => null),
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
  );

  if (!extracted) {
    setBoundedCache(
      territoryResultCache,
      cacheKey,
      { expiresAt: now + NORMAL_CACHE_TTL_MS, entry: null },
      MAX_RESULT_CACHE,
    );
    return null;
  }

  // Smooth the halo silhouette and fill interior gaps <= 50 contiguous pixels
  const smoothedMask = prepareSmoothedHaloMask(
    extracted.keptMask,
    extracted.bbox.width,
    extracted.bbox.height,
    MIN_HALO_HOLE_PIXELS,
  );

  const transport = downsampleMaskForTransport(
    smoothedMask,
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
      .png({ compressionLevel: 6, palette: true, colours: 2 })
      .toBuffer();
    maskDataUrl = `data:image/png;base64,${pngBuf.toString('base64')}`;
  } catch {
    maskDataUrl = null;
  }

  const worldX = tx + extracted.bbox.offsetX;
  const worldY = ty + extracted.bbox.offsetY;
  const worldW = extracted.bbox.width;
  const worldH = extracted.bbox.height;

  // Use a longer cache TTL when this territory overlaps an active combat zone
  // so fast-moving frontline battles do not hammer Redis / Sharp continuously.
  const territoryBox = {
    minX: worldX,
    minY: worldY,
    maxX: worldX + worldW,
    maxY: worldY + worldH,
  };
  const inActiveCombat = Array.isArray(combatZones)
    && combatZones.some((cz) => boxesOverlap(territoryBox, cz, 96));
  const ttlMs = inActiveCombat ? COMBAT_CACHE_TTL_MS : NORMAL_CACHE_TTL_MS;

  let entry = null;
  if (maskDataUrl) {
    entry = {
      payload: {
        id: tplId,
        factionId: fid,
        tag: tpl.tag || '',
        name: tpl.name || '',
        canvasId: Number(canvasId),
        x: worldX,
        y: worldY,
        width: worldW,
        height: worldH,
        maskDataUrl,
        totalMatchedPixels: extracted.totalMatchedPixels,
        regionCount: extracted.regions.length,
      },
      hitMask: {
        factionId: fid,
        x: worldX,
        y: worldY,
        width: worldW,
        height: worldH,
        mask: transport.mask,
        maskWidth: transport.width,
        maskHeight: transport.height,
      },
    };
  }

  setBoundedCache(
    territoryResultCache,
    cacheKey,
    { expiresAt: now + ttlMs, entry },
    MAX_RESULT_CACHE,
  );
  return entry;
}

async function computeTerritoryCacheEntry(tpl, canvasId, combatZones = []) {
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
    return cached.entry;
  }

  return territoryComputeFlight.run(
    cacheKey,
    () => computeTerritoryCacheEntryUncached(tpl, canvasId, combatZones, cacheKey),
  );
}

/**
 * Computes (with 90s normal / 180s combat TTL cache) the smoothed controlled
 * territory halo (> 2,000 contiguous pixels, interior gaps <= 50 px filled)
 * for a single faction template on `canvasId`.
 */
export async function computeControlledTerritoryMask(
  tpl,
  canvasId,
  options = {},
) {
  const combatZones = Array.isArray(options?.combatZones) ? options.combatZones : [];
  const entry = await computeTerritoryCacheEntry(tpl, canvasId, combatZones);
  return entry ? entry.payload : null;
}

async function getActiveTemplatesForFactions(factionIds, canvasId) {
  const cid = Number(canvasId);
  const now = Date.now();
  const results = [];
  const missingFids = [];

  for (let i = 0; i < factionIds.length; i += 1) {
    const fid = Number(factionIds[i]);
    if (!fid) continue;
    const cacheKey = `${cid}:${fid}`;
    const cached = factionTemplatesCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      for (let j = 0; j < cached.rows.length; j += 1) {
        results.push(cached.rows[j]);
      }
    } else {
      missingFids.push(fid);
    }
  }

  if (missingFids.length > 0) {
    try {
      const rows = await pool.query(
        'SELECT id, factionId, fileName, canvasId, x, y '
        + 'FROM FactionTemplates '
        + 'WHERE factionId IN (?) AND canvasId = ? AND isActive = 1 AND fileName IS NOT NULL',
        [missingFids, cid],
      );
      const grouped = new Map();
      for (let i = 0; i < missingFids.length; i += 1) {
        grouped.set(missingFids[i], []);
      }
      if (Array.isArray(rows)) {
        for (let i = 0; i < rows.length; i += 1) {
          const row = rows[i];
          const fid = Number(row.factionId);
          if (grouped.has(fid)) {
            grouped.get(fid).push(row);
          }
          results.push(row);
        }
      }
      const cacheNow = Date.now();
      grouped.forEach((tplRows, fid) => {
        setBoundedCache(
          factionTemplatesCache,
          `${cid}:${fid}`,
          { expiresAt: cacheNow + FACTION_TPL_QUERY_TTL_MS, rows: tplRows },
          MAX_FACTION_TPL_CACHE,
          cacheNow,
        );
      });
    } catch {
      // Non-fatal template lookup error
    }
  }

  return results;
}

/**
 * Returns cached controlled territory hit-masks for a set of enemy factions on
 * `canvasId` so WarZoneProgress can test pixel hits in O(1) without extra load.
 */
export async function getEnemyTerritoryHitMasks(factionIds, canvasId, combatZones = []) {
  const uniqueIds = [...new Set(
    (Array.isArray(factionIds) ? factionIds : [])
      .map((id) => Number(id))
      .filter((id) => id > 0),
  )];
  if (!uniqueIds.length) return [];

  try {
    const allTemplates = await getActiveTemplatesForFactions(uniqueIds, canvasId);
    if (!allTemplates.length) return [];

    const entries = await runWithConcurrencyLimit(
      allTemplates,
      4,
      (tpl) => computeTerritoryCacheEntry(tpl, canvasId, combatZones)
        .catch(() => null),
    );

    const hitMasks = [];
    for (let i = 0; i < entries.length; i += 1) {
      if (entries[i]?.hitMask) {
        hitMasks.push(entries[i].hitMask);
      }
    }
    return hitMasks;
  } catch {
    return [];
  }
}
