/*
 * War Territory Glow Overlay for Renderer2D.
 * When the player's faction is at war, illuminates own faction's controlled
 * template areas with ~37% blue glow and enemy warring factions' controlled
 * template areas with ~38% red glow.
 */

import { cdn } from '../utils/utag.js';

const warTerritoryState = {
  canvasId: null,
  isAtWar: false,
  ownTemplates: [],
  enemyTemplates: [],
  combatZones: [],
  version: 0,
};

const templateDimCache = new Map();

function resolveTemplateUrl(url) {
  if (!url) return null;
  if (
    url.startsWith('http://')
    || url.startsWith('https://')
    || url.startsWith('/')
    || url.startsWith('blob:')
    || url.startsWith('data:')
  ) {
    return url;
  }
  return cdn`${url}`;
}

function getTemplateDimensions(tpl) {
  const w = Number(tpl.width) || 0;
  const h = Number(tpl.height) || 0;
  if (w > 0 && h > 0) return { width: w, height: h };
  const key = tpl.templateUrl || `tpl-${tpl.id}`;
  const cached = templateDimCache.get(key);
  if (cached) {
    return cached.ready ? { width: cached.width, height: cached.height } : null;
  }
  if (!tpl.templateUrl || typeof Image === 'undefined') {
    return { width: 256, height: 256 };
  }
  const entry = { ready: false, width: 256, height: 256 };
  templateDimCache.set(key, entry);
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    entry.width = img.naturalWidth || 256;
    entry.height = img.naturalHeight || 256;
    entry.ready = true;
    warTerritoryState.version += 1;
  };
  img.onerror = () => {
    entry.ready = true;
  };
  img.src = resolveTemplateUrl(tpl.templateUrl);
  return { width: 256, height: 256 };
}

export function setWarTerritoryState(canvasId, data) {
  warTerritoryState.canvasId = Number(canvasId);
  warTerritoryState.isAtWar = Boolean(data?.isAtWar);
  warTerritoryState.ownTemplates = Array.isArray(data?.ownTemplates) ? data.ownTemplates : [];
  warTerritoryState.enemyTemplates = Array.isArray(data?.enemyTemplates) ? data.enemyTemplates : [];
  warTerritoryState.combatZones = Array.isArray(data?.combatZones) ? data.combatZones : [];
  warTerritoryState.version += 1;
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

function drawTemplateGlow(ctx, tpl, viewport, view, viewscale, isOwn) {
  const dims = getTemplateDimensions(tpl);
  if (!dims || !dims.width || !dims.height) return;

  const { width: vpW, height: vpH } = viewport;
  const [viewX, viewY] = view;
  const sx = vpW / 2 + (Number(tpl.x) - viewX) * viewscale;
  const sy = vpH / 2 + (Number(tpl.y) - viewY) * viewscale;
  const sw = dims.width * viewscale;
  const sh = dims.height * viewscale;

  // Cull completely offscreen templates
  if (sx + sw < -32 || sy + sh < -32 || sx > vpW + 32 || sy > vpH + 32) {
    return;
  }

  ctx.save();
  // ~37-38% translucent fill glow + luminous perimeter
  ctx.fillStyle = isOwn
    ? 'rgba(37, 99, 235, 0.37)'
    : 'rgba(220, 38, 38, 0.38)';
  ctx.strokeStyle = isOwn
    ? 'rgba(96, 165, 250, 0.92)'
    : 'rgba(248, 113, 113, 0.92)';
  ctx.shadowColor = isOwn
    ? 'rgba(59, 130, 246, 0.78)'
    : 'rgba(239, 68, 68, 0.80)';
  ctx.shadowBlur = Math.max(8, Math.min(26, 14 * Math.sqrt(Math.max(0.15, viewscale))));
  ctx.lineWidth = Math.max(2, Math.min(4, 2.5));

  const drawW = Math.max(6, sw);
  const drawH = Math.max(6, sh);
  ctx.fillRect(sx, sy, drawW, drawH);
  ctx.strokeRect(sx, sy, drawW, drawH);

  // Subtle tag pill above glowing territory when visible
  if (tpl.tag && drawW >= 24) {
    ctx.shadowBlur = 0;
    const label = `[${tpl.tag}]`;
    ctx.font = 'bold 11px sans-serif';
    const textW = ctx.measureText(label).width + 10;
    const bx = Math.max(4, Math.min(vpW - textW - 4, sx));
    const by = Math.max(18, Math.min(vpH - 6, sy - 4));
    ctx.fillStyle = isOwn ? 'rgba(30, 64, 175, 0.88)' : 'rgba(185, 28, 28, 0.88)';
    ctx.fillRect(bx, by - 14, textW, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(label, bx + 5, by - 2);
  }
  ctx.restore();
}

export function renderWarTerritoryOverlay(ctx, canvasId, viewport, view, viewscale) {
  if (!hasWarTerritoriesForCanvas(canvasId)) return;
  for (let i = 0; i < warTerritoryState.ownTemplates.length; i += 1) {
    drawTemplateGlow(ctx, warTerritoryState.ownTemplates[i], viewport, view, viewscale, true);
  }
  for (let i = 0; i < warTerritoryState.enemyTemplates.length; i += 1) {
    drawTemplateGlow(ctx, warTerritoryState.enemyTemplates[i], viewport, view, viewscale, false);
  }
}
