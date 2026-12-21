import test from 'node:test';
import assert from 'node:assert/strict';

import { getSeason } from './seasonal.js';

test('winter theme starts on 19 December and wraps over the new year', () => {
  assert.equal(getSeason(new Date(2026, 11, 18)), null);
  assert.equal(getSeason(new Date(2026, 11, 19)).id, 'newyear');
  assert.equal(getSeason(new Date(2026, 11, 31)).id, 'newyear');
  assert.equal(getSeason(new Date(2027, 0, 1)).id, 'newyear');
  assert.equal(getSeason(new Date(2027, 0, 20)).id, 'newyear');
});

test('winter theme lasts until the end of February', () => {
  const lastDay = getSeason(new Date(2027, 1, 28));
  assert.equal(lastDay.id, 'newyear');
  assert.equal(lastDay.garland, true);
  assert.equal(lastDay.snow, true);
  assert.equal(getSeason(new Date(2027, 2, 1)), null);
  assert.equal(getSeason(new Date(2027, 6, 15)), null);
});

test('leap year: winter lasts until 29 February', () => {
  assert.equal(getSeason(new Date(2028, 1, 29)).id, 'newyear');
  assert.equal(getSeason(new Date(2028, 2, 1)), null);
});
