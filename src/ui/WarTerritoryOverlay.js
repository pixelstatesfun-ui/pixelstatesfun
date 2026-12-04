/*
 * Exterior-Only Smooth Pulsing Halo Overlay for Renderer2D.
 *
 * Renders a soft, organic, shape-conforming pulsing halo strictly OUTSIDE:
 * - Friendly territories (own faction + bilateral allies + Union + Coalition):
 *   soft pulsing BLUE exterior halo.
 * - Hostile territories (war enemies + enemy bilateral allies + Union + Coalition):
 *   soft pulsing RED exterior halo.
 * - Active combat zones (regions where opposing warring sides are actively
 *   placing pixels simultaneously): soft pulsing YELLOW exterior halo (45% max visibility).
 *
 * Uses `destination-out` interior cutout so ZERO tint covers pixels inside
 * territories or combat zones.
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

// Reusable offscreen layers for smooth low-overhead pulsing animation
let maskScratchCanvas = null;
let blueHaloCanvas = null;
let redHaloCanvas = null;
let yellowHaloCanvas = null;
let cachedLayerKey = '';
let hasBluePixels = false;
let hasRedPixels = false;
let hasYellowPixels = false;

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
    || warTerritoryState.enemyTemplates.length > 0
    || warTerritoryState.combatZones.length > 0;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function applyExteriorBloom(hCtx, scratchCanvas, viewscale, palette) {
  const scaleFactor = Math.max(0.8, Math.min(1.45, Math.sqrt(Math.max(0.2, viewscale))));
  const outerBlur = Math.round(24 * scaleFactor);
  const midBlur = Math.round(13 * scaleFactor);
  const rimBlur = Math.round(5 * scaleFactor);

  hCtx.save();
  hCtx.globalCompositeOperation = 'source-over';
  hCtx.shadowOffsetX = 0;
  hCtx.shadowOffsetY = 0;

  hCtx.shadowColor = palette.outer;
  hCtx.shadowBlur = outerBlur;
  hCtx.drawImage(scratchCanvas, 0, 0);

  hCtx.shadowColor = palette.mid;
  hCtx.shadowBlur = midBlur;
  hCtx.drawImage(scratchCanvas, 0, 0);

  hCtx.shadowColor = palette.rim;
  hCtx.shadowBlur = rimBlur;
  hCtx.drawImage(scratchCanvas, 0, 0);

  // Carve out the EXACT interior so the halo stays strictly exterior-only
  hCtx.shadowBlur = 0;
  hCtx.shadowColor = 'transparent';
  hCtx.globalCompositeOperation = 'destination-out';
  hCtx.drawImage(scratchCanvas, 0, 0);
  hCtx.restore();
}

/**
 * Renders one side's smoothed exterior-only territory glow into `targetCanvas`.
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

  // Keep silhouette contours soft and organic rather than harshly stair-stepped
  sCtx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in sCtx) {
    sCtx.imageSmoothingQuality = 'high';
  }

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
    if (sx + sw < -48 || sy + sh < -48 || sx > vpW + 48 || sy > vpH + 48) {
      continue;
    }
    if (sw < 1.5 && sh < 1.5) continue;

    sCtx.drawImage(img, sx, sy, sw, sh);
    drawnCount += 1;
  }

  if (drawnCount === 0) return false;

  let palette;
  if (isFriendly) {
    palette = {
      outer: 'rgba(37, 99, 235, 0.88)',
      mid: 'rgba(59, 130, 246, 0.9)',
      rim: 'rgba(147, 197, 253, 0.95)',
    };
  } else {
    palette = {
      outer: 'rgba(220, 38, 38, 0.88)',
      mid: 'rgba(239, 68, 68, 0.9)',
      rim: 'rgba(252, 165, 165, 0.95)',
    };
  }

  applyExteriorBloom(hCtx, scratchCanvas, viewscale, palette);
  return true;
}

/**
 * Renders soft exterior-only YELLOW pulsing halos around active combat zones
 * where opposing warring factions are clashing simultaneously.
 */
function buildCombatZonesYellowHalo(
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
  if (!sCtx || !hCtx) return false;

  sCtx.clearRect(0, 0, vpW, vpH);
  hCtx.clearRect(0, 0, vpW, vpH);

  let drawnCount = 0;
  sCtx.save();
  sCtx.fillStyle = '#ffffff';
  for (let i = 0; i < combatZones.length; i += 1) {
    const zone = combatZones[i];
    if (!zone) continue;
    const minX = Number(zone.minX);
    const minY = Number(zone.minY);
    const maxX = Number(zone.maxX);
    const maxY = Number(zone.maxY);
    if (
      !Number.isFinite(minX)
      || !Number.isFinite(minY)
      || !Number.isFinite(maxX)
      || !Number.isFinite(maxY)
    ) {
      continue;
    }

    const sx = vpW / 2 + (minX - viewX) * viewscale;
    const sy = vpH / 2 + (minY - viewY) * viewscale;
    const sw = Math.max(1, (maxX - minX) * viewscale);
    const sh = Math.max(1, (maxY - minY) * viewscale);

    if (sx + sw < -48 || sy + sh < -48 || sx > vpW + 48 || sy > vpH + 48) {
      continue;
    }
    if (sw < 1.5 && sh < 1.5) continue;

    const cornerRadius = Math.min(14, Math.max(2, Math.min(sw, sh) * 0.18));
    drawRoundedRectPath(sCtx, sx, sy, sw, sh, cornerRadius);
    sCtx.fill();
    drawnCount += 1;
  }
  sCtx.restore();

  if (drawnCount === 0) return false;

  applyExteriorBloom(hCtx, scratchCanvas, viewscale, {
    outer: 'rgba(234, 179, 8, 0.88)',
    mid: 'rgba(250, 204, 21, 0.92)',
    rim: 'rgba(254, 240, 138, 0.98)',
  });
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
    yellowHaloCanvas = ensureOffscreenCanvas(yellowHaloCanvas, vpW, vpH);
    if (!maskScratchCanvas || !blueHaloCanvas || !redHaloCanvas || !yellowHaloCanvas) {
      return;
    }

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
    hasYellowPixels = buildCombatZonesYellowHalo(
      yellowHaloCanvas,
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

  if (!hasBluePixels && !hasRedPixels && !hasYellowPixels) return;

  // Calm, slow breathing glow (~4.5s full cycle)
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const wave = 0.5 + 0.5 * Math.sin(now * 0.0014);
  const pulseAlpha = 0.28 + 0.62 * wave;
  const combatYellowAlpha = 0.32 + 0.13 * wave; // Caps cleanly at 45% visibility

  ctx.save();
  ctx.globalAlpha = pulseAlpha;
  if (hasBluePixels && blueHaloCanvas) {
    ctx.drawImage(blueHaloCanvas, 0, 0);
  }
  if (hasRedPixels && redHaloCanvas) {
    ctx.drawImage(redHaloCanvas, 0, 0);
  }
  if (hasYellowPixels && yellowHaloCanvas) {
    ctx.globalAlpha = combatYellowAlpha;
    ctx.drawImage(yellowHaloCanvas, 0, 0);
  }
  ctx.restore();
}
