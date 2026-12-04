import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PLACEMENT_ANCHOR_CENTER,
  PLACEMENT_ANCHOR_TOP_LEFT,
  DEFAULT_PLACEMENT_OPACITY,
  clampPlacementOpacity,
  clampPlacementOrigin,
  computePlacementOrigin,
  nudgePlacementOrigin,
  hitTestPlacementBox,
  deriveDefaultTemplateTitle,
} from './templatePlacement.js';

test('clampPlacementOpacity bounds opacity cleanly between 15 and 100', () => {
  assert.equal(clampPlacementOpacity(undefined), DEFAULT_PLACEMENT_OPACITY);
  assert.equal(clampPlacementOpacity('bad'), DEFAULT_PLACEMENT_OPACITY);
  assert.equal(clampPlacementOpacity(0), 15);
  assert.equal(clampPlacementOpacity(50.4), 50);
  assert.equal(clampPlacementOpacity(140), 100);
});

test('computePlacementOrigin centers template on cursor by default and supports top-left anchor', () => {
  assert.deepEqual(
    computePlacementOrigin({
      cursorWorldX: 100,
      cursorWorldY: 200,
      width: 40,
      height: 20,
      anchor: PLACEMENT_ANCHOR_CENTER,
      canvasSize: 65536,
    }),
    [80, 190],
  );

  assert.deepEqual(
    computePlacementOrigin({
      cursorWorldX: 100.8,
      cursorWorldY: -50.2,
      width: 40,
      height: 20,
      anchor: PLACEMENT_ANCHOR_TOP_LEFT,
      canvasSize: 65536,
    }),
    [100, -51],
  );
});

test('clampPlacementOrigin keeps template within canvas boundaries', () => {
  // 512x512 canvas => [-256, 255]; a 50x40 template max origin is (206, 216)
  assert.deepEqual(clampPlacementOrigin(-400, -400, 50, 40, 512), [-256, -256]);
  assert.deepEqual(clampPlacementOrigin(400, 400, 50, 40, 512), [206, 216]);
  assert.deepEqual(clampPlacementOrigin(10, -20, 50, 40, 512), [10, -20]);
});

test('nudgePlacementOrigin shifts by exact 1px and 10px steps with clamping', () => {
  assert.deepEqual(
    nudgePlacementOrigin({
      x: 10, y: -5, dx: 1, dy: -1, width: 32, height: 32, canvasSize: 1024,
    }),
    [11, -6],
  );
  assert.deepEqual(
    nudgePlacementOrigin({
      x: -510, y: 490, dx: -10, dy: 20, width: 32, height: 32, canvasSize: 1024,
    }),
    [-512, 480],
  );
});

test('hitTestPlacementBox accurately detects interior hits and margin padding', () => {
  assert.equal(
    hitTestPlacementBox({
      worldX: 50, worldY: 50, x: 40, y: 40, width: 20, height: 20,
    }),
    true,
  );
  assert.equal(
    hitTestPlacementBox({
      worldX: 65, worldY: 50, x: 40, y: 40, width: 20, height: 20,
    }),
    false,
  );
  assert.equal(
    hitTestPlacementBox({
      worldX: 65, worldY: 50, x: 40, y: 40, width: 20, height: 20, marginWorld: 6,
    }),
    true,
  );
});

test('deriveDefaultTemplateTitle cleans filenames and avoids duplicates', () => {
  assert.equal(deriveDefaultTemplateTitle('my_flag-art.png', []), 'my flag art');
  assert.equal(
    deriveDefaultTemplateTitle('Castle.webp', ['Castle', 'Castle 2']),
    'Castle 3',
  );
  assert.equal(deriveDefaultTemplateTitle('', []), 'Template');
});
