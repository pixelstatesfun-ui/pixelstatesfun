/*
 * Pure server performance primitives:
 * 1) `createTtlSingleFlightCache`: bounded in-memory TTL cache with single-flight
 *    deduplication so concurrent requests never stampede Redis or MariaDB.
 * 2) `createDeduplicatedQueue`: O(1) FIFO queue with O(1) Set deduplication
 *    (replacing O(n) Array.indexOf + Array.shift in tile/worker queues).
 * 3) `buildIndexedWarGraph`: pre-indexes active wars & alliance sets into an
 *    O(1) factionId -> warMatches lookup so per-pixel war tracking avoids
 *    allocating Sets on every pixel.
 * 4) `runWithConcurrencyLimit`: executes async tasks with a strict concurrency
 *    cap while preserving result order (prevents Redis/RAM spikes).
 */

import { pruneExpiringMap } from './memoryBudget.js';
import { createSingleFlight } from './pixelDrawReliability.js';

export function createTtlSingleFlightCache({
  ttlMs = 5_000,
  maxEntries = 512,
  nowFn = Date.now,
} = {}) {
  const store = new Map();
  const flight = createSingleFlight();

  function getFresh(key, now = nowFn()) {
    const entry = store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) {
      store.delete(key);
      return undefined;
    }
    return entry;
  }

  function set(key, value, customTtlMs = ttlMs) {
    const now = nowFn();
    const effectiveTtl = Math.max(0, Number(customTtlMs) || 0);
    if (store.has(key)) {
      store.delete(key);
    }
    store.set(key, { value, expiresAt: now + effectiveTtl });
    if (store.size > maxEntries) {
      pruneExpiringMap(store, now, maxEntries);
    }
    return value;
  }

  async function getOrLoad(key, loader, customTtlMs = ttlMs) {
    const cached = getFresh(key);
    if (cached !== undefined) {
      return cached.value;
    }
    return flight.run(key, async () => {
      const rechecked = getFresh(key);
      if (rechecked !== undefined) {
        return rechecked.value;
      }
      const value = await loader();
      set(key, value, customTtlMs);
      return value;
    });
  }

  return {
    get(key) {
      const entry = getFresh(key);
      return entry !== undefined ? entry.value : undefined;
    },
    has(key) {
      return getFresh(key) !== undefined;
    },
    set,
    getOrLoad,
    delete(key) {
      return store.delete(key);
    },
    clear() {
      store.clear();
    },
    prune() {
      return pruneExpiringMap(store, nowFn(), maxEntries);
    },
    size() {
      return store.size;
    },
  };
}

export function createDeduplicatedQueue() {
  let items = [];
  let head = 0;
  const present = new Set();

  function enqueue(item) {
    if (present.has(item)) return false;
    present.add(item);
    items.push(item);
    return true;
  }

  function dequeue() {
    if (head >= items.length) return undefined;
    const item = items[head];
    items[head] = undefined;
    head += 1;
    present.delete(item);
    // Compact backing array periodically so memory stays bounded
    if (head >= 64 && head * 2 >= items.length) {
      items = items.slice(head);
      head = 0;
    } else if (head === items.length) {
      items.length = 0;
      head = 0;
    }
    return item;
  }

  return {
    enqueue,
    dequeue,
    has(item) {
      return present.has(item);
    },
    size() {
      return items.length - head;
    },
    clear() {
      items.length = 0;
      head = 0;
      present.clear();
    },
  };
}

export function buildIndexedWarGraph(wars, allyMap, buildWarSideSetsFn) {
  const factionWarMatches = new Map();
  const factionAllOpposing = new Map();

  const addMatch = (fid, warLogId, side, opposingFactions) => {
    let matches = factionWarMatches.get(fid);
    if (!matches) {
      matches = [];
      factionWarMatches.set(fid, matches);
    }
    matches.push({ warLogId, side, opposingFactions });

    let opposingSet = factionAllOpposing.get(fid);
    if (!opposingSet) {
      opposingSet = new Set();
      factionAllOpposing.set(fid, opposingSet);
    }
    opposingFactions.forEach((oid) => opposingSet.add(oid));
  };

  for (let i = 0; i < wars.length; i += 1) {
    const w = wars[i];
    const { attackerSide, defenderSide } = buildWarSideSetsFn(w, allyMap);
    attackerSide.forEach((fid) => {
      if (!defenderSide.has(fid)) {
        addMatch(fid, w.id, 'attacker', defenderSide);
      }
    });
    defenderSide.forEach((fid) => {
      if (!attackerSide.has(fid)) {
        addMatch(fid, w.id, 'defender', attackerSide);
      }
    });
  }

  const factionAllOpposingArrays = new Map();
  factionAllOpposing.forEach((set, fid) => {
    factionAllOpposingArrays.set(fid, [...set]);
  });

  return {
    factionWarMatches,
    factionAllOpposingArrays,
  };
}

export async function runWithConcurrencyLimit(items, limit, workerFn) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return [];
  const concurrency = Math.max(1, Math.min(list.length, Math.floor(Number(limit) || 1)));
  const results = new Array(list.length);
  let cursor = 0;

  async function worker() {
    while (cursor < list.length) {
      const idx = cursor;
      cursor += 1;
      // eslint-disable-next-line no-await-in-loop
      results[idx] = await workerFn(list[idx], idx);
    }
  }

  const workers = [];
  for (let i = 0; i < concurrency; i += 1) {
    workers.push(worker());
  }
  await Promise.all(workers);
  return results;
}
