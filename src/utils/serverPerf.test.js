import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildIndexedWarGraph,
  createDeduplicatedQueue,
  createTtlSingleFlightCache,
  runWithConcurrencyLimit,
} from './serverPerf.js';
import { buildWarSideSets } from './warCombatRules.js';

test('createTtlSingleFlightCache caches hits, expires by TTL, and coalesces concurrent misses', async () => {
  let fakeNow = 1000;
  let loadCalls = 0;
  const cache = createTtlSingleFlightCache({
    ttlMs: 500,
    maxEntries: 2,
    nowFn: () => fakeNow,
  });

  const loader = async () => {
    loadCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 15));
    return { v: loadCalls };
  };

  // Concurrent stampede should trigger only 1 load
  const [a, b, c] = await Promise.all([
    cache.getOrLoad('k1', loader),
    cache.getOrLoad('k1', loader),
    cache.getOrLoad('k1', loader),
  ]);
  assert.equal(loadCalls, 1);
  assert.deepEqual(a, { v: 1 });
  assert.deepEqual(b, { v: 1 });
  assert.deepEqual(c, { v: 1 });

  // Within TTL -> cached hit
  fakeNow = 1499;
  const hit = await cache.getOrLoad('k1', loader);
  assert.equal(loadCalls, 1);
  assert.deepEqual(hit, { v: 1 });

  // After TTL -> reloads
  fakeNow = 1500;
  const refreshed = await cache.getOrLoad('k1', loader);
  assert.equal(loadCalls, 2);
  assert.deepEqual(refreshed, { v: 2 });

  // Bounded maxEntries eviction
  cache.set('k2', 'v2');
  cache.set('k3', 'v3');
  assert.equal(cache.size(), 2);
  assert.equal(cache.has('k1'), false);
  assert.equal(cache.get('k2'), 'v2');
  assert.equal(cache.get('k3'), 'v3');

  // Explicit delete & clear
  cache.delete('k2');
  assert.equal(cache.has('k2'), false);
  cache.clear();
  assert.equal(cache.size(), 0);
});

test('createDeduplicatedQueue deduplicates in O(1), preserves FIFO order, and compacts cleanly', () => {
  const q = createDeduplicatedQueue();
  assert.equal(q.enqueue(10), true);
  assert.equal(q.enqueue(20), true);
  assert.equal(q.enqueue(10), false);
  assert.equal(q.size(), 2);
  assert.equal(q.has(10), true);
  assert.equal(q.dequeue(), 10);
  assert.equal(q.has(10), false);
  // Can re-enqueue after dequeue
  assert.equal(q.enqueue(10), true);
  assert.equal(q.dequeue(), 20);
  assert.equal(q.dequeue(), 10);
  assert.equal(q.dequeue(), undefined);
  assert.equal(q.size(), 0);

  // Stress compaction beyond 64 items
  for (let i = 0; i < 200; i += 1) {
    assert.equal(q.enqueue(i), true);
  }
  for (let i = 0; i < 150; i += 1) {
    assert.equal(q.dequeue(), i);
  }
  assert.equal(q.size(), 50);
  assert.equal(q.dequeue(), 150);
});

test('buildIndexedWarGraph pre-indexes direct wars, allies, and excludes mutual allies', () => {
  const wars = [
    { id: 101, factionA: 1, factionB: 2 },
    { id: 102, factionA: 3, factionB: 4 },
  ];
  const allyMap = new Map([
    [1, new Set([10, 99])],
    [2, new Set([20, 99])], // 99 is allied to both 1 and 2 -> excluded from war 101
    [10, new Set([1])],
    [20, new Set([2])],
    [99, new Set([1, 2])],
  ]);

  const indexed = buildIndexedWarGraph(wars, allyMap, buildWarSideSets);

  const f1Matches = indexed.factionWarMatches.get(1);
  assert.equal(f1Matches.length, 1);
  assert.equal(f1Matches[0].warLogId, 101);
  assert.equal(f1Matches[0].side, 'attacker');
  assert.equal(f1Matches[0].opposingFactions.has(2), true);
  assert.equal(f1Matches[0].opposingFactions.has(20), true);

  // Ally of attacker gets attacker side
  const f10Matches = indexed.factionWarMatches.get(10);
  assert.equal(f10Matches.length, 1);
  assert.equal(f10Matches[0].side, 'attacker');

  // Ally of defender gets defender side
  const f20Matches = indexed.factionWarMatches.get(20);
  assert.equal(f20Matches.length, 1);
  assert.equal(f20Matches[0].side, 'defender');
  assert.deepEqual(
    indexed.factionAllOpposingArrays.get(20).sort((a, b) => a - b),
    [1, 10, 99],
  );

  // Mutual ally (99) is on both sides of war 101 so must have no match
  assert.equal(indexed.factionWarMatches.get(99), undefined);
  // Neutral faction
  assert.equal(indexed.factionWarMatches.get(555), undefined);
});

test('runWithConcurrencyLimit respects max concurrency and preserves item order', async () => {
  let active = 0;
  let peak = 0;
  const input = [1, 2, 3, 4, 5, 6, 7, 8];
  const output = await runWithConcurrencyLimit(input, 3, async (val) => {
    active += 1;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, (9 - val) * 2));
    active -= 1;
    return val * 10;
  });

  assert.ok(peak <= 3, `Expected peak concurrency <= 3, got ${peak}`);
  assert.deepEqual(output, [10, 20, 30, 40, 50, 60, 70, 80]);
});
