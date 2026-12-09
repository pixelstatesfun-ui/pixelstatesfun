import assert from 'node:assert/strict';
import test from 'node:test';

import {
  computeOffscreenCanvasDimensions,
  computeScaledHaloDimensions,
  createBoundedByteCache,
  packPixelRecordsToBuffer,
  pruneExpiringMap,
} from './memoryBudget.js';

test('createBoundedByteCache enforces LRU order and entry cap', () => {
  const evicted = [];
  const cache = createBoundedByteCache({
    maxEntries: 2,
    maxBytes: 1024,
    getByteLength: (v) => v.length,
    onEvict: (key) => evicted.push(key),
  });

  cache.set('a', new Uint8Array(10));
  cache.set('b', new Uint8Array(20));
  // Touch 'a' so 'b' becomes least-recently-used
  assert.ok(cache.get('a'));
  cache.set('c', new Uint8Array(30));

  assert.equal(cache.size, 2);
  assert.equal(cache.has('b'), false);
  assert.equal(cache.has('a'), true);
  assert.equal(cache.has('c'), true);
  assert.equal(cache.bytes, 40);
  assert.deepEqual(evicted, ['b']);
});

test('createBoundedByteCache enforces byte budget and overwrite accounting', () => {
  const evicted = [];
  const cache = createBoundedByteCache({
    maxEntries: 10,
    maxBytes: 100,
    getByteLength: (v) => v.byteLength,
    onEvict: (key) => evicted.push(key),
  });

  cache.set('k1', new Uint8Array(60));
  cache.set('k2', new Uint8Array(40));
  assert.equal(cache.bytes, 100);
  assert.equal(cache.size, 2);

  // Overwrite k1 with smaller buffer -> bytes drop cleanly
  cache.set('k1', new Uint8Array(25));
  assert.equal(cache.bytes, 65);

  // Insert k3 (50 bytes) -> exceeds 100 bytes, evicts oldest ('k2')
  cache.set('k3', new Uint8Array(50));
  assert.equal(cache.has('k2'), false);
  assert.equal(cache.has('k1'), true);
  assert.equal(cache.has('k3'), true);
  assert.equal(cache.bytes, 75);
  assert.deepEqual(evicted, ['k2']);

  assert.equal(cache.delete('k1'), true);
  assert.equal(cache.bytes, 50);
  cache.clear();
  assert.equal(cache.size, 0);
  assert.equal(cache.bytes, 0);
});

test('pruneExpiringMap removes expired entries first and enforces maxSize', () => {
  const map = new Map([
    ['expired1', { expiresAt: 900 }],
    ['live1', { expiresAt: 2000 }],
    ['expired2', { expiresAt: 1000 }],
    ['live2', { expiresAt: 3000 }],
    ['live3', { expiresAt: 4000 }],
  ]);

  const removed = pruneExpiringMap(map, 1000, 2);
  assert.equal(removed, 3);
  assert.deepEqual([...map.keys()], ['live2', 'live3']);
});

test('computeOffscreenCanvasDimensions uses viewport size and falls back to screen', () => {
  const desktop = computeOffscreenCanvasDimensions({
    innerWidth: 1280,
    innerHeight: 720,
    screenWidth: 3840,
    screenHeight: 2160,
    margin: 1024,
  });
  assert.deepEqual(desktop, { width: 2304, height: 1744 });

  const fallback = computeOffscreenCanvasDimensions({
    innerWidth: 0,
    innerHeight: 0,
    screenWidth: 391,
    screenHeight: 845,
    margin: 1024,
  });
  assert.deepEqual(fallback, { width: 1416, height: 1870 });
});

test('computeScaledHaloDimensions computes half-res dimensions and clamps scale', () => {
  assert.deepEqual(computeScaledHaloDimensions(1920, 1080, 0.5), {
    width: 960,
    height: 540,
    scale: 0.5,
  });
  assert.deepEqual(computeScaledHaloDimensions(400, 300, 0.05), {
    width: 100,
    height: 75,
    scale: 0.25,
  });
  assert.deepEqual(computeScaledHaloDimensions(400, 300, 4), {
    width: 400,
    height: 300,
    scale: 1,
  });
});

test('packPixelRecordsToBuffer matches exact 4-byte PixelCache binary layout', () => {
  assert.equal(packPixelRecordsToBuffer([]).length, 0);

  const records = [
    [0, 5],
    [0x123456, 31],
    [65535, 63],
  ];
  const packed = packPixelRecordsToBuffer(records);
  assert.equal(packed.length, 12);

  // Record 0: offset 0, color 5
  assert.equal(packed.readUInt8(0), 0);
  assert.equal(packed.readUInt16BE(1), 0);
  assert.equal(packed.readUInt8(3), 5);

  // Record 1: offset 0x123456, color 31
  assert.equal(packed.readUInt8(4), 0x12);
  assert.equal(packed.readUInt16BE(5), 0x3456);
  assert.equal(packed.readUInt8(7), 31);

  // Record 2: offset 0x00FFFF, color 63
  assert.equal(packed.readUInt8(8), 0);
  assert.equal(packed.readUInt16BE(9), 0xFFFF);
  assert.equal(packed.readUInt8(11), 63);
});
