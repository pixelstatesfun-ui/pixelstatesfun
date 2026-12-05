import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getBrushPixels,
  getChunkOfPixel,
  getOffsetOfPixel,
} from '../core/utils.js';
import {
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

