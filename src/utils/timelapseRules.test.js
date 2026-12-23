import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TIMELAPSE_MAX_AREA_PIXELS,
  TIMELAPSE_MAX_DAYS,
  TIMELAPSE_MAX_OUTPUT_DIMENSION,
  buildDateList,
  buildFfmpegArgs,
  buildTimestampSvgOverlay,
  computeDateRangePreset,
  computeTimelapseOutputDimensions,
  computeViewportArea,
  estimateTimelapseStats,
  formatCoordinatePair,
  formatTimelapseFilename,
  normalizeTimelapseArea,
  parseCoordinatePair,
  sampleHistoricalSnapshots,
} from './timelapseRules.js';

test('parseCoordinatePair parses comma, underscore, space, parenthesized, and URL coordinates', () => {
  assert.deepEqual(parseCoordinatePair('12, -34'), [12, -34]);
  assert.deepEqual(parseCoordinatePair('-100_250'), [-100, 250]);
  assert.deepEqual(parseCoordinatePair('(50, 75)'), [50, 75]);
  assert.deepEqual(parseCoordinatePair('https://pixelstates.fun/#d,-420,88,4'), [-420, 88]);
  assert.equal(parseCoordinatePair('not coords'), null);
  assert.equal(formatCoordinatePair(12.4, -7.6), '12, -8');
});

test('normalizeTimelapseArea orders reversed corners, clamps to canvas, and enforces limits', () => {
  const reversed = normalizeTimelapseArea([200, 300], [100, 150], 4096);
  assert.equal(reversed.valid, true);
  assert.equal(reversed.x, 100);
  assert.equal(reversed.y, 150);
  assert.equal(reversed.endX, 200);
  assert.equal(reversed.endY, 300);
  assert.equal(reversed.width, 101);
  assert.equal(reversed.height, 151);

  const tooSmall = normalizeTimelapseArea([10, 10], [10, 10], 4096);
  assert.equal(tooSmall.valid, false);
  assert.equal(tooSmall.error, 'area_too_small');

  const tooLarge = normalizeTimelapseArea([-2000, -2000], [2000, 2000], 65536);
  assert.equal(tooLarge.valid, false);
  assert.equal(tooLarge.error, 'area_too_large');
});

test('computeViewportArea returns a valid area within timelapse limits even when zoomed far out', () => {
  const area = computeViewportArea({
    view: [120, -80],
    viewscale: 0.1,
    viewportWidth: 1440,
    viewportHeight: 900,
    canvasSize: 65536,
  });
  assert.equal(area.valid, true);
  assert.ok(area.pixelCount <= TIMELAPSE_MAX_AREA_PIXELS);
});

test('buildDateList and computeDateRangePreset validate strict dates and inclusive limits', () => {
  const preset = computeDateRangePreset(3, '2026-12-22', '2026-12-01');
  assert.deepEqual(preset, { startDate: '2026-12-20', endDate: '2026-12-22' });

  const clampedPreset = computeDateRangePreset(7, '2026-12-22', '2026-12-20');
  assert.deepEqual(clampedPreset, { startDate: '2026-12-20', endDate: '2026-12-22' });

  const valid = buildDateList('2026-12-20', '2026-12-22');
  assert.equal(valid.valid, true);
  assert.equal(valid.dayCount, 3);
  assert.deepEqual(valid.dates.map((d) => d.compact), ['20261220', '20261221', '20261222']);

  assert.equal(buildDateList('2026-02-30', '2026-03-01').valid, false);
  assert.equal(buildDateList('2026-12-22', '2026-12-20').error, 'start_after_end');
  assert.equal(buildDateList('2026-12-01', '2026-12-20', TIMELAPSE_MAX_DAYS).error, 'range_too_long');
});

test('computeTimelapseOutputDimensions upscales small pixel art crisply and guarantees even dimensions', () => {
  const smallOdd = computeTimelapseOutputDimensions(101, 101, 'auto');
  assert.ok(smallOdd.scale >= 3);
  assert.equal(smallOdd.outputWidth % 2, 0);
  assert.equal(smallOdd.outputHeight % 2, 0);
  assert.ok(smallOdd.outputWidth <= TIMELAPSE_MAX_OUTPUT_DIMENSION);

  const odd1x = computeTimelapseOutputDimensions(151, 99, 1);
  assert.equal(odd1x.scaledWidth, 151);
  assert.equal(odd1x.scaledHeight, 99);
  assert.equal(odd1x.outputWidth, 152);
  assert.equal(odd1x.outputHeight, 100);

  const huge = computeTimelapseOutputDimensions(2000, 500, 4);
  assert.ok(huge.outputWidth <= TIMELAPSE_MAX_OUTPUT_DIMENSION);
  assert.equal(huge.outputWidth % 2, 0);
  assert.equal(huge.outputHeight % 2, 0);
});

test('sampleHistoricalSnapshots preserves first and final frame and flags max frame cap', () => {
  const snaps = Array.from({ length: 10 }, (_, i) => ({ date: '20261222', time: `0${i}00` }));
  const sampled = sampleHistoricalSnapshots(snaps, 3, 100);
  assert.deepEqual(
    sampled.frames.map((f) => f.time),
    ['0000', '0300', '0600', '0900'],
  );
  assert.equal(sampled.exceededMaxFrames, false);

  const withEndPreserved = sampleHistoricalSnapshots(snaps.slice(0, 8), 3, 100);
  assert.equal(withEndPreserved.frames[withEndPreserved.frames.length - 1].time, '0700');

  const overCap = sampleHistoricalSnapshots(snaps, 1, 5);
  assert.equal(overCap.exceededMaxFrames, true);
});

test('buildFfmpegArgs enforces universal yuv420p, faststart, and neighbor pixel scaling', () => {
  const dims = computeTimelapseOutputDimensions(101, 101, 2);
  const mp4Args = buildFfmpegArgs({
    framePattern: '/tmp/tl/frame-%05d.png',
    outputPath: '/tmp/tl/out.mp4',
    fps: 12,
    outputDimensions: dims,
    format: 'mp4',
  });
  assert.ok(mp4Args.includes('libx264'));
  assert.ok(mp4Args.includes('yuv420p'));
  assert.ok(mp4Args.includes('+faststart'));
  const vfArg = mp4Args[mp4Args.indexOf('-vf') + 1];
  assert.match(vfArg, /flags=neighbor/);

  const webmArgs = buildFfmpegArgs({
    framePattern: '/tmp/tl/frame-%05d.png',
    outputPath: '/tmp/tl/out.webm',
    fps: 10,
    outputDimensions: dims,
    format: 'webm',
  });
  assert.ok(webmArgs.includes('libvpx-vp9'));
  assert.ok(webmArgs.includes('yuv420p'));
});

test('estimateTimelapseStats, timestamp SVG, and filename formatting produce safe values', () => {
  const est = estimateTimelapseStats({
    width: 128,
    height: 128,
    dayCount: 2,
    fps: 12,
    frameskip: 2,
    scaleOption: 'auto',
    actualSnapshotCount: 49,
  });
  assert.equal(est.estimatedFrames, 25);
  assert.equal(est.durationSeconds, 2.1);
  assert.equal(est.exceedsMaxFrames, false);

  const svg = buildTimestampSvgOverlay('2026-12-22 14:30 UTC', 400, 300).toString('utf8');
  assert.match(svg, /2026-12-22 14:30 UTC/);
  assert.match(svg, /<svg/);

  assert.equal(
    formatTimelapseFilename({
      canvasId: '0',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      format: 'mp4',
    }),
    'pixelstates-timelapse-c0-2026-12-20-to-2026-12-22.mp4',
  );
});
