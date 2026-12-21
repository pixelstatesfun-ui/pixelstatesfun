import client from './client.js';
import { TILE_SIZE } from '../../core/constants.js';
import { createCoalescedCounterFlusher } from '../../utils/pixelDrawReliability.js';
import { createTtlSingleFlightCache } from '../../utils/serverPerf.js';

// Longer fire duration: 10 x 60s buckets = 10 minutes visible (12m TTL)
const BUCKET_MS = 60_000;
const BUCKET_TTL_SECONDS = 720;
const VISIBLE_BUCKETS = 10;

// Easier fire activation: lower spread threshold & compact single-cell trigger
const MIN_ZONE_PIXELS = 1;
const MIN_SINGLE_CELL_PIXELS = 4;
const MIN_USERS_FOR_INSTANT_FIRE = 2;
export const ACTIVITY_CELL_SIZE = 32;
const ACTIVITY_REGION_CELLS = 4;
const MAX_ACTIVE_ZONE_CLUSTERS = 500;
const MIN_ACTIVITY_SPREAD = 32;
const ACTIVE_ZONES_CACHE_TTL_MS = 5_000;

const activeZonesCache = createTtlSingleFlightCache({
  ttlMs: ACTIVE_ZONES_CACHE_TTL_MS,
  maxEntries: 32,
});

function getBucketKey(canvasId, bucket) {
  return `activity:${canvasId}:${bucket}`;
}

function getBucketRegionUsersKey(canvasId, bucket, regionKey) {
  return `activity:${canvasId}:${bucket}:users:${regionKey}`;
}

const activityWriteFlusher = createCoalescedCounterFlusher({
  flushIntervalMs: 1000,
  maxConcurrency: 2,
  maxRetries: 1,
  mergePayload: (existing, incoming) => {
    incoming.counts.forEach((count, field) => {
      existing.counts.set(field, (existing.counts.get(field) || 0) + count);
    });
    incoming.regionActors.forEach((actors, regionKey) => {
      let set = existing.regionActors.get(regionKey);
      if (!set) {
        set = new Set();
        existing.regionActors.set(regionKey, set);
      }
      actors.forEach((actor) => set.add(actor));
    });
    return existing;
  },
  onFlush: async (_key, { canvasId, bucket, counts, regionActors }) => {
    if (!counts.size && !regionActors.size) return;
    const key = getBucketKey(canvasId, bucket);
    const transaction = client.multi();
    counts.forEach((count, field) => {
      transaction.hIncrBy(key, field, count);
    });
    transaction.expire(key, BUCKET_TTL_SECONDS);

    regionActors.forEach((actors, regionKey) => {
      if (!actors.size) return;
      const usersKey = getBucketRegionUsersKey(canvasId, bucket, regionKey);
      transaction.sAdd(usersKey, Array.from(actors));
      transaction.expire(usersKey, BUCKET_TTL_SECONDS);
    });

    await transaction.exec();
  },
  onError: () => {
    // Active pixel zones are best-effort telemetry
  },
});

export async function recordPixelActivity(canvasId, pixels, actorId = null) {
  if (!pixels.length) return;

  const counts = new Map();
  const regionActors = new Map();
  const actorValue = (actorId !== null && actorId !== undefined && String(actorId).length > 0)
    ? String(actorId)
    : null;

  for (let i = 0; i < pixels.length; i += 1) {
    const [chunkX, chunkY, offset] = pixels[i];
    const pixelX = chunkX * TILE_SIZE + (offset % TILE_SIZE);
    const pixelY = chunkY * TILE_SIZE + Math.floor(offset / TILE_SIZE);
    const cellX = Math.floor(pixelX / ACTIVITY_CELL_SIZE);
    const cellY = Math.floor(pixelY / ACTIVITY_CELL_SIZE);
    const regionX = Math.floor(cellX / ACTIVITY_REGION_CELLS);
    const regionY = Math.floor(cellY / ACTIVITY_REGION_CELLS);
    const regionKey = `${regionX}:${regionY}`;
    const field = `${regionKey}:${cellX}:${cellY}`;
    counts.set(field, (counts.get(field) || 0) + 1);
    if (actorValue !== null) {
      let actors = regionActors.get(regionKey);
      if (!actors) {
        actors = new Set();
        regionActors.set(regionKey, actors);
      }
      actors.add(actorValue);
    }
  }

  const bucket = Math.floor(Date.now() / BUCKET_MS);
  activityWriteFlusher.enqueue(`${canvasId}:${bucket}`, {
    canvasId,
    bucket,
    counts,
    regionActors,
  });
}

async function computeActivePixelZonesUncached(canvasId) {
  const currentBucket = Math.floor(Date.now() / BUCKET_MS);
  const buckets = Array.from(
    { length: VISIBLE_BUCKETS },
    (_, index) => currentBucket - index,
  );
  const hashPipeline = client.multi();
  for (let i = 0; i < buckets.length; i += 1) {
    hashPipeline.hGetAll(getBucketKey(canvasId, buckets[i]));
  }
  const hashes = await hashPipeline.exec();
  const regions = new Map();

  if (Array.isArray(hashes)) {
    for (let h = 0; h < hashes.length; h += 1) {
      const hash = hashes[h];
      if (!hash || typeof hash !== 'object') continue;
      for (const [field, value] of Object.entries(hash)) {
        const count = Number(value);
        if (!Number.isSafeInteger(count) || count <= 0) continue;
        const parts = field.split(':');
        if (parts.length !== 4) continue;
        const regionX = Number(parts[0]);
        const regionY = Number(parts[1]);
        const cellX = Number(parts[2]);
        const cellY = Number(parts[3]);
        if (!Number.isSafeInteger(regionX) || !Number.isSafeInteger(regionY)
          || !Number.isSafeInteger(cellX) || !Number.isSafeInteger(cellY)) {
          continue;
        }
        const regionKey = `${regionX}:${regionY}`;
        let region = regions.get(regionKey);
        if (!region) {
          region = new Map();
          regions.set(regionKey, region);
        }
        const cellKey = `${cellX}:${cellY}`;
        region.set(cellKey, (region.get(cellKey) || 0) + count);
      }
    }
  }

  const regionKeys = Array.from(regions.keys());
  const regionUsersMap = new Map();
  if (regionKeys.length > 0) {
    // Pipelined SUNION across the 10 buckets per region (1 round-trip instead of 10 * N)
    const usersPipeline = client.multi();
    for (let i = 0; i < regionKeys.length; i += 1) {
      const regionKey = regionKeys[i];
      const userBucketKeys = buckets.map((bucket) => (
        getBucketRegionUsersKey(canvasId, bucket, regionKey)
      ));
      usersPipeline.sUnion(userBucketKeys);
    }
    const unionResults = await usersPipeline.exec();
    if (Array.isArray(unionResults)) {
      for (let i = 0; i < regionKeys.length; i += 1) {
        const members = unionResults[i];
        regionUsersMap.set(
          regionKeys[i],
          new Set(Array.isArray(members) ? members : []),
        );
      }
    }
  }

  const activeRegions = new Map();
  regions.forEach((region, regionKey) => {
    const cells = Array.from(region, ([field, count]) => {
      const [cellX, cellY] = field.split(':').map(Number);
      return { cellX, cellY, count };
    });
    const users = regionUsersMap.get(regionKey) || new Set();
    const totalRegionPixels = cells.reduce((sum, cell) => sum + cell.count, 0);
    const hasSpread = cells.some((cell, index) => (
      cells.slice(index + 1).some((other) => (
        Math.hypot(
          (cell.cellX - other.cellX) * ACTIVITY_CELL_SIZE,
          (cell.cellY - other.cellY) * ACTIVITY_CELL_SIZE,
        ) >= MIN_ACTIVITY_SPREAD
      ))
    ));
    const meetsEasyTrigger = hasSpread
      || totalRegionPixels >= MIN_SINGLE_CELL_PIXELS
      || users.size >= MIN_USERS_FOR_INSTANT_FIRE;
    if (!meetsEasyTrigger) return;

    let count = 0;
    let weightedX = 0;
    let weightedY = 0;
    let minCellX = Infinity;
    let minCellY = Infinity;
    let maxCellX = -Infinity;
    let maxCellY = -Infinity;
    cells.forEach((cell) => {
      if (cell.count < MIN_ZONE_PIXELS) return;
      count += cell.count;
      weightedX += (cell.cellX + 0.5) * cell.count;
      weightedY += (cell.cellY + 0.5) * cell.count;
      minCellX = Math.min(minCellX, cell.cellX);
      minCellY = Math.min(minCellY, cell.cellY);
      maxCellX = Math.max(maxCellX, cell.cellX);
      maxCellY = Math.max(maxCellY, cell.cellY);
    });
    if (count) {
      activeRegions.set(regionKey, {
        regionX: Number(regionKey.split(':')[0]),
        regionY: Number(regionKey.split(':')[1]),
        count,
        users,
        weightedX,
        weightedY,
        minCellX,
        minCellY,
        maxCellX,
        maxCellY,
      });
    }
  });

  const zones = [];
  const visited = new Set();
  activeRegions.forEach((firstRegion, firstKey) => {
    if (visited.has(firstKey)) return;
    visited.add(firstKey);
    const queue = [firstRegion];
    let count = 0;
    let weightedX = 0;
    let weightedY = 0;
    let minCellX = Infinity;
    let minCellY = Infinity;
    let maxCellX = -Infinity;
    let maxCellY = -Infinity;
    const zoneUsers = new Set();
    for (let index = 0; index < queue.length; index += 1) {
      const region = queue[index];
      count += region.count;
      weightedX += region.weightedX;
      weightedY += region.weightedY;
      minCellX = Math.min(minCellX, region.minCellX);
      minCellY = Math.min(minCellY, region.minCellY);
      maxCellX = Math.max(maxCellX, region.maxCellX);
      maxCellY = Math.max(maxCellY, region.maxCellY);
      region.users.forEach((member) => zoneUsers.add(member));

      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          if (!dx && !dy) continue;
          const neighborKey = `${region.regionX + dx}:${region.regionY + dy}`;
          const neighbor = activeRegions.get(neighborKey);
          if (neighbor && !visited.has(neighborKey)) {
            visited.add(neighborKey);
            queue.push(neighbor);
          }
        }
      }
    }
    zones.push({
      cellX: (weightedX / count) - 0.5,
      cellY: (weightedY / count) - 0.5,
      count,
      users: Math.max(1, zoneUsers.size),
      minCellX,
      minCellY,
      maxCellX,
      maxCellY,
    });
  });

  return zones
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_ACTIVE_ZONE_CLUSTERS);
}

export function getActivePixelZones(canvasId) {
  return activeZonesCache.getOrLoad(
    String(canvasId),
    () => computeActivePixelZonesUncached(canvasId),
  );
}
