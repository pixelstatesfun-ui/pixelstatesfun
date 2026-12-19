import test from 'node:test';
import assert from 'node:assert/strict';

import { getSeason } from './seasonal.js';

test('new year season starts on 19 December and wraps over the new year', () => {
  assert.equal(getSeason(new Date(2026, 11, 18)), null);
  assert.equal(getSeason(new Date(2026, 11, 19)).id, 'newyear');
  assert.equal(getSeason(new Date(2026, 11, 31)).id, 'newyear');
  assert.equal(getSeason(new Date(2027, 0, 1)).id, 'newyear');
  assert.equal(getSeason(new Date(2027, 0, 10)).id, 'newyear');
});

test('late winter has snow but no garland, summer has no season', () => {
  const winter = getSeason(new Date(2027, 0, 11));
  assert.equal(winter.id, 'winter');
  assert.equal(winter.garland, false);
  assert.equal(winter.snow, true);
  assert.equal(getSeason(new Date(2027, 2, 1)), null);
  assert.equal(getSeason(new Date(2027, 6, 15)), null);
});
