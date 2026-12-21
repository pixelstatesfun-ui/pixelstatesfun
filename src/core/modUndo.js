/*
 * Undo for moderator actions on the canvas (fill, replace, image, rollback).
 *
 * Before such an action the pixels of the affected area are read with
 * captureArea(). Once the action is logged, the copy is stored under the
 * id of its log entry for UNDO_TTL_SEC. restoreArea() writes the old pixels
 * back, only inside the area, so later drawing around it stays untouched.
 */
import zlib from 'zlib';
import { promisify } from 'util';
import { commandOptions } from 'redis';

import client from '../data/redis/client.js';
import RedisCanvas from '../data/redis/RedisCanvas.js';
import canvases from './canvases.js';
import { getChunkOfPixel } from './utils.js';
import { TILE_SIZE } from './constants.js';

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

export const UNDO_TTL_SEC = 48 * 60 * 60;
/* bigger areas are not worth the memory, they just can't be undone */
export const UNDO_MAX_PIXELS = 4000000;

const keyOf = (logId) => `modundo:c:${logId}`;

function chunkRange(size, x, y, width, height) {
  const [ucx, ucy] = getChunkOfPixel(size, x, y);
  const [lcx, lcy] = getChunkOfPixel(size, x + width - 1, y + height - 1);
  return [ucx, ucy, lcx, lcy];
}

/* position of the area inside the chunk (cx, cy), null if no overlap */
function overlap(size, x, y, width, height, cx, cy) {
  const chunks = size / TILE_SIZE;
  if (cx < 0 || cy < 0 || cx >= chunks || cy >= chunks) return null;
  const originX = cx * TILE_SIZE - size / 2;
  const originY = cy * TILE_SIZE - size / 2;
  const x0 = Math.max(x, originX);
  const y0 = Math.max(y, originY);
  const x1 = Math.min(x + width, originX + TILE_SIZE);
  const y1 = Math.min(y + height, originY + TILE_SIZE);
  if (x0 >= x1 || y0 >= y1) return null;
  return {
    x0, y0, x1, y1, originX, originY,
  };
}

/**
 * Read the pixels of an area (raw chunk bytes, protection bits included).
 * @return snapshot or null when the area is too big or can't be read
 */
export async function captureArea(canvasId, x, y, width, height) {
  const canvas = canvases[canvasId];
  if (!canvas || canvas.v || width * height > UNDO_MAX_PIXELS) return null;
  const { size } = canvas;
  const data = new Uint8Array(width * height);
  const [ucx, ucy, lcx, lcy] = chunkRange(size, x, y, width, height);
  try {
    for (let cx = ucx; cx <= lcx; cx += 1) {
      for (let cy = ucy; cy <= lcy; cy += 1) {
        const area = overlap(size, x, y, width, height, cx, cy);
        if (!area) continue; // eslint-disable-line no-continue
        // eslint-disable-next-line no-await-in-loop
        const chunk = await RedisCanvas.getChunk(
          canvasId, cx, cy, TILE_SIZE * TILE_SIZE,
        );
        if (!chunk || !chunk.length) continue; // eslint-disable-line no-continue
        for (let py = area.y0; py < area.y1; py += 1) {
          const from = (py - area.originY) * TILE_SIZE + (area.x0 - area.originX);
          const to = (py - y) * width + (area.x0 - x);
          data.set(chunk.subarray(from, from + (area.x1 - area.x0)), to);
        }
      }
    }
  } catch (error) {
    console.error(`modUndo capture failed: ${error.message}`);
    return null;
  }
  return {
    canvasId, x, y, width, height, data,
  };
}

/* keep a snapshot for the undo of a log entry */
export async function storeSnapshot(logId, snapshot) {
  if (!logId || !snapshot) return false;
  try {
    const head = Buffer.from(JSON.stringify({
      canvasId: snapshot.canvasId,
      x: snapshot.x,
      y: snapshot.y,
      width: snapshot.width,
      height: snapshot.height,
    }));
    const lengthBytes = Buffer.alloc(4);
    lengthBytes.writeUInt32BE(head.length);
    const packed = await gzip(Buffer.concat([
      lengthBytes, head, Buffer.from(snapshot.data),
    ]));
    await client.set(keyOf(logId), packed, { EX: UNDO_TTL_SEC });
    return true;
  } catch (error) {
    console.error(`modUndo store failed: ${error.message}`);
    return false;
  }
}

export async function hasSnapshot(logId) {
  try {
    return (await client.exists(keyOf(logId))) === 1;
  } catch {
    return false;
  }
}

async function loadSnapshot(logId) {
  const packed = await client.get(
    commandOptions({ returnBuffers: true }),
    keyOf(logId),
  );
  if (!packed) return null;
  const raw = await gunzip(packed);
  const headLength = raw.readUInt32BE(0);
  const head = JSON.parse(raw.subarray(4, 4 + headLength).toString());
  return { ...head, data: raw.subarray(4 + headLength) };
}

/**
 * Write the stored pixels back. The snapshot is used up by this.
 * @return number of restored pixels, null if there is no snapshot
 */
export async function restoreSnapshot(logId) {
  const snapshot = await loadSnapshot(logId);
  if (!snapshot) return null;
  const {
    canvasId, x, y, width, height, data,
  } = snapshot;
  const canvas = canvases[canvasId];
  if (!canvas) return null;
  const { size } = canvas;

  let restored = 0;
  const [ucx, ucy, lcx, lcy] = chunkRange(size, x, y, width, height);
  for (let cx = ucx; cx <= lcx; cx += 1) {
    for (let cy = ucy; cy <= lcy; cy += 1) {
      const area = overlap(size, x, y, width, height, cx, cy);
      if (!area) continue; // eslint-disable-line no-continue
      // eslint-disable-next-line no-await-in-loop
      const current = await RedisCanvas.getChunk(
        canvasId, cx, cy, TILE_SIZE * TILE_SIZE,
      );
      const chunk = new Uint8Array(TILE_SIZE * TILE_SIZE);
      if (current && current.length) chunk.set(current.subarray(0, chunk.length));
      for (let py = area.y0; py < area.y1; py += 1) {
        const to = (py - area.originY) * TILE_SIZE + (area.x0 - area.originX);
        const from = (py - y) * width + (area.x0 - x);
        const length = area.x1 - area.x0;
        chunk.set(data.subarray(from, from + length), to);
        restored += length;
      }
      // eslint-disable-next-line no-await-in-loop
      await RedisCanvas.setChunk(cx, cy, chunk, canvasId);
    }
  }
  await client.del(keyOf(logId));
  return restored;
}
