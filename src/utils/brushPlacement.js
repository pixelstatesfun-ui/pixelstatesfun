/*
 * Pure brush pixel filtering, cooldown stack guard, server brush commit
 * resolution, and authoritative optimistic pixel rollback tracker.
 */

import {
  getBrushPixels,
  getPixelFromChunkOffset,
} from '../core/utils.js';
import { getVipStackCapacity } from '../core/vip.js';
import { USERLVL } from '../core/constants.js';

const STAGED_TTL_MS = 15000;
const PROACTIVE_COOLDOWN_MARGIN_MS = 120;

/**
 * Checks whether an existing pixel color index on the canvas already matches
 * the target color index, including unset-pixel RGB equivalence (color < clrIgnore).
 */
export function isSamePixelColor(
  existingColor,
  targetColor,
  clrIgnore = 0,
  palette = null,
) {
  if (existingColor === null || existingColor === undefined) {
    return false;
  }
  if (existingColor === targetColor) {
    return true;
  }
  if (targetColor < clrIgnore && palette?.rgb && typeof palette.getIndexOfColor === 'function') {
    const clrOffset = targetColor * 3;
    const r = palette.rgb[clrOffset];
    const g = palette.rgb[clrOffset + 1];
    const b = palette.rgb[clrOffset + 2];
    if (palette.getIndexOfColor(r, g, b) === existingColor) {
      return true;
    }
  }
  return false;
}

/**
 * Filters brush candidate cells so pixels that already match the target color
 * are never sent or charged cooldown.
 *
 * Returns one of:
 *  - { action: 'noop' }
 *  - { action: 'single', pixel: { i, j, offset, existingColor, targetColor }, stagedPixels }
 *  - { action: 'masked-brush', brushPixels, templateColors, templateMask, stagedPixels }
 *  - { action: 'full-brush', brushPixels, stagedPixels }
 */
export function buildFilteredBrushPlan({
  mode = 'color',
  centerX,
  centerY,
  brushSize,
  brushCells,
  existingColors,
  targetColor = null,
  getTargetColorAt = null,
  clrIgnore = 0,
  palette = null,
}) {
  if (!Array.isArray(brushCells) || !brushCells.length) {
    return { action: 'noop' };
  }

  const radius = Math.floor(brushSize / 2);
  const templateColors = new Uint8Array(100);
  const templateMask = new Uint8Array(13);
  const maskedBrushPixels = [];
  const fullBrushPixels = [];
  const stagedPixels = [];
  const seenKeys = new Set();

  for (let index = 0; index < brushCells.length; index += 1) {
    const [pixelI, pixelJ, pixelOffset, pixelX, pixelY] = brushCells[index];
    const cellKey = `${pixelI}:${pixelJ}:${pixelOffset}`;
    if (seenKeys.has(cellKey)) {
      continue;
    }
    seenKeys.add(cellKey);

    const resolvedTarget = mode === 'overlay'
      ? (typeof getTargetColorAt === 'function' ? getTargetColorAt(pixelX, pixelY) : null)
      : targetColor;

    if (resolvedTarget === null || resolvedTarget === undefined) {
      continue;
    }

    const existingColor = existingColors ? existingColors[index] : null;
    if (isSamePixelColor(existingColor, resolvedTarget, clrIgnore, palette)) {
      continue;
    }

    const slot = (pixelY - centerY + radius) * brushSize + (pixelX - centerX + radius);
    if (slot < 0 || slot >= 100) {
      continue;
    }

    templateColors[slot] = resolvedTarget;
    templateMask[slot >> 3] |= 1 << (slot & 7);
    maskedBrushPixels.push([pixelI, pixelJ, pixelOffset, existingColor, resolvedTarget]);
    fullBrushPixels.push([pixelI, pixelJ, pixelOffset, existingColor]);
    stagedPixels.push([pixelI, pixelJ, pixelOffset, existingColor, resolvedTarget]);
  }

  if (!maskedBrushPixels.length) {
    return { action: 'noop' };
  }

  if (maskedBrushPixels.length === 1) {
    const [pixelI, pixelJ, pixelOffset, existingColor, resolvedTarget] = maskedBrushPixels[0];
    return {
      action: 'single',
      pixel: {
        i: pixelI,
        j: pixelJ,
        offset: pixelOffset,
        existingColor,
        targetColor: resolvedTarget,
      },
      stagedPixels,
    };
  }

  if (mode === 'color' && maskedBrushPixels.length === seenKeys.size) {
    return {
      action: 'full-brush',
      brushPixels: fullBrushPixels,
      stagedPixels,
    };
  }

  return {
    action: 'masked-brush',
    brushPixels: maskedBrushPixels,
    templateColors,
    templateMask,
    stagedPixels,
  };
}

/**
 * Resolves which pixels were actually placed by the server for brush Lua replies.
 * When `placedIndices` is supplied (from placePixelBrush.lua), only those exact
 * indices in `placedPixels` are committed so skipped same-color pixels never
 * shift indices or get painted/counted.
 */
export function resolveServerBrushCommit(
  placedPixels,
  placedIndices,
  pxlCnt,
  retCode,
  errorLater = null,
) {
  if (!Array.isArray(placedPixels) || !placedPixels.length) {
    return {
      committedPixels: [],
      committedCount: 0,
      placedIndexSet: new Set(),
      lastPlacedIndex: -1,
    };
  }

  if (!Array.isArray(placedIndices)) {
    const safeCount = Math.max(0, Math.min(placedPixels.length, Number(pxlCnt) || 0));
    const placedIndexSet = new Set();
    for (let u = 0; u < safeCount; u += 1) {
      placedIndexSet.add(u);
    }
    return {
      committedPixels: errorLater ? [] : placedPixels.slice(0, safeCount),
      committedCount: errorLater ? 0 : safeCount,
      placedIndexSet,
      lastPlacedIndex: safeCount - 1,
    };
  }

  const placedIndexSet = new Set();
  const committedPixels = [];
  let lastPlacedIndex = -1;
  const maxIndices = Math.min(placedIndices.length, Math.max(0, Number(pxlCnt) || 0));
  for (let k = 0; k < maxIndices; k += 1) {
    const idx = placedIndices[k];
    if (
      Number.isInteger(idx)
      && idx >= 0
      && idx < placedPixels.length
      && !placedIndexSet.has(idx)
    ) {
      placedIndexSet.add(idx);
      committedPixels.push(placedPixels[idx]);
      if (idx > lastPlacedIndex) {
        lastPlacedIndex = idx;
      }
    }
  }

  return {
    committedPixels: errorLater ? [] : committedPixels,
    committedCount: errorLater ? 0 : committedPixels.length,
    placedIndexSet,
    lastPlacedIndex,
    retCode,
  };
}

/**
 * Expands outgoing WebSocket pixel / brush packets into canonical
 * `[i, j, offset, targetColor]` tuples in the exact order the server evaluates them.
 */
export function extractPacketPixels(kind, payload, canvasSize) {
  if (kind === 'single') {
    const { i, j, pixels } = payload || {};
    if (!Array.isArray(pixels)) return [];
    return pixels.map(([offset, color]) => [i, j, offset, color]);
  }

  if (kind === 'brush') {
    const {
      i, j, offset, size, color,
    } = payload || {};
    if (!canvasSize) return [];
    const [x, y] = getPixelFromChunkOffset(i, j, offset, canvasSize);
    return getBrushPixels(canvasSize, x, y, size).map(
      ([pixelI, pixelJ, pixelOffset]) => [pixelI, pixelJ, pixelOffset, color],
    );
  }

  if (kind === 'brush-batch') {
    const { stamps } = payload || {};
    if (!Array.isArray(stamps) || !canvasSize) return [];
    const out = [];
    for (let s = 0; s < stamps.length; s += 1) {
      const {
        i, j, offset, size, color,
      } = stamps[s];
      const [x, y] = getPixelFromChunkOffset(i, j, offset, canvasSize);
      const brushPixels = getBrushPixels(canvasSize, x, y, size);
      for (let k = 0; k < brushPixels.length; k += 1) {
        const [pixelI, pixelJ, pixelOffset] = brushPixels[k];
        out.push([pixelI, pixelJ, pixelOffset, color]);
      }
    }
    return out;
  }

  if (kind === 'template-brush-batch') {
    const { stamps } = payload || {};
    if (!Array.isArray(stamps) || !canvasSize) return [];
    const out = [];
    for (let s = 0; s < stamps.length; s += 1) {
      const {
        i, j, offset, size, templateMask, templateColors,
      } = stamps[s];
      if (!templateMask || !templateColors) continue;
      const [x, y] = getPixelFromChunkOffset(i, j, offset, canvasSize);
      const brushPixels = getBrushPixels(canvasSize, x, y, size);
      const radius = Math.floor(size / 2);
      for (let k = 0; k < brushPixels.length; k += 1) {
        const [pixelI, pixelJ, pixelOffset, pixelX, pixelY] = brushPixels[k];
        const colorIndex = (pixelY - y + radius) * size + (pixelX - x + radius);
        if (
          colorIndex >= 0
          && colorIndex < 100
          && (templateMask[colorIndex >> 3] & (1 << (colorIndex & 7)))
        ) {
          out.push([pixelI, pixelJ, pixelOffset, templateColors[colorIndex]]);
        }
      }
    }
    return out;
  }

  return [];
}

/**
 * Extracts the canvas's effective stack capacity and minimum single-pixel
 * cooldown cost for the current user from Redux state.
 */
export function getUserCooldownLimits(state) {
  const user = state?.user || {};
  const canvasState = state?.canvas || {};
  const userlvl = user.userlvl || 0;
  if (
    userlvl >= USERLVL.ADMIN
    || (userlvl >= USERLVL.CLEANER && userlvl < USERLVL.MOD)
  ) {
    return { exempt: true, cds: null, minPixelCostMs: 0 };
  }

  const vipTier = user.vipTier || 0;
  const vipEnabled = user.vipEnabled !== false;
  const canvas = canvasState.canvases?.[canvasState.canvasId];
  const tierConfig = canvas?.cooldownsByVipTier?.[vipTier] || null;
  const vipStack = getVipStackCapacity(vipTier, vipEnabled);
  const cds = vipStack ?? tierConfig?.cds ?? canvas?.cds ?? null;

  let bcd = tierConfig?.bcd ?? canvas?.bcd;
  let pcd = tierConfig?.pcd ?? canvas?.pcd;

  if (!tierConfig && user.chaosEvent?.active) {
    const chaos = user.chaosEvent;
    bcd = Math.min(
      chaos.baseCooldown ?? Infinity,
      chaos.vipBaseCooldown ?? Infinity,
    );
    pcd = Math.min(
      chaos.userCooldown ?? Infinity,
      chaos.vipCooldown ?? Infinity,
      chaos.vipPlusCooldown ?? Infinity,
      chaos.vipPlusPlusCooldown ?? Infinity,
    );
  }

  const candidates = [bcd, pcd].filter(
    (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0,
  );
  const minPixelCostMs = candidates.length ? Math.min(...candidates) : null;

  return {
    exempt: false,
    cds: (typeof cds === 'number' && Number.isFinite(cds) && cds > 0) ? cds : null,
    minPixelCostMs,
  };
}

/**
 * Computes how long (in ms) the client should pause further optimistic attempts
 * after receiving a server cooldown rejection (retCode === 9).
 */
export function computeCooldownBlockDurationMs(pixelReturn, state) {
  const coolDownSeconds = Number(pixelReturn?.coolDownSeconds);
  if (Number.isFinite(coolDownSeconds) && coolDownSeconds < 0) {
    return Math.max(200, Math.min(5000, Math.round(Math.abs(coolDownSeconds) * 1000)));
  }

  const waitMs = Number(pixelReturn?.wait) || 0;
  const { cds, minPixelCostMs } = getUserCooldownLimits(state);
  if (cds && minPixelCostMs && minPixelCostMs > 0 && waitMs > 0) {
    const overflow = (waitMs + minPixelCostMs) - cds;
    if (overflow > 0) {
      return Math.max(200, Math.min(5000, Math.round(overflow)));
    }
    return Math.max(200, Math.min(2000, Math.round(minPixelCostMs)));
  }

  return 500;
}

/**
 * Tracks pre-optimistic canvas colors, active in-flight requests, authoritative
 * server updates, and cooldown-full lockouts so rejected optimistic pixels can
 * never remain stuck on the client canvas.
 */
export class OptimisticPixelTracker {
  constructor() {
    this.stagedBaseColors = new Map();
    this.cellStates = new Map();
    this.pendingRequests = new Map();
    this.cooldownBlockedUntil = 0;
    this.nextRequestId = 1;
  }

  static makeCellKey(canvasId, i, j, offset) {
    return `${canvasId}:${i}:${j}:${offset}`;
  }

  reset() {
    this.stagedBaseColors.clear();
    this.cellStates.clear();
    this.pendingRequests.clear();
    this.cooldownBlockedUntil = 0;
  }

  setCooldownBlockedUntil(timestampMs) {
    if (Number.isFinite(timestampMs) && timestampMs > this.cooldownBlockedUntil) {
      this.cooldownBlockedUntil = timestampMs;
    }
  }

  clearCooldownBlock() {
    this.cooldownBlockedUntil = 0;
  }

  isPlacementBlockedByCooldown(state, now = Date.now()) {
    const { exempt, cds, minPixelCostMs } = getUserCooldownLimits(state);
    if (exempt) {
      return false;
    }

    const waitTs = state?.user?.wait;
    if (!waitTs || waitTs <= now) {
      if (this.cooldownBlockedUntil && now >= this.cooldownBlockedUntil) {
        this.cooldownBlockedUntil = 0;
      }
      return false;
    }

    if (now < this.cooldownBlockedUntil) {
      return true;
    }

    if (cds && minPixelCostMs && minPixelCostMs > 0) {
      const remainingWaitMs = waitTs - now;
      if (remainingWaitMs + minPixelCostMs > cds + PROACTIVE_COOLDOWN_MARGIN_MS) {
        return true;
      }
    }

    return false;
  }

  pruneStaged(now = Date.now()) {
    for (const [key, entry] of this.stagedBaseColors.entries()) {
      if (now - entry.ts > STAGED_TTL_MS) {
        this.stagedBaseColors.delete(key);
      }
    }
  }

  /**
   * Called in PixelPainterControls BEFORE PixelTransferController paints
   * optimistically onto Renderer2D so the true pre-optimistic base color is preserved.
   */
  stageAttempt(canvasId, stagedPixels, now = Date.now()) {
    if (canvasId === null || canvasId === undefined || !Array.isArray(stagedPixels)) {
      return;
    }
    if (this.stagedBaseColors.size > 400) {
      this.pruneStaged(now);
    }
    for (let k = 0; k < stagedPixels.length; k += 1) {
      const [i, j, offset, existingColor] = stagedPixels[k];
      if (existingColor === null || existingColor === undefined) {
        continue;
      }
      const key = OptimisticPixelTracker.makeCellKey(canvasId, i, j, offset);
      // Never overwrite an already-tracked pre-optimistic base color while an
      // earlier request for this exact pixel is still in flight or staged!
      if (!this.cellStates.has(key) && !this.stagedBaseColors.has(key)) {
        this.stagedBaseColors.set(key, { color: existingColor, ts: now });
      }
    }
  }

  /**
   * Called by SocketClient right when an outgoing pixel/brush packet is queued.
   * Returns a requestId to pass into resolveRequest on PIXEL_RETURN_OP or timeout.
   */
  registerRequest(canvasId, packetPixels, now = Date.now()) {
    const reqId = this.nextRequestId;
    this.nextRequestId += 1;
    if (canvasId === null || canvasId === undefined || !Array.isArray(packetPixels) || !packetPixels.length) {
      return reqId;
    }

    const entries = [];
    for (let k = 0; k < packetPixels.length; k += 1) {
      const [i, j, offset, targetColor] = packetPixels[k];
      const key = OptimisticPixelTracker.makeCellKey(canvasId, i, j, offset);
      let cellState = this.cellStates.get(key);
      if (!cellState) {
        const staged = this.stagedBaseColors.get(key);
        this.stagedBaseColors.delete(key);
        cellState = {
          baseColor: staged ? staged.color : null,
          confirmedColor: null,
          pendingCount: 0,
        };
        this.cellStates.set(key, cellState);
      } else {
        this.stagedBaseColors.delete(key);
      }
      cellState.pendingCount += 1;
      entries.push({
        key,
        i,
        j,
        offset,
        targetColor,
      });
    }

    this.pendingRequests.set(reqId, {
      canvasId,
      entries,
      createdAt: now,
    });
    return reqId;
  }

  /**
   * Called by SocketClient whenever an authoritative PIXEL_UPDATE_OP broadcast
   * arrives from the server.
   */
  onServerPixelUpdate(canvasId, i, j, pixels) {
    if (canvasId === null || canvasId === undefined || !Array.isArray(pixels)) {
      return;
    }
    for (let k = 0; k < pixels.length; k += 1) {
      const [offset, color] = pixels[k];
      const key = OptimisticPixelTracker.makeCellKey(canvasId, i, j, offset);
      const cellState = this.cellStates.get(key);
      if (cellState) {
        cellState.confirmedColor = color;
        cellState.baseColor = color;
      }
      if (this.stagedBaseColors.has(key)) {
        this.stagedBaseColors.set(key, { color, ts: Date.now() });
      }
    }
  }

  /**
   * Called after PIXEL_RETURN_OP (or timeout) resolves.
   * Returns an array of `[i, j, offset, restoreColor]` tuples that must be
   * painted back onto Renderer2D to keep the canvas 100% consistent with server truth.
   */
  resolveRequest(reqId, pixelReturn) {
    const req = this.pendingRequests.get(reqId);
    if (!req) {
      return [];
    }
    this.pendingRequests.delete(reqId);

    const retCode = Number(pixelReturn?.retCode ?? 0);
    const pxlCnt = Math.max(0, Number(pixelReturn?.pxlCnt ?? 0));
    const { entries } = req;

    const acceptedCount = retCode === 0
      ? entries.length
      : Math.min(entries.length, pxlCnt);

    const restoreMap = new Map();

    for (let idx = 0; idx < entries.length; idx += 1) {
      const entry = entries[idx];
      const cellState = this.cellStates.get(entry.key);
      if (!cellState) {
        continue;
      }
      cellState.pendingCount = Math.max(0, cellState.pendingCount - 1);

      const wasAccepted = idx < acceptedCount;
      if (wasAccepted) {
        if (cellState.confirmedColor === null) {
          cellState.baseColor = entry.targetColor;
        }
        if (cellState.pendingCount === 0) {
          if (retCode === 0 && idx >= pxlCnt) {
            const desiredColor = cellState.confirmedColor !== null
              ? cellState.confirmedColor
              : entry.targetColor;
            restoreMap.set(entry.key, [entry.i, entry.j, entry.offset, desiredColor]);
          }
          this.cellStates.delete(entry.key);
        }
      } else if (cellState.pendingCount === 0) {
        const restoreColor = cellState.confirmedColor !== null
          ? cellState.confirmedColor
          : cellState.baseColor;
        if (restoreColor !== null && restoreColor !== undefined) {
          restoreMap.set(entry.key, [entry.i, entry.j, entry.offset, restoreColor]);
        }
        this.cellStates.delete(entry.key);
      }
    }

    return Array.from(restoreMap.values());
  }

  /**
   * Reverts all pending unconfirmed requests on disconnect so no phantom pixels
   * linger when the socket closes mid-flight.
   */
  revertAllPending(canvasId) {
    const restoreMap = new Map();
    for (const [reqId, req] of Array.from(this.pendingRequests.entries())) {
      const reverted = this.resolveRequest(reqId, { retCode: -1, pxlCnt: 0 });
      if (req.canvasId === canvasId) {
        for (let k = 0; k < reverted.length; k += 1) {
          const item = reverted[k];
          const key = OptimisticPixelTracker.makeCellKey(
            canvasId, item[0], item[1], item[2],
          );
          restoreMap.set(key, item);
        }
      }
    }
    this.stagedBaseColors.clear();
    return Array.from(restoreMap.values());
  }
}

export const optimisticPixelTracker = new OptimisticPixelTracker();
export default optimisticPixelTracker;
