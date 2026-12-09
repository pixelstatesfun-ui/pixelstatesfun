import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveReuseExistingWindow,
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

test('resolveReuseExistingWindow reuses active open or hidden window while still collecting stale closed duplicates', () => {
  const windows = [
    { windowId: 20, windowType: 'INVENTORY_MARKET', open: false, hidden: false },
    { windowId: 21, windowType: 'INVENTORY_MARKET', open: true, hidden: true },
  ];

  const result = resolveReuseExistingWindow(windows, 'inventory_market');
  assert.equal(result.activeWin?.windowId, 21);
  assert.equal(result.activeWin?.hidden, true);
  assert.deepEqual(result.staleClosedIds, [20]);
});

test('getClosedWindowCleanupMode selects immediate, fallback, or none based on open and render flags', () => {
  assert.equal(getClosedWindowCleanupMode(true, false), 'none');
  assert.equal(getClosedWindowCleanupMode(true, true), 'none');
  assert.equal(getClosedWindowCleanupMode(false, false), 'immediate');
  assert.equal(getClosedWindowCleanupMode(false, true), 'fallback');
});
