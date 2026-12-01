/*
 * Exterior-Only Pulsing Shape Halo Overlay for Renderer2D.
 *
 * Renders an organic, shape-conforming pulsing halo strictly OUTSIDE each
 * controlled (> 2,000 contiguous matched template pixels) territory region:
 * - Friendly territories (own faction + bilateral allies + Union + Coalition):
 *   pulsing BLUE exterior halo.
 * - Hostile territories (war enemies + enemy bilateral allies + Union + Coalition):
 *   pulsing RED exterior halo.
 * - Uses `destination-out` interior cutout so ZERO tint covers the controlled
 *   pixels inside the territory.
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

// Reusable offscreen layers for zero-cost 25-60 FPS pulsing animation
let maskScratchCanvas = null;
let blueHaloCanvas = null;
let redHaloCanvas = null;
let cachedLayerKey = '';
let hasBluePixels = false;
let hasRedPixels = false;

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

  // Pre-warm silhouette mask images right when payload arrives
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
    || warTerritoryState.enemyTemplates.length > 0;
}

/**
 * Renders one side's exterior-only shape-conforming glow into `targetCanvas`:
 * 1. Stamps all visible >2000px region silhouettes onto `maskScratchCanvas`.
 * 2. Draws layered colored outer-glow shadows onto `targetCanvas`.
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

  // Keep silhouette edges sharp when zoomed in
  sCtx.imageSmoothingEnabled = viewscale < 1;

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

    // Cull completely offscreen territories (with halo margin)
    if (sx + sw < -40 || sy + sh < -40 || sx > vpW + 40 || sy > vpH + 40) {
      continue;
    }
    if (sw < 1.5 && sh < 1.5) continue;

    sCtx.drawImage(img, sx, sy, sw, sh);
    drawnCount += 1;
  }

  if (drawnCount === 0) return false;

  const outerColor = isFriendly ? 'rgba(37, 99, 235, 0.95)' : 'rgba(220, 38, 38, 0.95)';
  const midColor = isFriendly ? 'rgba(59, 130, 246, 0.95)' : 'rgba(239, 68, 68, 0.95)';
  const rimColor = isFriendly ? 'rgba(147, 197, 253, 1.0)' : 'rgba(252, 165, 165, 1.0)';

  // Scale halo thickness smoothly across zoom levels while keeping it crisp
  const scaleFactor = Math.max(0.75, Math.min(1.4, Math.sqrt(Math.max(0.2, viewscale))));
  const outerBlur = Math.round(20 * scaleFactor);
  const midBlur = Math.round(10 * scaleFactor);
  const rimBlur = Math.round(3.5 * scaleFactor);

  // Draw multi-layered outer bloom around the organic silhouette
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

  hCtx.shadowColor = rimColor;
  hCtx.shadowBlur = rimBlur;
  hCtx.drawImage(scratchCanvas, 0, 0);

  // Carve out the EXACT controlled interior so the halo is strictly exterior-only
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
    if (!maskScratchCanvas || !blueHaloCanvas || !redHaloCanvas) return;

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
    cachedLayerKey = nextKey;
  }

  if (!hasBluePixels && !hasRedPixels) return;

  // Smooth breathing / pulsing glow (~1.5s cycle)
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const wave = 0.5 + 0.5 * Math.sin(now * 0.0042);
  const pulseAlpha = 0.34 + 0.66 * wave;

  ctx.save();
  ctx.globalAlpha = pulseAlpha;
  if (hasBluePixels && blueHaloCanvas) {
    ctx.drawImage(blueHaloCanvas, 0, 0);
  }
  if (hasRedPixels && redHaloCanvas) {
    ctx.drawImage(redHaloCanvas, 0, 0);
  }
  ctx.restore();
}
