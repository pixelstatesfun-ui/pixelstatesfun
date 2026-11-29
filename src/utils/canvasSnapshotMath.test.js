import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStrictTwoToOneBox,
  getIntersectingTiles,
  selectTileZoomForSpan,
} from './canvasSnapshotMath.js';

test('computeStrictTwoToOneBox enforces min 1000x500 and exact 2:1 ratio for small zones', () => {
  const box = computeStrictTwoToOneBox(
    { minX: 4750, maxX: 4878, minY: -9980, maxY: -9820 },
    65536,
  );
  assert.equal(box.worldW, 1000);
  assert.equal(box.worldH, 500);
  assert.equal(box.outW, 1000);
  assert.equal(box.outH, 500);
  assert.equal(box.outW, box.outH * 2);
  assert.equal(box.wx2 - box.wx1, 1000);
  assert.equal(box.wy2 - box.wy1, 500);
});

test('computeStrictTwoToOneBox expands proportionally in strict 2:1 when zone grows large', () => {
  const box = computeStrictTwoToOneBox(
    { minX: 0, maxX: 1200, minY: 0, maxY: 600 },
    65536,
  );
  assert.ok(box.worldW >= 1680);
  assert.equal(box.worldW, box.worldH * 2);
  assert.ok(box.outW >= 1000);
  assert.ok(box.outH >= 500);
  assert.equal(box.outW, box.outH * 2);
});

test('computeStrictTwoToOneBox clamps within small canvases while keeping 1000x500 output and 2:1 ratio', () => {
  const box = computeStrictTwoToOneBox(
    { minX: -200, maxX: -150, minY: -200, maxY: -150 },
    512,
  );
  assert.equal(box.worldW, 512);
  assert.equal(box.worldH, 256);
  assert.equal(box.wx1, -256);
  assert.equal(box.wx2, 256);
  assert.ok(box.wy1 >= -256 && box.wy2 <= 256);
  assert.equal(box.outW, 1000);
  assert.equal(box.outH, 500);
});

test('selectTileZoomForSpan picks zoom 7 for 1000px Earth snapshot and bounded tile count', () => {
  const zoom = selectTileZoomForSpan(1000, 65536, 1000);
  assert.equal(zoom, 7);
  const tiles = getIntersectingTiles(4312, -10149, 5312, -9649, 65536, zoom);
  assert.ok(tiles.length >= 2 && tiles.length <= 9);
});
