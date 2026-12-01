import test from 'node:test';
import assert from 'node:assert/strict';

import Palette from '../core/Palette.js';
import { getBrushPixels, getChunkOfPixel, getOffsetOfPixel } from '../core/utils.js';
import { USERLVL } from '../core/constants.js';
import {
  OptimisticPixelTracker,
  buildFilteredBrushPlan,
  computeCooldownBlockDurationMs,
  extractPacketPixels,
  isSamePixelColor,
  resolveServerBrushCommit,
} from './brushPlacement.js';

const TEST_CANVAS_SIZE = 512;
const TEST_PALETTE = new Palette([
  [202, 227, 255], // 0: unset ocean (cli=1)
  [255, 255, 255], // 1: white
  [229, 0, 0], // 2: red
  [0, 131, 199], // 3: blue
  [202, 227, 255], // 4: selectable ocean (same RGB as 0)
]);

test('isSamePixelColor handles exact matches and unset-pixel RGB equivalence', () => {
  assert.equal(isSamePixelColor(2, 2, 1, TEST_PALETTE), true);
  assert.equal(isSamePixelColor(2, 3, 1, TEST_PALETTE), false);
  assert.equal(isSamePixelColor(null, 2, 1, TEST_PALETTE), false);
  // Target color 0 (< cli=1) has RGB [202,227,255], which maps to palette index 4
  assert.equal(isSamePixelColor(4, 0, 1, TEST_PALETTE), true);
  assert.equal(isSamePixelColor(1, 0, 1, TEST_PALETTE), false);
});

test('3x3 brush with 8 matching pixels and 1 differing pixel sends only 1 pixel', () => {
  const brushCells = getBrushPixels(TEST_CANVAS_SIZE, 10, 10, 3);
  assert.equal(brushCells.length, 9);

  // 8 pixels already color 2, only center pixel (index 4) is color 1
  const existingColors = [2, 2, 2, 2, 1, 2, 2, 2, 2];
  const plan = buildFilteredBrushPlan({
    mode: 'color',
    centerX: 10,
    centerY: 10,
    brushSize: 3,
    brushCells,
    existingColors,
    targetColor: 2,
    clrIgnore: 1,
    palette: TEST_PALETTE,
  });

  assert.equal(plan.action, 'single');
  assert.equal(plan.pixel.i, brushCells[4][0]);
  assert.equal(plan.pixel.j, brushCells[4][1]);
  assert.equal(plan.pixel.offset, brushCells[4][2]);
  assert.equal(plan.pixel.existingColor, 1);
  assert.equal(plan.pixel.targetColor, 2);
  assert.equal(plan.stagedPixels.length, 1);
});

test('3x3 brush with all 9 matching pixels returns noop', () => {
  const brushCells = getBrushPixels(TEST_CANVAS_SIZE, 10, 10, 3);
  const existingColors = Array(9).fill(2);
  const plan = buildFilteredBrushPlan({
    mode: 'color',
    centerX: 10,
    centerY: 10,
    brushSize: 3,
    brushCells,
    existingColors,
    targetColor: 2,
    clrIgnore: 1,
    palette: TEST_PALETTE,
  });
  assert.equal(plan.action, 'noop');
});

test('3x3 brush with 3 differing and 6 matching pixels emits exact masked-brush bitmask', () => {
  const brushCells = getBrushPixels(TEST_CANVAS_SIZE, 10, 10, 3);
  // Only indices 0, 4, 8 differ
  const existingColors = [1, 2, 2, 2, 3, 2, 2, 2, 1];
  const plan = buildFilteredBrushPlan({
    mode: 'color',
    centerX: 10,
    centerY: 10,
    brushSize: 3,
    brushCells,
    existingColors,
    targetColor: 2,
    clrIgnore: 1,
    palette: TEST_PALETTE,
  });

  assert.equal(plan.action, 'masked-brush');
  assert.equal(plan.brushPixels.length, 3);

  const [ci, cj] = getChunkOfPixel(TEST_CANVAS_SIZE, 10, 10);
  const coff = getOffsetOfPixel(TEST_CANVAS_SIZE, 10, 10);
  const expanded = extractPacketPixels('template-brush-batch', {
    stamps: [{
      i: ci,
      j: cj,
      offset: coff,
      size: 3,
      templateMask: plan.templateMask,
      templateColors: plan.templateColors,
    }],
  }, TEST_CANVAS_SIZE);

  assert.equal(expanded.length, 3);
  assert.deepEqual(
    expanded.map(([i, j, off]) => [i, j, off]),
    [0, 4, 8].map((idx) => [brushCells[idx][0], brushCells[idx][1], brushCells[idx][2]]),
  );
  assert.ok(expanded.every(([, , , color]) => color === 2));
});

test('3x3 brush with all 9 differing pixels emits full-brush', () => {
  const brushCells = getBrushPixels(TEST_CANVAS_SIZE, 10, 10, 3);
  const existingColors = Array(9).fill(1);
  const plan = buildFilteredBrushPlan({
    mode: 'color',
    centerX: 10,
    centerY: 10,
    brushSize: 3,
    brushCells,
    existingColors,
    targetColor: 2,
    clrIgnore: 1,
    palette: TEST_PALETTE,
  });

  assert.equal(plan.action, 'full-brush');
  assert.equal(plan.brushPixels.length, 9);
});

test('10x10 even brush masked plan maps every slot cleanly within [0..99]', () => {
  const brushCells = getBrushPixels(TEST_CANVAS_SIZE, 20, 20, 10);
  assert.equal(brushCells.length, 100);
  const existingColors = Array(100).fill(2);
  existingColors[0] = 1;
  existingColors[99] = 3;

  const plan = buildFilteredBrushPlan({
    mode: 'color',
    centerX: 20,
    centerY: 20,
    brushSize: 10,
    brushCells,
    existingColors,
    targetColor: 2,
    clrIgnore: 1,
    palette: TEST_PALETTE,
  });

  assert.equal(plan.action, 'masked-brush');
  assert.equal(plan.brushPixels.length, 2);

  const [ci, cj] = getChunkOfPixel(TEST_CANVAS_SIZE, 20, 20);
  const coff = getOffsetOfPixel(TEST_CANVAS_SIZE, 20, 20);
  const expanded = extractPacketPixels('template-brush-batch', {
    stamps: [{
      i: ci,
      j: cj,
      offset: coff,
      size: 10,
      templateMask: plan.templateMask,
      templateColors: plan.templateColors,
    }],
  }, TEST_CANVAS_SIZE);

  assert.equal(expanded.length, 2);
  assert.deepEqual(expanded[0], [brushCells[0][0], brushCells[0][1], brushCells[0][2], 2]);
  assert.deepEqual(expanded[1], [brushCells[99][0], brushCells[99][1], brushCells[99][2], 2]);
});

test('resolveServerBrushCommit commits only the exact placedIndices from placePixelBrush.lua', () => {
  const placedPixels = [
    [1, 1, 10, 2],
    [1, 1, 11, 2],
    [1, 1, 12, 2],
    [1, 1, 13, 2],
    [1, 1, 14, 2],
  ];
  // Suppose indices 0, 1, 2, 3 were already color 2 on Redis, only index 4 changed!
  const result = resolveServerBrushCommit(placedPixels, [4], 1, 0, null);
  assert.equal(result.committedCount, 1);
  assert.deepEqual(result.committedPixels, [[1, 1, 14, 2]]);
  assert.equal(result.placedIndexSet.has(4), true);
  assert.equal(result.placedIndexSet.has(0), false);

  // If errorLater is set, zero pixels are committed
  const blocked = resolveServerBrushCommit(placedPixels, [4], 1, 0, 10);
  assert.equal(blocked.committedCount, 0);
  assert.deepEqual(blocked.committedPixels, []);
});

test('OptimisticPixelTracker reverts rejected pixels on cooldown exhaustion without reload', () => {
  const tracker = new OptimisticPixelTracker();
  const canvasId = '0';

  // User clicks a 3-pixel masked brush when stack is already full
  tracker.stageAttempt(canvasId, [
    [1, 1, 100, 1, 2],
    [1, 1, 101, 3, 2],
    [1, 1, 102, 4, 2],
  ]);
  const reqId = tracker.registerRequest(canvasId, [
    [1, 1, 100, 2],
    [1, 1, 101, 2],
    [1, 1, 102, 2],
  ]);

  const reverts = tracker.resolveRequest(reqId, { retCode: 9, pxlCnt: 0, wait: 60000 });
  assert.deepEqual(reverts, [
    [1, 1, 100, 1],
    [1, 1, 101, 3],
    [1, 1, 102, 4],
  ]);
});

test('OptimisticPixelTracker reverts only rejected tail pixels on partial brush placement', () => {
  const tracker = new OptimisticPixelTracker();
  const canvasId = '0';

  tracker.stageAttempt(canvasId, [
    [1, 1, 10, 1, 2],
    [1, 1, 11, 1, 2],
    [1, 1, 12, 3, 2],
    [1, 1, 13, 4, 2],
  ]);
  const reqId = tracker.registerRequest(canvasId, [
    [1, 1, 10, 2],
    [1, 1, 11, 2],
    [1, 1, 12, 2],
    [1, 1, 13, 2],
  ]);

  // Server accepted 2 pixels, ran out of cooldown on pixel 3
  const reverts = tracker.resolveRequest(reqId, { retCode: 9, pxlCnt: 2, wait: 60000 });
  assert.deepEqual(reverts, [
    [1, 1, 12, 3],
    [1, 1, 13, 4],
  ]);
});

test('OptimisticPixelTracker preserves true base color across rapid overlapping rejected clicks', () => {
  const tracker = new OptimisticPixelTracker();
  const canvasId = '0';

  // Click 1 sees true base color 1 (white), tries to paint 2 (red)
  tracker.stageAttempt(canvasId, [[1, 1, 50, 1, 2]]);
  const req1 = tracker.registerRequest(canvasId, [[1, 1, 50, 2]]);

  // Click 2 runs BEFORE req1 returns; Renderer2D currently shows optimistic 2 (red),
  // so Click 2 passes existingColor = 2 trying to paint 3 (blue)
  tracker.stageAttempt(canvasId, [[1, 1, 50, 2, 3]]);
  const req2 = tracker.registerRequest(canvasId, [[1, 1, 50, 3]]);

  // Req 1 rejected -> cell still has req2 pending so does not flicker prematurely
  assert.deepEqual(tracker.resolveRequest(req1, { retCode: 9, pxlCnt: 0 }), []);

  // Req 2 rejected -> MUST revert back to TRUE original color 1 (white), NOT optimistic 2 (red)!
  assert.deepEqual(tracker.resolveRequest(req2, { retCode: 9, pxlCnt: 0 }), [
    [1, 1, 50, 1],
  ]);
});

test('OptimisticPixelTracker respects concurrent server PIXEL_UPDATE_OP over stale base color', () => {
  const tracker = new OptimisticPixelTracker();
  const canvasId = '0';

  tracker.stageAttempt(canvasId, [[1, 1, 77, 1, 2]]);
  const reqId = tracker.registerRequest(canvasId, [[1, 1, 77, 2]]);

  // While in flight, another player paints (1, 1, 77) to color 3 (blue)
  tracker.onServerPixelUpdate(canvasId, 1, 1, [[77, 3]]);

  // Our request is rejected -> reverts to server-authoritative color 3, NOT old color 1!
  const reverts = tracker.resolveRequest(reqId, { retCode: 9, pxlCnt: 0 });
  assert.deepEqual(reverts, [[1, 1, 77, 3]]);
});

test('OptimisticPixelTracker protects skipped same-color pixels on retCode === 0', () => {
  const tracker = new OptimisticPixelTracker();
  const canvasId = '0';

  tracker.stageAttempt(canvasId, [
    [1, 1, 10, 1, 2],
    [1, 1, 11, 1, 2],
  ]);
  const reqId = tracker.registerRequest(canvasId, [
    [1, 1, 10, 2],
    [1, 1, 11, 2],
  ]);

  // Server saw pixel 11 was already color 2, so pxlCnt = 1 with retCode = 0
  const corrections = tracker.resolveRequest(reqId, { retCode: 0, pxlCnt: 1 });
  assert.deepEqual(corrections, [[1, 1, 11, 2]]);
});

test('OptimisticPixelTracker proactive cooldown guard blocks exhausted stack without blocking admins', () => {
  const tracker = new OptimisticPixelTracker();
  const now = 1_000_000;
  const baseState = {
    user: {
      userlvl: USERLVL.USER,
      vipTier: 0,
      vipEnabled: true,
      wait: now + 59700, // 59.7s left on a 60s stack, min cost 500ms -> 60.2s > 60.12s
    },
    canvas: {
      canvasId: '0',
      canvases: {
        0: {
          bcd: 500,
          pcd: 1000,
          cds: 60000,
          cooldownsByVipTier: {
            0: { bcd: 500, pcd: 1000, cds: 60000 },
          },
        },
      },
    },
  };

  assert.equal(tracker.isPlacementBlockedByCooldown(baseState, now), true);

  // With plenty of stack room left (30s / 60s), placement is allowed
  const roomyState = {
    ...baseState,
    user: { ...baseState.user, wait: now + 30000 },
  };
  assert.equal(tracker.isPlacementBlockedByCooldown(roomyState, now), false);

  // Admins are never blocked
  const adminState = {
    ...baseState,
    user: { ...baseState.user, userlvl: USERLVL.ADMIN },
  };
  assert.equal(tracker.isPlacementBlockedByCooldown(adminState, now), false);

  // Server retCode 9 lockout blocks until expiry
  const blockMs = computeCooldownBlockDurationMs(
    { retCode: 9, wait: 59800, coolDownSeconds: -1 },
    baseState,
  );
  assert.equal(blockMs, 1000);
  tracker.setCooldownBlockedUntil(now + blockMs);
  assert.equal(tracker.isPlacementBlockedByCooldown(roomyState, now + 500), true);
  assert.equal(tracker.isPlacementBlockedByCooldown(roomyState, now + 1001), false);
});

test('OptimisticPixelTracker revertAllPending cleans up on socket disconnect', () => {
  const tracker = new OptimisticPixelTracker();
  tracker.stageAttempt('0', [[2, 3, 40, 1, 2]]);
  tracker.registerRequest('0', [[2, 3, 40, 2]]);
  const reverts = tracker.revertAllPending('0');
  assert.deepEqual(reverts, [[2, 3, 40, 1]]);
  assert.deepEqual(tracker.revertAllPending('0'), []);
});
