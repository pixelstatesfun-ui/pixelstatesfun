/*
 * Caching pixels for a few ms before sending them
 * in bursts per chunk
 */

import socketEvents from '../socket/socketEvents.js';

const FLUSH_INTERVAL_MS = 50;

function packFlatPixelPairsToBuffer(flatPairs) {
  const pairCount = flatPairs.length >>> 1;
  if (!pairCount) {
    return Buffer.alloc(0);
  }
  const out = Buffer.allocUnsafe(pairCount * 4);
  for (let i = 0; i < pairCount; i += 1) {
    const offset = flatPairs[i * 2];
    const color = flatPairs[i * 2 + 1];
    const base = i * 4;
    out[base] = (offset >>> 16) & 0xFF;
    out[base + 1] = (offset >>> 8) & 0xFF;
    out[base + 2] = offset & 0xFF;
    out[base + 3] = color & 0xFF;
  }
  return out;
}

class PixelCache {
  PXL_CACHE;

  flushTimer;

  constructor() {
    this.PXL_CACHE = new Map();
    this.flushTimer = null;
    this.flushCache = this.flushCache.bind(this);
  }

  /*
   * append pixel to cache
   * @param canvasId canvas id
   * @param i Chunk coordinates
   * @param j Chunk coordinates
   * @param offset Offset of pixel within chunk
   * @param color color index of pixel
   */
  append(
    canvasId,
    color,
    i,
    j,
    offset,
  ) {
    const { PXL_CACHE } = this;
    const chunkCanvasId = (canvasId << 16) | (i << 8) | j;

    let records = PXL_CACHE.get(chunkCanvasId);
    if (records === undefined) {
      records = [];
      PXL_CACHE.set(chunkCanvasId, records);
    }
    records.push(offset, color);

    if (this.flushTimer === null) {
      this.flushTimer = setTimeout(this.flushCache, FLUSH_INTERVAL_MS);
      if (typeof this.flushTimer.unref === 'function') {
        this.flushTimer.unref();
      }
    }
  }

  flushCache() {
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    const { PXL_CACHE: cache } = this;
    if (!cache.size) return;
    this.PXL_CACHE = new Map();

    cache.forEach((records, chunkCanvasId) => {
      const canvasId = (chunkCanvasId & 0xFF0000) >> 16;
      const chunkId = chunkCanvasId & 0x00FFFF;
      const pxls = packFlatPixelPairsToBuffer(records);
      if (pxls.length) {
        socketEvents.broadcastPixels(canvasId, chunkId, pxls);
      }
    });
  }
}

const pixelCache = new PixelCache();

export default pixelCache;
