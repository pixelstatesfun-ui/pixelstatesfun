/*
 * Pure war combat detection, enemy-territory hit testing, and deduplicated
 * war-pixel counting rules.
 *
 * Rules:
 * 1. Pixels placed in an active combat clash (where opposing warring sides
 *    are actively placing pixels in the same active zone / combat region)
 *    count toward WarZoneProgress regardless of where on the map it happens.
 * 2. Pixels placed on enemy-held controlled territory (> 2,000 contiguous
 *    matched template pixels) count toward WarZoneProgress.
 * 3. If active combat takes place on enemy-held territory, each pixel is
 *    strictly counted ONCE (never double-counted).
 */

export const COMBAT_REGION_MULTIPLIER = 4;

/**
 * Checks whether two axis-aligned boxes overlap (optionally expanded by `pad`).
 */
export function boxesOverlap(a, b, pad = 0) {
  if (!a || !b) return false;
  const aMinX = Number(a.minX ?? a.x ?? 0);
  const aMinY = Number(a.minY ?? a.y ?? 0);
  const aMaxX = Number(a.maxX ?? (aMinX + (Number(a.width) || 0)));
  const aMaxY = Number(a.maxY ?? (aMinY + (Number(a.height) || 0)));

  const bMinX = Number(b.minX ?? b.x ?? 0);
  const bMinY = Number(b.minY ?? b.y ?? 0);
  const bMaxX = Number(b.maxX ?? (bMinX + (Number(b.width) || 0)));
  const bMaxY = Number(b.maxY ?? (bMinY + (Number(b.height) || 0)));

  return (
    aMinX <= bMaxX + pad
    && aMaxX >= bMinX - pad
    && aMinY <= bMaxY + pad
    && aMaxY >= bMinY - pad
  );
}

/**
 * Builds the attacker-side and defender-side faction ID sets for a single war.
 * Direct war belligerents always stay exclusively on their own side.
 */
export function buildWarSideSets(war, allyMap = new Map()) {
  const fa = Number(war?.factionA) || 0;
  const fb = Number(war?.factionB) || 0;
  const attackerSide = new Set();
  const defenderSide = new Set();

  if (!fa || !fb || fa === fb) {
    return { attackerSide, defenderSide };
  }

  attackerSide.add(fa);
  defenderSide.add(fb);

  const alliesA = allyMap?.get(fa);
  if (alliesA) {
    alliesA.forEach((allyId) => {
      const id = Number(allyId);
      if (id && id !== fb) attackerSide.add(id);
    });
  }

  const alliesB = allyMap?.get(fb);
  if (alliesB) {
    alliesB.forEach((allyId) => {
      const id = Number(allyId);
      if (id && id !== fa) defenderSide.add(id);
    });
  }

  // Direct belligerents can never be on the opposite side
  attackerSide.delete(fb);
  defenderSide.delete(fa);

  return { attackerSide, defenderSide };
}

/**
 * Returns true if world coordinate (wx, wy) falls on a controlled pixel (`1`)
 * inside `territory`'s cached binary hit-mask.
 */
export function isPointInsideTerritoryMask(wx, wy, territory) {
  if (!territory || !territory.mask) return false;
  const tx = Number(territory.x);
  const ty = Number(territory.y);
  const tw = Number(territory.width);
  const th = Number(territory.height);
  const mw = Number(territory.maskWidth);
  const mh = Number(territory.maskHeight);
  if (
    !Number.isFinite(tx)
    || !Number.isFinite(ty)
    || tw <= 0
    || th <= 0
    || mw <= 0
    || mh <= 0
  ) {
    return false;
  }

  if (wx < tx || wx >= tx + tw || wy < ty || wy >= ty + th) {
    return false;
  }

  const mx = Math.min(mw - 1, Math.floor(((wx - tx) * mw) / tw));
  const my = Math.min(mh - 1, Math.floor(((wy - ty) * mh) / th));
  return territory.mask[my * mw + mx] === 1;
}

/**
 * Checks whether any faction in `fids` is in `opposingFactions`.
 */
function hasOpposingFaction(fids, opposingFactions) {
  if (!fids || !opposingFactions || opposingFactions.size === 0) return false;
  for (const fid of fids) {
    if (opposingFactions.has(fid)) return true;
  }
  return false;
}

/**
 * Precomputes all combat regions that currently contain recent activity from
 * at least one faction in `opposingFactions`.
 */
function collectOpposingCombatRegions(
  activeRegionFactions,
  opposingFactions,
  regionPx,
  half,
) {
  const opposingRegionKeys = new Set();
  const opposingRegionBoxes = [];

  if (!activeRegionFactions || !opposingFactions || opposingFactions.size === 0) {
    return { opposingRegionKeys, opposingRegionBoxes };
  }

  activeRegionFactions.forEach((fids, regionKey) => {
    if (!hasOpposingFaction(fids, opposingFactions)) return;
    opposingRegionKeys.add(regionKey);
    const [rxStr, ryStr] = String(regionKey).split(':');
    const rx = Number(rxStr);
    const ry = Number(ryStr);
    if (!Number.isFinite(rx) || !Number.isFinite(ry)) return;
    const minX = rx * regionPx - half;
    const minY = ry * regionPx - half;
    opposingRegionBoxes.push({
      minX,
      minY,
      maxX: minX + regionPx,
      maxY: minY + regionPx,
    });
  });

  return { opposingRegionKeys, opposingRegionBoxes };
}

/**
 * Counts how many unique pixels in `worldPoints` qualify for WarZoneProgress
 * for a single war under the 3 strict rules:
 *  1) Active opposing combat in the same combat region or active pixel zone.
 *  2) Placed inside an enemy-held controlled territory (> 2,000 contiguous px).
 *  3) Strict deduplication: a pixel satisfying BOTH (1) and (2) is counted ONCE.
 */
export function countQualifiedWarPixelsForBatch({
  worldPoints = [],
  opposingFactions = new Set(),
  activeRegionFactions = new Map(),
  activePixelZones = [],
  enemyTerritories = [],
  canvasSize = 65536,
  activityCellSize = 32,
} = {}) {
  if (!Array.isArray(worldPoints) || worldPoints.length === 0) {
    return {
      totalQualified: 0,
      combatOnlyCount: 0,
      enemyTerritoryOnlyCount: 0,
      overlapCount: 0,
    };
  }

  const half = canvasSize / 2;
  const cellPx = Math.max(1, Number(activityCellSize) || 32);
  const regionPx = cellPx * COMBAT_REGION_MULTIPLIER;

  const {
    opposingRegionKeys,
    opposingRegionBoxes,
  } = collectOpposingCombatRegions(
    activeRegionFactions,
    opposingFactions,
    regionPx,
    half,
  );

  // Build world-space boxes for active pixel zones that ALSO have opposing-side
  // activity inside them (so solo painting in an active zone NEVER counts!)
  const contestedActiveZoneBoxes = [];
  if (
    Array.isArray(activePixelZones)
    && activePixelZones.length > 0
    && opposingRegionBoxes.length > 0
  ) {
    for (let i = 0; i < activePixelZones.length; i += 1) {
      const z = activePixelZones[i];
      if (!z) continue;
      const zBox = {
        minX: Number.isFinite(z.minX)
          ? z.minX
          : (Number(z.minCellX) || 0) * cellPx - half,
        maxX: Number.isFinite(z.maxX)
          ? z.maxX
          : ((Number(z.maxCellX) || 0) + 1) * cellPx - half,
        minY: Number.isFinite(z.minY)
          ? z.minY
          : (Number(z.minCellY) || 0) * cellPx - half,
        maxY: Number.isFinite(z.maxY)
          ? z.maxY
          : ((Number(z.maxCellY) || 0) + 1) * cellPx - half,
      };
      const hasOpposingInZone = opposingRegionBoxes.some(
        (rb) => boxesOverlap(zBox, rb, 32),
      );
      if (hasOpposingInZone) {
        contestedActiveZoneBoxes.push(zBox);
      }
    }
  }

  const seenCoords = new Set();
  let totalQualified = 0;
  let combatOnlyCount = 0;
  let enemyTerritoryOnlyCount = 0;
  let overlapCount = 0;

  for (let i = 0; i < worldPoints.length; i += 1) {
    const pt = worldPoints[i];
    if (!pt || pt.length < 2) continue;
    const wx = Math.floor(Number(pt[0]));
    const wy = Math.floor(Number(pt[1]));
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) continue;

    // Prevent counting the same coordinate twice in a single batch
    const coordKey = `${wx}:${wy}`;
    if (seenCoords.has(coordKey)) continue;
    seenCoords.add(coordKey);

    // Rule 1: Active opposing combat in same combat region OR contested active zone
    const rx = Math.floor((wx + half) / regionPx);
    const ry = Math.floor((wy + half) / regionPx);
    let inCombat = opposingRegionKeys.has(`${rx}:${ry}`);
    if (!inCombat && contestedActiveZoneBoxes.length > 0) {
      for (let z = 0; z < contestedActiveZoneBoxes.length; z += 1) {
        const zb = contestedActiveZoneBoxes[z];
        if (
          wx >= zb.minX - 32
          && wx <= zb.maxX + 32
          && wy >= zb.minY - 32
          && wy <= zb.maxY + 32
        ) {
          inCombat = true;
          break;
        }
      }
    }

    // Rule 2: Inside enemy-held controlled territory (> 2,000 contiguous px)
    let inEnemyTerritory = false;
    if (Array.isArray(enemyTerritories) && enemyTerritories.length > 0) {
      for (let t = 0; t < enemyTerritories.length; t += 1) {
        if (isPointInsideTerritoryMask(wx, wy, enemyTerritories[t])) {
          inEnemyTerritory = true;
          break;
        }
      }
    }

    // Rule 3: Never double-count when combat happens on enemy territory
    if (inCombat || inEnemyTerritory) {
      totalQualified += 1;
      if (inCombat && inEnemyTerritory) {
        overlapCount += 1;
      } else if (inCombat) {
        combatOnlyCount += 1;
      } else {
        enemyTerritoryOnlyCount += 1;
      }
    }
  }

  return {
    totalQualified,
    combatOnlyCount,
    enemyTerritoryOnlyCount,
    overlapCount,
  };
}
