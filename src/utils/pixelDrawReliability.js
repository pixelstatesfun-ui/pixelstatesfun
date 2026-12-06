/*
 * Pure reliability primitives for pixel placement:
 * 1) Keyed mutex queue (`createKeyedMutexQueue`) that guarantees unlock on
 *    exceptions and cleans up idle entries so no IP can ever deadlock.
 * 2) Coalesced counter flusher (`createCoalescedCounterFlusher`) that batches
 *    rapid per-user / per-faction pixel deltas into bounded-concurrency writes
 *    so MariaDB connection pools and row locks never saturate under load.
 * 3) Single-flight deduplicator (`createSingleFlight`) so expensive cache
 *    recomputations never stampede concurrently.
 */

export function createKeyedMutexQueue() {
  const queues = new Map();

  function acquire(key) {
    const prev = queues.get(key) || Promise.resolve();
    let releaseLock;
    const current = new Promise((resolve) => {
      releaseLock = resolve;
    });
    queues.set(key, current);

    let released = false;
    const unlock = () => {
      if (released) return;
      released = true;
      if (queues.get(key) === current) {
        queues.delete(key);
      }
      releaseLock();
    };

    return prev.then(() => unlock);
  }

  async function runExclusive(key, fn) {
    const unlock = await acquire(key);
    try {
      return await fn();
    } finally {
      unlock();
    }
  }

  return {
    acquire,
    runExclusive,
    size: () => queues.size,
    has: (key) => queues.has(key),
  };
}

export function createCoalescedCounterFlusher({
  flushIntervalMs = 1000,
  maxConcurrency = 2,
  maxRetries = 2,
  mergePayload,
  onFlush,
  onError = null,
}) {
  const pending = new Map();
  const inFlightKeys = new Set();
  let activeWorkers = 0;
  let timer = null;

  function scheduleFlush() {
    if (timer || pending.size === 0) return;
    timer = setTimeout(() => {
      timer = null;
      drain();
    }, flushIntervalMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  function enqueue(key, delta) {
    const existing = pending.get(key);
    if (existing) {
      existing.payload = mergePayload(existing.payload, delta);
    } else {
      pending.set(key, {
        payload: delta,
        retries: 0,
      });
    }
    scheduleFlush();
  }

  function pickNextReadyKey() {
    for (const key of pending.keys()) {
      if (!inFlightKeys.has(key)) {
        return key;
      }
    }
    return null;
  }

  function drain() {
    while (activeWorkers < maxConcurrency) {
      const key = pickNextReadyKey();
      if (key === null) break;

      const entry = pending.get(key);
      pending.delete(key);
      inFlightKeys.add(key);
      activeWorkers += 1;

      Promise.resolve()
        .then(() => onFlush(key, entry.payload))
        .catch((error) => {
          if (onError) {
            onError(error, key, entry.payload);
          }
          if (entry.retries < maxRetries) {
            const current = pending.get(key);
            if (current) {
              current.payload = mergePayload(entry.payload, current.payload);
              current.retries = Math.max(current.retries, entry.retries + 1);
            } else {
              pending.set(key, {
                payload: entry.payload,
                retries: entry.retries + 1,
              });
            }
          }
        })
        .finally(() => {
          inFlightKeys.delete(key);
          activeWorkers -= 1;
          if (pending.size > 0) {
            if (pickNextReadyKey() !== null) {
              drain();
            } else {
              scheduleFlush();
            }
          }
        });
    }
  }

  async function flushAllNow() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    while (pending.size > 0 || activeWorkers > 0) {
      drain();
      if (activeWorkers > 0 || pending.size > 0) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => {
          setTimeout(resolve, 10);
        });
      }
    }
  }

  return {
    enqueue,
    drain,
    flushAllNow,
    pendingSize: () => pending.size,
    inFlightCount: () => activeWorkers,
  };
}

export function createSingleFlight() {
  const inflight = new Map();

  function run(key, fn) {
    const existing = inflight.get(key);
    if (existing) {
      return existing;
    }
    const promise = Promise.resolve()
      .then(() => fn())
      .finally(() => {
        if (inflight.get(key) === promise) {
          inflight.delete(key);
        }
      });
    inflight.set(key, promise);
    return promise;
  }

  return {
    run,
    inFlightSize: () => inflight.size,
  };
}
