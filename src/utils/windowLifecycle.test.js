import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveReuseExistingWindow,
  dedupeRehydratedWindows,
  getClosedWindowCleanupMode,
} from './windowLifecycle.js';

test('resolveReuseExistingWindow ignores stuck open:false windows and marks them for cleanup', () => {
  const windows = [
    { windowId: 10, windowType: 'INVENTORY_MARKET', open: false, hidden: false },
    { windowId: 11, windowType: 'CHAT', open: true, hidden: false },
  ];

  const result = resolveReuseExistingWindow(windows, 'INVENTORY_MARKET');
  assert.equal(result.activeWin, null);
  assert.deepEqual(result.staleClosedIds, [10]);
});

test('resolveReuseExistingWindow reuses active open or hidden window while still collecting stale closed and duplicate active entries', () => {
  const windows = [
    { windowId: 20, windowType: 'INVENTORY_MARKET', open: false, hidden: false },
    { windowId: 21, windowType: 'INVENTORY_MARKET', open: true, hidden: true },
    { windowId: 22, windowType: 'MYFACTIONS', open: true, hidden: false },
    { windowId: 23, windowType: 'MYFACTIONS', open: true, hidden: false },
  ];

  const result = resolveReuseExistingWindow(windows, 'inventory_market');
  assert.equal(result.activeWin?.windowId, 21);
  assert.equal(result.activeWin?.hidden, true);
  assert.deepEqual(result.staleClosedIds, [20]);

  const factionResult = resolveReuseExistingWindow(windows, 'MYFACTIONS');
  assert.equal(factionResult.activeWin?.windowId, 22);
  assert.deepEqual(factionResult.staleClosedIds, [23]);
});

test('dedupeRehydratedWindows drops missing positions, closed entries, and duplicate non-cloneable windows', () => {
  const windows = [
    { windowId: 1, windowType: 'MYFACTIONS', open: true, fullscreen: false, cloneable: false },
    { windowId: 2, windowType: 'MYFACTIONS', open: true, fullscreen: false, cloneable: false },
    { windowId: 3, windowType: 'CHAT', open: true, fullscreen: false, cloneable: true },
    { windowId: 4, windowType: 'CHAT', open: true, fullscreen: false, cloneable: true },
    { windowId: 5, windowType: 'USERAREA', open: true, fullscreen: false, cloneable: false },
    { windowId: 6, windowType: 'SETTINGS', open: false, fullscreen: false, cloneable: false },
  ];
  const positions = {
    1: { xPos: 10, yPos: 10, width: 500, height: 500, z: 1 },
    2: { xPos: 25, yPos: 25, width: 500, height: 500, z: 2 },
    3: { xPos: 30, yPos: 30, width: 350, height: 350, z: 3 },
    4: { xPos: 45, yPos: 45, width: 350, height: 350, z: 4 },
    // windowId 5 intentionally missing position
    6: { xPos: 50, yPos: 50, width: 400, height: 400, z: 6 },
  };

  const result = dedupeRehydratedWindows(windows, positions, true);
  assert.deepEqual(result.windows.map((w) => w.windowId), [1, 3, 4]);
  assert.deepEqual(result.removedIds, [2, 5, 6]);
});

test('getClosedWindowCleanupMode selects immediate, fallback, or none based on open and render flags', () => {
  assert.equal(getClosedWindowCleanupMode(true, false), 'none');
  assert.equal(getClosedWindowCleanupMode(true, true), 'none');
  assert.equal(getClosedWindowCleanupMode(false, false), 'immediate');
  assert.equal(getClosedWindowCleanupMode(false, true), 'fallback');
});
