/*
 * Exterior-Only Soft Pulsing Shape Halo Overlay for Renderer2D.
 *
 * Renders an organic, soft, slow-breathing exterior halo strictly OUTSIDE each
 * qualifying war region:
 * - Friendly territories (own faction + bilateral allies + Union + Coalition):
 *   soft pulsing BLUE exterior halo.
 * - Hostile territories (war enemies + enemy bilateral allies + Union + Coalition):
 *   soft pulsing RED exterior halo.
 * - Active Combat Zones (where opposing warring sides are simultaneously placing
 *   pixels): soft pulsing ORANGE exterior halo.
 * - Uses `destination-out` interior cutout so ZERO tint covers controlled or
 *   actively contested pixels inside the region.
 */

const warTerritoryState = {
  canvasId: null,
  isAtWar: false,
  ownTemplates: [],
  enemyTemplates: [],
  combatZones: [],
  version: 0,
};

const MAX_MASK_IMAGE_CACHE = 120;
const maskImageCache = new Map();

// Reusable offscreen layers for smooth low-CPU slow-breathing pulse animation
let maskScratchCanvas = null;
let blueHaloCanvas = null;
let redHaloCanvas = null;
let orangeHaloCanvas = null;
let cachedLayerKey = '';
let hasBluePixels = false;
let hasRedPixels = false;
let hasOrangePixels = false;

// Gentle ~4.5-second breathing period (2 * PI / 0.0014 ≈ 4488 ms)
const PULSE_ANGULAR_SPEED = 0.0014;
const PULSE_MIN_ALPHA = 0.36;
const PULSE_AMPLITUDE = 0.54;

function ensureOffscreenCanvas(existing, width, height) {
  if (typeof document === 'undefined') return null;
  const canvas = existing || document.createElement('canvas');
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return canvas;
}

function getLoadedMaskImage(maskDataUrl) {
  if (!maskDataUrl || typeof Image === 'undefined') return null;
  const existing = maskImageCache.get(maskDataUrl);
  if (existing) {
    return existing.ready ? existing.img : null;
  }
  if (maskImageCache.size >= MAX_MASK_IMAGE_CACHE) {
    const oldestKey = maskImageCache.keys().next().value;
    if (oldestKey !== undefined) maskImageCache.delete(oldestKey);
  }
  const img = new Image();
  const entry = { img, ready: false };
  maskImageCache.set(maskDataUrl, entry);
  img.onload = () => {
    entry.ready = true;
    warTerritoryState.version += 1;
  };
  img.onerror = () => {
    maskImageCache.delete(maskDataUrl);
  };
  img.src = maskDataUrl;
  return null;
}

export function setWarTerritoryState(canvasId, data) {
  warTerritoryState.canvasId = Number(canvasId);
  warTerritoryState.isAtWar = Boolean(data?.isAtWar);
  warTerritoryState.ownTemplates = Array.isArray(data?.ownTemplates) ? data.ownTemplates : [];
  warTerritoryState.enemyTemplates = Array.isArray(data?.enemyTemplates) ? data.enemyTemplates : [];
  warTerritoryState.combatZones = Array.isArray(data?.combatZones) ? data.combatZones : [];
  warTerritoryState.version += 1;
  cachedLayerKey = '';

  if (warTerritoryState.isAtWar) {
    for (let i = 0; i < warTerritoryState.ownTemplates.length; i += 1) {
      getLoadedMaskImage(warTerritoryState.ownTemplates[i]?.maskDataUrl);
    }
    for (let i = 0; i < warTerritoryState.enemyTemplates.length; i += 1) {
      getLoadedMaskImage(warTerritoryState.enemyTemplates[i]?.maskDataUrl);
    }
  }
}

export function getWarTerritoryState() {
  return warTerritoryState;
}

export function hasWarTerritoriesForCanvas(canvasId) {
  if (!warTerritoryState.isAtWar) return false;
  if (Number(warTerritoryState.canvasId) !== Number(canvasId)) return false;
  return warTerritoryState.ownTemplates.length > 0
    || warTerritoryState.enemyTemplates.length > 0
    || warTerritoryState.combatZones.length > 0;
}

/**
 * Draws a rounded rectangle path onto `ctx` without relying on newer browser
 * `ctx.roundRect` availability.
 */
function fillRoundedRect(ctx, x, y, w, h, radius) {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
}

/**
 * Renders one side's soft exterior-only shape-conforming glow into `targetCanvas`:
 * 1. Stamps all visible >2000px smoothed region silhouettes onto `maskScratchCanvas`
 *    with bilinear smoothing so perimeter curves look gentle and organic.
 * 2. Draws layered soft colored outer-glow blooms onto `targetCanvas`.
 * 3. Carves out the EXACT silhouette interior with `destination-out` so zero
 *    glow or color ever touches the interior of controlled pixels.
 */
function buildSideExteriorHalo(
  targetCanvas,
  scratchCanvas,
  territories,
  vpW,
  vpH,
  viewX,
  viewY,
  viewscale,
  isFriendly,
) {
  const sCtx = scratchCanvas.getContext('2d');
  const hCtx = targetCanvas.getContext('2d');
  if (!sCtx || !hCtx) return false;

  sCtx.clearRect(0, 0, vpW, vpH);
  hCtx.clearRect(0, 0, vpW, vpH);

  // Use smooth interpolation so silhouette boundaries read softly rather than jagged
  sCtx.imageSmoothingEnabled = true;

  let drawnCount = 0;
  for (let i = 0; i < territories.length; i += 1) {
    const tpl = territories[i];
    if (!tpl?.maskDataUrl) continue;
    const img = getLoadedMaskImage(tpl.maskDataUrl);
    if (!img) continue;

    const w = Number(tpl.width) || 0;
    const h = Number(tpl.height) || 0;
    if (w <= 0 || h <= 0) continue;

    const sx = vpW / 2 + (Number(tpl.x) - viewX) * viewscale;
    const sy = vpH / 2 + (Number(tpl.y) - viewY) * viewscale;
    const sw = w * viewscale;
    const sh = h * viewscale;

    if (sx + sw < -50 || sy + sh < -50 || sx > vpW + 50 || sy > vpH + 50) {
      continue;
    }
    if (sw < 1.5 && sh < 1.5) continue;

    sCtx.drawImage(img, sx, sy, sw, sh);
    drawnCount += 1;
  }

  if (drawnCount === 0) return false;

  const outerColor = isFriendly ? 'rgba(37, 99, 235, 0.78)' : 'rgba(220, 38, 38, 0.78)';
  const midColor = isFriendly ? 'rgba(59, 130, 246, 0.82)' : 'rgba(239, 68, 68, 0.82)';
  const softRimColor = isFriendly ? 'rgba(147, 197, 253, 0.72)' : 'rgba(252, 165, 165, 0.72)';

  const scaleFactor = Math.max(0.8, Math.min(1.45, Math.sqrt(Math.max(0.2, viewscale))));
  const outerBlur = Math.round(26 * scaleFactor);
  const midBlur = Math.round(14 * scaleFactor);
  const rimBlur = Math.round(6 * scaleFactor);

  hCtx.save();
  hCtx.globalCompositeOperation = 'source-over';
  hCtx.shadowOffsetX = 0;
  hCtx.shadowOffsetY = 0;

  hCtx.shadowColor = outerColor;
  hCtx.shadowBlur = outerBlur;
  hCtx.drawImage(scratchCanvas, 0, 0);

  hCtx.shadowColor = midColor;
  hCtx.shadowBlur = midBlur;
  hCtx.drawImage(scratchCanvas, 0, 0);

  hCtx.shadowColor = softRimColor;
  hCtx.shadowBlur = rimBlur;
  hCtx.drawImage(scratchCanvas, 0, 0);

  // Carve out the controlled interior so the halo remains strictly exterior-only
  hCtx.shadowBlur = 0;
  hCtx.shadowColor = 'transparent';
  hCtx.globalCompositeOperation = 'destination-out';
  hCtx.drawImage(scratchCanvas, 0, 0);
  hCtx.restore();

  return true;
}

/**
 * Renders active Combat Zones (where opposing warring sides are simultaneously
 * placing pixels) as a soft, exterior-only pulsing ORANGE battlefield halo.
 */
function buildCombatZoneOrangeHalo(
  targetCanvas,
  scratchCanvas,
  combatZones,
  vpW,
  vpH,
  viewX,
  viewY,
  viewscale,
) {
  const sCtx = scratchCanvas.getContext('2d');
  const hCtx = targetCanvas.getContext('2d');
  if (!sCtx || !hCtx || !Array.isArray(combatZones) || !combatZones.length) {
    return false;
  }

  sCtx.clearRect(0, 0, vpW, vpH);
  hCtx.clearRect(0, 0, vpW, vpH);
  sCtx.fillStyle = '#ffffff';

  let drawnCount = 0;
  for (let i = 0; i < combatZones.length; i += 1) {
    const z = combatZones[i];
    if (!z) continue;
    const minX = Number(z.minX);
    const minY = Number(z.minY);
    const maxX = Number(z.maxX);
    const maxY = Number(z.maxY);
    if (![minX, minY, maxX, maxY].every(Number.isFinite)) continue;

    const sx = vpW / 2 + (minX - viewX) * viewscale;
    const sy = vpH / 2 + (minY - viewY) * viewscale;
    const sw = Math.max(4, (maxX - minX) * viewscale);
    const sh = Math.max(4, (maxY - minY) * viewscale);

    if (sx + sw < -50 || sy + sh < -50 || sx > vpW + 50 || sy > vpH + 50) {
      continue;
    }

    const cornerRadius = Math.min(28, Math.min(sw, sh) * 0.25);
    fillRoundedRect(sCtx, sx, sy, sw, sh, cornerRadius);
    drawnCount += 1;
  }

  if (drawnCount === 0) return false;

  const scaleFactor = Math.max(0.8, Math.min(1.45, Math.sqrt(Math.max(0.2, viewscale))));
  const outerBlur = Math.round(28 * scaleFactor);
  const midBlur = Math.round(14 * scaleFactor);
  const rimBlur = Math.round(6 * scaleFactor);

  hCtx.save();
  hCtx.globalCompositeOperation = 'source-over';
  hCtx.shadowOffsetX = 0;
  hCtx.shadowOffsetY = 0;

  hCtx.shadowColor = 'rgba(234, 88, 12, 0.88)';
  hCtx.shadowBlur = outerBlur;
  hCtx.drawImage(scratchCanvas, 0, 0);

  hCtx.shadowColor = 'rgba(249, 115, 22, 0.90)';
  hCtx.shadowBlur = midBlur;
  hCtx.drawImage(scratchCanvas, 0, 0);

  hCtx.shadowColor = 'rgba(253, 186, 116, 0.85)';
  hCtx.shadowBlur = rimBlur;
  hCtx.drawImage(scratchCanvas, 0, 0);

  // Exterior-only cutout so fighting pixels inside the combat zone stay crystal clear
  hCtx.shadowBlur = 0;
  hCtx.shadowColor = 'transparent';
  hCtx.globalCompositeOperation = 'destination-out';
  hCtx.drawImage(scratchCanvas, 0, 0);
  hCtx.restore();

  return true;
}

export function renderWarTerritoryOverlay(ctx, canvasId, viewport, view, viewscale) {
  if (!hasWarTerritoriesForCanvas(canvasId)) return;

  const vpW = Math.max(1, Math.floor(viewport.width));
  const vpH = Math.max(1, Math.floor(viewport.height));
  const [viewX, viewY] = view;

  const nextKey = `${canvasId}:${vpW}:${vpH}:${viewX.toFixed(2)}:${viewY.toFixed(2)}:${viewscale.toFixed(4)}:${warTerritoryState.version}`;
  if (nextKey !== cachedLayerKey) {
    maskScratchCanvas = ensureOffscreenCanvas(maskScratchCanvas, vpW, vpH);
    blueHaloCanvas = ensureOffscreenCanvas(blueHaloCanvas, vpW, vpH);
    redHaloCanvas = ensureOffscreenCanvas(redHaloCanvas, vpW, vpH);
    orangeHaloCanvas = ensureOffscreenCanvas(orangeHaloCanvas, vpW, vpH);
    if (!maskScratchCanvas || !blueHaloCanvas || !redHaloCanvas || !orangeHaloCanvas) return;

    hasBluePixels = buildSideExteriorHalo(
      blueHaloCanvas,
      maskScratchCanvas,
      warTerritoryState.ownTemplates,
      vpW,
      vpH,
      viewX,
      viewY,
      viewscale,
      true,
    );
    hasRedPixels = buildSideExteriorHalo(
      redHaloCanvas,
      maskScratchCanvas,
      warTerritoryState.enemyTemplates,
      vpW,
      vpH,
      viewX,
      viewY,
      viewscale,
      false,
    );
    hasOrangePixels = buildCombatZoneOrangeHalo(
      orangeHaloCanvas,
      maskScratchCanvas,
      warTerritoryState.combatZones,
      vpW,
      vpH,
      viewX,
      viewY,
      viewscale,
    );
    cachedLayerKey = nextKey;
  }

  if (!hasBluePixels && !hasRedPixels && !hasOrangePixels) return;

  // Calm, slow-breathing glow (~4.5s full cycle)
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const wave = 0.5 + 0.5 * Math.sin(now * PULSE_ANGULAR_SPEED);
  const pulseAlpha = PULSE_MIN_ALPHA + PULSE_AMPLITUDE * wave;

  ctx.save();
  ctx.globalAlpha = pulseAlpha;
  if (hasBluePixels && blueHaloCanvas) {
    ctx.drawImage(blueHaloCanvas, 0, 0);
  }
  if (hasRedPixels && redHaloCanvas) {
    ctx.drawImage(redHaloCanvas, 0, 0);
  }
  if (hasOrangePixels && orangeHaloCanvas) {
    ctx.drawImage(orangeHaloCanvas, 0, 0);
  }
  ctx.restore();
}
