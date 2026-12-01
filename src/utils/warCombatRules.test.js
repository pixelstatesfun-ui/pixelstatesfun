import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMBAT_REGION_MULTIPLIER,
  boxesOverlap,
  buildWarSideSets,
  countQualifiedWarPixelsForBatch,
  isPointInsideTerritoryMask,
} from './warCombatRules.js';

const CANVAS_SIZE = 65536;
const HALF = CANVAS_SIZE / 2;
const CELL_SIZE = 32;
const REGION_PX = CELL_SIZE * COMBAT_REGION_MULTIPLIER;

function makeRegionKey(wx, wy) {
  const rx = Math.floor((wx + HALF) / REGION_PX);
  const ry = Math.floor((wy + HALF) / REGION_PX);
  return `${rx}:${ry}`;
}

test('solo painting anywhere outside enemy territory counts 0 war pixels even inside own active zone', () => {
  const worldPoints = [
    [100, 100],
    [101, 100],
    [102, 100],
  ];
  const ownRegionKey = makeRegionKey(100, 100);
  // Only our own faction (1) is painting here; enemy faction (2) is far away
  const farEnemyRegionKey = makeRegionKey(5000, 5000);
  const activeRegionFactions = new Map([
    [ownRegionKey, new Set([1])],
    [farEnemyRegionKey, new Set([2])],
  ]);
  const activePixelZones = [
    {
      minX: 80,
      maxX: 140,
      minY: 80,
      maxY: 140,
    },
  ];

  const result = countQualifiedWarPixelsForBatch({
    worldPoints,
    opposingFactions: new Set([2]),
    activeRegionFactions,
    activePixelZones,
    enemyTerritories: [],
    canvasSize: CANVAS_SIZE,
    activityCellSize: CELL_SIZE,
  });

  assert.equal(result.totalQualified, 0);
  assert.equal(result.combatOnlyCount, 0);
  assert.equal(result.enemyTerritoryOnlyCount, 0);
  assert.equal(result.overlapCount, 0);
});

test('Rule 1: active combat clash anywhere on canvas counts when opposing faction paints in same region', () => {
  const worldPoints = [
    [200, 200],
    [201, 200],
    [202, 200],
  ];
  const clashRegionKey = makeRegionKey(200, 200);
  const activeRegionFactions = new Map([
    [clashRegionKey, new Set([1, 2])],
  ]);

  const result = countQualifiedWarPixelsForBatch({
    worldPoints,
    opposingFactions: new Set([2]),
    activeRegionFactions,
    activePixelZones: [],
    enemyTerritories: [],
    canvasSize: CANVAS_SIZE,
    activityCellSize: CELL_SIZE,
  });

  assert.equal(result.totalQualified, 3);
  assert.equal(result.combatOnlyCount, 3);
  assert.equal(result.enemyTerritoryOnlyCount, 0);
  assert.equal(result.overlapCount, 0);
});

test('Rule 1 (active zone bridge): opposing factions inside the same active pixel zone count across region boundary', () => {
  // Place actor at wx = 127 (region rx) and enemy at wx = 130 (region rx + 1), both in one active zone
  const worldPoints = [[127, 50]];
  const enemyRegionKey = makeRegionKey(130, 50);
  const activeRegionFactions = new Map([
    [makeRegionKey(127, 50), new Set([1])],
    [enemyRegionKey, new Set([2])],
  ]);
  const activePixelZones = [
    {
      minX: 110,
      maxX: 150,
      minY: 30,
      maxY: 70,
    },
  ];

  const result = countQualifiedWarPixelsForBatch({
    worldPoints,
    opposingFactions: new Set([2]),
    activeRegionFactions,
    activePixelZones,
    enemyTerritories: [],
    canvasSize: CANVAS_SIZE,
    activityCellSize: CELL_SIZE,
  });

  assert.equal(result.totalQualified, 1);
  assert.equal(result.combatOnlyCount, 1);
});

test('Rule 2: pixels placed inside enemy-held territory count even without enemy actively painting', () => {
  const mask = new Uint8Array(100);
  mask.fill(1);
  const enemyTerritory = {
    factionId: 2,
    x: 500,
    y: 500,
    width: 10,
    height: 10,
    mask,
    maskWidth: 10,
    maskHeight: 10,
  };

  // 2 pixels inside enemy territory, 1 pixel outside
  const worldPoints = [
    [502, 502],
    [503, 504],
    [600, 600],
  ];

  const result = countQualifiedWarPixelsForBatch({
    worldPoints,
    opposingFactions: new Set([2]),
    activeRegionFactions: new Map(),
    activePixelZones: [],
    enemyTerritories: [enemyTerritory],
    canvasSize: CANVAS_SIZE,
    activityCellSize: CELL_SIZE,
  });

  assert.equal(result.totalQualified, 2);
  assert.equal(result.enemyTerritoryOnlyCount, 2);
  assert.equal(result.combatOnlyCount, 0);
  assert.equal(result.overlapCount, 0);
});

test('Rule 3: combat taking place on enemy-held territory counts each pixel ONCE (never double-counted)', () => {
  const mask = new Uint8Array(100);
  mask.fill(1);
  const enemyTerritory = {
    factionId: 2,
    x: 500,
    y: 500,
    width: 10,
    height: 10,
    mask,
    maskWidth: 10,
    maskHeight: 10,
  };
  const clashRegionKey = makeRegionKey(505, 505);
  const activeRegionFactions = new Map([
    [clashRegionKey, new Set([1, 2])],
  ]);

  const worldPoints = [
    [502, 502],
    [503, 502],
    [502, 502], // duplicate coordinate in batch must also be deduplicated
  ];

  const result = countQualifiedWarPixelsForBatch({
    worldPoints,
    opposingFactions: new Set([2]),
    activeRegionFactions,
    activePixelZones: [],
    enemyTerritories: [enemyTerritory],
    canvasSize: CANVAS_SIZE,
    activityCellSize: CELL_SIZE,
  });

  assert.equal(result.totalQualified, 2);
  assert.equal(result.overlapCount, 2);
  assert.equal(result.combatOnlyCount, 0);
  assert.equal(result.enemyTerritoryOnlyCount, 0);
});

test('neutral third-party faction painting nearby does NOT trigger combat', () => {
  const clashRegionKey = makeRegionKey(300, 300);
  const activeRegionFactions = new Map([
    [clashRegionKey, new Set([1, 99])], // 99 is neutral, not enemy 2
  ]);

  const result = countQualifiedWarPixelsForBatch({
    worldPoints: [[300, 300]],
    opposingFactions: new Set([2]),
    activeRegionFactions,
    activePixelZones: [],
    enemyTerritories: [],
    canvasSize: CANVAS_SIZE,
    activityCellSize: CELL_SIZE,
  });

  assert.equal(result.totalQualified, 0);
});

test('buildWarSideSets groups belligerents and their allies cleanly without mixing direct enemies', () => {
  const allyMap = new Map([
    [1, new Set([10, 2])], // even if stale alliance exists with enemy 2, enemy 2 must never be attacker
    [2, new Set([20, 1])],
  ]);
  const { attackerSide, defenderSide } = buildWarSideSets(
    { id: 7, factionA: 1, factionB: 2 },
    allyMap,
  );
  assert.equal(attackerSide.has(1), true);
  assert.equal(attackerSide.has(10), true);
  assert.equal(attackerSide.has(2), false);
  assert.equal(defenderSide.has(2), true);
  assert.equal(defenderSide.has(20), true);
  assert.equal(defenderSide.has(1), false);
});

test('isPointInsideTerritoryMask and boxesOverlap handle downsampled masks accurately', () => {
  const mask = new Uint8Array([
    1, 0,
    0, 1,
  ]);
  const territory = {
    x: 100,
    y: 200,
    width: 20,
    height: 20,
    mask,
    maskWidth: 2,
    maskHeight: 2,
  };
  assert.equal(isPointInsideTerritoryMask(105, 205, territory), true);
  assert.equal(isPointInsideTerritoryMask(115, 205, territory), false);
  assert.equal(isPointInsideTerritoryMask(115, 215, territory), true);
  assert.equal(isPointInsideTerritoryMask(99, 205, territory), false);

  assert.equal(
    boxesOverlap({ minX: 0, minY: 0, maxX: 10, maxY: 10 }, { minX: 15, minY: 0, maxX: 20, maxY: 10 }, 0),
    false,
  );
  assert.equal(
    boxesOverlap({ minX: 0, minY: 0, maxX: 10, maxY: 10 }, { minX: 15, minY: 0, maxX: 20, maxY: 10 }, 5),
    true,
  );
});
