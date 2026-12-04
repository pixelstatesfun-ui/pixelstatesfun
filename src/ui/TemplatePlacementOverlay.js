/*
 * Interactive Cursor-Based Template Placement Controller & 2D Canvas Overlay.
 *
 * Allows players to move a live 1:1 pixel-accurate preview of their template
 * directly across the game canvas with the mouse/touch cursor, pin & nudge it
 * pixel-by-pixel, and confirm exact (X, Y) coordinates without typing them.
 */

import { worldToScreen } from '../core/utils.js';
import {
  PLACEMENT_ANCHOR_CENTER,
  PLACEMENT_ANCHOR_TOP_LEFT,
  DEFAULT_PLACEMENT_OPACITY,
  clampPlacementOpacity,
  clampPlacementOrigin,
  computePlacementOrigin,
  nudgePlacementOrigin,
} from '../utils/templatePlacement.js';

const listeners = new Set();

const placementState = {
  active: false,
  canvasId: null,
  image: null,
  width: 0,
  height: 0,
  x: 0,
  y: 0,
  pinned: false,
  anchor: PLACEMENT_ANCHOR_CENTER,
  opacity: DEFAULT_PLACEMENT_OPACITY,
  title: '',
  onConfirm: null,
  onCancel: null,
  version: 0,
};

function notifyListeners() {
  placementState.version += 1;
  const snapshot = { ...placementState };
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch (err) {
      console.error('TemplatePlacement listener error:', err);
    }
  });
}

async function resolveImageSource(imageSource) {
  if (!imageSource) return null;

  if (
    typeof HTMLCanvasElement !== 'undefined'
    && imageSource instanceof HTMLCanvasElement
  ) {
    if (!imageSource.width || !imageSource.height) return null;
    return {
      image: imageSource,
      width: imageSource.width,
      height: imageSource.height,
    };
  }

  if (
    typeof HTMLImageElement !== 'undefined'
    && imageSource instanceof HTMLImageElement
  ) {
    const w = imageSource.naturalWidth || imageSource.width;
    const h = imageSource.naturalHeight || imageSource.height;
    if (!w || !h) return null;
    return { image: imageSource, width: w, height: h };
  }

  if (typeof Blob !== 'undefined' && imageSource instanceof Blob) {
    if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
      const bitmap = await createImageBitmap(imageSource);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      return { image: canvas, width: canvas.width, height: canvas.height };
    }
    const objUrl = URL.createObjectURL(imageSource);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode template image'));
        el.src = objUrl;
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      canvas.getContext('2d').drawImage(img, 0, 0);
      return { image: canvas, width: canvas.width, height: canvas.height };
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  }

  if (typeof imageSource === 'string') {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load template image URL'));
      el.src = imageSource;
    });
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;
    return { image: img, width: w, height: h };
  }

  return null;
}

export function getTemplatePlacementState() {
  return placementState;
}

export function isTemplatePlacementActive() {
  return placementState.active;
}

export function getTemplatePlacementVersion() {
  return placementState.version;
}

export function subscribeTemplatePlacement(listener) {
  if (typeof listener !== 'function') return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function startTemplatePlacement({
  imageSource,
  canvasId,
  initialX = 0,
  initialY = 0,
  startPinned = false,
  title = '',
  anchor = PLACEMENT_ANCHOR_CENTER,
  opacity = DEFAULT_PLACEMENT_OPACITY,
  canvasSize = 65536,
  onConfirm = null,
  onCancel = null,
} = {}) {
  const loaded = await resolveImageSource(imageSource);
  if (!loaded || !loaded.width || !loaded.height) {
    return false;
  }

  const [clampedX, clampedY] = clampPlacementOrigin(
    initialX,
    initialY,
    loaded.width,
    loaded.height,
    canvasSize,
  );

  placementState.active = true;
  placementState.canvasId = String(canvasId ?? '0');
  placementState.image = loaded.image;
  placementState.width = loaded.width;
  placementState.height = loaded.height;
  placementState.x = clampedX;
  placementState.y = clampedY;
  placementState.pinned = Boolean(startPinned);
  placementState.anchor = anchor === PLACEMENT_ANCHOR_TOP_LEFT
    ? PLACEMENT_ANCHOR_TOP_LEFT
    : PLACEMENT_ANCHOR_CENTER;
  placementState.opacity = clampPlacementOpacity(opacity);
  placementState.title = String(title || '').trim();
  placementState.onConfirm = typeof onConfirm === 'function' ? onConfirm : null;
  placementState.onCancel = typeof onCancel === 'function' ? onCancel : null;
  notifyListeners();
  return true;
}

export function updatePlacementFromCursor(worldX, worldY, canvasSize = 65536) {
  if (!placementState.active || placementState.pinned) return false;
  const [nx, ny] = computePlacementOrigin({
    cursorWorldX: worldX,
    cursorWorldY: worldY,
    width: placementState.width,
    height: placementState.height,
    anchor: placementState.anchor,
    canvasSize,
  });
  if (nx === placementState.x && ny === placementState.y) {
    return false;
  }
  placementState.x = nx;
  placementState.y = ny;
  notifyListeners();
  return true;
}

export function setPlacementOrigin(x, y, canvasSize = 65536) {
  if (!placementState.active) return false;
  const [nx, ny] = clampPlacementOrigin(
    x,
    y,
    placementState.width,
    placementState.height,
    canvasSize,
  );
  if (nx === placementState.x && ny === placementState.y) {
    return false;
  }
  placementState.x = nx;
  placementState.y = ny;
  notifyListeners();
  return true;
}

export function placeAtWorldPoint(worldX, worldY, canvasSize = 65536, pin = true) {
  if (!placementState.active) return false;
  const [nx, ny] = computePlacementOrigin({
    cursorWorldX: worldX,
    cursorWorldY: worldY,
    width: placementState.width,
    height: placementState.height,
    anchor: placementState.anchor,
    canvasSize,
  });
  placementState.x = nx;
  placementState.y = ny;
  placementState.pinned = Boolean(pin);
  notifyListeners();
  return true;
}

export function pinTemplatePlacement() {
  if (!placementState.active || placementState.pinned) return;
  placementState.pinned = true;
  notifyListeners();
}

export function unpinTemplatePlacement() {
  if (!placementState.active || !placementState.pinned) return;
  placementState.pinned = false;
  notifyListeners();
}

export function toggleTemplatePlacementPin() {
  if (!placementState.active) return;
  placementState.pinned = !placementState.pinned;
  notifyListeners();
}

export function nudgeTemplatePlacement(dx, dy, canvasSize = 65536) {
  if (!placementState.active) return;
  const [nx, ny] = nudgePlacementOrigin({
    x: placementState.x,
    y: placementState.y,
    dx,
    dy,
    width: placementState.width,
    height: placementState.height,
    canvasSize,
  });
  placementState.x = nx;
  placementState.y = ny;
  placementState.pinned = true;
  notifyListeners();
}

export function setPlacementAnchor(anchor) {
  if (!placementState.active) return;
  const next = anchor === PLACEMENT_ANCHOR_TOP_LEFT
    ? PLACEMENT_ANCHOR_TOP_LEFT
    : PLACEMENT_ANCHOR_CENTER;
  if (next === placementState.anchor) return;
  placementState.anchor = next;
  notifyListeners();
}

export function setPlacementOpacity(opacity) {
  if (!placementState.active) return;
  const next = clampPlacementOpacity(opacity);
  if (next === placementState.opacity) return;
  placementState.opacity = next;
  notifyListeners();
}

function resetPlacementState() {
  placementState.active = false;
  placementState.canvasId = null;
  placementState.image = null;
  placementState.width = 0;
  placementState.height = 0;
  placementState.x = 0;
  placementState.y = 0;
  placementState.pinned = false;
  placementState.title = '';
  placementState.onConfirm = null;
  placementState.onCancel = null;
  notifyListeners();
}

export function confirmTemplatePlacement() {
  if (!placementState.active) return null;
  const result = {
    x: placementState.x,
    y: placementState.y,
    canvasId: placementState.canvasId,
    width: placementState.width,
    height: placementState.height,
  };
  const cb = placementState.onConfirm;
  resetPlacementState();
  if (cb) {
    cb(result);
  }
  return result;
}

export function cancelTemplatePlacement() {
  if (!placementState.active) return;
  const cb = placementState.onCancel;
  resetPlacementState();
  if (cb) {
    cb();
  }
}

/**
 * Renders the live 1:1 ghost template preview, precision alignment frame,
 * origin indicator, and floating coordinate badge directly onto Renderer2D.
 */
export function renderTemplatePlacementOverlay(
  ctx,
  canvasId,
  viewport,
  view,
  viewscale,
) {
  if (!placementState.active || !placementState.image) return;
  if (
    placementState.canvasId !== null
    && String(placementState.canvasId) !== String(canvasId)
  ) {
    return;
  }

  const {
    image, x, y, width, height, opacity, pinned,
  } = placementState;
  const [sx, sy] = worldToScreen(view, viewscale, viewport, [x, y]);
  const sw = width * viewscale;
  const sh = height * viewscale;

  ctx.save();

  // 1. Crisp pixel-art ghost preview
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = clampPlacementOpacity(opacity) / 100;
  ctx.drawImage(image, sx, sy, sw, sh);
  ctx.globalAlpha = 1;

  // 2. High-contrast dual-stroke alignment border (cyan while moving, emerald when pinned)
  const accentColor = pinned ? '#22c55e' : '#38bdf8';
  const frameW = Math.max(2, sw);
  const frameH = Math.max(2, sh);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.lineWidth = 3;
  ctx.setLineDash([]);
  ctx.strokeRect(sx - 0.5, sy - 0.5, frameW + 1, frameH + 1);

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.75;
  ctx.setLineDash(pinned ? [] : [7, 4]);
  ctx.strokeRect(sx - 0.5, sy - 0.5, frameW + 1, frameH + 1);
  ctx.setLineDash([]);

  // 3. Corner brackets when template is large enough on screen
  if (frameW >= 24 && frameH >= 24) {
    const arm = Math.min(14, Math.floor(Math.min(frameW, frameH) / 3));
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(sx, sy + arm);
    ctx.lineTo(sx, sy);
    ctx.lineTo(sx + arm, sy);
    // Top-right
    ctx.moveTo(sx + frameW - arm, sy);
    ctx.lineTo(sx + frameW, sy);
    ctx.lineTo(sx + frameW, sy + arm);
    // Bottom-left
    ctx.moveTo(sx, sy + frameH - arm);
    ctx.lineTo(sx, sy + frameH);
    ctx.lineTo(sx + arm, sy + frameH);
    // Bottom-right
    ctx.moveTo(sx + frameW - arm, sy + frameH);
    ctx.lineTo(sx + frameW, sy + frameH);
    ctx.lineTo(sx + frameW, sy + frameH - arm);
    ctx.stroke();
  } else {
    // Locator ring + crosshair when zoomed way out so tiny templates remain easy to spot
    const cx = sx + frameW / 2;
    const cy = sy + frameH / 2;
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 20, cy);
    ctx.lineTo(cx + 20, cy);
    ctx.moveTo(cx, cy - 20);
    ctx.lineTo(cx, cy + 20);
    ctx.stroke();
  }

  // 4. Top-left origin marker dot (shows exact template X,Y pixel corner)
  ctx.fillStyle = accentColor;
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(sx, sy, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 5. Compact floating coordinate tag right above the template
  const label = `X: ${x}, Y: ${y} · ${width}×${height}`;
  ctx.font = '600 12px system-ui, -apple-system, sans-serif';
  const textW = ctx.measureText(label).width;
  const padX = 8;
  const boxW = textW + padX * 2;
  const boxH = 22;
  const tagX = Math.max(8, Math.min(viewport.width - boxW - 8, sx));
  const tagY = sy - boxH - 8 >= 64
    ? sy - boxH - 8
    : Math.min(viewport.height - boxH - 8, sy + frameH + 8);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect?.(tagX, tagY, boxW, boxH, 6);
  if (!ctx.roundRect) {
    ctx.rect(tagX, tagY, boxW, boxH);
  }
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, tagX + padX, tagY + boxH / 2);

  ctx.restore();
}
