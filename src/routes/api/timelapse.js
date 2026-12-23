/*
 * Asynchronous Timelapse Generation API.
 *
 * Mounted at /api/timelapse (via router.use('/timelapse', timelapse)).
 * Also exports named handlers for compatibility with explicit route wiring.
 *
 * Endpoints:
 * - GET  /api/timelapse/dates              Check available snapshot counts across dates
 * - POST /api/timelapse                    Start a timelapse job (returns 202 { jobId } when async: true)
 * - GET  /api/timelapse/progress/:id       Poll job progress / completion metadata
 * - GET  /api/timelapse/download/:jobId    Stream or download finished video (HTTP Range supported for Safari/iOS)
 * - POST /api/timelapse/cancel/:jobId      Cancel an in-flight job owned by the user
 */

import crypto from 'crypto';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import sharp from 'sharp';

import canvases from '../../core/canvases.js';
import Palette from '../../core/Palette.js';
import { TILE_SIZE, USERLVL } from '../../core/constants.js';
import { BACKUP_DIR, BACKUP_URL } from '../../core/config.js';
import {
  getChunkOfPixel,
  getHistoricalCanvasSize,
} from '../../core/utils.js';
import { getUserRanks } from '../../data/redis/ranks.js';
import redis from '../../data/redis/client.js';
import {
  TIMELAPSE_COOLDOWN_MS,
  TIMELAPSE_FORMATS,
  TIMELAPSE_MAX_DAYS,
  TIMELAPSE_MAX_FPS,
  TIMELAPSE_MAX_FRAMES,
  TIMELAPSE_MAX_FRAMESKIP,
  TIMELAPSE_MAX_VIDEO_BYTES,
  TIMELAPSE_MIN_FPS,
  TIMELAPSE_MIN_FRAMESKIP,
  TIMELAPSE_SCALES,
  TIMELAPSE_UNLOCK_PIXELS,
  buildDateList,
  buildFfmpegArgs,
  buildTimestampSvgOverlay,
  computeTimelapseOutputDimensions,
  formatTimelapseFilename,
  normalizeTimelapseArea,
  sampleHistoricalSnapshots,
} from '../../utils/timelapseRules.js';

const router = express.Router();

const JOB_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_CONCURRENT_JOBS = 2;
const JOB_TIMEOUT_MS = 4 * 60 * 1000;
const COMPLETED_JOB_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 12 * 1000;
const CHUNK_FETCH_CONCURRENCY = 6;
const COOLDOWN_REDIS_PREFIX = 'timelapse:cooldown:';

const jobs = new Map();
const localCooldowns = new Map();
let activeJobCount = 0;

function getT(req) {
  return req?.ttag?.t || ((strings, ...values) => strings.reduce(
    (acc, str, idx) => acc + str + (idx < values.length ? values[idx] : ''),
    '',
  ));
}

function sendError(res, status, message) {
  res.status(status).json({ errors: [message] });
}

function isValidJobId(value) {
  return typeof value === 'string' && JOB_ID_RE.test(value);
}

function generateJobId() {
  return crypto.randomBytes(16).toString('base64url');
}

function isAdminUser(user) {
  return Number(user?.userlvl || 0) >= USERLVL.ADMIN;
}

async function getUserTotalPixels(user) {
  const direct = Number(user?.totalPixels);
  if (Number.isFinite(direct) && direct >= TIMELAPSE_UNLOCK_PIXELS) {
    return direct;
  }
  try {
    const ranks = await getUserRanks(user.id);
    const fromRanks = Number(ranks?.totalPixels || 0);
    if (Number.isFinite(fromRanks)) {
      return Math.max(fromRanks, Number.isFinite(direct) ? direct : 0);
    }
  } catch {
    // Fallback to direct user value if Redis ranks lookup fails
  }
  return Number.isFinite(direct) ? direct : 0;
}

async function checkAndReserveCooldown(uid) {
  const now = Date.now();
  const key = `${COOLDOWN_REDIS_PREFIX}${uid}`;
  try {
    const ttlSeconds = Math.ceil(TIMELAPSE_COOLDOWN_MS / 1000);
    const ok = await redis.set(key, String(now + TIMELAPSE_COOLDOWN_MS), {
      NX: true,
      EX: ttlSeconds,
    });
    if (ok) {
      localCooldowns.set(uid, now + TIMELAPSE_COOLDOWN_MS);
      return true;
    }
    return false;
  } catch {
    const existing = localCooldowns.get(uid) || 0;
    if (existing > now) {
      return false;
    }
    localCooldowns.set(uid, now + TIMELAPSE_COOLDOWN_MS);
    return true;
  }
}

async function refundCooldown(uid) {
  localCooldowns.delete(uid);
  try {
    await redis.del(`${COOLDOWN_REDIS_PREFIX}${uid}`);
  } catch {
    // Best-effort refund
  }
}

async function safeRemoveDir(dirPath) {
  if (!dirPath) return;
  try {
    await fs.promises.rm(dirPath, { recursive: true, force: true });
  } catch {
    // Ignore cleanup errors
  }
}

function cleanupExpiredJobs() {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    const isTerminal = job.status === 'completed'
      || job.status === 'failed'
      || job.status === 'cancelled';
    if (isTerminal && job.finishedAt && now - job.finishedAt > COMPLETED_JOB_TTL_MS) {
      jobs.delete(id);
      safeRemoveDir(job.workDir);
    }
  }
}

const cleanupTimer = setInterval(cleanupExpiredJobs, 60 * 1000);
if (typeof cleanupTimer.unref === 'function') {
  cleanupTimer.unref();
}

function buildLocalDayDirCandidates(dateCompact, canvasId) {
  if (!BACKUP_DIR) return [];
  const yyyy = dateCompact.slice(0, 4);
  const mm = dateCompact.slice(4, 6);
  const dd = dateCompact.slice(6, 8);
  return [
    path.join(BACKUP_DIR, yyyy, mm, dd, String(canvasId)),
    path.join(BACKUP_DIR, dateCompact, String(canvasId)),
  ];
}

async function listLocalTimesForDay(dateCompact, canvasId) {
  const candidates = buildLocalDayDirCandidates(dateCompact, canvasId);
  for (const dayDir of candidates) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const entries = await fs.promises.readdir(dayDir, { withFileTypes: true });
      const times = new Set();
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (entry.name === 'tiles') {
          times.add('0000');
        } else if (/^\d{4}$/.test(entry.name)) {
          times.add(entry.name);
        }
      }
      if (times.size > 0) {
        return {
          times: Array.from(times).sort(),
          localDayDir: dayDir,
        };
      }
    } catch {
      // Try next candidate directory
    }
  }
  return null;
}

async function fetchWithAbortTimeout(url, timeoutMs = FETCH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parseTimesFromListingPayload(text) {
  const times = new Set();
  const trimmed = String(text || '').trim();
  if (!trimmed) return [];

  // JSON array response like ["0000", "0030", ...]
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed);
      if (Array.isArray(arr)) {
        for (const item of arr) {
          const val = String(item || '').replace(':', '').trim();
          if (val === 'tiles') times.add('0000');
          else if (/^\d{4}$/.test(val)) times.add(val);
        }
        return Array.from(times).sort();
      }
    } catch {
      // Fall through to HTML parsing
    }
  }

  // Nginx / Apache / static autoindex HTML href parsing
  const hrefRe = /href=["'](?:\.\/)?(tiles|\d{4})\/?["']/gi;
  let match = hrefRe.exec(trimmed);
  while (match !== null) {
    times.add(match[1] === 'tiles' ? '0000' : match[1]);
    match = hrefRe.exec(trimmed);
  }
  return Array.from(times).sort();
}

async function listRemoteTimesForDay(dateCompact, canvasId) {
  if (!BACKUP_URL) return [];
  const baseUrl = BACKUP_URL.replace(/\/+$/, '');
  const yyyy = dateCompact.slice(0, 4);
  const mm = dateCompact.slice(4, 6);
  const dd = dateCompact.slice(6, 8);

  const probeUrls = [
    `${baseUrl}/${yyyy}/${mm}/${dd}/${canvasId}/`,
    `${baseUrl}/history?day=${encodeURIComponent(dateCompact)}&id=${encodeURIComponent(canvasId)}`,
  ];

  for (const url of probeUrls) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const res = await fetchWithAbortTimeout(url, 8000);
      if (!res.ok) continue;
      // eslint-disable-next-line no-await-in-loop
      const text = await res.text();
      const parsed = parseTimesFromListingPayload(text);
      if (parsed.length > 0) {
        return parsed;
      }
    } catch {
      // Try next probe URL
    }
  }
  return [];
}

async function listTimesForDay(dateCompact, canvasId) {
  const local = await listLocalTimesForDay(dateCompact, canvasId);
  if (local && local.times.length > 0) {
    return local;
  }
  const remoteTimes = await listRemoteTimesForDay(dateCompact, canvasId);
  return {
    times: remoteTimes,
    localDayDir: null,
  };
}

async function readChunkPng(dateCompact, timeDir, canvasId, cx, cy, localDayDir) {
  if (localDayDir) {
    const filePath = path.join(localDayDir, timeDir, String(cx), `${cy}.png`);
    try {
      return await fs.promises.readFile(filePath);
    } catch {
      // Not present locally (unchanged chunk); fall through if BACKUP_URL exists only when localDayDir missing
      return null;
    }
  }

  if (!BACKUP_URL) {
    return null;
  }

  const baseUrl = BACKUP_URL.replace(/\/+$/, '');
  const yyyy = dateCompact.slice(0, 4);
  const mm = dateCompact.slice(4, 6);
  const dd = dateCompact.slice(6, 8);
  const url = `${baseUrl}/${yyyy}/${mm}/${dd}/${canvasId}/${timeDir}/${cx}/${cy}.png`;

  try {
    const res = await fetchWithAbortTimeout(url, FETCH_TIMEOUT_MS);
    if (res.status === 404 || !res.ok) {
      return null;
    }
    const buf = await res.arrayBuffer();
    return buf.byteLength > 0 ? Buffer.from(buf) : null;
  } catch {
    return null;
  }
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const idx = nextIndex;
      nextIndex += 1;
      // eslint-disable-next-line no-await-in-loop
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

function getBackgroundRgba(canvas) {
  try {
    const palette = new Palette(canvas.colors);
    const { rgb } = palette;
    if (rgb && rgb.length >= 3) {
      return {
        r: rgb[0],
        g: rgb[1],
        b: rgb[2],
        alpha: 1,
      };
    }
  } catch {
    // Fallback below
  }
  return {
    r: 202,
    g: 227,
    b: 255,
    alpha: 1,
  };
}

async function decodeChunkRawRgba(pngBuffer) {
  if (!pngBuffer) return null;
  try {
    const { data, info } = await sharp(pngBuffer)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (info.width !== TILE_SIZE || info.height !== TILE_SIZE || info.channels !== 4) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

function blitTileRgba({
  target,
  targetWidth,
  targetHeight,
  tileRgba,
  offsetX,
  offsetY,
  alphaBlend = false,
}) {
  if (!tileRgba) return;
  const startPy = Math.max(0, -offsetY);
  const endPy = Math.min(TILE_SIZE, targetHeight - offsetY);
  const startPx = Math.max(0, -offsetX);
  const endPx = Math.min(TILE_SIZE, targetWidth - offsetX);

  for (let py = startPy; py < endPy; py += 1) {
    const dstY = offsetY + py;
    let srcIdx = (py * TILE_SIZE + startPx) * 4;
    let dstIdx = (dstY * targetWidth + (offsetX + startPx)) * 4;
    for (let px = startPx; px < endPx; px += 1) {
      const a = tileRgba[srcIdx + 3];
      if (!alphaBlend) {
        target[dstIdx] = tileRgba[srcIdx];
        target[dstIdx + 1] = tileRgba[srcIdx + 1];
        target[dstIdx + 2] = tileRgba[srcIdx + 2];
        target[dstIdx + 3] = 255;
      } else if (a === 255) {
        target[dstIdx] = tileRgba[srcIdx];
        target[dstIdx + 1] = tileRgba[srcIdx + 1];
        target[dstIdx + 2] = tileRgba[srcIdx + 2];
        target[dstIdx + 3] = 255;
      } else if (a > 0) {
        const inv = 255 - a;
        target[dstIdx] = Math.round((tileRgba[srcIdx] * a + target[dstIdx] * inv) / 255);
        target[dstIdx + 1] = Math.round((tileRgba[srcIdx + 1] * a + target[dstIdx + 1] * inv) / 255);
        target[dstIdx + 2] = Math.round((tileRgba[srcIdx + 2] * a + target[dstIdx + 2] * inv) / 255);
        target[dstIdx + 3] = 255;
      }
      srcIdx += 4;
      dstIdx += 4;
    }
  }
}

function createSolidRgbaBuffer(width, height, bg) {
  const buf = Buffer.allocUnsafe(width * height * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = bg.r;
    buf[i + 1] = bg.g;
    buf[i + 2] = bg.b;
    buf[i + 3] = 255;
  }
  return buf;
}

function runFfmpeg(args, job) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    // eslint-disable-next-line no-param-reassign
    job.ffmpegChild = child;

    let stderr = '';
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 4000) {
        stderr += chunk.toString('utf8');
      }
    });

    const timeout = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore kill errors
      }
      const err = new Error('Timelapse generation timed out');
      err.code = 'TIMELAPSE_TIMEOUT';
      reject(err);
    }, JOB_TIMEOUT_MS);

    child.on('error', (err) => {
      clearTimeout(timeout);
      // eslint-disable-next-line no-param-reassign
      job.ffmpegChild = null;
      reject(err);
    });

    child.on('close', (code, signal) => {
      clearTimeout(timeout);
      // eslint-disable-next-line no-param-reassign
      job.ffmpegChild = null;
      if (job.cancelled) {
        const err = new Error('Timelapse cancelled');
        err.code = 'TIMELAPSE_CANCELLED';
        reject(err);
        return;
      }
      if (code === 0) {
        resolve();
        return;
      }
      const err = new Error(
        `ffmpeg exited with code ${code}${signal ? ` (${signal})` : ''}: ${stderr.trim() || 'unknown error'}`,
      );
      err.code = 'FFMPEG_FAILED';
      reject(err);
    });
  });
}

async function runTimelapseJob(job, t) {
  const {
    canvasId,
    area,
    dates,
    fps,
    frameskip,
    scaleOption,
    format,
    showTimestamp,
  } = job.params;
  const canvas = canvases[canvasId];
  const bg = getBackgroundRgba(canvas);
  const outputDimensions = computeTimelapseOutputDimensions(
    area.width,
    area.height,
    scaleOption,
  );
  // eslint-disable-next-line no-param-reassign
  job.width = outputDimensions.outputWidth;
  // eslint-disable-next-line no-param-reassign
  job.height = outputDimensions.outputHeight;

  const framesDir = path.join(job.workDir, 'frames');
  await fs.promises.mkdir(framesDir, { recursive: true });

  // 1. Discover available snapshots across the requested date range
  // eslint-disable-next-line no-param-reassign
  job.status = 'running';
  // eslint-disable-next-line no-param-reassign
  job.stage = 'Preparing history';
  // eslint-disable-next-line no-param-reassign
  job.percent = 4;

  const allSnapshots = [];
  const dayDirMap = new Map();
  for (let i = 0; i < dates.length; i += 1) {
    if (job.cancelled) throw Object.assign(new Error('Cancelled'), { code: 'TIMELAPSE_CANCELLED' });
    const d = dates[i];
    // eslint-disable-next-line no-await-in-loop
    const { times, localDayDir } = await listTimesForDay(d.compact, canvasId);
    dayDirMap.set(d.compact, localDayDir);
    for (const time of times) {
      allSnapshots.push({
        isoDate: d.iso,
        date: d.compact,
        time,
      });
    }
    // eslint-disable-next-line no-param-reassign
    job.percent = 4 + Math.round(((i + 1) / dates.length) * 8);
  }

  if (!allSnapshots.length) {
    throw Object.assign(
      new Error(t`No historical backups are available for these dates`),
      { code: 'NO_BACKUPS', refundCooldown: true },
    );
  }

  const sampled = sampleHistoricalSnapshots(allSnapshots, frameskip, TIMELAPSE_MAX_FRAMES);
  if (sampled.exceededMaxFrames) {
    throw Object.assign(
      new Error(t`Too many frames. Increase frame skip or shorten the date range`),
      { code: 'TOO_MANY_FRAMES', refundCooldown: true },
    );
  }

  const selectedFrames = sampled.frames;
  // eslint-disable-next-line no-param-reassign
  job.frameCount = selectedFrames.length;
  // eslint-disable-next-line no-param-reassign
  job.durationSeconds = Number((selectedFrames.length / fps).toFixed(1));
  // eslint-disable-next-line no-param-reassign
  job.stage = 'Loading historical frames';
  // eslint-disable-next-line no-param-reassign
  job.percent = 14;

  const canvasMinXY = -(canvas.size / 2);
  const [ucx, ucy] = getChunkOfPixel(canvas.size, area.x, area.y);
  const [lcx, lcy] = getChunkOfPixel(canvas.size, area.endX, area.endY);

  const chunkCoords = [];
  for (let cx = ucx; cx <= lcx; cx += 1) {
    for (let cy = ucy; cy <= lcy; cy += 1) {
      chunkCoords.push({
        cx,
        cy,
        offsetX: cx * TILE_SIZE + canvasMinXY - area.x,
        offsetY: cy * TILE_SIZE + canvasMinXY - area.y,
      });
    }
  }

  // Cache start-of-day base tile composite per date so incremental snapshots reuse it
  let cachedBaseDate = null;
  let cachedBaseBuffer = null;

  for (let frameIdx = 0; frameIdx < selectedFrames.length; frameIdx += 1) {
    if (job.cancelled) throw Object.assign(new Error('Cancelled'), { code: 'TIMELAPSE_CANCELLED' });

    const snap = selectedFrames[frameIdx];
    const localDayDir = dayDirMap.get(snap.date) || null;
    const histSize = getHistoricalCanvasSize(
      snap.date,
      canvas.size,
      canvas.historicalSizes,
    );
    const histChunkOffset = Math.round((histSize - canvas.size) / TILE_SIZE / 2);

    if (cachedBaseDate !== snap.date) {
      const baseBuffer = createSolidRgbaBuffer(area.width, area.height, bg);
      // eslint-disable-next-line no-await-in-loop
      const baseChunks = await mapWithConcurrency(
        chunkCoords,
        CHUNK_FETCH_CONCURRENCY,
        async (coord) => {
          const png = await readChunkPng(
            snap.date,
            'tiles',
            canvasId,
            coord.cx + histChunkOffset,
            coord.cy + histChunkOffset,
            localDayDir,
          );
          return decodeChunkRawRgba(png);
        },
      );
      for (let i = 0; i < chunkCoords.length; i += 1) {
        if (baseChunks[i]) {
          blitTileRgba({
            target: baseBuffer,
            targetWidth: area.width,
            targetHeight: area.height,
            tileRgba: baseChunks[i],
            offsetX: chunkCoords[i].offsetX,
            offsetY: chunkCoords[i].offsetY,
            alphaBlend: false,
          });
        }
      }
      cachedBaseDate = snap.date;
      cachedBaseBuffer = baseBuffer;
    }

    const frameBuffer = Buffer.from(cachedBaseBuffer);

    if (snap.time !== '0000') {
      // eslint-disable-next-line no-await-in-loop
      const incChunks = await mapWithConcurrency(
        chunkCoords,
        CHUNK_FETCH_CONCURRENCY,
        async (coord) => {
          const png = await readChunkPng(
            snap.date,
            snap.time,
            canvasId,
            coord.cx + histChunkOffset,
            coord.cy + histChunkOffset,
            localDayDir,
          );
          return decodeChunkRawRgba(png);
        },
      );
      for (let i = 0; i < chunkCoords.length; i += 1) {
        if (incChunks[i]) {
          blitTileRgba({
            target: frameBuffer,
            targetWidth: area.width,
            targetHeight: area.height,
            tileRgba: incChunks[i],
            offsetX: chunkCoords[i].offsetX,
            offsetY: chunkCoords[i].offsetY,
            alphaBlend: true,
          });
        }
      }
    }

    const frameFile = path.join(
      framesDir,
      `frame-${String(frameIdx + 1).padStart(5, '0')}.png`,
    );

    let pipeline = sharp(frameBuffer, {
      raw: {
        width: area.width,
        height: area.height,
        channels: 4,
      },
    });

    if (showTimestamp) {
      // Upscale before drawing crisp timestamp badge so text is sharp and legible
      const { scaledWidth, scaledHeight } = outputDimensions;
      if (scaledWidth !== area.width || scaledHeight !== area.height) {
        pipeline = pipeline.resize(scaledWidth, scaledHeight, {
          kernel: sharp.kernel.nearest,
          fit: 'fill',
        });
      }
      const timeLabel = `${snap.isoDate} ${snap.time.slice(0, 2)}:${snap.time.slice(2, 4)} UTC`;
      pipeline = pipeline.composite([
        {
          input: buildTimestampSvgOverlay(timeLabel, scaledWidth, scaledHeight),
          blend: 'over',
        },
      ]);
    }

    // eslint-disable-next-line no-await-in-loop
    await pipeline.png({ compressionLevel: 2 }).toFile(frameFile);

    // eslint-disable-next-line no-param-reassign
    job.processedFrames = frameIdx + 1;
    // eslint-disable-next-line no-param-reassign
    job.percent = 14 + Math.round(((frameIdx + 1) / selectedFrames.length) * 62);
  }

  // 2. Encode universal video via FFmpeg
  // eslint-disable-next-line no-param-reassign
  job.stage = 'Creating video';
  // eslint-disable-next-line no-param-reassign
  job.percent = 80;

  const ext = format === 'webm' ? 'webm' : 'mp4';
  const outputPath = path.join(job.workDir, `timelapse.${ext}`);
  const framePattern = path.join(framesDir, 'frame-%05d.png');

  const encodeDims = showTimestamp
    ? {
        ...outputDimensions,
        scaledWidth: outputDimensions.scaledWidth,
        scaledHeight: outputDimensions.scaledHeight,
      }
    : outputDimensions;

  const primaryArgs = buildFfmpegArgs({
    framePattern,
    outputPath,
    fps,
    outputDimensions: encodeDims,
    format: ext,
    codecFallback: false,
  });

  try {
    await runFfmpeg(primaryArgs, job);
  } catch (encodeError) {
    if (encodeError.code === 'TIMELAPSE_CANCELLED' || encodeError.code === 'TIMELAPSE_TIMEOUT') {
      throw encodeError;
    }
    if (encodeError.code === 'ENOENT') {
      throw Object.assign(
        new Error('FFmpeg is not installed on the server. Please install ffmpeg to enable timelapse export.'),
        { code: 'FFMPEG_MISSING', refundCooldown: true },
      );
    }
    // Retry once with fallback encoder (e.g., if libx264 or libvpx-vp9 is unavailable)
    const fallbackArgs = buildFfmpegArgs({
      framePattern,
      outputPath,
      fps,
      outputDimensions: encodeDims,
      format: ext,
      codecFallback: true,
    });
    await runFfmpeg(fallbackArgs, job);
  }

  // eslint-disable-next-line no-param-reassign
  job.stage = 'Finishing up';
  // eslint-disable-next-line no-param-reassign
  job.percent = 95;

  const stat = await fs.promises.stat(outputPath);
  if (!stat.size) {
    throw Object.assign(new Error(t`Could not create the timelapse`), { refundCooldown: true });
  }
  if (stat.size > TIMELAPSE_MAX_VIDEO_BYTES) {
    throw Object.assign(
      new Error(t`The generated video exceeds the 20 MB limit`),
      { code: 'VIDEO_TOO_LARGE', refundCooldown: true },
    );
  }

  // Delete intermediate PNG frames immediately to conserve disk space
  await safeRemoveDir(framesDir);

  // eslint-disable-next-line no-param-reassign
  job.outputPath = outputPath;
  // eslint-disable-next-line no-param-reassign
  job.fileSize = stat.size;
  // eslint-disable-next-line no-param-reassign
  job.mimeType = ext === 'webm' ? 'video/webm' : 'video/mp4';
  // eslint-disable-next-line no-param-reassign
  job.status = 'completed';
  // eslint-disable-next-line no-param-reassign
  job.stage = 'Completed';
  // eslint-disable-next-line no-param-reassign
  job.percent = 100;
  // eslint-disable-next-line no-param-reassign
  job.finishedAt = Date.now();
}

function serializeJobProgress(job) {
  return {
    jobId: job.id,
    status: job.status,
    percent: job.percent,
    stage: job.stage,
    frameCount: job.frameCount,
    processedFrames: job.processedFrames,
    width: job.width,
    height: job.height,
    durationSeconds: job.durationSeconds,
    fileSize: job.fileSize || 0,
    mimeType: job.mimeType || 'video/mp4',
    filename: job.filename,
    downloadUrl: job.status === 'completed'
      ? `/api/timelapse/progress/${job.id}?stream=1`
      : null,
    error: job.error || null,
  };
}

export async function getTimelapseDates(req, res) {
  const t = getT(req);
  if (!req.user) {
    sendError(res, 401, t`You must be logged in`);
    return;
  }
  if (!BACKUP_DIR && !BACKUP_URL) {
    sendError(res, 503, t`Timelapses are not available`);
    return;
  }

  const canvasId = String(req.query.canvasId || '').trim();
  const canvas = canvases[canvasId];
  if (!canvas || canvas.v || canvas.hid || canvas.ed) {
    sendError(res, 400, t`Invalid timelapse request`);
    return;
  }

  const dateInfo = buildDateList(
    String(req.query.startDate || ''),
    String(req.query.endDate || ''),
    TIMELAPSE_MAX_DAYS,
  );
  if (!dateInfo.valid) {
    sendError(res, 400, t`Invalid timelapse settings`);
    return;
  }

  const perDay = await Promise.all(
    dateInfo.dates.map(async (d) => {
      const { times } = await listTimesForDay(d.compact, canvasId);
      return {
        date: d.iso,
        count: times.length,
      };
    }),
  );

  const totalSnapshots = perDay.reduce((sum, item) => sum + item.count, 0);
  const availableDays = perDay.filter((item) => item.count > 0).length;
  res.json({
    canvasId,
    totalSnapshots,
    availableDays,
    daysWithSnapshots: availableDays,
    days: perDay,
  });
}

export async function createTimelapse(req, res) {
  const t = getT(req);
  if (req.csrfPossible) {
    sendError(res, 403, t`Invalid timelapse request`);
    return;
  }
  if (!req.user) {
    sendError(res, 401, t`You must be logged in`);
    return;
  }
  const body = req.body || {};
  if (body.action === 'cancel') {
    cancelTimelapse(req, res);
    return;
  }
  if (!BACKUP_DIR && !BACKUP_URL) {
    sendError(res, 503, t`Timelapses are not available`);
    return;
  }

  const canvasId = String(body.canvasId ?? '').trim();
  const canvas = canvases[canvasId];
  if (!canvas || canvas.v || canvas.hid || canvas.ed) {
    sendError(res, 400, t`Invalid timelapse request`);
    return;
  }

  const area = normalizeTimelapseArea(
    [body.x, body.y],
    [body.endX, body.endY],
    canvas.size,
  );
  if (!area.valid) {
    sendError(
      res,
      400,
      area.error === 'area_too_large'
        ? t`The date range or selected area exceeds the timelapse limits`
        : t`Invalid timelapse settings`,
    );
    return;
  }

  const dateInfo = buildDateList(
    String(body.startDate || ''),
    String(body.endDate || ''),
    TIMELAPSE_MAX_DAYS,
  );
  if (!dateInfo.valid) {
    sendError(
      res,
      400,
      dateInfo.error === 'range_too_long'
        ? t`The date range or selected area exceeds the timelapse limits`
        : t`Invalid timelapse settings`,
    );
    return;
  }

  const fps = Math.round(Number(body.fps));
  const frameskip = Math.round(Number(body.frameskip));
  if (
    !Number.isFinite(fps) || fps < TIMELAPSE_MIN_FPS || fps > TIMELAPSE_MAX_FPS
    || !Number.isFinite(frameskip)
    || frameskip < TIMELAPSE_MIN_FRAMESKIP
    || frameskip > TIMELAPSE_MAX_FRAMESKIP
  ) {
    sendError(res, 400, t`Invalid timelapse settings`);
    return;
  }

  const scaleRaw = body.scale === 'auto' || body.scale === undefined
    ? 'auto'
    : Number(body.scale);
  const scaleOption = TIMELAPSE_SCALES.includes(scaleRaw) ? scaleRaw : 'auto';
  const format = TIMELAPSE_FORMATS.includes(body.format) ? body.format : 'mp4';
  const showTimestamp = Boolean(body.showTimestamp);

  const admin = isAdminUser(req.user);
  if (!admin) {
    const totalPixels = await getUserTotalPixels(req.user);
    if (totalPixels < TIMELAPSE_UNLOCK_PIXELS) {
      sendError(res, 403, t`Timelapses unlock after placing 300,000 pixels`);
      return;
    }
  }

  if (activeJobCount >= MAX_CONCURRENT_JOBS) {
    sendError(res, 429, t`Another timelapse is being created. Please try again later`);
    return;
  }

  // Prevent the same user from stacking concurrent jobs
  for (const existing of jobs.values()) {
    if (
      existing.uid === req.user.id
      && (existing.status === 'queued' || existing.status === 'running')
    ) {
      sendError(res, 429, t`Another timelapse is being created. Please try again later`);
      return;
    }
  }

  let reservedCooldown = false;
  if (!admin) {
    reservedCooldown = await checkAndReserveCooldown(req.user.id);
    if (!reservedCooldown) {
      sendError(res, 429, t`Please wait before creating another timelapse`);
      return;
    }
  }

  const requestedId = typeof body.progressId === 'string' && isValidJobId(body.progressId)
    ? body.progressId
    : generateJobId();
  const jobId = jobs.has(requestedId) ? generateJobId() : requestedId;
  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'ps-timelapse-'));
  const filename = formatTimelapseFilename({
    canvasId,
    startDate: body.startDate,
    endDate: body.endDate,
    format,
  });

  const job = {
    id: jobId,
    uid: req.user.id,
    status: 'queued',
    stage: 'Preparing history',
    percent: 0,
    frameCount: 0,
    processedFrames: 0,
    width: 0,
    height: 0,
    durationSeconds: 0,
    fileSize: 0,
    mimeType: format === 'webm' ? 'video/webm' : 'video/mp4',
    filename,
    workDir,
    outputPath: null,
    ffmpegChild: null,
    cancelled: false,
    error: null,
    createdAt: Date.now(),
    finishedAt: null,
    params: {
      canvasId,
      area,
      dates: dateInfo.dates,
      fps,
      frameskip,
      scaleOption,
      format,
      showTimestamp,
    },
  };

  jobs.set(jobId, job);
  activeJobCount += 1;

  const jobPromise = (async () => {
    try {
      await runTimelapseJob(job, t);
    } catch (err) {
      if (job.cancelled || err?.code === 'TIMELAPSE_CANCELLED') {
        job.status = 'cancelled';
        job.error = t`Timelapse cancelled`;
      } else if (err?.code === 'TIMELAPSE_TIMEOUT') {
        job.status = 'failed';
        job.error = t`Timelapse generation timed out`;
      } else {
        job.status = 'failed';
        job.error = err?.message || t`Could not create the timelapse`;
      }
      job.finishedAt = Date.now();
      await safeRemoveDir(job.workDir);
      if (reservedCooldown && (job.cancelled || err?.refundCooldown !== false)) {
        await refundCooldown(req.user.id);
      }
    } finally {
      activeJobCount = Math.max(0, activeJobCount - 1);
    }
  })();

  // Async mode (default for rebuilt UI): return 202 immediately so proxies never 504/524
  if (body.async !== false) {
    res.status(202).json(serializeJobProgress(job));
    return;
  }

  // Legacy synchronous mode fallback
  await jobPromise;
  if (job.status !== 'completed' || !job.outputPath) {
    sendError(
      res,
      job.error === t`Timelapse generation timed out` ? 504 : 500,
      job.error || t`Could not create the timelapse`,
    );
    return;
  }

  res.setHeader('Content-Type', job.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${job.filename}"`);
  res.setHeader('Content-Length', String(job.fileSize));
  fs.createReadStream(job.outputPath).pipe(res);
}

export async function timelapseProgress(req, res) {
  const t = getT(req);
  const rawId = String(req.params.progressId || req.params.jobId || '').trim();
  if (rawId === 'dates') {
    await getTimelapseDates(req, res);
    return;
  }
  if (req.query?.stream === '1' || req.query?.download === '1') {
    await downloadTimelapse(req, res);
    return;
  }
  if (!req.user) {
    sendError(res, 401, t`You must be logged in`);
    return;
  }
  if (!isValidJobId(rawId)) {
    sendError(res, 400, t`Invalid timelapse request`);
    return;
  }
  const job = jobs.get(rawId);
  if (!job || job.uid !== req.user.id) {
    sendError(res, 404, t`Timelapse progress not found`);
    return;
  }
  res.set('Cache-Control', 'no-store');
  res.json(serializeJobProgress(job));
}

export const getTimelapseProgress = timelapseProgress;

export async function downloadTimelapse(req, res) {
  const t = getT(req);
  if (!req.user) {
    sendError(res, 401, t`You must be logged in`);
    return;
  }
  const jobId = String(req.params.jobId || req.params.progressId || '').trim();
  if (!isValidJobId(jobId)) {
    sendError(res, 400, t`Invalid timelapse request`);
    return;
  }
  const job = jobs.get(jobId);
  if (!job || job.uid !== req.user.id || job.status !== 'completed' || !job.outputPath) {
    sendError(res, 404, t`Timelapse progress not found`);
    return;
  }

  let stat;
  try {
    stat = await fs.promises.stat(job.outputPath);
  } catch {
    sendError(res, 404, t`Timelapse progress not found`);
    return;
  }

  const totalSize = stat.size;
  const disposition = req.query.download === '1' ? 'attachment' : 'inline';
  res.setHeader('Content-Type', job.mimeType || 'video/mp4');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=600');
  res.setHeader('Content-Disposition', `${disposition}; filename="${job.filename}"`);

  const rangeHeader = req.headers.range;
  if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
    const [rawStart, rawEnd] = rangeHeader.replace(/^bytes=/, '').split('-');
    const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
    const end = rawEnd ? Number.parseInt(rawEnd, 10) : totalSize - 1;

    if (
      !Number.isFinite(start) || !Number.isFinite(end)
      || start < 0 || end < start || start >= totalSize
    ) {
      res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
      return;
    }

    const clampedEnd = Math.min(end, totalSize - 1);
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${clampedEnd}/${totalSize}`);
    res.setHeader('Content-Length', String(clampedEnd - start + 1));
    fs.createReadStream(job.outputPath, { start, end: clampedEnd }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(totalSize));
  fs.createReadStream(job.outputPath).pipe(res);
}

export function cancelTimelapse(req, res) {
  const t = getT(req);
  if (req.csrfPossible) {
    sendError(res, 403, t`Invalid timelapse request`);
    return;
  }
  if (!req.user) {
    sendError(res, 401, t`You must be logged in`);
    return;
  }
  const jobId = String(
    req.params?.jobId || req.params?.progressId || req.body?.jobId || '',
  ).trim();
  if (!isValidJobId(jobId)) {
    sendError(res, 400, t`Invalid timelapse request`);
    return;
  }
  const job = jobs.get(jobId);
  if (!job || job.uid !== req.user.id) {
    sendError(res, 404, t`Timelapse progress not found`);
    return;
  }
  if (job.status === 'queued' || job.status === 'running') {
    job.cancelled = true;
    if (job.ffmpegChild) {
      try {
        job.ffmpegChild.kill('SIGTERM');
      } catch {
        // Ignore
      }
    }
  }
  res.json({ ok: true, status: 'cancelled' });
}

router.get('/dates', getTimelapseDates);
router.post('/', createTimelapse);
router.get('/progress/:progressId', timelapseProgress);
router.get('/download/:jobId', downloadTimelapse);
router.post('/cancel/:jobId', cancelTimelapse);

/*
 * Default export supports both:
 *  - router.post('/timelapse', timelapse)       (direct handler mount)
 *  - router.use('/timelapse', timelapse)        (sub-router mount)
 */
export default function timelapseHandler(req, res, next) {
  if (req.method === 'POST' && (req.path === '/' || req.path === '/timelapse')) {
    return createTimelapse(req, res, next);
  }
  return router(req, res, next);
}
