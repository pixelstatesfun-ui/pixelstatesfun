/*
 * Pure validation, geometry, frame-sampling, and universal video encoding
 * helpers for the PixelStates Timelapse feature.
 */

export const TIMELAPSE_UNLOCK_PIXELS = 300000;
export const TIMELAPSE_COOLDOWN_MS = 30 * 60 * 1000;
export const TIMELAPSE_MAX_DAYS = 7;
export const TIMELAPSE_MAX_DIMENSION = 2048;
export const TIMELAPSE_MAX_AREA_PIXELS = 1024 * 1024;
export const TIMELAPSE_MAX_OUTPUT_DIMENSION = 1280;
export const TIMELAPSE_MIN_AUTO_OUTPUT_DIMENSION = 384;
export const TIMELAPSE_MAX_FRAMES = 360;
export const TIMELAPSE_MAX_VIDEO_BYTES = 20 * 1024 * 1024;
export const TIMELAPSE_MIN_FPS = 1;
export const TIMELAPSE_MAX_FPS = 30;
export const TIMELAPSE_MIN_FRAMESKIP = 1;
export const TIMELAPSE_MAX_FRAMESKIP = 24;
export const TIMELAPSE_FORMATS = ['mp4', 'webm'];
export const TIMELAPSE_SCALES = ['auto', 1, 2, 4];

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Parses an "X, Y", "X_Y", "X Y", "(X, Y)", or PixelStates hash URL into [x, y].
 */
export function parseCoordinatePair(value) {
  if (Array.isArray(value) && value.length >= 2) {
    const x = Math.round(Number(value[0]));
    const y = Math.round(Number(value[1]));
    return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  // Support pasted map links like https://pixelstates.fun/#d,-120,45,3 or #d,-120,45
  const hashMatch = trimmed.match(/#[a-zA-Z0-9]+,\s*(-?\d+)\s*,\s*(-?\d+)/);
  if (hashMatch) {
    return [Number(hashMatch[1]), Number(hashMatch[2])];
  }

  const cleaned = trimmed.replace(/^[([\s]+|[)\]\s]+$/g, '');
  const pairMatch = cleaned.match(/^(-?\d+)\s*(?:,|_|;|\s+)\s*(-?\d+)$/);
  if (!pairMatch) {
    return null;
  }
  const x = Number(pairMatch[1]);
  const y = Number(pairMatch[2]);
  return Number.isSafeInteger(x) && Number.isSafeInteger(y) ? [x, y] : null;
}

/**
 * Formats [x, y] into canonical "x, y" display text.
 */
export function formatCoordinatePair(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    return '';
  }
  return `${Math.round(x)}, ${Math.round(y)}`;
}

/**
 * Normalizes any two corners into ordered inclusive bounds and validates area limits.
 */
export function normalizeTimelapseArea(startPair, endPair, canvasSize = null) {
  const a = parseCoordinatePair(startPair);
  const b = parseCoordinatePair(endPair);
  if (!a || !b) {
    return {
      valid: false,
      error: 'invalid_coordinates',
    };
  }

  let minX = Math.min(a[0], b[0]);
  let maxX = Math.max(a[0], b[0]);
  let minY = Math.min(a[1], b[1]);
  let maxY = Math.max(a[1], b[1]);

  if (Number.isFinite(canvasSize) && canvasSize > 0) {
    const minCoord = -Math.floor(canvasSize / 2);
    const maxCoord = Math.floor(canvasSize / 2) - 1;
    minX = Math.max(minCoord, Math.min(maxCoord, minX));
    maxX = Math.max(minCoord, Math.min(maxCoord, maxX));
    minY = Math.max(minCoord, Math.min(maxCoord, minY));
    maxY = Math.max(minCoord, Math.min(maxCoord, maxY));
  }

  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const pixelCount = width * height;

  if (width < 2 || height < 2) {
    return {
      valid: false,
      error: 'area_too_small',
      x: minX,
      y: minY,
      endX: maxX,
      endY: maxY,
      width,
      height,
      pixelCount,
    };
  }

  if (
    width > TIMELAPSE_MAX_DIMENSION
    || height > TIMELAPSE_MAX_DIMENSION
    || pixelCount > TIMELAPSE_MAX_AREA_PIXELS
  ) {
    return {
      valid: false,
      error: 'area_too_large',
      x: minX,
      y: minY,
      endX: maxX,
      endY: maxY,
      width,
      height,
      pixelCount,
    };
  }

  return {
    valid: true,
    error: null,
    x: minX,
    y: minY,
    endX: maxX,
    endY: maxY,
    width,
    height,
    pixelCount,
  };
}

/**
 * Computes a valid timelapse bounding box around the player's current map view.
 */
export function computeViewportArea({
  view = [0, 0],
  viewscale = 1,
  viewportWidth = 800,
  viewportHeight = 600,
  canvasSize = 65536,
} = {}) {
  const centerX = Math.round(Number(view?.[0]) || 0);
  const centerY = Math.round(Number(view?.[1]) || 0);
  const safeScale = Math.max(0.05, Number(viewscale) || 1);
  const safeVw = Math.max(160, Number(viewportWidth) || 800);
  const safeVh = Math.max(160, Number(viewportHeight) || 600);

  let worldW = Math.round((safeVw / safeScale) * 0.72);
  let worldH = Math.round((safeVh / safeScale) * 0.72);

  worldW = Math.max(32, Math.min(TIMELAPSE_MAX_DIMENSION, worldW));
  worldH = Math.max(32, Math.min(TIMELAPSE_MAX_DIMENSION, worldH));

  if (worldW * worldH > TIMELAPSE_MAX_AREA_PIXELS) {
    const shrink = Math.sqrt(TIMELAPSE_MAX_AREA_PIXELS / (worldW * worldH));
    worldW = Math.max(32, Math.floor(worldW * shrink));
    worldH = Math.max(32, Math.floor(worldH * shrink));
  }

  const halfW = Math.floor(worldW / 2);
  const halfH = Math.floor(worldH / 2);
  return normalizeTimelapseArea(
    [centerX - halfW, centerY - halfH],
    [centerX + (worldW - halfW - 1), centerY + (worldH - halfH - 1)],
    canvasSize,
  );
}

/**
 * Parses a strict YYYY-MM-DD date string into a UTC timestamp (ms), or null if invalid.
 */
export function parseStrictIsoDate(dateStr) {
  if (typeof dateStr !== 'string') {
    return null;
  }
  const match = dateStr.trim().match(ISO_DATE_RE);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = Date.UTC(year, month - 1, day);
  const check = new Date(utc);
  if (
    check.getUTCFullYear() !== year
    || check.getUTCMonth() !== month - 1
    || check.getUTCDate() !== day
  ) {
    return null;
  }
  return utc;
}

export function formatUtcIsoDate(ms) {
  const d = new Date(ms);
  const y = String(d.getUTCFullYear()).padStart(4, '0');
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns a quick date preset (e.g., 1, 3, or 7 inclusive days ending on maxDateIso).
 */
export function computeDateRangePreset(days, maxDateIso, minDateIso = '') {
  const safeDays = Math.max(1, Math.min(TIMELAPSE_MAX_DAYS, Math.floor(Number(days) || 1)));
  const maxMs = parseStrictIsoDate(maxDateIso) ?? Date.UTC(
    new Date().getUTCFullYear(),
    new Date().getUTCMonth(),
    new Date().getUTCDate(),
  );
  const minMs = parseStrictIsoDate(minDateIso);
  let startMs = maxMs - (safeDays - 1) * 86400 * 1000;
  if (minMs !== null && startMs < minMs) {
    startMs = minMs;
  }
  const endMs = minMs !== null && maxMs < minMs ? minMs : maxMs;
  return {
    startDate: formatUtcIsoDate(Math.min(startMs, endMs)),
    endDate: formatUtcIsoDate(endMs),
  };
}

/**
 * Expands an inclusive YYYY-MM-DD range into validated date descriptors.
 */
export function buildDateList(startDate, endDate, maxDays = TIMELAPSE_MAX_DAYS) {
  const startMs = parseStrictIsoDate(startDate);
  const endMs = parseStrictIsoDate(endDate);
  if (startMs === null || endMs === null) {
    return { valid: false, error: 'invalid_dates', dates: [] };
  }
  if (startMs > endMs) {
    return { valid: false, error: 'start_after_end', dates: [] };
  }
  const dayCount = Math.floor((endMs - startMs) / (86400 * 1000)) + 1;
  if (dayCount > maxDays) {
    return {
      valid: false,
      error: 'range_too_long',
      dayCount,
      dates: [],
    };
  }
  const dates = [];
  for (let i = 0; i < dayCount; i += 1) {
    const iso = formatUtcIsoDate(startMs + i * 86400 * 1000);
    dates.push({
      iso,
      compact: iso.replace(/-/g, ''),
    });
  }
  return {
    valid: true,
    error: null,
    dayCount,
    dates,
  };
}

/**
 * Computes crisp nearest-neighbor upscale dimensions and guarantees even
 * output dimensions for universal H.264 yuv420p browser/Discord playback.
 */
export function computeTimelapseOutputDimensions(width, height, scaleOption = 'auto') {
  const safeW = Math.max(2, Math.floor(Number(width) || 2));
  const safeH = Math.max(2, Math.floor(Number(height) || 2));
  const maxSide = Math.max(safeW, safeH);

  let scale = 1;
  if (scaleOption === 'auto') {
    if (maxSide < TIMELAPSE_MIN_AUTO_OUTPUT_DIMENSION) {
      const ideal = Math.ceil(TIMELAPSE_MIN_AUTO_OUTPUT_DIMENSION / maxSide);
      const maxAllowed = Math.max(1, Math.floor(TIMELAPSE_MAX_OUTPUT_DIMENSION / maxSide));
      scale = Math.max(1, Math.min(8, ideal, maxAllowed));
    } else if (maxSide > TIMELAPSE_MAX_OUTPUT_DIMENSION) {
      scale = TIMELAPSE_MAX_OUTPUT_DIMENSION / maxSide;
    }
  } else {
    const requested = Number(scaleOption);
    const baseScale = [1, 2, 4].includes(requested) ? requested : 1;
    const maxScale = TIMELAPSE_MAX_OUTPUT_DIMENSION / maxSide;
    scale = baseScale <= maxScale ? baseScale : Math.max(0.25, maxScale);
  }

  let scaledWidth = Math.max(2, Math.round(safeW * scale));
  let scaledHeight = Math.max(2, Math.round(safeH * scale));

  if (scaledWidth > TIMELAPSE_MAX_OUTPUT_DIMENSION) {
    const ratio = TIMELAPSE_MAX_OUTPUT_DIMENSION / scaledWidth;
    scaledWidth = TIMELAPSE_MAX_OUTPUT_DIMENSION;
    scaledHeight = Math.max(2, Math.round(scaledHeight * ratio));
  }
  if (scaledHeight > TIMELAPSE_MAX_OUTPUT_DIMENSION) {
    const ratio = TIMELAPSE_MAX_OUTPUT_DIMENSION / scaledHeight;
    scaledHeight = TIMELAPSE_MAX_OUTPUT_DIMENSION;
    scaledWidth = Math.max(2, Math.round(scaledWidth * ratio));
  }

  // H.264 / yuv420p strictly requires even width & height
  const outputWidth = scaledWidth % 2 === 0 ? scaledWidth : scaledWidth + 1;
  const outputHeight = scaledHeight % 2 === 0 ? scaledHeight : scaledHeight + 1;

  return {
    scale: Number(scale.toFixed(2)),
    scaledWidth,
    scaledHeight,
    outputWidth,
    outputHeight,
    padX: Math.floor((outputWidth - scaledWidth) / 2),
    padY: Math.floor((outputHeight - scaledHeight) / 2),
  };
}

/**
 * Samples chronologically sorted snapshots by frameskip while always preserving
 * the first and final snapshot so the end state is never cut off.
 */
export function sampleHistoricalSnapshots(
  snapshots,
  frameskip = 1,
  maxFrames = TIMELAPSE_MAX_FRAMES,
) {
  if (!Array.isArray(snapshots) || !snapshots.length) {
    return {
      frames: [],
      exceededMaxFrames: false,
      totalAvailable: 0,
    };
  }
  const step = Math.max(
    TIMELAPSE_MIN_FRAMESKIP,
    Math.min(TIMELAPSE_MAX_FRAMESKIP, Math.floor(Number(frameskip) || 1)),
  );
  const sampled = [];
  for (let i = 0; i < snapshots.length; i += step) {
    sampled.push(snapshots[i]);
  }
  const last = snapshots[snapshots.length - 1];
  if (sampled[sampled.length - 1] !== last) {
    sampled.push(last);
  }
  return {
    frames: sampled,
    exceededMaxFrames: sampled.length > maxFrames,
    totalAvailable: snapshots.length,
  };
}

/**
 * Estimates frame count, output dimensions, and duration for live UI preview.
 */
export function estimateTimelapseStats({
  width,
  height,
  dayCount,
  fps = 12,
  frameskip = 3,
  scaleOption = 'auto',
  actualSnapshotCount = null,
  snapshotsPerDay = 48,
}) {
  const safeFps = Math.max(
    TIMELAPSE_MIN_FPS,
    Math.min(TIMELAPSE_MAX_FPS, Math.floor(Number(fps) || 12)),
  );
  const safeSkip = Math.max(
    TIMELAPSE_MIN_FRAMESKIP,
    Math.min(TIMELAPSE_MAX_FRAMESKIP, Math.floor(Number(frameskip) || 1)),
  );
  const totalSnapshots = actualSnapshotCount !== null && Number.isFinite(actualSnapshotCount)
    ? Math.max(0, Math.floor(actualSnapshotCount))
    : Math.max(0, Math.floor((Number(dayCount) || 0) * snapshotsPerDay));

  const estimatedFrames = totalSnapshots > 0
    ? Math.min(totalSnapshots, Math.ceil((totalSnapshots - 1) / safeSkip) + 1)
    : 0;
  const durationSeconds = estimatedFrames > 0
    ? Number((estimatedFrames / safeFps).toFixed(1))
    : 0;
  const output = computeTimelapseOutputDimensions(width, height, scaleOption);

  return {
    totalSnapshots,
    estimatedFrames,
    durationSeconds,
    exceedsMaxFrames: estimatedFrames > TIMELAPSE_MAX_FRAMES,
    output,
  };
}

/**
 * Builds safe FFmpeg argument arrays (no shell interpolation) targeting universal
 * browser & Discord playback (yuv420p + faststart + nearest-neighbor pixel scaling).
 */
export function buildFfmpegArgs({
  framePattern,
  outputPath,
  fps = 12,
  outputDimensions,
  format = 'mp4',
  codecFallback = false,
}) {
  const safeFps = Math.max(
    TIMELAPSE_MIN_FPS,
    Math.min(TIMELAPSE_MAX_FPS, Math.floor(Number(fps) || 12)),
  );
  const {
    scaledWidth,
    scaledHeight,
    outputWidth,
    outputHeight,
    padX,
    padY,
  } = outputDimensions;

  const filters = [
    `scale=${scaledWidth}:${scaledHeight}:flags=neighbor`,
  ];
  if (outputWidth !== scaledWidth || outputHeight !== scaledHeight) {
    filters.push(`pad=${outputWidth}:${outputHeight}:${padX}:${padY}:black`);
  }
  const vf = filters.join(',');

  const baseArgs = [
    '-y',
    '-hide_banner',
    '-loglevel', 'error',
    '-framerate', String(safeFps),
    '-i', framePattern,
    '-vf', vf,
  ];

  if (format === 'webm') {
    return [
      ...baseArgs,
      '-c:v', codecFallback ? 'libvpx' : 'libvpx-vp9',
      '-crf', '24',
      '-b:v', codecFallback ? '2M' : '0',
      '-pix_fmt', 'yuv420p',
      '-deadline', 'good',
      '-cpu-used', '4',
      '-an',
      outputPath,
    ];
  }

  if (codecFallback) {
    return [
      ...baseArgs,
      '-c:v', 'mpeg4',
      '-q:v', '4',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      '-an',
      outputPath,
    ];
  }

  return [
    ...baseArgs,
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '20',
    '-pix_fmt', 'yuv420p',
    '-profile:v', 'main',
    '-level', '4.0',
    '-movflags', '+faststart',
    '-an',
    outputPath,
  ];
}

/**
 * Generates an SVG badge overlay with the UTC frame date/time so timestamp
 * rendering never depends on FFmpeg drawtext / libfreetype fonts.
 */
export function buildTimestampSvgOverlay(label, width, height) {
  const safeLabel = String(label || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const fontSize = Math.max(10, Math.min(18, Math.round(Math.min(width, height) * 0.045)));
  const padX = Math.round(fontSize * 0.65);
  const padY = Math.round(fontSize * 0.42);
  const boxH = fontSize + padY * 2;
  const boxW = Math.min(
    Math.max(40, width - 12),
    Math.round(safeLabel.length * fontSize * 0.62 + padX * 2),
  );
  const x = 6;
  const y = Math.max(6, height - boxH - 6);

  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`
    + `<rect x="${x}" y="${y}" width="${boxW}" height="${boxH}" rx="4" fill="rgba(10,14,22,0.72)"/>`
    + `<text x="${x + padX}" y="${y + padY + fontSize * 0.82}" fill="#f8fafc" `
    + `font-family="monospace" font-weight="700" font-size="${fontSize}">${safeLabel}</text>`
    + '</svg>',
  );
}

/**
 * Builds a clean, filesystem-safe download filename for a finished timelapse.
 */
export function formatTimelapseFilename({
  canvasId = '0',
  startDate = '',
  endDate = '',
  format = 'mp4',
} = {}) {
  const safeCanvas = String(canvasId).replace(/[^a-zA-Z0-9_-]/g, '') || '0';
  const safeStart = String(startDate).replace(/[^0-9-]/g, '');
  const safeEnd = String(endDate).replace(/[^0-9-]/g, '');
  const ext = format === 'webm' ? 'webm' : 'mp4';
  const datePart = safeStart && safeEnd
    ? `-${safeStart}-to-${safeEnd}`
    : '';
  return `pixelstates-timelapse-c${safeCanvas}${datePart}.${ext}`;
}
