/*
 * Renders 2D canvases
 *
 */

/* eslint-disable no-underscore-dangle */

import {
  TILE_ZOOM_LEVEL,
  TILE_SIZE,
  MAX_SCALE,
  OVERLAY_SP_TH,
  BACKGROUND_CLR_HEX,
  CANVAS_TYPES,
} from '../core/constants.js';

import {
  getTileOfPixel,
  getPixelFromChunkOffset,
  getMaxTiledZoom,
  clamp,
} from '../core/utils.js';

import {
  renderGrid,
  renderPlaceholder,
  renderPotatoPlaceholder,
  renderOverlay,
  renderSmallPOverlay,
} from './render2Delements.js';
import PixelPainterControls from '../controls/PixelPainterControls.js';

import Renderer from './Renderer.js';
import ChunkLoader from './ChunkLoader2D.js';
import {
  clearZoneSnapshots,
  getActivePixelZonesVersion,
  hasActivePixelActivity,
  registerZoneSnapshotProvider,
  renderActivePixelZones,
} from './ActivePixelZones.js';
import {
  getWarTerritoryState,
  hasWarTerritoriesForCanvas,
  releaseWarTerritoryBuffers,
  renderWarTerritoryOverlay,
} from './WarTerritoryOverlay.js';
import {
  getTemplatePlacementVersion,
  isTemplatePlacementActive,
  renderTemplatePlacementOverlay,
} from './TemplatePlacementOverlay.js';
import pixelNotify from './PixelNotify.js';
import { cdn } from '../utils/utag.js';
import {
  computeStrictTwoToOneBox,
  getIntersectingTiles,
  selectTileZoomForSpan,
} from '../utils/canvasSnapshotMath.js';
import {
  buildVersionedTileUrl,
  getTileCacheBucket,
} from '../utils/tileCache.js';
import { computeOffscreenCanvasDimensions } from '../utils/memoryBudget.js';
import { getViewportSize } from '../utils/browserCompat.js';

function releaseCanvasElement(canvas) {
  if (!canvas) return;
  // eslint-disable-next-line no-param-reassign
  canvas.width = 0;
  // eslint-disable-next-line no-param-reassign
  canvas.height = 0;
}

function encodeSnapshotDataUrl(canvas) {
  try {
    const webp = canvas.toDataURL('image/webp', 0.78);
    if (webp && webp.startsWith('data:image/webp')) {
      return webp;
    }
  } catch {
    // Fallback to PNG below
  }
  return canvas.toDataURL('image/png');
}

function loadTileImage(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function loadTileImageStrict(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.addEventListener('load', () => resolve(img));
    img.addEventListener('error', () => {
      reject(new Error(`Failed to load tile image: ${url}`));
    });
    img.src = url;
  });
}

async function fetchLiveChunkCanvas(canvasId, cx, cy, palette) {
  if (!palette?.abgr) return null;
  try {
    const response = await fetch(cdn`/chunks/${canvasId}/${cx}/${cy}.bmp`);
    if (!response.ok) return null;
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (!bytes.length) return null;
    const chunkCanvas = document.createElement('canvas');
    chunkCanvas.width = TILE_SIZE;
    chunkCanvas.height = TILE_SIZE;
    const ctx = chunkCanvas.getContext('2d');
    if (!ctx) return null;
    const imgData = ctx.createImageData(TILE_SIZE, TILE_SIZE);
    const out32 = new Uint32Array(imgData.data.buffer);
    const { abgr } = palette;
    const fallbackClr = abgr[0] || 0xFFFFE3CA;
    const len = Math.min(bytes.length, TILE_SIZE * TILE_SIZE);
    for (let i = 0; i < len; i += 1) {
      const idx = bytes[i] & 0x3F;
      out32[i] = abgr[idx] ?? fallbackClr;
    }
    for (let i = len; i < TILE_SIZE * TILE_SIZE; i += 1) {
      out32[i] = fallbackClr;
    }
    ctx.putImageData(imgData, 0, 0);
    return chunkCanvas;
  } catch {
    return null;
  }
}

class Renderer2D extends Renderer {
  canvasId = null;
  viewscale = 0;
  // --
  centerChunk = [null, null];
  tiledScale = 0;
  tiledZoom = 4;
  hover = false;
  lastActiveZoneRefresh = 0;
  lastActiveZoneAnimation = 0;
  lastWarHaloAnimation = 0;
  activeZonesVersion = -1;
  templatePlacementVersion = -1;
  lastShowPixelNotify = false;
  lastShowWarHalos = true;
  // --
  viewport = null;
  // --
  lastFetch = 0;
  canvas;
  // --
  oldHistoricalTime = null;
  oldHistoricalDate = null;

  constructor(store) {
    super(store);
    this.type = CANVAS_TYPES.TWOD;

    this.canvasMaxTiledZoom = 0;
    this.historicalCanvasMaxTiledZoom = 0;
    this.scaleThreshold = 1;
    // --
    const viewport = document.createElement('canvas');
    viewport.className = 'viewport';
    const viewportCtx = viewport.getContext('2d', { alpha: false });
    this.viewport = viewport;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });
    this.canvas = canvas;
    this.onWindowResize();
    // --
    context.fillStyle = '#C4C4C4';
    context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    viewportCtx.fillStyle = '#C4C4C4';
    viewportCtx.fillRect(0, 0, this.viewport.width, this.viewport.height);
    // --
    document.body.appendChild(this.viewport);
    this.onWindowResize = this.onWindowResize.bind(this);
    window.addEventListener('resize', this.onWindowResize);
    window.addEventListener('orientationchange', this.onWindowResize);
    window.visualViewport?.addEventListener('resize', this.onWindowResize);
    // --
    this.updateCanvasData(store.getState());
    this.controls = new PixelPainterControls(this, this.viewport, store);
    this.captureActiveZoneSnapshot = this.captureActiveZoneSnapshot.bind(this);
    registerZoneSnapshotProvider(this.captureActiveZoneSnapshot);
  }

  destructor() {
    registerZoneSnapshotProvider(null);
    clearZoneSnapshots();
    releaseWarTerritoryBuffers(true);
    this.controls.dispose();
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('orientationchange', this.onWindowResize);
    window.visualViewport?.removeEventListener(
      'resize', this.onWindowResize,
    );
    this.viewport.remove();
    releaseCanvasElement(this.canvas);
    releaseCanvasElement(this.viewport);
    super.destructor();
  }

  captureActiveZoneSnapshot(targetCanvasId, bounds) {
    if (
      Number(targetCanvasId) !== Number(this.canvasId)
      || !bounds
    ) {
      return null;
    }
    try {
      const state = this.store.getState();
      const { canvasSize, palette } = state.canvas;
      if (!canvasSize) return null;

      const box = computeStrictTwoToOneBox(bounds, canvasSize);
      const {
        wx1, wy1, wx2, wy2, worldW, worldH, outW, outH,
      } = box;
      const half = canvasSize / 2;

      const cx1 = Math.max(0, Math.floor((wx1 + half) / TILE_SIZE));
      const cy1 = Math.max(0, Math.floor((wy1 + half) / TILE_SIZE));
      const cx2 = Math.min(
        Math.floor(canvasSize / TILE_SIZE) - 1,
        Math.floor((wx2 - 0.001 + half) / TILE_SIZE),
      );
      const cy2 = Math.min(
        Math.floor(canvasSize / TILE_SIZE) - 1,
        Math.floor((wy2 - 0.001 + half) / TILE_SIZE),
      );

      // Fast synchronous path if every intersecting full-res chunk is already in memory
      const totalChunks = Math.max(0, (cx2 - cx1 + 1) * (cy2 - cy1 + 1));
      if (this.chunkLoader && totalChunks > 0 && totalChunks <= 24) {
        let allCached = true;
        const cachedChunks = [];
        for (let cx = cx1; cx <= cx2 && allCached; cx += 1) {
          for (let cy = cy1; cy <= cy2 && allCached; cy += 1) {
            const chunk = this.chunkLoader.getChunk(
              this.canvasMaxTiledZoom,
              cx,
              cy,
              false,
            );
            if (!chunk) {
              allCached = false;
            } else {
              cachedChunks.push({ cx, cy, chunk });
            }
          }
        }
        if (allCached && cachedChunks.length) {
          const offscreen = document.createElement('canvas');
          offscreen.width = outW;
          offscreen.height = outH;
          try {
            const ctx = offscreen.getContext('2d');
            if (!ctx) return null;
            ctx.fillStyle = BACKGROUND_CLR_HEX;
            ctx.fillRect(0, 0, outW, outH);
            ctx.imageSmoothingEnabled = false;
            cachedChunks.forEach(({ cx, cy, chunk }) => {
              const chunkWorldX = cx * TILE_SIZE - half;
              const chunkWorldY = cy * TILE_SIZE - half;
              const dx = ((chunkWorldX - wx1) / worldW) * outW;
              const dy = ((chunkWorldY - wy1) / worldH) * outH;
              const dw = (TILE_SIZE / worldW) * outW;
              const dh = (TILE_SIZE / worldH) * outH;
              ctx.drawImage(chunk, dx, dy, dw, dh);
            });
            return {
              dataUrl: encodeSnapshotDataUrl(offscreen),
              outW,
              outH,
            };
          } finally {
            releaseCanvasElement(offscreen);
          }
        }
      }

      // Async path for off-screen war zones: load real WebP tiles + live chunks
      const cid = Number(targetCanvasId);
      const tileZoom = selectTileZoomForSpan(worldW, canvasSize, outW);
      const tiles = getIntersectingTiles(wx1, wy1, wx2, wy2, canvasSize, tileZoom);

      return (async () => {
        const offscreen = document.createElement('canvas');
        offscreen.width = outW;
        offscreen.height = outH;
        const tempChunkCanvases = [];
        try {
          const ctx = offscreen.getContext('2d');
          if (!ctx) return null;
          ctx.fillStyle = BACKGROUND_CLR_HEX;
          ctx.fillRect(0, 0, outW, outH);
          ctx.imageSmoothingEnabled = false;

          let drewAnything = false;

          // 1. Base map from pre-rendered WebP tiles
          const loadedTiles = await Promise.all(
            tiles.map(async (tile) => ({
              tile,
              img: await loadTileImage(
                buildVersionedTileUrl(
                  cdn`/tiles/${cid}/${tileZoom}/${tile.tx}/${tile.ty}.webp`,
                  tileZoom,
                  this.canvasMaxTiledZoom,
                ),
              ),
            })),
          );
          loadedTiles.forEach(({ tile, img }) => {
            if (!img) return;
            const dx = ((tile.worldX - wx1) / worldW) * outW;
            const dy = ((tile.worldY - wy1) / worldH) * outH;
            const dw = (tile.tileWorldSize / worldW) * outW;
            const dh = (tile.tileWorldSize / worldH) * outH;
            ctx.drawImage(img, dx, dy, dw, dh);
            drewAnything = true;
          });

          // 2. Overlay crisp 1:1 live chunks (cached first, otherwise fetched from /chunks/)
          if (totalChunks > 0 && totalChunks <= 20) {
            const chunkCoords = [];
            for (let cx = cx1; cx <= cx2; cx += 1) {
              for (let cy = cy1; cy <= cy2; cy += 1) {
                chunkCoords.push({ cx, cy });
              }
            }
            const resolvedChunks = await Promise.all(
              chunkCoords.map(async ({ cx, cy }) => {
                const cached = this.chunkLoader?.getChunk(
                  this.canvasMaxTiledZoom,
                  cx,
                  cy,
                  false,
                );
                if (cached) return { cx, cy, img: cached };
                const fetched = await fetchLiveChunkCanvas(cid, cx, cy, palette);
                if (fetched) tempChunkCanvases.push(fetched);
                return { cx, cy, img: fetched };
              }),
            );
            resolvedChunks.forEach(({ cx, cy, img }) => {
              if (!img) return;
              const chunkWorldX = cx * TILE_SIZE - half;
              const chunkWorldY = cy * TILE_SIZE - half;
              const dx = ((chunkWorldX - wx1) / worldW) * outW;
              const dy = ((chunkWorldY - wy1) / worldH) * outH;
              const dw = (TILE_SIZE / worldW) * outW;
              const dh = (TILE_SIZE / worldH) * outH;
              ctx.drawImage(img, dx, dy, dw, dh);
              drewAnything = true;
            });
          }

          if (!drewAnything) return null;
          return {
            dataUrl: encodeSnapshotDataUrl(offscreen),
            outW,
            outH,
          };
        } finally {
          releaseCanvasElement(offscreen);
          tempChunkCanvases.forEach(releaseCanvasElement);
        }
      })();
    } catch {
      return null;
    }
  }

  getViewport() {
    return this.viewport;
  }

  onWindowResize() {
    const { width: viewportWidth, height: viewportHeight } = getViewportSize();
    const safeWidth = Math.max(1, viewportWidth || window.innerWidth || 1);
    const safeHeight = Math.max(1, viewportHeight || window.innerHeight || 1);
    this.viewport.width = safeWidth;
    this.viewport.height = safeHeight;
    // dimensions of offscreen canvas sized to viewport (not full physical monitor)
    const {
      width: canvasWidth,
      height: canvasHeight,
    } = computeOffscreenCanvasDimensions({
      innerWidth: safeWidth,
      innerHeight: safeHeight,
      screenWidth: window.screen?.width || 0,
      screenHeight: window.screen?.height || 0,
      margin: TILE_ZOOM_LEVEL * TILE_SIZE,
    });
    if (this.canvas.width !== canvasWidth
      || this.canvas.height !== canvasHeight
    ) {
      console.log(`Noticed screen: ${canvasWidth} / ${canvasHeight}`);
      this.canvas.width = canvasWidth;
      this.canvas.height = canvasHeight;
      this.scaleThreshold = Math.min(
        canvasWidth / TILE_SIZE / 3,
        canvasHeight / TILE_SIZE / 3,
      );
    }
    this.forceNextRender = true;
  }

  updateCanvasData(state) {
    const {
      canvasId,
    } = state.canvas;
    if (canvasId !== this.canvasId) {
      if (this.canvasId !== null) {
        clearZoneSnapshots(this.canvasId);
        releaseWarTerritoryBuffers(true);
      }
      this.canvasId = canvasId;
      if (canvasId !== null) {
        const {
          palette,
          canvasSize,
          canvases,
        } = state.canvas;
        this.canvasMaxTiledZoom = getMaxTiledZoom(canvasSize);
        this.historicalCanvasMaxTiledZoom = this.canvasMaxTiledZoom;
        this.chunkLoader = new ChunkLoader(
          this.store,
          canvasId,
          palette,
          canvasSize,
          canvases[canvasId].historicalSizes,
        );
        this.attachFreshTileLoader(canvasId, this.canvasMaxTiledZoom);
      }
      this._view[2] = 0;
      this.updateView(state.canvas.view);
      this.forceNextRender = true;
    }
  }

  attachFreshTileLoader(canvasId, maxTiledZoom) {
    const loader = this.chunkLoader;
    if (!loader || typeof loader.fetchTile !== 'function') return;

    loader.fetchTile = async function fetchFreshTile(zoom, x, y, chunk) {
      const bucket = getTileCacheBucket(zoom, maxTiledZoom);
      chunk._tileCacheBucket = bucket;
      chunk._tileRefreshing = true;
      this.bcReqChunk(chunk);
      try {
        const activeCid = this.canvasId !== undefined && this.canvasId !== null
          ? this.canvasId
          : canvasId;
        const baseUrl = cdn`/tiles/${activeCid}/${zoom}/${x}/${y}.webp`;
        const url = buildVersionedTileUrl(baseUrl, zoom, maxTiledZoom);
        const img = await loadTileImageStrict(url);
        chunk.fromImage(img);
        chunk._tileCacheBucket = bucket;
        chunk._tileRefreshing = false;
        this.bcRecChunk(chunk);
      } catch (err) {
        chunk._tileRefreshing = false;
        if (!chunk.ready) {
          chunk.empty();
        }
        this.bcReqChunkFail(chunk, err);
      }
    };
  }

  updateOldHistoricalTime(oldDate, oldTime) {
    this.oldHistoricalDate = oldDate;
    this.oldHistoricalTime = (oldTime === '0000') ? null : oldTime;
  }

  updateHistoricalTime(historicalDate, historicalTime, historicalCanvasSize) {
    this.historicalCanvasMaxTiledZoom = getMaxTiledZoom(
      historicalCanvasSize,
    );
    this.forceNextRender = true;
    this.updateView(this.store.getState().canvas.view);
  }

  getColorIndexOfPixel(cx, cy, historical = false) {
    if (historical) {
      const state = this.store.getState();
      const {
        historicalDate,
        historicalTime,
        historicalCanvasSize,
      } = state.canvas;
      return this.chunkLoader.getHistoricalIndexOfPixel(cx, cy,
        historicalDate, historicalTime, historicalCanvasSize);
    }
    return this.chunkLoader.getColorIndexOfPixel(cx, cy);
  }

  getPointedColor() {
    const { hover } = this.store.getState().canvas;
    if (!hover) {
      return null;
    }
    return this.getColorIndexOfPixel(...hover);
  }

  updateView(view, origin) {
    let [x, y, scale] = view;
    const state = this.store.getState();
    const { isHistoricalView } = state.canvas;
    const canvasSize = (isHistoricalView)
      ? state.canvas.historicalCanvasSize
      : state.canvas.canvasSize;

    // clamp scale and set viewscale
    if (scale) {
      const minScale = (isHistoricalView) ? 0.7 : TILE_SIZE / canvasSize;
      scale = clamp(view[2], minScale, MAX_SCALE);
      if (origin) {
        let scalediff = this.viewscale;
        // clamp to 1.0 (only when origin is given, so not on phones)
        this.viewscale = (scale > 0.85 && scale < 1.20) ? 1.0 : scale;
        // make sure that origin is at the same place on the screen
        scalediff /= this.viewscale;
        const [px, py] = origin;
        x = px + (x - px) * scalediff;
        y = py + (y - py) * scalediff;
      } else {
        this.viewscale = scale;
      }
    } else {
      [,, scale] = this._view;
    }
    // clamp coords
    const canvasMinXY = -canvasSize / 2;
    const canvasMaxXY = canvasSize / 2 - 1;
    x = clamp(x, canvasMinXY, canvasMaxXY);
    y = clamp(y, canvasMinXY, canvasMaxXY);

    const prevScale = this.view[2];
    super.updateView([x, y, scale]);

    if (prevScale !== scale) {
      const { viewscale } = this;
      pixelNotify.updateScale(viewscale);
      let tiledScale = (viewscale > 0.5)
        ? 0
        : Math.round(Math.log2(viewscale) * 2 / TILE_ZOOM_LEVEL);
      tiledScale = TILE_ZOOM_LEVEL ** tiledScale;
      const canvasMaxTiledZoom = (isHistoricalView)
        ? this.historicalCanvasMaxTiledZoom
        : this.canvasMaxTiledZoom;
      const tiledZoom = canvasMaxTiledZoom + Math.log2(tiledScale)
        * 2 / TILE_ZOOM_LEVEL;
      const relScale = viewscale / tiledScale;
      this.tiledScale = tiledScale;
      this.tiledZoom = tiledZoom;
      this.relScale = relScale;
      if (viewscale < this.scaleThreshold || prevScale < this.scaleThreshold
        || (state.templates.ovEnabled && (
          (prevScale <= OVERLAY_SP_TH && scale > OVERLAY_SP_TH)
          || (prevScale > OVERLAY_SP_TH && scale <= OVERLAY_SP_TH)
        ))) {
        this.forceNextRender = true;
      } else {
        this.forceNextSubrender = true;
      }
    }

    const prevCenterChunk = this.centerChunk;
    const centerChunk = getTileOfPixel(
      this.tiledScale,
      [x, y],
      canvasSize,
    );
    if (!prevCenterChunk
      || prevCenterChunk[0] !== centerChunk[0]
      || prevCenterChunk[1] !== centerChunk[1]
    ) {
      this.centerChunk = centerChunk;
      this.forceNextRender = true;
    } else {
      this.forceNextSubrender = true;
    }
  }

  renderPixel(
    i,
    j,
    offset,
    color,
    notify = false,
  ) {
    this.renderPixels([[i, j, offset, color]], notify);
  }

  renderPixels(pixels, notify = false) {
    const {
      canvasSize,
      isHistoricalView,
      palette,
    } = this.store.getState().canvas;
    const scale = this.viewscale;
    this.chunkLoader.getPixelUpdates(pixels);
    if (scale < 0.8 || isHistoricalView) return;
    const scaleM = (scale > this.scaleThreshold) ? 1 : scale;

    const context = this.canvas.getContext('2d');
    if (!context) return;

    const [canX, canY] = this.centerChunk
      .map((z) => (z + 0.5) * TILE_SIZE - canvasSize / 2);
    const { width: canvasWidth, height: canvasHeight } = this.canvas;
    let didRender = false;
    pixels.forEach(([i, j, offset, color]) => {
      const [x, y] = getPixelFromChunkOffset(i, j, offset, canvasSize);
      const px = ((x - canX) * scaleM) + (canvasWidth / 2);
      const py = ((y - canY) * scaleM) + (canvasHeight / 2);
      if (px < 0 || px >= canvasWidth || py < 0 || py >= canvasHeight) return;
      context.fillStyle = palette.colors[color];
      context.fillRect(px, py, scaleM, scaleM);
      if (notify) pixelNotify.addPixel(x, y);
      didRender = true;
    });
    if (didRender) this.forceNextSubrender = true;
  }

  getColorIndicesOfPixels(points) {
    return this.chunkLoader.getColorIndicesOfPixels(points);
  }


  isChunkInView(
    cz,
    cx,
    cy,
  ) {
    const { tiledZoom } = this;
    if (cz > tiledZoom + 1) {
      return false;
    }

    let [xc, yc] = this.centerChunk;
    let { relScale } = this;
    // adjust for tiledZoom differences
    if (cz !== tiledZoom) {
      const zFac = TILE_ZOOM_LEVEL ** (cz - tiledZoom);
      xc = Math.floor(xc * zFac);
      yc = Math.floor(yc * zFac);
      relScale *= zFac;
    }

    const { width, height } = this.viewport;
    const CHUNK_RENDER_RADIUS_X = Math.ceil(
      width / TILE_SIZE / 2 / relScale,
    );
    const CHUNK_RENDER_RADIUS_Y = Math.ceil(
      height / TILE_SIZE / 2 / relScale,
    );

    if (Math.abs(cx - xc) <= CHUNK_RENDER_RADIUS_X
      && Math.abs(cy - yc) <= CHUNK_RENDER_RADIUS_Y
    ) {
      return true;
    }
    return false;
  }


  renderChunks(
    state,
  ) {
    const context = this.canvas.getContext('2d');
    if (!context) return;

    const {
      centerChunk: chunkPosition,
      tiledScale,
      tiledZoom,
      viewport,
      viewscale: scale,
    } = this;
    const { canvasSize } = state.canvas;

    let { relScale } = this;

    // Disable smoothing
    // making it dependent on the scale is needed for Google Chrome, else
    // scale <1 would look shit
    if (scale >= 1) {
      context.msImageSmoothingEnabled = false;
      context.webkitImageSmoothingEnabled = false;
      context.imageSmoothingEnabled = false;
    } else {
      context.msImageSmoothingEnabled = true;
      context.webkitImageSmoothingEnabled = true;
      context.imageSmoothingEnabled = true;
    }
    // define how many chunks we will render
    // don't render chunks outside of viewport
    const { width, height } = viewport;
    const CHUNK_RENDER_RADIUS_X = Math.ceil(width / TILE_SIZE / 2 / relScale);
    const CHUNK_RENDER_RADIUS_Y = Math.ceil(height / TILE_SIZE / 2 / relScale);
    // If scale is so large that neighbouring chunks wouldn't fit in canvas,
    // do scale = 1 and scale in render()
    if (scale > this.scaleThreshold) relScale = 1.0;
    // scale
    context.save();
    context.fillStyle = BACKGROUND_CLR_HEX;
    context.scale(relScale, relScale);
    // decide if we update the timestamps of accessed chunks
    const curTime = Date.now();
    let touch = false;
    if (curTime > this.lastFetch + 150) {
      this.lastFetch = curTime;
      touch = true;
    }

    const xOffset = this.canvas.width / 2 / relScale - TILE_SIZE / 2;
    const yOffset = this.canvas.height / 2 / relScale - TILE_SIZE / 2;

    const [xc, yc] = chunkPosition; // center chunk
    // CLEAN margin
    // draw new chunks. If not existing, just clear.
    let chunk;
    for (
      let dx = -CHUNK_RENDER_RADIUS_X;
      dx <= CHUNK_RENDER_RADIUS_X;
      dx += 1
    ) {
      for (
        let dy = -CHUNK_RENDER_RADIUS_Y;
        dy <= CHUNK_RENDER_RADIUS_Y;
        dy += 1
      ) {
        const cx = xc + dx;
        const cy = yc + dy;
        const x = xOffset + dx * TILE_SIZE;
        const y = yOffset + dy * TILE_SIZE;

        const chunkMaxXY = canvasSize / TILE_SIZE;
        if (
          cx < 0 || cx >= chunkMaxXY * tiledScale
          || cy < 0 || cy >= chunkMaxXY * tiledScale
        ) {
          // if out of bounds
          context.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        } else {
          chunk = this.chunkLoader.getChunk(tiledZoom, cx, cy);
          // TODO is chunk nnow an object or image? it doesnt make any sense
          if (chunk) {
            context.drawImage(chunk, x, y);
            if (touch) {
              chunk.timestamp = curTime;
              if (
                tiledZoom < this.canvasMaxTiledZoom
                && typeof this.chunkLoader.cget === 'function'
              ) {
                const chunkObj = this.chunkLoader.cget(`${tiledZoom}:${cx}:${cy}`);
                if (chunkObj && chunkObj.ready && !chunkObj._tileRefreshing) {
                  const expectedBucket = getTileCacheBucket(
                    tiledZoom,
                    this.canvasMaxTiledZoom,
                    curTime,
                  );
                  if (chunkObj._tileCacheBucket !== expectedBucket) {
                    this.chunkLoader.fetchTile(tiledZoom, cx, cy, chunkObj);
                  }
                }
              }
            }
          } else {
            context.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          }
        }
      }
    }
    context.restore();

    if (state.templates.ovEnabled
      && (scale < OVERLAY_SP_TH || !state.templates.oSmallPxls)
    ) {
      renderOverlay(
        state, this.canvas, chunkPosition, scale,
        this.tiledScale, this.scaleThreshold,
      );
    }
  }


  render() {
    if (!this.chunkLoader) {
      return;
    }
    super.render();
    const state = this.store.getState();
    if (state.canvas.isHistoricalView) {
      this.renderHistorical(state);
    } else {
      this.renderMain(state);
    }
  }


  // keep in mind that everything we got here gets executed 60 times per second
  // avoiding unnecessary stuff is important
  renderMain(
    state,
  ) {
    const {
      _view,
      viewport,
      viewscale,
    } = this;
    const {
      showGrid,
      showPixelNotify,
      showActiveZones,
      isPotato,
      isLightGrid,
    } = state.gui;
    const showWarHalos = state.gui.showWarHalos ?? true;
    if (this.lastShowPixelNotify !== showPixelNotify) {
      this.lastShowPixelNotify = showPixelNotify;
      this.forceNextSubrender = true;
    }
    if (this.lastShowWarHalos !== showWarHalos) {
      this.lastShowWarHalos = showWarHalos;
      if (!showWarHalos) {
        releaseWarTerritoryBuffers(false);
      }
      this.forceNextSubrender = true;
    }
    const {
      canvasSize,
      hover,
      fetchingPixel,
    } = state.canvas;

    const [x, y] = _view;
    const [cx, cy] = this.centerChunk;
    const zonesVersion = getActivePixelZonesVersion();
    if (zonesVersion !== this.activeZonesVersion) {
      this.activeZonesVersion = zonesVersion;
      this.forceNextSubrender = true;
    }
    const warVersion = getWarTerritoryState().version;
    if (warVersion !== this.warTerritoryVersion) {
      this.warTerritoryVersion = warVersion;
      this.forceNextSubrender = true;
    }
    const placementVersion = getTemplatePlacementVersion();
    if (placementVersion !== this.templatePlacementVersion) {
      this.templatePlacementVersion = placementVersion;
      this.forceNextSubrender = true;
    }
    const shouldRefreshActiveZones = (
      showActiveZones
      && viewscale <= 0.25
      && hasActivePixelActivity(state.canvas.canvasId)
      && Date.now() - this.lastActiveZoneRefresh >= 1000
    );
    const shouldAnimateActiveZones = (
      showActiveZones
      && viewscale <= 0.25
      && hasActivePixelActivity(state.canvas.canvasId)
      && Date.now() - this.lastActiveZoneAnimation >= 33
    );
    const doRenderPixelNotify = (
      viewscale >= 0.5
      && showPixelNotify
      && pixelNotify.doRender()
    );
    const shouldAnimateWarTerritories = (
      showWarHalos
      && hasWarTerritoriesForCanvas(state.canvas.canvasId)
      && Date.now() - this.lastWarHaloAnimation >= 50
    );
    if (shouldRefreshActiveZones) {
      this.forceNextSubrender = true;
      this.lastActiveZoneRefresh = Date.now();
    }
    if (shouldAnimateActiveZones) {
      this.forceNextSubrender = true;
      this.lastActiveZoneAnimation = Date.now();
    }
    if (shouldAnimateWarTerritories) {
      this.forceNextSubrender = true;
      this.lastWarHaloAnimation = Date.now();
    }

    // if we have to render placeholder
    const placementActive = isTemplatePlacementActive();
    const doRenderPlaceholder = (
      !placementActive
      && viewscale >= 3
      && !fetchingPixel
      && (hover || this.hover)
      && !isPotato
    );
    const doRenderPotatoPlaceholder = (
      !placementActive
      && viewscale >= 3
      && !fetchingPixel
      && (hover !== this.hover
        || this.forceNextRender
        || this.forceNextSubrender
        || doRenderPixelNotify
      ) && isPotato
    );
    // --
    // if we have nothing to render, return
    // note: this.hover is used to, to render without the placeholder one last
    // time when cursor leaves window
    if (
      // no full rerender
      !this.forceNextRender
      // no render placeholder under cursor
      && !doRenderPlaceholder
      && !doRenderPotatoPlaceholder
      && !doRenderPixelNotify
      // no forced just-viewscale render (i.e. when just a pixel got set)
      && !this.forceNextSubrender
    ) {
      return;
    }
    this.hover = hover;

    if (this.forceNextRender) {
      this.renderChunks(state);
    }
    this.forceNextRender = false;
    this.forceNextSubrender = false;

    const { width, height } = viewport;
    const viewportCtx = viewport.getContext('2d');
    if (!viewportCtx) return;

    // canvasopt: https://www.html5rocks.com/en/tutorials/canvas/performance/
    viewportCtx.msImageSmoothingEnabled = false;
    viewportCtx.webkitImageSmoothingEnabled = false;
    viewportCtx.imageSmoothingEnabled = false;
    // If scale is so large that neighbouring chunks wouldn't fit in offscreen
    // canvas, do scale = 1 in renderChunks and scale in render()
    const canvasCenter = canvasSize / 2;
    if (viewscale > this.scaleThreshold) {
      viewportCtx.save();
      viewportCtx.scale(viewscale, viewscale);
      viewportCtx.drawImage(
        this.canvas,
        width / 2 / viewscale - this.canvas.width / 2 + (
          (cx + 0.5) * TILE_SIZE - canvasCenter - x),
        height / 2 / viewscale - this.canvas.height / 2 + (
          (cy + 0.5) * TILE_SIZE - canvasCenter - y),
      );
      viewportCtx.restore();
    } else {
      viewportCtx.drawImage(
        this.canvas,
        Math.floor(width / 2 - this.canvas.width / 2
          + ((cx + 0.5) * TILE_SIZE / this.tiledScale
            - canvasCenter - x) * viewscale),
        Math.floor(height / 2 - this.canvas.height / 2
          + ((cy + 0.5) * TILE_SIZE / this.tiledScale
            - canvasCenter - y) * viewscale),
      );
    }

    if (state.templates.ovEnabled
      && state.templates.oSmallPxls && viewscale >= OVERLAY_SP_TH
    ) {
      renderSmallPOverlay(state, viewport, _view, viewscale);
    }

    if (showGrid && viewscale >= 8) {
      renderGrid(state, viewport, _view, viewscale, isLightGrid);
    }

    if (showWarHalos) {
      renderWarTerritoryOverlay(
        viewportCtx,
        state.canvas.canvasId,
        viewport,
        _view,
        viewscale,
      );
    }

    if (showActiveZones && viewscale <= 0.25) {
      renderActivePixelZones(
        viewportCtx,
        state.canvas.canvasId,
        viewport,
        _view,
        viewscale,
      );
    }

    if (doRenderPixelNotify) {
      pixelNotify.render(viewport, _view, viewscale);
    }

    if (hover && doRenderPlaceholder) {
      renderPlaceholder(state, viewport, _view, viewscale);
    }
    if (hover && doRenderPotatoPlaceholder) {
      renderPotatoPlaceholder(state, viewport, _view, viewscale);
    }

    if (placementActive) {
      renderTemplatePlacementOverlay(
        viewportCtx,
        state.canvas.canvasId,
        viewport,
        _view,
        viewscale,
      );
    }
  }


  renderHistoricalChunks(
    state,
  ) {
    const context = this.canvas.getContext('2d');
    if (!context) return;

    const {
      centerChunk: chunkPosition,
      viewport,
      viewscale,
      oldHistoricalTime,
    } = this;
    const {
      historicalDate,
      historicalTime,
      historicalCanvasSize,
    } = state.canvas;

    // Disable smoothing
    // making it dependent on the scale is needed for Google Chrome, else
    // scale <1 would look shit
    if (viewscale >= 1) {
      context.msImageSmoothingEnabled = false;
      context.webkitImageSmoothingEnabled = false;
      context.imageSmoothingEnabled = false;
    } else {
      context.msImageSmoothingEnabled = true;
      context.webkitImageSmoothingEnabled = true;
      context.imageSmoothingEnabled = true;
    }

    const scale = (viewscale > this.scaleThreshold) ? 1.0 : viewscale;
    // define how many chunks we will render
    // don't render chunks outside of viewport
    const { width, height } = viewport;
    const CHUNK_RENDER_RADIUS_X = Math.ceil(width / TILE_SIZE / 2 / scale);
    const CHUNK_RENDER_RADIUS_Y = Math.ceil(height / TILE_SIZE / 2 / scale);

    context.save();
    context.fillStyle = BACKGROUND_CLR_HEX;
    // clear canvas and do nothing if no time selected
    if (!historicalDate || !historicalTime) {
      context.fillRect(0, 0, this.canvas.width, this.canvas.height);
      context.restore();
      return;
    }
    // scale
    context.scale(scale, scale);
    // decide if we update the timestamps of accessed chunks
    const curTime = Date.now();
    let touch = false;
    if (curTime > this.lastFetch + 150) {
      this.lastFetch = curTime;
      touch = true;
    }

    const xOffset = this.canvas.width / 2 / scale - TILE_SIZE / 2;
    const yOffset = this.canvas.height / 2 / scale - TILE_SIZE / 2;

    const [xc, yc] = chunkPosition; // center chunk
    // CLEAN margin
    // draw  chunks. If not existing, just clear.
    let chunk;
    for (
      let dx = -CHUNK_RENDER_RADIUS_X;
      dx <= CHUNK_RENDER_RADIUS_X;
      dx += 1
    ) {
      for (
        let dy = -CHUNK_RENDER_RADIUS_Y;
        dy <= CHUNK_RENDER_RADIUS_Y;
        dy += 1
      ) {
        const cx = xc + dx;
        const cy = yc + dy;
        const x = xOffset + dx * TILE_SIZE;
        const y = yOffset + dy * TILE_SIZE;

        const chunkMaxXY = historicalCanvasSize / TILE_SIZE;
        if (cx < 0 || cx >= chunkMaxXY || cy < 0 || cy >= chunkMaxXY) {
          // if out of bounds
          context.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        } else {
          // full chunks
          chunk = this.chunkLoader
            .getHistoricalChunk(cx, cy, true, historicalDate);
          if (chunk) {
            context.drawImage(chunk, x, y);
            if (touch) {
              chunk.timestamp = curTime;
            }
          } else {
            context.fillRect(x, y, TILE_SIZE, TILE_SIZE);
          }
          // incremental chunks
          if (historicalTime === '0000') continue;
          chunk = this.chunkLoader
            .getHistoricalChunk(cx, cy, true, historicalDate, historicalTime);
          if (chunk) {
            if (!chunk.isEmpty) {
              context.drawImage(chunk, x, y);
              if (touch) {
                chunk.timestamp = curTime;
              }
            }
          } else if (oldHistoricalTime
            && this.oldHistoricalDate === historicalDate
          ) {
            chunk = this.chunkLoader
              .getHistoricalChunk(
                cx,
                cy,
                false,
                historicalDate,
                oldHistoricalTime,
              );
            if (chunk && !chunk.isEmpty) {
              context.drawImage(chunk, x, y);
              if (touch) {
                chunk.timestamp = curTime;
              }
            }
          }
        }
      }
    }
    context.restore();
  }


  // keep in mind that everything we got here gets executed 60 times per second
  // avoiding unnecessary stuff is important
  renderHistorical(
    state,
  ) {
    const {
      viewport,
      viewscale,
    } = this;
    const {
      showGrid,
      isLightGrid,
    } = state.gui;
    const {
      historicalCanvasSize,
    } = state.canvas;

    const [x, y] = this._view;
    const [cx, cy] = this.centerChunk;

    if (!this.forceNextRender && !this.forceNextSubrender) {
      return;
    }

    if (this.forceNextRender) {
      this.renderHistoricalChunks(state);
    }
    this.forceNextRender = false;
    this.forceNextSubrender = false;

    const { width, height } = viewport;
    const viewportCtx = viewport.getContext('2d');
    if (!viewportCtx) return;

    viewportCtx.msImageSmoothingEnabled = false;
    viewportCtx.webkitImageSmoothingEnabled = false;
    viewportCtx.imageSmoothingEnabled = false;
    // If scale is so large that neighbouring chunks wouldn't fit in offscreen
    // canvas, do scale = 1 in renderChunks and scale in render()
    const canvasCenter = historicalCanvasSize / 2;
    if (viewscale > this.scaleThreshold) {
      viewportCtx.save();
      viewportCtx.scale(viewscale, viewscale);
      viewportCtx.drawImage(
        this.canvas,
        // eslint-disable-next-line max-len
        width / 2 / viewscale - this.canvas.width / 2 + ((cx + 0.5) * TILE_SIZE - canvasCenter - x),
        // eslint-disable-next-line max-len
        height / 2 / viewscale - this.canvas.height / 2 + ((cy + 0.5) * TILE_SIZE - canvasCenter - y),
      );
      viewportCtx.restore();
    } else {
      viewportCtx.drawImage(
        this.canvas,
        // eslint-disable-next-line max-len
        Math.floor(width / 2 - this.canvas.width / 2 + ((cx + 0.5) * TILE_SIZE - canvasCenter - x) * viewscale),
        // eslint-disable-next-line max-len
        Math.floor(height / 2 - this.canvas.height / 2 + ((cy + 0.5) * TILE_SIZE - canvasCenter - y) * viewscale),
      );
    }

    if (showGrid && viewscale >= 8) {
      renderGrid(state, viewport, this._view, viewscale, isLightGrid);
    }
  }
}


export default Renderer2D;
