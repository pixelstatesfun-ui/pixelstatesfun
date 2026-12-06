import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createCoalescedCounterFlusher,
  createKeyedMutexQueue,
  createSingleFlight,
} from './pixelDrawReliability.js';

test('createKeyedMutexQueue serializes same IP and never deadlocks after thrown error', async () => {
  const mutex = createKeyedMutexQueue();
  const order = [];

  // First call throws a non-numeric unexpected error (the exact scenario that
  // previously deadlocked ipQueues permanently).
  await assert.rejects(
    mutex.runExclusive('1.2.3.4', async () => {
      order.push('first-start');
      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
      throw new Error('MariaDB pool timeout');
    }),
    /MariaDB pool timeout/,
  );

  // Idle key must be evicted immediately after unlock
  assert.equal(mutex.size(), 0);
  assert.equal(mutex.has('1.2.3.4'), false);

  // Subsequent calls on the same IP must proceed cleanly in FIFO order
  const p1 = mutex.runExclusive('1.2.3.4', async () => {
    order.push('second-start');
    await new Promise((resolve) => {
      setTimeout(resolve, 15);
    });
    order.push('second-end');
    return 'ok-2';
  });
  const p2 = mutex.runExclusive('1.2.3.4', async () => {
    order.push('third-start');
    return 'ok-3';
  });
  // Distinct IP runs concurrently without waiting for 1.2.3.4
  const pOther = mutex.runExclusive('5.6.7.8', async () => {
    order.push('other-ip');
    return 'ok-other';
  });

  const results = await Promise.all([p1, p2, pOther]);
  assert.deepEqual(results, ['ok-2', 'ok-3', 'ok-other']);
  assert.equal(mutex.size(), 0);
  assert.ok(order.indexOf('second-end') < order.indexOf('third-start'));
  assert.ok(order.indexOf('other-ip') < order.indexOf('second-end'));
});

test('createKeyedMutexQueue unlock is idempotent and preserves chained waiters', async () => {
  const mutex = createKeyedMutexQueue();
  const unlock1 = await mutex.acquire('9.9.9.9');
  const waiterPromise = mutex.acquire('9.9.9.9');

  // Calling unlock1 twice must not corrupt or evict waiterPromise
  unlock1();
  unlock1();
  assert.equal(mutex.has('9.9.9.9'), true);

  const unlock2 = await waiterPromise;
  unlock2();
  assert.equal(mutex.size(), 0);
});

test('createCoalescedCounterFlusher batches bursts per key and enforces single-flight per key', async () => {
  const flushed = [];
  let maxConcurrent = 0;
  let currentConcurrent = 0;
  const activeKeys = new Set();
  let overlapDetected = false;

  const flusher = createCoalescedCounterFlusher({
    flushIntervalMs: 20,
    maxConcurrency: 2,
    mergePayload: (a, b) => ({
      count: a.count + b.count,
    }),
    onFlush: async (key, payload) => {
      if (activeKeys.has(key)) {
        overlapDetected = true;
      }
      activeKeys.add(key);
      currentConcurrent += 1;
      maxConcurrent = Math.max(maxConcurrent, currentConcurrent);
      await new Promise((resolve) => {
        setTimeout(resolve, 15);
      });
      flushed.push({ key, count: payload.count });
      currentConcurrent -= 1;
      activeKeys.delete(key);
    },
  });

  // Burst 10 updates for user 1 and 5 updates for user 2 and 3 for user 3
  for (let i = 0; i < 10; i += 1) {
    flusher.enqueue('u1', { count: 1 });
  }
  for (let i = 0; i < 5; i += 1) {
    flusher.enqueue('u2', { count: 2 });
  }
  for (let i = 0; i < 3; i += 1) {
    flusher.enqueue('u3', { count: 3 });
  }

  await flusher.flushAllNow();

  assert.equal(overlapDetected, false);
  assert.ok(maxConcurrent <= 2);
  const totals = new Map(flushed.map((f) => [f.key, f.count]));
  assert.equal(totals.get('u1'), 10);
  assert.equal(totals.get('u2'), 10);
  assert.equal(totals.get('u3'), 9);
  assert.equal(flushed.length, 3);
});

test('createCoalescedCounterFlusher retries transient failures without losing pixel deltas', async () => {
  let attempts = 0;
  const committed = [];

  const flusher = createCoalescedCounterFlusher({
    flushIntervalMs: 10,
    maxConcurrency: 1,
    maxRetries: 2,
    mergePayload: (a, b) => a + b,
    onFlush: async (_key, count) => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error('ER_LOCK_WAIT_TIMEOUT');
      }
      committed.push(count);
    },
  });

  flusher.enqueue('f1:u1', 4);
  flusher.enqueue('f1:u1', 6);
  await flusher.flushAllNow();

  assert.equal(attempts, 2);
  assert.deepEqual(committed, [10]);
});

test('createSingleFlight deduplicates concurrent computations and clears after completion', async () => {
  const sf = createSingleFlight();
  let calls = 0;

  const work = () => sf.run('mask:1', async () => {
    calls += 1;
    await new Promise((resolve) => {
      setTimeout(resolve, 15);
    });
    return `result-${calls}`;
  });

  const [a, b, c] = await Promise.all([work(), work(), work()]);
  assert.equal(calls, 1);
  assert.equal(a, 'result-1');
  assert.equal(b, 'result-1');
  assert.equal(c, 'result-1');
  assert.equal(sf.inFlightSize(), 0);

  // Subsequent call after completion runs fresh
  const d = await work();
  assert.equal(calls, 2);
  assert.equal(d, 'result-2');
});
