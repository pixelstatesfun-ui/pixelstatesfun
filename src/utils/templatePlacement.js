/*
 * Pure coordinate, bounds, anchor, and hit-test helpers for interactive
 * cursor-based template placement on 2D canvases.
 */

export const PLACEMENT_ANCHOR_CENTER = 'center';
export const PLACEMENT_ANCHOR_TOP_LEFT = 'top-left';
export const DEFAULT_PLACEMENT_OPACITY = 75;
export const MIN_PLACEMENT_OPACITY = 15;
export const MAX_PLACEMENT_OPACITY = 100;

/**
 * Clamps template placement opacity percentage to [15, 100].
 */
export function clampPlacementOpacity(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_PLACEMENT_OPACITY;
  return Math.max(MIN_PLACEMENT_OPACITY, Math.min(MAX_PLACEMENT_OPACITY, Math.round(num)));
}

/**
 * Clamps a template's top-left origin (x, y) inside canvas world bounds so the
 * template stays addressable on the canvas.
 */
export function clampPlacementOrigin(x, y, width = 1, height = 1, canvasSize = 65536) {
  const safeX = Number.isFinite(Number(x)) ? Math.round(Number(x)) : 0;
  const safeY = Number.isFinite(Number(y)) ? Math.round(Number(y)) : 0;
  const size = Number(canvasSize);
  if (!Number.isFinite(size) || size <= 0) {
    return [safeX, safeY];
  }
  const half = Math.floor(size / 2);
  const w = Math.max(1, Math.floor(Number(width) || 1));
  const h = Math.max(1, Math.floor(Number(height) || 1));
  const minX = -half;
  const minY = -half;
  const maxX = Math.max(minX, half - Math.min(w, size));
  const maxY = Math.max(minY, half - Math.min(h, size));
  return [
    Math.max(minX, Math.min(maxX, safeX)),
    Math.max(minY, Math.min(maxY, safeY)),
  ];
}

/**
 * Computes integer top-left template coordinates [x, y] from a cursor world
 * position using either 'center' or 'top-left' anchor mode.
 */
export function computePlacementOrigin({
  cursorWorldX = 0,
  cursorWorldY = 0,
  width = 1,
  height = 1,
  anchor = PLACEMENT_ANCHOR_CENTER,
  canvasSize = 65536,
} = {}) {
  const cx = Number.isFinite(Number(cursorWorldX)) ? Number(cursorWorldX) : 0;
  const cy = Number.isFinite(Number(cursorWorldY)) ? Number(cursorWorldY) : 0;
  const w = Math.max(1, Math.floor(Number(width) || 1));
  const h = Math.max(1, Math.floor(Number(height) || 1));

  const rawX = anchor === PLACEMENT_ANCHOR_TOP_LEFT
    ? Math.floor(cx)
    : Math.floor(cx - w / 2);
  const rawY = anchor === PLACEMENT_ANCHOR_TOP_LEFT
    ? Math.floor(cy)
    : Math.floor(cy - h / 2);

  return clampPlacementOrigin(rawX, rawY, w, h, canvasSize);
}

/**
 * Nudges an active template's origin by (dx, dy) world pixels, clamped to canvas bounds.
 */
export function nudgePlacementOrigin({
  x = 0,
  y = 0,
  dx = 0,
  dy = 0,
  width = 1,
  height = 1,
  canvasSize = 65536,
} = {}) {
  const nx = (Number(x) || 0) + (Number(dx) || 0);
  const ny = (Number(y) || 0) + (Number(dy) || 0);
  return clampPlacementOrigin(nx, ny, width, height, canvasSize);
}

/**
 * Checks whether a world-space pointer coordinate lies inside the placed
 * template bounding box (with optional screen-aware hit margin in world px).
 */
export function hitTestPlacementBox({
  worldX,
  worldY,
  x,
  y,
  width,
  height,
  marginWorld = 0,
} = {}) {
  if (
    !Number.isFinite(worldX)
    || !Number.isFinite(worldY)
    || !Number.isFinite(x)
    || !Number.isFinite(y)
  ) {
    return false;
  }
  const w = Math.max(1, Number(width) || 1);
  const h = Math.max(1, Number(height) || 1);
  const pad = Math.max(0, Number(marginWorld) || 0);
  return (
    worldX >= x - pad
    && worldX <= x + w + pad
    && worldY >= y - pad
    && worldY <= y + h + pad
  );
}

/**
 * Derives a clean, unique default template name from an uploaded filename.
 */
export function deriveDefaultTemplateTitle(fileName, existingTitles = []) {
  const base = String(fileName || '')
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, 40) || 'Template';
  const taken = new Set(
    (Array.isArray(existingTitles) ? existingTitles : [])
      .map((item) => String(item || '').trim().toLowerCase()),
  );
  if (!taken.has(base.toLowerCase())) {
    return base;
  }
  for (let i = 2; i <= 99; i += 1) {
    const candidate = `${base} ${i}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return `${base} ${Date.now().toString().slice(-4)}`;
}
