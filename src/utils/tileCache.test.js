import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVersionedTileUrl,
  getTileCacheBucket,
  getTileRefreshIntervalMs,
} from './tileCache.js';
import { TILE_CACHE_VERSION } from '../core/constants.js';

test('getTileRefreshIntervalMs scales monotonically from close to distant zoom levels', () => {
  const z7 = getTileRefreshIntervalMs(7, 8);
  const z6 = getTileRefreshIntervalMs(6, 8);
  const z5 = getTileRefreshIntervalMs(5, 8);
  const z4 = getTileRefreshIntervalMs(4, 8);
  const z3 = getTileRefreshIntervalMs(3, 8);
  const z2 = getTileRefreshIntervalMs(2, 8);
  const z1 = getTileRefreshIntervalMs(1, 8);
  const z0 = getTileRefreshIntervalMs(0, 8);

  assert.equal(z7, 60 * 1000);
  assert.equal(z6, 2 * 60 * 1000);
  assert.equal(z5, 3 * 60 * 1000);
  assert.equal(z4, 5 * 60 * 1000);
  assert.equal(z3, 10 * 60 * 1000);
  assert.equal(z2, 20 * 60 * 1000);
  assert.equal(z1, 30 * 60 * 1000);
  assert.equal(z0, 30 * 60 * 1000);
  assert.ok(z7 < z6 && z6 < z5 && z5 < z4 && z4 < z3 && z3 < z2 && z2 < z1);
});

test('getTileCacheBucket stays stable inside a bucket and rolls over after interval', () => {
  const t0 = 1764460800000; // aligned to hour
  const bStart = getTileCacheBucket(7, 8, t0);
  const bSame = getTileCacheBucket(7, 8, t0 + 30 * 1000);
  const bNext = getTileCacheBucket(7, 8, t0 + 60 * 1000);
  assert.equal(bStart, bSame);
  assert.equal(bNext, bStart + 1);

  const z0Start = getTileCacheBucket(0, 8, t0);
  const z0Same = getTileCacheBucket(0, 8, t0 + 15 * 60 * 1000);
  const z0Next = getTileCacheBucket(0, 8, t0 + 30 * 60 * 1000);
  assert.equal(z0Start, z0Same);
  assert.equal(z0Next, z0Start + 1);
});

test('buildVersionedTileUrl busts legacy 20261004-world-land cache and formats query params cleanly', () => {
  const now = 1764460800000;
  const url = buildVersionedTileUrl('/tiles/0/0/0/0.webp', 0, 8, now);
  assert.ok(url.startsWith('/tiles/0/0/0/0.webp?v='));
  assert.ok(!url.includes('20261004-world-land'));
  assert.ok(url.includes(encodeURIComponent(TILE_CACHE_VERSION)));
  assert.ok(url.includes('-z0-'));

  // Preserves existing query strings with &
  const urlWithExisting = buildVersionedTileUrl('/tiles/0/5/1/2.webp?foo=1', 5, 8, now);
  assert.ok(urlWithExisting.startsWith('/tiles/0/5/1/2.webp?foo=1&v='));
});
