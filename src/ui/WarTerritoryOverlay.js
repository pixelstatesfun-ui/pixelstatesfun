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

import { computeScaledHaloDimensions } from '../utils/memoryBudget.js';

const warTerritoryState = {
  canvasId: null,
  isAtWar: false,
  ownTemplates: [],
  enemyTemplates: [],
  combatZones: [],
  version: 0,
};

const MAX_MASK_IMAGE_CACHE = 48;
const HALO_RESOLUTION_SCALE = 0.5;
const maskImageCache = new Map();

// Reusable half-resolution offscreen layers (87%+ less VRAM than 4 full-res layers)
let territoryHaloCanvas = null;
let yellowHaloCanvas = null;
let cachedLayerKey = '';
let hasTerritoryPixels = false;
let hasYellowPixels = false;

function releaseCanvas(canvas) {
  if (!canvas) return;
  // eslint-disable-next-line no-param-reassign
  canvas.width = 0;
  // eslint-disable-next-line no-param-reassign
  canvas.height = 0;
}

function ensureOffscreenCanvas(existing, width, height) {
  if (typeof document === 'undefined') return null;
  const canvas = existing || document.createElement('canvas');
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return canvas;
}

export function releaseWarTerritoryBuffers(clearMasks = false) {
  releaseCanvas(territoryHaloCanvas);
  releaseCanvas(yellowHaloCanvas);
  territoryHaloCanvas = null;
  yellowHaloCanvas = null;
  cachedLayerKey = '';
  hasTerritoryPixels = false;
  hasYellowPixels = false;
  if (clearMasks) {
    maskImageCache.clear();
  }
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
  const prevCanvasId = warTerritoryState.canvasId;
  warTerritoryState.canvasId = Number(canvasId);
  warTerritoryState.isAtWar = Boolean(data?.isAtWar);
  warTerritoryState.ownTemplates = Array.isArray(data?.ownTemplates) ? data.ownTemplates : [];
  warTerritoryState.enemyTemplates = Array.isArray(data?.enemyTemplates) ? data.enemyTemplates : [];
  warTerritoryState.combatZones = Array.isArray(data?.combatZones) ? data.combatZones : [];
  warTerritoryState.version += 1;
  cachedLayerKey = '';

  if (!warTerritoryState.isAtWar) {
    releaseWarTerritoryBuffers(true);
    return;
  }

  if (prevCanvasId !== null && prevCanvasId !== warTerritoryState.canvasId) {
    releaseWarTerritoryBuffers(true);
  }

  // Pre-warm silhouette mask images right when payload arrives
  for (let i = 0; i < warTerritoryState.ownTemplates.length; i += 1) {
    getLoadedMaskImage(warTerritoryState.ownTemplates[i]?.maskDataUrl);
  }
  for (let i = 0; i < warTerritoryState.enemyTemplates.length; i += 1) {
    getLoadedMaskImage(warTerritoryState.enemyTemplates[i]?.maskDataUrl);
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

function applyExteriorBloom(hCtx, scratchCanvas, viewscale, haloScale, palette) {
  const scaleFactor = Math.max(0.8, Math.min(1.45, Math.sqrt(Math.max(0.2, viewscale))));
  const outerBlur = Math.max(2, Math.round(24 * scaleFactor * haloScale));
  const midBlur = Math.max(1, Math.round(13 * scaleFactor * haloScale));
  const rimBlur = Math.max(1, Math.round(5 * scaleFactor * haloScale));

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
  haloW,
  haloH,
  viewX,
  viewY,
  viewscale,
  haloScale,
  isFriendly,
  clearTarget,
) {
  const sCtx = scratchCanvas.getContext('2d');
  const hCtx = targetCanvas.getContext('2d');
  if (!sCtx || !hCtx) return false;

  sCtx.clearRect(0, 0, haloW, haloH);
  if (clearTarget) {
    hCtx.clearRect(0, 0, haloW, haloH);
  }

  // Keep silhouette contours soft and organic rather than harshly stair-stepped
  sCtx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in sCtx) {
    sCtx.imageSmoothingQuality = 'high';
  }

  const scaledView = viewscale * haloScale;
  const margin = Math.ceil(48 * haloScale);
  let drawnCount = 0;
  for (let i = 0; i < territories.length; i += 1) {
    const tpl = territories[i];
    if (!tpl?.maskDataUrl) continue;
    const img = getLoadedMaskImage(tpl.maskDataUrl);
    if (!img) continue;

    const w = Number(tpl.width) || 0;
    const h = Number(tpl.height) || 0;
    if (w <= 0 || h <= 0) continue;

    const sx = haloW / 2 + (Number(tpl.x) - viewX) * scaledView;
    const sy = haloH / 2 + (Number(tpl.y) - viewY) * scaledView;
    const sw = w * scaledView;
    const sh = h * scaledView;

    // Cull completely offscreen territories (with halo margin)
    if (sx + sw < -margin || sy + sh < -margin || sx > haloW + margin || sy > haloH + margin) {
      continue;
    }
    if (sw < 1 && sh < 1) continue;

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

  applyExteriorBloom(hCtx, scratchCanvas, viewscale, haloScale, palette);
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
  haloW,
  haloH,
  viewX,
  viewY,
  viewscale,
  haloScale,
) {
  const sCtx = scratchCanvas.getContext('2d');
  const hCtx = targetCanvas.getContext('2d');
  if (!sCtx || !hCtx) return false;

  sCtx.clearRect(0, 0, haloW, haloH);
  hCtx.clearRect(0, 0, haloW, haloH);

  const scaledView = viewscale * haloScale;
  const margin = Math.ceil(48 * haloScale);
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

    const sx = haloW / 2 + (minX - viewX) * scaledView;
    const sy = haloH / 2 + (minY - viewY) * scaledView;
    const sw = Math.max(1, (maxX - minX) * scaledView);
    const sh = Math.max(1, (maxY - minY) * scaledView);

    if (sx + sw < -margin || sy + sh < -margin || sx > haloW + margin || sy > haloH + margin) {
      continue;
    }
    if (sw < 1 && sh < 1) continue;

    const cornerRadius = Math.min(14 * haloScale, Math.max(1, Math.min(sw, sh) * 0.18));
    drawRoundedRectPath(sCtx, sx, sy, sw, sh, cornerRadius);
    sCtx.fill();
    drawnCount += 1;
  }
  sCtx.restore();

  if (drawnCount === 0) return false;

  applyExteriorBloom(hCtx, scratchCanvas, viewscale, haloScale, {
    outer: 'rgba(234, 179, 8, 0.88)',
    mid: 'rgba(250, 204, 21, 0.92)',
    rim: 'rgba(254, 240, 138, 0.98)',
  });
  return true;
}

export function renderWarTerritoryOverlay(ctx, canvasId, viewport, view, viewscale) {
  if (!hasWarTerritoriesForCanvas(canvasId)) {
    if (territoryHaloCanvas || yellowHaloCanvas) {
      releaseWarTerritoryBuffers(false);
    }
    return;
  }

  const vpW = Math.max(1, Math.floor(viewport.width));
  const vpH = Math.max(1, Math.floor(viewport.height));
  const [viewX, viewY] = view;

  const nextKey = `${canvasId}:${vpW}:${vpH}:${viewX.toFixed(2)}:${viewY.toFixed(2)}:${viewscale.toFixed(4)}:${warTerritoryState.version}`;
  if (nextKey !== cachedLayerKey) {
    const { width: haloW, height: haloH, scale: haloScale } = computeScaledHaloDimensions(
      vpW,
      vpH,
      HALO_RESOLUTION_SCALE,
    );
    const scratchCanvas = ensureOffscreenCanvas(null, haloW, haloH);
    territoryHaloCanvas = ensureOffscreenCanvas(territoryHaloCanvas, haloW, haloH);
    const hasCombat = warTerritoryState.combatZones.length > 0;
    if (hasCombat) {
      yellowHaloCanvas = ensureOffscreenCanvas(yellowHaloCanvas, haloW, haloH);
    } else if (yellowHaloCanvas) {
      releaseCanvas(yellowHaloCanvas);
      yellowHaloCanvas = null;
    }
    if (!scratchCanvas || !territoryHaloCanvas) {
      releaseCanvas(scratchCanvas);
      return;
    }

    try {
      const hasBlue = buildSideExteriorHalo(
        territoryHaloCanvas,
        scratchCanvas,
        warTerritoryState.ownTemplates,
        haloW,
        haloH,
        viewX,
        viewY,
        viewscale,
        haloScale,
        true,
        true,
      );
      const hasRed = buildSideExteriorHalo(
        territoryHaloCanvas,
        scratchCanvas,
        warTerritoryState.enemyTemplates,
        haloW,
        haloH,
        viewX,
        viewY,
        viewscale,
        haloScale,
        false,
        !hasBlue,
      );
      hasTerritoryPixels = hasBlue || hasRed;

      hasYellowPixels = hasCombat && yellowHaloCanvas
        ? buildCombatZonesYellowHalo(
            yellowHaloCanvas,
            scratchCanvas,
            warTerritoryState.combatZones,
            haloW,
            haloH,
            viewX,
            viewY,
            viewscale,
            haloScale,
          )
        : false;
    } finally {
      // Immediately free scratch buffer backing store after rebuild
      releaseCanvas(scratchCanvas);
    }
    cachedLayerKey = nextKey;
  }

  if (!hasTerritoryPixels && !hasYellowPixels) return;

  // Calm, slow breathing glow (~4.5s full cycle)
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const wave = 0.5 + 0.5 * Math.sin(now * 0.0014);
  const pulseAlpha = 0.28 + 0.62 * wave;
  const combatYellowAlpha = 0.32 + 0.13 * wave; // Caps cleanly at 45% visibility

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  if (hasTerritoryPixels && territoryHaloCanvas) {
    ctx.globalAlpha = pulseAlpha;
    ctx.drawImage(territoryHaloCanvas, 0, 0, vpW, vpH);
  }
  if (hasYellowPixels && yellowHaloCanvas) {
    ctx.globalAlpha = combatYellowAlpha;
    ctx.drawImage(yellowHaloCanvas, 0, 0, vpW, vpH);
  }
  ctx.restore();
}
