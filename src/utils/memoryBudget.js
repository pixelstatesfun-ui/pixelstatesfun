/*
 * Pure memory-budgeting, LRU eviction, expiring-map pruning,
 * canvas sizing, and zero-churn pixel buffer packing utilities.
 */

export function createBoundedByteCache({
  maxEntries = 64,
  maxBytes = 48 * 1024 * 1024,
  getByteLength = () => 0,
  onEvict = null,
} = {}) {
  const store = new Map();
  let totalBytes = 0;

  function evictEntry(key, record) {
    store.delete(key);
    totalBytes = Math.max(0, totalBytes - record.bytes);
    if (typeof onEvict === 'function') {
      onEvict(key, record.value);
    }
  }

  function evictToBudget() {
    while (store.size > maxEntries || (totalBytes > maxBytes && store.size > 1)) {
      const oldestKey = store.keys().next().value;
      if (oldestKey === undefined) break;
      evictEntry(oldestKey, store.get(oldestKey));
    }
  }

  return {
    get(key) {
      const record = store.get(key);
      if (!record) return undefined;
      // Refresh LRU order
      store.delete(key);
      store.set(key, record);
      return record.value;
    },

    has(key) {
      return store.has(key);
    },

    set(key, value) {
      const existing = store.get(key);
      if (existing) {
        totalBytes = Math.max(0, totalBytes - existing.bytes);
        store.delete(key);
      }
      const bytes = Math.max(0, Number(getByteLength(value)) || 0);
      store.set(key, { value, bytes });
      totalBytes += bytes;
      evictToBudget();
    },

    delete(key) {
      const existing = store.get(key);
      if (!existing) return false;
      evictEntry(key, existing);
      return true;
    },

    clear() {
      if (typeof onEvict === 'function') {
        store.forEach((record, key) => onEvict(key, record.value));
      }
      store.clear();
      totalBytes = 0;
    },

    get size() {
      return store.size;
    },

    get bytes() {
      return totalBytes;
    },
  };
}

export function pruneExpiringMap(map, now = Date.now(), maxSize = 512) {
  if (!map || typeof map.forEach !== 'function') return 0;
  let removed = 0;
  map.forEach((entry, key) => {
    if (entry && typeof entry.expiresAt === 'number' && entry.expiresAt <= now) {
      map.delete(key);
      removed += 1;
    }
  });
  while (map.size > maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
    removed += 1;
  }
  return removed;
}

export function computeOffscreenCanvasDimensions({
  innerWidth = 0,
  innerHeight = 0,
  screenWidth = 0,
  screenHeight = 0,
  margin = 1024,
} = {}) {
  const baseWidth = innerWidth > 0 ? innerWidth : screenWidth;
  const baseHeight = innerHeight > 0 ? innerHeight : screenHeight;
  const width = Math.max(
    margin,
    2 * Math.ceil(Math.max(1, baseWidth) / 2) + margin,
  );
  const height = Math.max(
    margin,
    2 * Math.ceil(Math.max(1, baseHeight) / 2) + margin,
  );
  return { width, height };
}

export function computeScaledHaloDimensions(vpW, vpH, scale = 0.5) {
  const safeScale = Math.max(0.25, Math.min(1, Number(scale) || 0.5));
  const width = Math.max(1, Math.round(Math.max(1, vpW) * safeScale));
  const height = Math.max(1, Math.round(Math.max(1, vpH) * safeScale));
  return { width, height, scale: safeScale };
}

export function packPixelRecordsToBuffer(records) {
  if (!Array.isArray(records) || !records.length) {
    return Buffer.alloc(0);
  }
  const out = Buffer.allocUnsafe(records.length * 4);
  for (let i = 0; i < records.length; i += 1) {
    const [offset, color] = records[i];
    const base = i * 4;
    out.writeUInt8((offset >>> 16) & 0xFF, base);
    out.writeUInt16BE(offset & 0xFFFF, base + 1);
    out.writeUInt8(color & 0xFF, base + 3);
  }
  return out;
}
