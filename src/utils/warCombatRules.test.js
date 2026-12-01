import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectSimultaneousCombatZones,
  countEligibleWarPixels,
} from './warCombatRules.js';

function makeSolidTerritory(x, y, w, h) {
  const mask = new Uint8Array(w * h);
  mask.fill(1);
  return { x, y, width: w, height: h, maskWidth: w, maskHeight: h, mask };
}

test('peaceful painting anywhere in the world (single side in active zone, outside enemy land) counts 0 war pixels', () => {
  // Active zone around world (0, 0) -> cell (1024, 1024) on 65536 canvas, region (256, 256)
  const activeZones = [{ minCellX: 1024, maxCellX: 1027, minCellY: 1024, maxCellY: 1027 }];
  const regionFactions = new Map([['256:256', new Set([10])]]); // Only side A (faction 10)
  const combatZones = detectSimultaneousCombatZones({
    activeZones,
    regionFactions,
    sideAFactions: new Set([10]),
    sideBFactions: new Set([20]),
    canvasSize: 65536,
  });

  assert.equal(combatZones.length, 0);

  const enemyTerritoryFarAway = makeSolidTerritory(5000, 5000, 100, 100);
  const counted = countEligibleWarPixels({
    worldPts: [[10, 10], [11, 10], [12, 10], [15, 20]],
    combatZones,
    enemyTerritories: [enemyTerritoryFarAway],
  });
  assert.equal(counted, 0);
});

test('Rule 1: simultaneous pixels by both warring sides in an active zone anywhere count toward war progress', () => {
  const activeZones = [{ minCellX: 1024, maxCellX: 1027, minCellY: 1024, maxCellY: 1027 }];
  const regionFactions = new Map([['256:256', new Set([10, 20])]]); // Both sides active simultaneously!
  const combatZones = detectSimultaneousCombatZones({
    activeZones,
    regionFactions,
    sideAFactions: new Set([10]),
    sideBFactions: new Set([20]),
    canvasSize: 65536,
  });

  assert.equal(combatZones.length, 1);
  assert.equal(combatZones[0].minX, 0);
  assert.equal(combatZones[0].maxX, 128);

  // 3 pixels inside combat zone, 2 pixels outside
  const counted = countEligibleWarPixels({
    worldPts: [[10, 10], [50, 60], [120, 120], [500, 500], [-300, -300]],
    combatZones,
    enemyTerritories: [],
  });
  assert.equal(counted, 3);
});

test('Rule 2: pixels placed inside enemy-controlled territory count even without enemy actively fighting back', () => {
  const enemyTerritory = makeSolidTerritory(1000, 1000, 200, 200);
  const counted = countEligibleWarPixels({
    worldPts: [[1050, 1050], [1199, 1199], [999, 1050], [1200, 1100]],
    combatZones: [],
    enemyTerritories: [enemyTerritory],
  });
  assert.equal(counted, 2);
});

test('Rule 3: clash happening ON enemy-controlled territory NEVER double-counts any pixel', () => {
  // Both combat zone AND enemy territory cover [0..128, 0..128]
  const combatZones = [{ minX: 0, minY: 0, maxX: 128, maxY: 128, x: 64, y: 64 }];
  const enemyTerritory = makeSolidTerritory(0, 0, 128, 128);
  const pts = [
    [10, 10], // in BOTH combat zone and enemy territory -> must count ONCE
    [20, 20], // in BOTH combat zone and enemy territory -> must count ONCE
    [30, 30], // in BOTH combat zone and enemy territory -> must count ONCE
    [300, 300], // in NEITHER -> must count 0
  ];

  const counted = countEligibleWarPixels({
    worldPts: pts,
    combatZones,
    enemyTerritories: [enemyTerritory],
  });
  assert.equal(counted, 3);
});

test('multi-war isolation: clash with Enemy B does not create combat zone for War against Enemy C', () => {
  const activeZones = [{ minCellX: 1024, maxCellX: 1027, minCellY: 1024, maxCellY: 1027 }];
  const regionFactions = new Map([['256:256', new Set([10, 20])]]); // A=10 & B=20 fighting; C=30 absent

  const zonesVsB = detectSimultaneousCombatZones({
    activeZones,
    regionFactions,
    sideAFactions: new Set([10]),
    sideBFactions: new Set([20]),
    canvasSize: 65536,
  });
  const zonesVsC = detectSimultaneousCombatZones({
    activeZones,
    regionFactions,
    sideAFactions: new Set([10]),
    sideBFactions: new Set([30]),
    canvasSize: 65536,
  });

  assert.equal(zonesVsB.length, 1);
  assert.equal(zonesVsC.length, 0);
});
