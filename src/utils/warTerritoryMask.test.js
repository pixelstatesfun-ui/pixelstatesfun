import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MIN_CONTROLLED_REGION_PIXELS,
  MIN_HOLE_PIXELS,
  fillSmallInteriorHoles,
  smoothTerritoryMask,
  extractControlledRegionsMask,
  downsampleMaskForTransport,
  isPointInTerritoryMask,
  classifyWarSideFactions,
} from './warTerritoryMask.js';

function paintRect(mask, w, x0, y0, rw, rh) {
  for (let y = y0; y < y0 + rh; y += 1) {
    for (let x = x0; x < x0 + rw; x += 1) {
      mask[y * w + x] = 1;
    }
  }
}

test('MIN_CONTROLLED_REGION_PIXELS is strictly 2000', () => {
  assert.equal(MIN_CONTROLLED_REGION_PIXELS, 2000);
});

test('extractControlledRegionsMask filters out <= 2000px blobs and keeps multiple > 2000px organic islands', () => {
  const w = 160;
  const h = 120;
  const mask = new Uint8Array(w * h);

  // Island 1: 50x40 = exactly 2000 pixels -> NOT strictly greater than 2000 -> excluded!
  paintRect(mask, w, 5, 5, 50, 40);

  // Island 2: 50x41 = 2050 pixels -> INCLUDED!
  paintRect(mask, w, 5, 60, 50, 41);

  // Island 3: Non-rectangular L-shape (60x30 + 20x25 = 2300 pixels) separated from Island 2 -> INCLUDED!
  paintRect(mask, w, 80, 10, 60, 30);
  paintRect(mask, w, 120, 40, 20, 25);

  // Small noise patch: 10x10 = 100 pixels -> excluded!
  paintRect(mask, w, 145, 95, 10, 10);

  const res = extractControlledRegionsMask(mask, w, h, 2000);
  assert.ok(res);
  assert.equal(res.regions.length, 2);
  assert.equal(res.totalMatchedPixels, 2050 + 2300);

  // Tight bounding box covers Island 2 (x: 5..54, y: 60..100) and Island 3 (x: 80..139, y: 10..64)
  assert.equal(res.bbox.offsetX, 5);
  assert.equal(res.bbox.offsetY, 10);
  assert.equal(res.bbox.width, 139 - 5 + 1);
  assert.equal(res.bbox.height, 100 - 10 + 1);

  // Verify Island 1 (which was at x=10, y=15) is NOT present in keptMask
  const cropW = res.bbox.width;
  const island1SampleX = 10 - res.bbox.offsetX;
  const island1SampleY = 15 - res.bbox.offsetY;
  assert.equal(res.keptMask[island1SampleY * cropW + island1SampleX], 0);

  // Verify Island 2 and Island 3 ARE present in keptMask
  const island2SampleX = 20 - res.bbox.offsetX;
  const island2SampleY = 75 - res.bbox.offsetY;
  assert.equal(res.keptMask[island2SampleY * cropW + island2SampleX], 1);

  const island3SampleX = 130 - res.bbox.offsetX;
  const island3SampleY = 55 - res.bbox.offsetY;
  assert.equal(res.keptMask[island3SampleY * cropW + island3SampleX], 1);
});

test('extractControlledRegionsMask returns null when no contiguous region exceeds 2000 pixels', () => {
  const w = 100;
  const h = 100;
  const mask = new Uint8Array(w * h);
  // Two separate 1500px blobs (total 3000px, but neither contiguous region > 2000px)
  paintRect(mask, w, 0, 0, 50, 30);
  paintRect(mask, w, 0, 50, 50, 30);
  assert.equal(extractControlledRegionsMask(mask, w, h, 2000), null);
});

test('downsampleMaskForTransport preserves 1:1 when within maxDim and OR-pools when larger', () => {
  const small = new Uint8Array([1, 0, 0, 1]);
  const kept = downsampleMaskForTransport(small, 2, 2, 1024);
  assert.equal(kept.width, 2);
  assert.equal(kept.height, 2);
  assert.deepEqual(kept.mask, small);

  // 4x2 mask downsampled to maxDim=2 -> 2x1 with OR-pooling preserving single pixel
  const wide = new Uint8Array([0, 1, 0, 0, 0, 0, 0, 0]);
  const down = downsampleMaskForTransport(wide, 4, 2, 2);
  assert.equal(down.width, 2);
  assert.equal(down.height, 1);
  assert.equal(down.mask[0], 1);
  assert.equal(down.mask[1], 0);
});

test('classifyWarSideFactions groups own faction + allies/union/coalition as Blue and enemies + enemy allies as Red', () => {
  const result = classifyWarSideFactions({
    myFactionId: 10,
    activeWars: [
      { factionA: 10, factionB: 20 },
    ],
    activeAllianceRows: [
      // Union with my faction (10, 11)
      { allianceId: 1, allianceType: 'union', factionId: 10 },
      { allianceId: 1, allianceType: 'union', factionId: 11 },
      // Bilateral pact with my faction (10, 12)
      { allianceId: 2, allianceType: 'bilateral', factionId: 10 },
      { allianceId: 2, allianceType: 'bilateral', factionId: 12 },
      // Coalition with my faction (10, 13)
      { allianceId: 3, allianceType: 'coalition', factionId: 10 },
      { allianceId: 3, allianceType: 'coalition', factionId: 13 },
      // Enemy's Union (20, 21) & Enemy's Bilateral ally (20, 22)
      { allianceId: 4, allianceType: 'union', factionId: 20 },
      { allianceId: 4, allianceType: 'union', factionId: 21 },
      { allianceId: 5, allianceType: 'bilateral', factionId: 20 },
      { allianceId: 5, allianceType: 'bilateral', factionId: 22 },
      // Unrelated neutral alliance (30, 31)
      { allianceId: 6, allianceType: 'union', factionId: 30 },
      { allianceId: 6, allianceType: 'union', factionId: 31 },
    ],
  });

  assert.equal(result.isAtWar, true);
  assert.deepEqual(result.friendlyFactionIds.sort((a, b) => a - b), [10, 11, 12, 13]);
  assert.deepEqual(result.enemyFactionIds.sort((a, b) => a - b), [20, 21, 22]);
});

test('classifyWarSideFactions prioritizes direct enemy status over shared alliances', () => {
  const result = classifyWarSideFactions({
    myFactionId: 10,
    activeWars: [{ factionA: 10, factionB: 20 }],
    activeAllianceRows: [
      { allianceId: 9, allianceType: 'bilateral', factionId: 10 },
      { allianceId: 9, allianceType: 'bilateral', factionId: 20 },
    ],
  });
  assert.equal(result.isAtWar, true);
  assert.deepEqual(result.friendlyFactionIds, [10]);
  assert.deepEqual(result.enemyFactionIds, [20]);
});

test('fillSmallInteriorHoles fills enclosed holes < 50 contiguous pixels and preserves >= 50px holes', () => {
  assert.equal(MIN_HOLE_PIXELS, 50);
  const w = 60;
  const h = 60;
  const mask = new Uint8Array(w * h);
  // Paint solid 54x54 landmass inside border
  paintRect(mask, w, 3, 3, 54, 54);

  // Carve a 7x7 = 49px enclosed hole (< 50 -> MUST be filled)
  for (let y = 10; y < 17; y += 1) {
    for (let x = 10; x < 17; x += 1) {
      mask[y * w + x] = 0;
    }
  }

  // Carve a 10x5 = 50px enclosed hole (>= 50 -> MUST be preserved)
  for (let y = 30; y < 35; y += 1) {
    for (let x = 25; x < 35; x += 1) {
      mask[y * w + x] = 0;
    }
  }

  const filled = fillSmallInteriorHoles(mask, w, h, MIN_HOLE_PIXELS);
  // Exterior border stays 0
  assert.equal(filled[0], 0);
  // 49px hole center filled to 1
  assert.equal(filled[13 * w + 13], 1);
  // 50px hole center preserved as 0
  assert.equal(filled[32 * w + 29], 0);
});

test('smoothTerritoryMask bridges 2px grief cracks without expanding outer landmass bounds', () => {
  const w = 30;
  const h = 30;
  const mask = new Uint8Array(w * h);
  paintRect(mask, w, 5, 5, 20, 20);
  // Carve a 2px-wide vertical scratch through the middle
  for (let y = 7; y < 23; y += 1) {
    mask[y * w + 14] = 0;
    mask[y * w + 15] = 0;
  }

  const smoothed = smoothTerritoryMask(mask, w, h, 2);
  // Crack bridged
  assert.equal(smoothed[15 * w + 14], 1);
  assert.equal(smoothed[15 * w + 15], 1);
  // Outer empty border outside [5..24] remains 0
  assert.equal(smoothed[4 * w + 15], 0);
  assert.equal(smoothed[25 * w + 15], 0);
});

test('isPointInTerritoryMask handles both 1:1 and downsampled territory masks accurately', () => {
  const mask = new Uint8Array([
    1, 0,
    0, 1,
  ]);
  const territory = {
    x: 100,
    y: 200,
    width: 20,
    height: 20,
    maskWidth: 2,
    maskHeight: 2,
    mask,
  };
  assert.equal(isPointInTerritoryMask(territory, 105, 205), true);
  assert.equal(isPointInTerritoryMask(territory, 115, 205), false);
  assert.equal(isPointInTerritoryMask(territory, 115, 215), true);
  assert.equal(isPointInTerritoryMask(territory, 99, 205), false);
});
