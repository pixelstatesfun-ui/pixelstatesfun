import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  getBrushPixels,
  getChunkOfPixel,
  getOffsetOfPixel,
} from '../core/utils.js';
import {
  buildEquivalentColorLookup,
  buildFilteredColorBrushStamp,
  buildTiled13x13BrushStamps,
  evaluateBrushCooldownBatch,
  isSameBrushPixelColor,
  resolveBrushRevertPlan,
} from './brushFilter.js';

function validateServerTemplateMask(size, templateMask, templateColors) {
  const pixelCount = size * size;
  const requiredMaskBytes = Math.ceil(pixelCount / 8);
  assert.equal(templateMask.length, 13);
  assert.equal(templateColors.length, 100);
  const remainingMaskBits = pixelCount % 8;
  const hasInvalidTrailingMaskBits = remainingMaskBits > 0
    && (templateMask[requiredMaskBytes - 1] >> remainingMaskBits) !== 0;
  assert.equal(hasInvalidTrailingMaskBits, false);
  assert.equal(templateMask.some((b) => b !== 0), true);
  assert.equal(
    Array.from(templateMask.slice(requiredMaskBytes)).every((b) => b === 0),
    true,
  );
}

test('3x3 brush with 8 same-color pixels and 1 different pixel sends only the 1 changed pixel', () => {
  const canvasSize = 65536;
  const centerX = 100;
  const centerY = -50;
  const brushCells = getBrushPixels(canvasSize, centerX, centerY, 3);
  assert.equal(brushCells.length, 9);

  // All 9 cells are red (11) except the bottom-right corner which is white (1)
  const brushColors = [11, 11, 11, 11, 11, 11, 11, 11, 1];
  const result = buildFilteredColorBrushStamp({
    brushCells,
    brushColors,
    centerX,
    centerY,
    brushSize: 3,
    selectedColor: 11,
    clrIgnore: 1,
  });

  assert.ok(result);
  assert.equal(result.brushPixels.length, 1);
  assert.equal(result.brushPixels[0][3], 1);
  assert.equal(result.brushPixels[0][4], 11);
  validateServerTemplateMask(3, result.templateMask, result.templateColors);

  // Slot 8 is bit 0 of byte 1
  assert.equal(result.templateMask[0], 0);
  assert.equal(result.templateMask[1], 1);
  assert.equal(result.templateColors[8], 11);
});

test('all-same-color brush returns null and sends zero pixels', () => {
  const brushCells = getBrushPixels(65536, 0, 0, 5);
  const brushColors = new Array(25).fill(7);
  const result = buildFilteredColorBrushStamp({
    brushCells,
    brushColors,
    centerX: 0,
    centerY: 0,
    brushSize: 5,
    selectedColor: 7,
    clrIgnore: 1,
  });

  assert.equal(result, null);
});

test('10x10 brush produces valid server mask with exact slot mapping and zero invalid trailing bits', () => {
  const canvasSize = 65536;
  const centerX = 500;
  const centerY = 500;
  const brushCells = getBrushPixels(canvasSize, centerX, centerY, 10);
  assert.equal(brushCells.length, 100);

  // Only top-left (slot 0) and bottom-right (slot 99) differ
  const brushColors = new Array(100).fill(5);
  brushColors[0] = 1;
  brushColors[99] = 2;

  const result = buildFilteredColorBrushStamp({
    brushCells,
    brushColors,
    centerX,
    centerY,
    brushSize: 10,
    selectedColor: 5,
    clrIgnore: 1,
  });

  assert.ok(result);
  assert.equal(result.brushPixels.length, 2);
  validateServerTemplateMask(10, result.templateMask, result.templateColors);
  assert.equal(result.templateMask[0], 1); // bit 0
  assert.equal(result.templateMask[12], 1 << 3); // bit 99 = byte 12, bit 3
});

test('isSameBrushPixelColor matches unset colors via palette lookup like 1x1 placement', () => {
  const palette = {
    rgb: new Uint8Array([202, 227, 255, 255, 255, 255]),
    getIndexOfColor(r, g, b) {
      return (r === 202 && g === 227 && b === 255) ? 24 : 1;
    },
  };
  assert.equal(isSameBrushPixelColor(24, 0, 1, palette), true);
  assert.equal(isSameBrushPixelColor(1, 0, 1, palette), false);
});

test('server Lua cooldown logic charges 0ms for same-color and duplicate pixels while keeping prefix aligned', () => {
  const canvasMap = new Map([
    ['ch:0:0:0:10', 1], // blank white -> red (500ms)
    ['ch:0:0:0:11', 11], // already red -> 0ms
    ['ch:0:0:0:12', 26], // blue -> red (1000ms)
    ['ch:0:0:0:13', 1], // blank white -> red (500ms)
  ]);

  const res = evaluateBrushCooldownBatch({
    points: [
      { key: 'ch:0:0:0', offset: 10, color: 11 },
      { key: 'ch:0:0:0', offset: 11, color: 11 }, // already same color on canvas
      { key: 'ch:0:0:0', offset: 12, color: 11 },
      { key: 'ch:0:0:0', offset: 10, color: 11 }, // duplicate in same batch!
      { key: 'ch:0:0:0', offset: 13, color: 11 },
    ],
    canvasMap,
    initialCd: 0,
    cds: 60000,
    cli: 1,
    blankColorIndex: 1,
    bcd: 500,
    pcd: 1000,
  });

  assert.equal(res.retCode, 0);
  assert.equal(res.processedCnt, 5); // full prefix aligned with client
  assert.equal(res.changedCnt, 3); // only 3 pixels actually changed
  assert.equal(res.cd, 2000); // 500 + 0 + 1000 + 0 + 500 = 2000ms (NOT 4500ms!)
});

test('server Lua cooldown logic returns existingCd and 0 changedCnt when all pixels already match', () => {
  const canvasMap = new Map([
    ['ch:0:0:0:1', 11],
    ['ch:0:0:0:2', 11],
  ]);

  const res = evaluateBrushCooldownBatch({
    points: [
      { key: 'ch:0:0:0', offset: 1, color: 11 },
      { key: 'ch:0:0:0', offset: 2, color: 11 },
    ],
    canvasMap,
    initialCd: -2,
    cdIfNull: 12000,
    cds: 60000,
  });

  assert.equal(res.retCode, 0);
  assert.equal(res.processedCnt, 2);
  assert.equal(res.changedCnt, 0);
  assert.equal(res.cd, 0); // never applies cdIfNull when 0 pixels changed
});

test('server Lua cooldown logic stops cleanly with retCode 9 and exact remainingCd when stack fills', () => {
  const canvasMap = new Map([
    ['ch:0:0:0:1', 1], // 500ms
    ['ch:0:0:0:2', 11], // same color -> 0ms
    ['ch:0:0:0:3', 26], // 1000ms -> exceeds 1200ms cap
  ]);

  const res = evaluateBrushCooldownBatch({
    points: [
      { key: 'ch:0:0:0', offset: 1, color: 11 },
      { key: 'ch:0:0:0', offset: 2, color: 11 },
      { key: 'ch:0:0:0', offset: 3, color: 11 },
    ],
    canvasMap,
    initialCd: 500,
    cds: 1200,
    bcd: 500,
    pcd: 1000,
  });

  assert.equal(res.retCode, 9);
  assert.equal(res.processedCnt, 2);
  assert.equal(res.changedCnt, 1);
  assert.equal(res.cd, 1000);
  assert.equal(res.pxlcd, 200); // remaining stack room (1200 - 1000)
});

test('resolveBrushRevertPlan rolls back overlapping predictions in reverse order so earliest color wins', () => {
  const clientPredictions = [
    [10, 20, 100, 1, 11], // Stamp 1: white -> red
    [10, 20, 101, 1, 11], // Stamp 1: white -> red
    [10, 20, 100, 11, 26], // Stamp 2 overlapping pixel 100: red -> blue
    [10, 20, 102, 2, 26], // Stamp 2: gray -> blue
  ];
  const pixelLocations = [
    [10, 20, 100],
    [10, 20, 101],
  ];

  const plan = resolveBrushRevertPlan(clientPredictions, pixelLocations, 0);
  assert.equal(plan.spliceIndex, 0);
  const byOffset = new Map(plan.restoredPixels.map(([, , off, clr]) => [off, clr]));
  assert.equal(byOffset.get(100), 1); // restored to white (1), NOT red (11)!
  assert.equal(byOffset.get(101), 1);
  assert.equal(byOffset.get(102), 2);
});

test('resolveBrushRevertPlan falls back to later rejected pixel if first rejected pixel was removed by WS broadcast', () => {
  const clientPredictions = [
    [10, 20, 101, 1, 11], // pixel 100 was already spliced by WS update
    [10, 20, 102, 2, 11],
  ];
  const pixelLocations = [
    [10, 20, 100],
    [10, 20, 101],
    [10, 20, 102],
  ];

  const plan = resolveBrushRevertPlan(clientPredictions, pixelLocations, 0);
  assert.equal(plan.spliceIndex, 0);
  assert.equal(plan.restoredPixels.length, 2);
});

test('buildTiled13x13BrushStamps splits a 13x13 stroke into 4 disjoint valid 7x7 server stamps covering all 169 unique pixels', () => {
  const canvasSize = 65536;
  const centerX = 250;
  const centerY = -120;
  const stamps = buildTiled13x13BrushStamps({
    canvasSize,
    centerX,
    centerY,
    getChunkOfPixel,
    getOffsetOfPixel,
    getTargetAndExistingColor: () => ({ targetColor: 12, existingColor: 1 }),
  });

  assert.equal(stamps.length, 4);
  const seen = new Set();
  for (const stamp of stamps) {
    assert.equal(stamp.size, 7);
    validateServerTemplateMask(7, stamp.templateMask, stamp.templateColors);
    assert.ok(stamp.brushPixels.length <= 49);
    for (const [pi, pj, off] of stamp.brushPixels) {
      const key = `${pi}:${pj}:${off}`;
      assert.equal(seen.has(key), false, `duplicate pixel ${key}`);
      seen.add(key);
    }
  }
  assert.equal(seen.size, 169);
});

test('isSameBrushPixelColor treats identical-RGB unset and placed ocean colors as equal in both directions', () => {
  const canvases = JSON.parse(
    readFileSync(new URL('../canvases.json', import.meta.url), 'utf8'),
  );
  const canvas0Colors = canvases['0'].colors;
  const rgb = new Uint8Array(canvas0Colors.flat());
  const palette = { rgb };

  // Canvas 0: index 0 (unset ocean) and index 24 (placed ocean) are both [202, 227, 255]
  assert.equal(isSameBrushPixelColor(0, 24, 1, palette), true);
  assert.equal(isSameBrushPixelColor(24, 0, 1, palette), true);
  // Ocean over red griefing (11) or brown (15) over unset ocean (0) must still paint
  assert.equal(isSameBrushPixelColor(11, 24, 1, palette), false);
  assert.equal(isSameBrushPixelColor(0, 15, 1, palette), false);

  // Canvas 12: index 1 and index 25 share [202, 227, 255]
  const canvas12Palette = { rgb: new Uint8Array(canvases['12'].colors.flat()) };
  assert.equal(isSameBrushPixelColor(1, 25, 2, canvas12Palette), true);
  assert.equal(isSameBrushPixelColor(25, 1, 2, canvas12Palette), true);

  // Canvas 10: index 0 and index 1 share [5, 31, 57]
  const canvas10Palette = { rgb: new Uint8Array(canvases['10'].colors.flat()) };
  assert.equal(isSameBrushPixelColor(0, 1, 1, canvas10Palette), true);
  assert.equal(isSameBrushPixelColor(1, 0, 1, canvas10Palette), true);
});

test('buildEquivalentColorLookup maps duplicate RGB pairs across real canvas palettes', () => {
  const canvases = JSON.parse(
    readFileSync(new URL('../canvases.json', import.meta.url), 'utf8'),
  );

  const lookup0 = buildEquivalentColorLookup(canvases['0'].colors);
  assert.equal(lookup0[0], 24);
  assert.equal(lookup0[24], 0);
  assert.equal(lookup0[11], -1);

  const lookup10 = buildEquivalentColorLookup(canvases['10'].colors);
  assert.equal(lookup10[0], 1);
  assert.equal(lookup10[1], 0);

  const lookup12 = buildEquivalentColorLookup(canvases['12'].colors);
  assert.equal(lookup12[1], 25);
  assert.equal(lookup12[25], 1);
});

test('5x5 ocean brush over unset ocean sends zero pixels, and mixed griefed ocean sends only griefed pixel', () => {
  const canvases = JSON.parse(
    readFileSync(new URL('../canvases.json', import.meta.url), 'utf8'),
  );
  const palette = { rgb: new Uint8Array(canvases['0'].colors.flat()) };
  const brushCells = getBrushPixels(65536, 14451, -1859, 5);

  const allUnsetOcean = new Array(25).fill(0);
  assert.equal(
    buildFilteredColorBrushStamp({
      brushCells,
      brushColors: allUnsetOcean,
      centerX: 14451,
      centerY: -1859,
      brushSize: 5,
      selectedColor: 24,
      clrIgnore: 1,
      palette,
    }),
    null,
  );

  const oneGriefed = new Array(25).fill(0);
  oneGriefed[12] = 11; // red griefing pixel in the center
  const mixed = buildFilteredColorBrushStamp({
    brushCells,
    brushColors: oneGriefed,
    centerX: 14451,
    centerY: -1859,
    brushSize: 5,
    selectedColor: 24,
    clrIgnore: 1,
    palette,
  });
  assert.ok(mixed);
  assert.equal(mixed.brushPixels.length, 1);
  assert.equal(mixed.brushPixels[0][3], 11);
  assert.equal(mixed.brushPixels[0][4], 24);
});

test('evaluateBrushCooldownBatch with equivColorLookup charges 0ms and 0 changedCnt for ocean 24 over unset ocean 0', () => {
  const canvases = JSON.parse(
    readFileSync(new URL('../canvases.json', import.meta.url), 'utf8'),
  );
  const equivColorLookup = buildEquivalentColorLookup(canvases['0'].colors);

  const canvasMap = new Map([
    ['ch:0:0:0:1', 0], // unset ocean
    ['ch:0:0:0:2', 0], // unset ocean
    ['ch:0:0:0:3', 11], // red griefing pixel
  ]);

  const oceanOnly = evaluateBrushCooldownBatch({
    points: [
      { key: 'ch:0:0:0', offset: 1, color: 24 },
      { key: 'ch:0:0:0', offset: 2, color: 24 },
    ],
    canvasMap,
    initialCd: 5000,
    cds: 300000,
    cli: 1,
    blankColorIndex: 1,
    bcd: 500,
    pcd: 1000,
    equivColorLookup,
  });
  assert.equal(oceanOnly.retCode, 0);
  assert.equal(oceanOnly.processedCnt, 2);
  assert.equal(oceanOnly.changedCnt, 0);
  assert.equal(oceanOnly.cd, 5000);
  assert.equal(oceanOnly.pxlcd, 0);

  const mixed = evaluateBrushCooldownBatch({
    points: [
      { key: 'ch:0:0:0', offset: 1, color: 24 }, // unset ocean -> 0ms
      { key: 'ch:0:0:0', offset: 3, color: 24 }, // red -> 1000ms
    ],
    canvasMap,
    initialCd: 5000,
    cds: 300000,
    cli: 1,
    blankColorIndex: 1,
    bcd: 500,
    pcd: 1000,
    equivColorLookup,
  });
  assert.equal(mixed.retCode, 0);
  assert.equal(mixed.processedCnt, 2);
  assert.equal(mixed.changedCnt, 1);
  assert.equal(mixed.cd, 6000);
  assert.equal(mixed.pxlcd, 1000);
});

test('placePixelBrush.lua uses 5-arg stride with equivColor and automatic NAP blocking is disabled in draw flow', () => {
  const luaSrc = readFileSync(
    new URL('../data/redis/lua/placePixelBrush.lua', import.meta.url),
    'utf8',
  );
  assert.match(luaSrc, /15 \+ \(point - 1\) \* 5/);
  assert.match(luaSrc, /equivColor >= 0 and sclr == equivColor/);

  const drawSrc = readFileSync(
    new URL('../core/draw.js', import.meta.url),
    'utf8',
  );
  assert.doesNotMatch(drawSrc, /checkFactionNapProtection/);
  assert.doesNotMatch(drawSrc, /throw new Error\(19\)/);

  const territorySrc = readFileSync(
    new URL('../core/factionTerritory.js', import.meta.url),
    'utf8',
  );
  assert.match(
    territorySrc,
    /export async function checkFactionNapProtection\(\)\s*\{\s*return false;\s*\}/,
  );
});


