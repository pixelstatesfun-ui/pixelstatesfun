/*
 * Pure Active War pixel-counting and simultaneous Combat Zone rules.
 *
 * A placed pixel counts toward an Active War's progress bar if and only if:
 * 1. It is placed in an active zone where BOTH warring sides are simultaneously
 *    placing pixels (combat zone, anywhere on the map), OR
 * 2. It is placed inside territory controlled by the opposing warring side.
 * 3. If a pixel falls inside BOTH a combat zone AND enemy-controlled territory,
 *    it is counted strictly ONCE (never double-counted).
 */

import { isPointInTerritoryMask } from './warTerritoryMask.js';

export const DEFAULT_ACTIVITY_CELL_SIZE = 32;
export const DEFAULT_REGION_CELLS = 4;

/**
 * Returns true if any faction in `factionsSet` belongs to `targetSideSet`.
 */
function hasSideOverlap(factionsSet, targetSideSet) {
  if (!factionsSet || !targetSideSet || !factionsSet.size || !targetSideSet.size) {
    return false;
  }
  for (const fid of factionsSet) {
    if (targetSideSet.has(fid)) return true;
  }
  return false;
}

/**
 * Detects active Combat Zones where BOTH `sideAFactions` and `sideBFactions`
 * are simultaneously placing pixels inside the same active pixel zone or
 * 128x128 combat region.
 *
 * - `activeZones`: array of active pixel zones `{ minCellX, maxCellX, minCellY, maxCellY }`
 * - `regionFactions`: Map<`${regionX}:${regionY}`, Set<number>> of recent faction activity
 */
export function detectSimultaneousCombatZones({
  activeZones = [],
  regionFactions = new Map(),
  sideAFactions = new Set(),
  sideBFactions = new Set(),
  canvasSize = 65536,
  cellSize = DEFAULT_ACTIVITY_CELL_SIZE,
  regionCells = DEFAULT_REGION_CELLS,
} = {}) {
  if (!sideAFactions.size || !sideBFactions.size) {
    return [];
  }

  const half = canvasSize / 2;
  const regionPx = cellSize * regionCells;
  const combatZones = [];
  const coveredRegions = new Set();

  // 1. Check every active pixel zone cluster: is it contested by BOTH sides?
  for (let i = 0; i < activeZones.length; i += 1) {
    const z = activeZones[i];
    if (!z) continue;
    const minRx = Math.floor(Number(z.minCellX) / regionCells);
    const maxRx = Math.floor(Number(z.maxCellX) / regionCells);
    const minRy = Math.floor(Number(z.minCellY) / regionCells);
    const maxRy = Math.floor(Number(z.maxCellY) / regionCells);
    if (![minRx, maxRx, minRy, maxRy].every(Number.isFinite)) continue;

    let hasA = false;
    let hasB = false;
    for (let rx = minRx; rx <= maxRx && !(hasA && hasB); rx += 1) {
      for (let ry = minRy; ry <= maxRy && !(hasA && hasB); ry += 1) {
        const fids = regionFactions.get(`${rx}:${ry}`);
        if (!fids) continue;
        if (!hasA && hasSideOverlap(fids, sideAFactions)) hasA = true;
        if (!hasB && hasSideOverlap(fids, sideBFactions)) hasB = true;
      }
    }

    if (hasA && hasB) {
      for (let rx = minRx; rx <= maxRx; rx += 1) {
        for (let ry = minRy; ry <= maxRy; ry += 1) {
          coveredRegions.add(`${rx}:${ry}`);
        }
      }
      const minX = Number(z.minCellX) * cellSize - half;
      const maxX = (Number(z.maxCellX) + 1) * cellSize - half;
      const minY = Number(z.minCellY) * cellSize - half;
      const maxY = (Number(z.maxCellY) + 1) * cellSize - half;
      combatZones.push({
        minX,
        minY,
        maxX,
        maxY,
        x: (minX + maxX) / 2,
        y: (minY + maxY) / 2,
      });
    }
  }

  // 2. Also include any single 128x128 region where BOTH warring sides have
  //    simultaneously placed pixels (avoids race on the first clash pixels
  //    before the active zone cluster refreshes).
  for (const [rKey, fids] of regionFactions.entries()) {
    if (coveredRegions.has(rKey)) continue;
    if (hasSideOverlap(fids, sideAFactions) && hasSideOverlap(fids, sideBFactions)) {
      const [rx, ry] = rKey.split(':').map(Number);
      if (!Number.isFinite(rx) || !Number.isFinite(ry)) continue;
      const minX = rx * regionPx - half;
      const minY = ry * regionPx - half;
      combatZones.push({
        minX,
        minY,
        maxX: minX + regionPx,
        maxY: minY + regionPx,
        x: minX + regionPx / 2,
        y: minY + regionPx / 2,
      });
    }
  }

  return combatZones;
}

/**
 * Checks if a world pixel `(wx, wy)` lies inside any detected Combat Zone.
 */
export function isPixelInCombatZones(wx, wy, combatZones = [], margin = 0) {
  if (!Array.isArray(combatZones) || !combatZones.length) return false;
  for (let i = 0; i < combatZones.length; i += 1) {
    const z = combatZones[i];
    if (!z) continue;
    if (
      wx >= Number(z.minX) - margin
      && wx <= Number(z.maxX) + margin
      && wy >= Number(z.minY) - margin
      && wy <= Number(z.maxY) + margin
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Counts how many placed pixels in `worldPts` qualify for Active War progress:
 * - Rule 1: pixel is in an active Combat Zone (both warring sides active there)
 * - Rule 2: pixel is inside opposing side's controlled territory mask
 * - Rule 3: each pixel is counted AT MOST ONCE even if BOTH Rule 1 & Rule 2 match!
 */
export function countEligibleWarPixels({
  worldPts = [],
  combatZones = [],
  enemyTerritories = [],
  combatZoneMargin = 0,
} = {}) {
  if (!Array.isArray(worldPts) || !worldPts.length) return 0;
  const hasCombatZones = Array.isArray(combatZones) && combatZones.length > 0;
  const hasEnemyTerritories = Array.isArray(enemyTerritories) && enemyTerritories.length > 0;
  if (!hasCombatZones && !hasEnemyTerritories) return 0;

  let eligible = 0;
  for (let i = 0; i < worldPts.length; i += 1) {
    const pt = worldPts[i];
    const wx = pt[0];
    const wy = pt[1];

    // Check Rule 1 first; only check Rule 2 if Rule 1 did not already match -> strictly 0 or 1 per pixel!
    let counted = false;
    if (hasCombatZones && isPixelInCombatZones(wx, wy, combatZones, combatZoneMargin)) {
      counted = true;
    } else if (hasEnemyTerritories) {
      for (let t = 0; t < enemyTerritories.length; t += 1) {
        if (isPointInTerritoryMask(enemyTerritories[t], wx, wy)) {
          counted = true;
          break;
        }
      }
    }

    if (counted) {
      eligible += 1;
    }
  }

  return eligible;
}
