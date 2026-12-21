import test from 'node:test';
import assert from 'node:assert/strict';

import { buildIIDHistory, formatSpan } from './iidHistory.js';

const H = 3600 * 1000;
const s = (did, iid, hours) => ({
  did, iid, country: 'pl', device: 'Mobile', createdAt: hours * H,
});

test('same IID on one device is merged, change is detected', () => {
  const history = buildIIDHistory([
    s(1, 'a', 0), s(1, 'a', 2), s(1, 'b', 6), s(1, 'a', 10),
  ]);
  assert.equal(history.length, 3);
  // newest first
  assert.equal(history[0].iid, 'a');
  assert.equal(history[0].repeat, true);
  assert.equal(history[0].changedAfter, 4 * H);
  assert.equal(history[1].iid, 'b');
  assert.equal(history[1].repeat, false);
  assert.equal(history[1].changedAfter, 4 * H);
  assert.equal(history[2].from, 0);
  assert.equal(history[2].to, 2 * H);
  assert.equal(history[2].changedAfter, null);
});

test('devices are tracked separately and sessions without IID ignored', () => {
  const history = buildIIDHistory([
    s(1, 'a', 0), s(2, 'a', 1), s(2, null, 2),
  ]);
  assert.equal(history.length, 2);
  assert.ok(history.every((entry) => entry.changedAfter === null));
});

test('formatSpan', () => {
  assert.equal(formatSpan(20 * 1000), '<1min');
  assert.equal(formatSpan(30 * 60000), '30min');
  assert.equal(formatSpan(3 * H + 53 * 60000), '3h 53min');
  assert.equal(formatSpan(66 * H), '2d 18h');
  assert.equal(formatSpan(48 * H), '2d');
});
