/*
 * Controls for 2D canvases
 *
 * keycodes:
 * https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/key/Key_Values
 *
 */

import {
  setHover,
  unsetHover,
  selectColor,
} from '../store/actions/index.js';
import { requestBanMe } from '../store/actions/fetch.js';
import pixelTransferController from '../ui/PixelTransferController.js';
import { snapBrushMotion } from '../ui/render2Delements.js';
import { setCursor, getCursor } from './cursors.js';
import {
  screenToWorld,
  getChunkOfPixel,
  getOffsetOfPixel,
  getTapOrClickCenter,
  getBrushPixels,
} from '../core/utils.js';
import { PENCIL_MODE } from '../core/constants.js';
import templateLoader from '../ui/templateLoader.js';
import { getActivePixelZoneAt } from '../ui/ActivePixelZones.js';
import { takeMapPick } from '../ui/mapPick.js';
import {
  buildFilteredColorBrushStamp,
  buildTiled13x13BrushStamps,
  isSameBrushPixelColor,
} from '../utils/brushFilter.js';
import { clampBrushSizeForVip } from '../utils/vipCooldownDebt.js';
import { isBoostActive } from '../utils/inventoryAndChests.js';
import {
  isTemplatePlacementActive,
  getTemplatePlacementState,
  subscribeTemplatePlacement,
  updatePlacementFromCursor,
  setPlacementOrigin,
  placeAtWorldPoint,
  confirmTemplatePlacement,
} from '../ui/TemplatePlacementOverlay.js';
import { hitTestPlacementBox } from '../utils/templatePlacement.js';
import { safeBlurActiveElement } from '../utils/browserCompat.js';

class PixelPainterControls {
  store;
  renderer;
  viewport;
  //
  clickTapStartView = [0, 0];
  clickTapStartTime = 0;
  tapStartDist = 50;
  // screen coords of where a tap/click started
  clickTapStartCoords = [0, 0];
  // stored speed for acceleration
  speedScalar = 0;
  // on mouse: true as long as left mouse button is pressed
  isClicking = false;
  isShiftPanning = false;
  isPaintingDrag = false;
  isBrushDragBlocked = false;
  lastPaintCell = null;
  lastPaintScale = null;
  lastPaintCanvasId = null;
  // on touch: true if more than one finger on screen
  isMultiTap = false;
  // on touch: true if current tab was ever more than one figher at any time
  wasEverMultiTap = false;
  // on touch: when painting with holdPaint is active
  isTapPainting = false;
  // on touch: timeout to detect long-press
  tapTimeout = null;
  // time of last tick
  prevTime = Date.now();
  // if we are waiting before placing pixel via holdPaint again
  coolDownDelta = false;
  hotspotCandidate = null;
  hotspotFlight = null;
  // interactive template placement drag/pan state
  isPlacementDragging = false;
  isPlacementPanning = false;
  placementPanButton = 0;
  placementGrabOffset = [0, 0];
  lastPlacementClickTime = 0;

  constructor(renderer, viewport, store) {
    this.store = store;
    this.renderer = renderer;
    this.viewport = viewport;

    this.onMouseDown = this.onMouseDown.bind(this);
    this.onAuxClick = this.onAuxClick.bind(this);
    this.onContextMenu = this.onContextMenu.bind(this);
    this.onMouseOut = this.onMouseOut.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onWheel = this.onWheel.bind(this);
    this.onMouseUp = this.onMouseUp.bind(this);
    this.onTouchStart = this.onTouchStart.bind(this);
    this.onTouchEnd = this.onTouchEnd.bind(this);
    this.onTouchMove = this.onTouchMove.bind(this);
    this.onWindowBlur = this.onWindowBlur.bind(this);
    this.onVisibilityChange = this.onVisibilityChange.bind(this);

    viewport.addEventListener('auxclick', this.onAuxClick, false);
    viewport.addEventListener('contextmenu', this.onContextMenu, false);
    viewport.addEventListener('mousedown', this.onMouseDown, false);
    viewport.addEventListener('mousemove', this.onMouseMove, false);
    viewport.addEventListener('mouseup', this.onMouseUp, false);
    viewport.addEventListener('wheel', this.onWheel, { passive: false });
    viewport.addEventListener('touchstart', this.onTouchStart, { passive: false });
    viewport.addEventListener('touchend', this.onTouchEnd, { passive: false });
    viewport.addEventListener('touchmove', this.onTouchMove, { passive: false });
    viewport.addEventListener('mouseout', this.onMouseOut, false);
    viewport.addEventListener('touchcancel', this.onMouseOut, false);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.unsubscribePlacement = subscribeTemplatePlacement((snap) => {
      if (!snap.active) {
        this.isPlacementDragging = false;
        this.isPlacementPanning = false;
        this.setCursor('default');
      } else if (!snap.pinned) {
        this.viewport.style.cursor = 'crosshair';
      }
    });
    this.setCursor('default');
  }

  onWindowBlur() {
    this.resetInteractionState();
  }

  onVisibilityChange() {
    if (document.hidden) {
      this.resetInteractionState();
    } else {
      this.prevTime = Date.now();
    }
  }

  resetInteractionState() {
    const { store } = this;
    this.setCursor('default');
    store.dispatch(unsetHover());
    if (this.isShiftPanning || this.isClicking) {
      this.renderer.storeViewInState();
    }
    this.isClicking = false;
    this.isPlacementDragging = false;
    this.isPlacementPanning = false;
    this.hotspotCandidate = null;
    this.isShiftPanning = false;
    this.isPaintingDrag = false;
    this.isBrushDragBlocked = false;
    this.isMultiTap = false;
    this.wasEverMultiTap = false;
    this.isTapPainting = false;
    this.lastPaintCell = null;
    this.lastPaintScale = null;
    this.lastPaintCanvasId = null;
    this.prevTime = Date.now();
    this.clearTabTimeout();
  }

  // eslint-disable-next-line class-methods-use-this
  onContextMenu(event) {
    if (isTemplatePlacementActive()) {
      event.preventDefault();
    }
  }

  dispose() {
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.clearTabTimeout();
    if (this.unsubscribePlacement) {
      this.unsubscribePlacement();
      this.unsubscribePlacement = null;
    }
  }

  gotCoolDownDelta(delta) {
    this.coolDownDelta = true;
    setTimeout(() => {
      this.coolDownDelta = false;
    }, delta * 1000);
  }

  setCursor(keyword) {
    const state = this.store.getState();
    let modeAdd;
    switch (state.canvas.pencilMode) {
      case PENCIL_MODE.COLOR:
        modeAdd = 'color';
        break;
      case PENCIL_MODE.OVERLAY:
        modeAdd = 'template';
        break;
      case PENCIL_MODE.HISTORY:
        modeAdd = 'history';
        break;
      default:
    }
    if (keyword === 'default' && modeAdd) {
      keyword += `-${modeAdd}`;
      if (state.gui.holdPaint) {
        keyword += '-on';
      }
    }
    if (keyword === 'move' && modeAdd && modeAdd !== 'template') {
      keyword += `-${modeAdd}`;
    }
    setCursor(keyword, this.viewport, this.store.getState().gui.cursor);
  }

  updateCursor() {
    this.setCursor(getCursor(this.viewport));
  }

  paintToCell(cell) {
    const lastCell = this.lastPaintCell;
    const state = this.store.getState();
    const { viewscale } = this.renderer;
    const { canvasId } = state.canvas;
    if (!lastCell
      || this.lastPaintScale !== viewscale
      || this.lastPaintCanvasId !== canvasId
    ) {
      PixelPainterControls.placePixel(this.store, this.renderer, cell);
      this.lastPaintCell = cell;
      this.lastPaintScale = viewscale;
      this.lastPaintCanvasId = canvasId;
      return;
    }
    let [x0, y0] = lastCell;
    const [x1, y1] = cell;
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let error = dx - dy;

    while (x0 !== x1 || y0 !== y1) {
      const twiceError = error * 2;
      if (twiceError > -dy) {
        error -= dy;
        x0 += sx;
      }
      if (twiceError < dx) {
        error += dx;
        y0 += sy;
      }
      PixelPainterControls.placePixel(this.store, this.renderer, [x0, y0]);
    }
    this.lastPaintCell = cell;
    this.lastPaintScale = viewscale;
    this.lastPaintCanvasId = canvasId;
  }

  onMouseDown(event) {
    event.preventDefault();
    safeBlurActiveElement(document);

    if (isTemplatePlacementActive()) {
      if (event.button === 0 || event.button === 2) {
        this.hotspotFlight = null;
        this.renderer.cancelStoreViewInState();
        this.isClicking = true;
        const { clientX, clientY } = event;
        this.clickTapStartTime = Date.now();
        this.clickTapStartCoords = [clientX, clientY];
        this.clickTapStartView = this.renderer.view;
        this.placementPanButton = event.button;

        const placement = getTemplatePlacementState();
        const [worldX, worldY] = this.screenToWorld([clientX, clientY]);
        const hitMargin = 10 / Math.max(0.05, this.renderer.viewscale);
        const insideTemplate = placement.pinned && hitTestPlacementBox({
          worldX,
          worldY,
          x: placement.x,
          y: placement.y,
          width: placement.width,
          height: placement.height,
          marginWorld: hitMargin,
        });

        if (event.button === 0 && insideTemplate) {
          this.isPlacementDragging = true;
          this.isPlacementPanning = false;
          this.placementGrabOffset = [worldX - placement.x, worldY - placement.y];
          this.viewport.style.cursor = 'grabbing';
        } else {
          this.isPlacementDragging = false;
          this.isPlacementPanning = true;
          if (event.button === 2) {
            this.viewport.style.cursor = 'grabbing';
          }
        }
      }
      return;
    }

    if (event.button === 0) {
      this.hotspotFlight = null;
      this.renderer.cancelStoreViewInState();
      this.isClicking = true;
      const { clientX, clientY } = event;
      this.clickTapStartTime = Date.now();
      this.clickTapStartCoords = [clientX, clientY];
      this.clickTapStartView = this.renderer.view;
      const state = this.store.getState();
      this.hotspotCandidate = state.gui.showActiveZones
        ? getActivePixelZoneAt(
            state.canvas.canvasId,
            this.viewport,
            this.renderer.view,
            this.renderer.viewscale,
            [clientX, clientY],
          ) : null;
      if (this.hotspotCandidate) {
        this.isShiftPanning = false;
        this.isPaintingDrag = false;
        this.isBrushDragBlocked = false;
        return;
      }
      this.isShiftPanning = event.shiftKey;
      if (this.isShiftPanning) {
        this.isPaintingDrag = false;
        this.isBrushDragBlocked = false;
        this.setCursor('move');
        return;
      }
      this.isBrushDragBlocked = Boolean(
        state.gui.holdPaint && state.canvas.brushSize > 1,
      );
      this.isPaintingDrag = Boolean(
        state.gui.holdPaint && !this.isBrushDragBlocked,
      );
      if (this.isPaintingDrag) {
        this.lastPaintCell = null;
        this.paintToCell(
          this.screenToWorld([clientX, clientY]).map(Math.floor),
        );
      } else if (this.isBrushDragBlocked) {
        if (!(event instanceof MouseEvent) || !event.isTrusted) {
          requestBanMe(4);
          this.isClicking = false;
          this.isBrushDragBlocked = false;
          return;
        }
        PixelPainterControls.placePixel(
          this.store,
          this.renderer,
          this.screenToWorld([clientX, clientY]),
        );
      }
      setTimeout(() => {
        if (this.isClicking && !this.isBrushDragBlocked) {
          this.setCursor('move');
        }
      }, 300);
    }
  }

  onMouseUp(event) {
    event.preventDefault();

    if (isTemplatePlacementActive()) {
      const { clientX, clientY } = event;
      const coordsDiff = [
        Math.abs(this.clickTapStartCoords[0] - clientX),
        Math.abs(this.clickTapStartCoords[1] - clientY),
      ];
      const movedSmall = coordsDiff[0] < 6 && coordsDiff[1] < 6;

      if (this.isPlacementDragging) {
        this.isPlacementDragging = false;
        this.isClicking = false;
        const now = Date.now();
        if (movedSmall && now - this.lastPlacementClickTime < 350) {
          this.lastPlacementClickTime = 0;
          this.viewport.style.cursor = '';
          confirmTemplatePlacement();
          this.setCursor('default');
          return;
        }
        if (movedSmall) {
          this.lastPlacementClickTime = now;
        }
        this.viewport.style.cursor = 'grab';
        return;
      }

      if (this.isPlacementPanning) {
        const panBtn = this.placementPanButton;
        this.isPlacementPanning = false;
        this.isClicking = false;
        if (panBtn === 0 && movedSmall) {
          const state = this.store.getState();
          const [worldX, worldY] = this.screenToWorld([clientX, clientY]);
          placeAtWorldPoint(worldX, worldY, state.canvas.canvasSize, true);
          this.lastPlacementClickTime = Date.now();
          this.viewport.style.cursor = 'grab';
        } else {
          this.renderer.storeViewInState();
          const placement = getTemplatePlacementState();
          this.viewport.style.cursor = placement.pinned ? 'default' : 'crosshair';
        }
        return;
      }

      this.isClicking = false;
      return;
    }

    if (event.button === 0 && this.isShiftPanning) {
      this.isClicking = false;
      this.isShiftPanning = false;
      this.renderer.storeViewInState();
      this.setCursor('default');
      return;
    }

    const { store, renderer } = this;
    if (event.button === 0) {
      this.isClicking = false;
      const { clientX, clientY } = event;
      const { clickTapStartCoords, clickTapStartTime } = this;
      const wasPaintingDrag = this.isPaintingDrag;
      const wasBrushDragBlocked = this.isBrushDragBlocked;
      this.isPaintingDrag = false;
      this.isBrushDragBlocked = false;
      this.lastPaintCell = null;
      this.lastPaintScale = null;
      this.lastPaintCanvasId = null;
      const coordsDiff = [
        clickTapStartCoords[0] - clientX,
        clickTapStartCoords[1] - clientY,
      ].map(Math.abs);
      if (this.hotspotCandidate) {
        const target = this.hotspotCandidate;
        this.hotspotCandidate = null;
        if (clickTapStartTime > Date.now() - 250
          && coordsDiff[0] < 6 && coordsDiff[1] < 6
        ) {
          this.startHotspotFlight(target);
        } else {
          renderer.storeViewInState();
        }
        this.setCursor('default');
        return;
      }
      // thresholds for single click / holding
      if (clickTapStartTime > Date.now() - 250
        && coordsDiff[0] < 6 && coordsDiff[1] < 6
        && !wasPaintingDrag
        && !wasBrushDragBlocked
      ) {
        if (!(event instanceof MouseEvent) || !event.isTrusted) {
          requestBanMe(4);
          return;
        }
        PixelPainterControls.placePixel(
          store,
          renderer,
          this.screenToWorld([clientX, clientY]),
        );
      }
      this.setCursor('default');
    }
    renderer.storeViewInState();
  }

  static getTouchCenter(event) {
    let x = 0;
    let y = 0;
    for (const { pageX, pageY } of event.touches) {
      x += pageX;
      y += pageY;
    }
    const { length } = event.touches;
    return [x / length, y / length];
  }

  /*
   * place pixel
   * either with given colorIndex or with selected color if none is given
   */
  static placePixel(store, renderer, cell, colorIndex = null) {
    cell = cell.map(Math.floor);
    // a modtool waits for a clicked pixel instead of a placed one
    if (takeMapPick(cell)) {
      return;
    }
    const state = store.getState();
    if (state.canvas.isHistoricalView) {
      return;
    }
    const selectedColor = colorIndex
      ?? PixelPainterControls.getWantedColor(state, renderer, cell);
    if (selectedColor === null) {
      return;
    }
    const { viewscale: scale } = renderer;
    const hasBrush13Boost = isBoostActive(state.user?.brush13Expires);
    const brushSize = clampBrushSizeForVip(
      state.canvas.brushSize,
      state.user?.vipTier || 0,
      state.user?.vipEnabled !== false,
      hasBrush13Boost,
    );

    if (state.gui.autoZoomIn && scale < 8) {
      renderer.updateView([cell[0], cell[1], 12]);
      return;
    }

    // allow placing of pixel just on low zoomlevels
    if (scale < 3) {
      return;
    }

    const curColor = renderer.getColorIndexOfPixel(...cell);
    if (
      brushSize === 1
      && curColor !== null
      && curColor !== undefined
      && isSameBrushPixelColor(
        curColor,
        selectedColor,
        state.canvas.clrIgnore,
        state.canvas.palette,
      )
    ) {
      return;
    }

    const { canvasSize } = state.canvas;
    const [x, y] = cell;

    // apu link
    // 5275_-8713
    // 5398_-8614
    if (x > 5275 && y > -8713 && x < 5398 && y < -8614) {
      if (state.canvas.canvasId === '0') {
        window.location.href = 'https://files.catbox.moe/gh2wtr.mp4';
        return;
      }
    }

    const maxCoords = canvasSize / 2;
    if (x < -maxCoords || x >= maxCoords || y < -maxCoords || y >= maxCoords) {
      return;
    }
    const [i, j] = getChunkOfPixel(canvasSize, x, y);
    const offset = getOffsetOfPixel(canvasSize, x, y);
    if (brushSize > 1) {
      if (state.gui.animateBrush && !state.gui.holdPaint) {
        snapBrushMotion(state, cell);
      }
      if (brushSize === 13) {
        const isOverlay = state.gui.holdPaint
          && state.canvas.pencilMode === PENCIL_MODE.OVERLAY;
        const tiledStamps = buildTiled13x13BrushStamps({
          canvasSize,
          centerX: x,
          centerY: y,
          getChunkOfPixel,
          getOffsetOfPixel,
          clrIgnore: state.canvas.clrIgnore,
          palette: state.canvas.palette,
          getTargetAndExistingColor: (pixelX, pixelY) => {
            const existingColor = renderer.getColorIndexOfPixel(pixelX, pixelY);
            if (isOverlay) {
              const rgb = templateLoader.getColorOfPixel(
                state.canvas.canvasId,
                pixelX,
                pixelY,
              );
              if (!rgb) return null;
              const targetColor = state.canvas.palette.getClosestIndexOfColor(...rgb);
              return { targetColor, existingColor };
            }
            return { targetColor: selectedColor, existingColor };
          },
        });
        tiledStamps.forEach((stamp) => {
          pixelTransferController.tryPlaceBrush(
            stamp.i,
            stamp.j,
            stamp.offset,
            stamp.size,
            selectedColor,
            stamp.brushPixels,
            stamp.templateColors,
            stamp.templateMask,
          );
        });
        return;
      }
      const brushCells = getBrushPixels(canvasSize, x, y, brushSize);
      const brushPoints = brushCells.map(([
        , , , pixelX, pixelY,
      ]) => [pixelX, pixelY]);
      const brushColors = renderer.getColorIndicesOfPixels
        ? renderer.getColorIndicesOfPixels(brushPoints) : null;
      if (state.gui.holdPaint
        && state.canvas.pencilMode === PENCIL_MODE.OVERLAY
      ) {
        const templateColors = new Uint8Array(100);
        const templateMask = new Uint8Array(13);
        const brushPixels = [];
        const radius = Math.floor(brushSize / 2);
        brushCells.forEach(([
          pixelI, pixelJ, pixelOffset, pixelX, pixelY,
        ], index) => {
          const rgb = templateLoader.getColorOfPixel(
            state.canvas.canvasId,
            pixelX,
            pixelY,
          );
          if (!rgb) {
            return;
          }
          const targetColor = state.canvas.palette.getClosestIndexOfColor(
            ...rgb,
          );
          const existingColor = brushColors
            ? brushColors[index]
            : renderer.getColorIndexOfPixel(pixelX, pixelY);
          if (
            existingColor !== null
            && existingColor !== undefined
            && isSameBrushPixelColor(
              existingColor,
              targetColor,
              state.canvas.clrIgnore,
              state.canvas.palette,
            )
          ) {
            return;
          }
          const templateSlot = (pixelY - y + radius) * brushSize
            + pixelX - x + radius;
          templateColors[templateSlot] = targetColor;
          templateMask[templateSlot >> 3] |= 1 << (templateSlot & 7);
          brushPixels.push([
            pixelI, pixelJ, pixelOffset, existingColor, targetColor,
          ]);
        });
        if (!templateMask.some((byte) => byte)) {
          return;
        }
        pixelTransferController.tryPlaceBrush(
          i,
          j,
          offset,
          brushSize,
          selectedColor,
          brushPixels,
          templateColors,
          templateMask,
        );
        return;
      }
      const filteredBrush = buildFilteredColorBrushStamp({
        brushCells,
        brushColors,
        getPixelColor: (pixelX, pixelY) => renderer.getColorIndexOfPixel(
          pixelX,
          pixelY,
        ),
        centerX: x,
        centerY: y,
        brushSize,
        selectedColor,
        clrIgnore: state.canvas.clrIgnore,
        palette: state.canvas.palette,
      });
      if (!filteredBrush) {
        return;
      }
      pixelTransferController.tryPlaceBrush(
        i,
        j,
        offset,
        brushSize,
        selectedColor,
        filteredBrush.brushPixels,
        filteredBrush.templateColors,
        filteredBrush.templateMask,
      );
      return;
    }
    pixelTransferController.tryPlacePixel(
      i, j, offset,
      selectedColor,
      curColor,
    );
  }

  static getMultiTouchDistance(event) {
    if (event.touches.length < 2) {
      return 1;
    }
    const a = event.touches[0];
    const b = event.touches[1];
    return Math.sqrt(
      (b.pageX - a.pageX) ** 2 + (b.pageY - a.pageY) ** 2,
    );
  }

  onTouchStart(event) {
    event.preventDefault();
    safeBlurActiveElement(document);

    this.hotspotFlight = null;
    this.renderer.cancelStoreViewInState();
    this.clearTabTimeout();
    this.isTapPainting = false;
    this.clickTapStartTime = Date.now();
    this.clickTapStartCoords = getTapOrClickCenter(event);
    this.clickTapStartView = this.renderer.view;
    this.hotspotCandidate = null;

    if (event.touches.length > 1) {
      this.tapStartDist = PixelPainterControls.getMultiTouchDistance(event);
      this.isMultiTap = true;
      this.wasEverMultiTap = true;
      this.isPlacementDragging = false;
      this.isPlacementPanning = false;
    } else {
      this.isMultiTap = false;
      this.wasEverMultiTap = false;
      if (isTemplatePlacementActive()) {
        const placement = getTemplatePlacementState();
        const [worldX, worldY] = this.screenToWorld(this.clickTapStartCoords);
        const hitMargin = 18 / Math.max(0.05, this.renderer.viewscale);
        const insideTemplate = hitTestPlacementBox({
          worldX,
          worldY,
          x: placement.x,
          y: placement.y,
          width: placement.width,
          height: placement.height,
          marginWorld: hitMargin,
        });
        if (insideTemplate) {
          this.isPlacementDragging = true;
          this.isPlacementPanning = false;
          this.placementGrabOffset = [worldX - placement.x, worldY - placement.y];
        } else {
          this.isPlacementDragging = false;
          this.isPlacementPanning = true;
        }
        return;
      }
      const state = this.store.getState();
      if (state.gui.showActiveZones) {
        this.hotspotCandidate = getActivePixelZoneAt(
          state.canvas.canvasId,
          this.viewport,
          this.renderer.view,
          this.renderer.viewscale,
          this.clickTapStartCoords,
        );
      }
      if (this.hotspotCandidate) {
        return;
      }
      if (state.gui.holdPaint) {
        this.tapTimeout = setTimeout(() => {
          this.isTapPainting = true;
          PixelPainterControls.placePixel(
            this.store,
            this.renderer,
            this.screenToWorld(this.clickTapStartCoords),
          );
        }, 200);
      } else {
        this.tapTimeout = setTimeout(() => {
          // check for longer tap to select taped color
          this.selectColorFromScreen(this.clickTapStartCoords);
        }, 600);
      }
    }
  }

  onTouchEnd(event) {
    event.preventDefault();
    if (event.touches.length) {
      return;
    }

    const { store, renderer } = this;
    if (isTemplatePlacementActive()) {
      const wasDragging = this.isPlacementDragging;
      this.isPlacementDragging = false;
      this.isPlacementPanning = false;
      if (!this.wasEverMultiTap && !wasDragging) {
        const [clientX, clientY] = getTapOrClickCenter(event);
        const { clickTapStartCoords, clickTapStartTime } = this;
        const coordsDiff = [
          Math.abs(clickTapStartCoords[0] - clientX),
          Math.abs(clickTapStartCoords[1] - clientY),
        ];
        if (clickTapStartTime > Date.now() - 580
          && coordsDiff[0] < 8 && coordsDiff[1] < 8
        ) {
          const state = this.store.getState();
          const [worldX, worldY] = this.screenToWorld([clientX, clientY]);
          placeAtWorldPoint(worldX, worldY, state.canvas.canvasSize, true);
        }
      }
      renderer.storeViewInState();
      this.clearTabTimeout();
      return;
    }

    if (!this.wasEverMultiTap) {
      const [clientX, clientY] = getTapOrClickCenter(event);
      const { clickTapStartCoords, clickTapStartTime } = this;
      const coordsDiff = [
        clickTapStartCoords[0] - clientX,
        clickTapStartCoords[1] - clientY,
      ].map(Math.abs);
      if (this.hotspotCandidate) {
        const target = this.hotspotCandidate;
        this.hotspotCandidate = null;
        if (clickTapStartTime > Date.now() - 580
          && coordsDiff[0] < 6 && coordsDiff[1] < 6
        ) {
          this.startHotspotFlight(target);
        }
        renderer.storeViewInState();
        this.clearTabTimeout();
        return;
      }
      // thresholds for single click / holding
      if (!this.isTapPainting
        && clickTapStartTime > Date.now() - 580
        && coordsDiff[0] < 6 && coordsDiff[1] < 6
      ) {
        PixelPainterControls.placePixel(
          store,
          this.renderer,
          this.screenToWorld([clientX, clientY]),
        );
        setTimeout(() => {
          store.dispatch(unsetHover());
        }, 500);
      }
    }
    renderer.storeViewInState();
    this.clearTabTimeout();
  }

  onTouchMove(event) {
    event.preventDefault();
    event.stopPropagation();

    const multiTouch = (event.touches.length > 1);
    const state = this.store.getState();

    const [clientX, clientY] = getTapOrClickCenter(event);
    if (this.isMultiTap !== multiTouch) {
      this.wasEverMultiTap = true;
      // if one finger got lifted or added, reset clickTabStart
      this.isMultiTap = multiTouch;
      this.clickTapStartCoords = [clientX, clientY];
      this.clickTapStartView = this.renderer.view;
      this.tapStartDist = PixelPainterControls.getMultiTouchDistance(event);
      return;
    }
    const { clickTapStartView, clickTapStartCoords } = this;
    // pinch
    if (multiTouch) {
      this.clearTabTimeout();
      const a = event.touches[0];
      const b = event.touches[1];
      const dist = Math.sqrt(
        (b.pageX - a.pageX) ** 2 + (b.pageY - a.pageY) ** 2,
      );
      const pinchScale = dist / this.tapStartDist;
      const [x, y] = this.renderer.view;
      this.renderer.updateView([x, y, clickTapStartView[2] * pinchScale]);
    }
    // pan or drag template during placement mode
    if (isTemplatePlacementActive() && !multiTouch) {
      if (this.isPlacementDragging) {
        const [worldX, worldY] = this.screenToWorld([clientX, clientY]);
        const [ox, oy] = this.placementGrabOffset;
        setPlacementOrigin(
          Math.round(worldX - ox),
          Math.round(worldY - oy),
          state.canvas.canvasSize,
        );
        return;
      }
      const [lastPosX, lastPosY] = clickTapStartView;
      const deltaX = clientX - clickTapStartCoords[0];
      const deltaY = clientY - clickTapStartCoords[1];
      const { viewscale: scale } = this.renderer;
      this.renderer.updateView([
        lastPosX - (deltaX / scale),
        lastPosY - (deltaY / scale),
      ]);
      return;
    }

    // pan
    if (!state.gui.holdPaint || multiTouch) {
      const [lastPosX, lastPosY] = clickTapStartView;
      const deltaX = clientX - clickTapStartCoords[0];
      const deltaY = clientY - clickTapStartCoords[1];
      if (deltaX > 5 || deltaY > 5) {
        this.clearTabTimeout();
      }
      const { viewscale: scale } = this.renderer;
      this.renderer.updateView([
        lastPosX - (deltaX / scale),
        lastPosY - (deltaY / scale),
      ]);
    } else if (!this.wasEverMultiTap && !this.coolDownDelta) {
      // hold paint
      if (this.isTapPainting) {
        PixelPainterControls.placePixel(
          this.store,
          this.renderer,
          this.screenToWorld([clientX, clientY]),
        );
      } else {
        // while we are waiting for isTapPainting to trigger track coordinates
        this.clickTapStartCoords = [clientX, clientY];
        this.clickTapStartView = this.renderer.view;
        this.tapStartDist = PixelPainterControls.getMultiTouchDistance(event);
      }
    }
  }

  clearTabTimeout() {
    if (this.tapTimeout) {
      clearTimeout(this.tapTimeout);
      this.tapTimeout = null;
    }
  }

  zoom(direction, origin) {
    const [x, y, scale] = this.renderer.view;
    const deltaScale = scale >= 1.0 ? 1.1 : 1.04;
    const newScale = (direction > 0) ? scale * deltaScale : scale / deltaScale;
    this.renderer.updateView([x, y, newScale], origin);
    this.renderer.storeViewInState();
  }

  step(direction) {
    const [x, y, scale] = this.renderer.view;
    const [dx, dy] = direction.map((z) => z * 100.0 / scale);
    this.renderer.updateView([x + dx, y + dy]);
    this.renderer.storeViewInState();
  }

  holdPaintStarted(immediate) {
    // if hold painting is started by keyboard,
    // we immeidately have to place, and not just when mousemove starts
    if (!immediate) {
      return;
    }
    const { hover } = this.store.getState().canvas;
    if (hover) {
      PixelPainterControls.placePixel(
        this.store,
        this.renderer,
        hover,
      );
    }
  }

  onWheel(event) {
    event.preventDefault();
    event.stopPropagation();
    safeBlurActiveElement(document);
    this.hotspotFlight = null;

    const { clientX, clientY, deltaY } = event;
    const origin = this.screenToWorld([clientX, clientY]);
    if (deltaY < 0) {
      this.zoom(1, origin);
    }
    if (deltaY > 0) {
      this.zoom(-1, origin);
    }
  }

  static getWantedColor(state, renderer, cell) {
    if (state.gui.holdPaint) {
      const { pencilMode } = state.canvas;
      if (pencilMode === PENCIL_MODE.HISTORY) {
        return renderer.getColorIndexOfPixel(...cell, true);
      }
      if (pencilMode === PENCIL_MODE.OVERLAY) {
        const { canvasId } = state.canvas;
        const rgb = templateLoader.getColorOfPixel(canvasId, ...cell);
        if (!rgb) {
          return null;
        }
        return state.canvas.palette.getClosestIndexOfColor(...rgb);
      }
    }
    return state.canvas.selectedColor;
  }

  screenToWorld(screenCoor) {
    return screenToWorld(
      this.renderer.view,
      this.renderer.viewscale,
      this.viewport,
      screenCoor,
    );
  }

  /*
   * set hover from screen coordinates
   * @param [x, y] screen coordinates
   * @return null if hover didn't changed,
   *         hover if it changed
   */
  setHoverFromScrrenCoor(screenCoor) {
    const { store } = this;
    const state = store.getState();
    const { hover: prevHover } = state.canvas;
    const hover = this.screenToWorld(screenCoor).map(Math.floor);
    const [x, y] = hover;

    /* out of bounds check */
    const { canvasSize } = state.canvas;
    const maxCoords = canvasSize / 2;
    if (x < -maxCoords || x >= maxCoords
      || y < -maxCoords || y >= maxCoords
    ) {
      if (prevHover) {
        store.dispatch(unsetHover());
      }
      return null;
    }

    if (!prevHover || prevHover[0] !== x || prevHover[1] !== y) {
      store.dispatch(setHover(hover));
      return hover;
    }
    return null;
  }

  onMouseMove(event) {
    event.preventDefault();

    const { clientX, clientY } = event;
    const { renderer, isClicking } = this;
    const { viewscale } = renderer;

    if (isTemplatePlacementActive()) {
      const state = this.store.getState();
      if (this.isPlacementDragging && isClicking) {
        const [worldX, worldY] = this.screenToWorld([clientX, clientY]);
        const [ox, oy] = this.placementGrabOffset;
        setPlacementOrigin(
          Math.round(worldX - ox),
          Math.round(worldY - oy),
          state.canvas.canvasSize,
        );
        return;
      }
      if (this.isPlacementPanning && isClicking) {
        const [lastPosX, lastPosY] = this.clickTapStartView;
        const deltaX = clientX - this.clickTapStartCoords[0];
        const deltaY = clientY - this.clickTapStartCoords[1];
        if (Math.abs(deltaX) >= 4 || Math.abs(deltaY) >= 4) {
          this.viewport.style.cursor = 'grabbing';
          this.renderer.updateView([
            lastPosX - (deltaX / viewscale),
            lastPosY - (deltaY / viewscale),
          ]);
        }
        return;
      }
      this.setHoverFromScrrenCoor([clientX, clientY]);
      const [worldX, worldY] = this.screenToWorld([clientX, clientY]);
      const placement = getTemplatePlacementState();
      if (!placement.pinned) {
        updatePlacementFromCursor(worldX, worldY, state.canvas.canvasSize);
        this.viewport.style.cursor = 'crosshair';
      } else {
        const hitMargin = 10 / Math.max(0.05, viewscale);
        const overTemplate = hitTestPlacementBox({
          worldX,
          worldY,
          x: placement.x,
          y: placement.y,
          width: placement.width,
          height: placement.height,
          marginWorld: hitMargin,
        });
        this.viewport.style.cursor = overTemplate ? 'grab' : 'default';
      }
      return;
    }

    if (isClicking) {
      if (this.hotspotCandidate) return;
      if (this.isShiftPanning) {
        const [startX, startY] = this.clickTapStartCoords;
        const [viewX, viewY] = this.clickTapStartView;
        const deltaX = clientX - startX;
        const deltaY = clientY - startY;
        renderer.updateView([
          viewX - deltaX / viewscale,
          viewY - deltaY / viewscale,
        ]);
        return;
      }
      if (this.isBrushDragBlocked) {
        return;
      }
      if (this.isPaintingDrag) {
        this.paintToCell(
          this.screenToWorld([clientX, clientY]).map(Math.floor),
        );
        return;
      }
      if (Date.now() < this.clickTapStartTime + 100) {
        // 100ms threshold till starting to pan
        return;
      }
      const { clickTapStartView, clickTapStartCoords } = this;
      const [lastPosX, lastPosY] = clickTapStartView;
      const deltaX = clientX - clickTapStartCoords[0];
      const deltaY = clientY - clickTapStartCoords[1];

      this.renderer.updateView([
        lastPosX - (deltaX / viewscale),
        lastPosY - (deltaY / viewscale),
      ]);
    } else {
      const hover = this.setHoverFromScrrenCoor([clientX, clientY]);
      if (!hover) {
        return;
      }
      const state = this.store.getState();
      if (!this.coolDownDelta && state.gui.holdPaint) {
        if (!(event instanceof MouseEvent) || !event.isTrusted) {
          requestBanMe(4);
          return;
        }
        /* hold paint */
        PixelPainterControls.placePixel(
          this.store,
          this.renderer,
          hover,
        );
      }
    }
  }

  onMouseOut(event) {
    if (event.relatedTarget && this.viewport.contains(event.relatedTarget)) {
      return;
    }
    const { store } = this;
    this.setCursor('default');
    store.dispatch(unsetHover());
    this.isClicking = false;
    this.isPlacementDragging = false;
    this.isPlacementPanning = false;
    this.hotspotCandidate = null;
    if (this.isShiftPanning) {
      this.renderer.storeViewInState();
    }
    this.isShiftPanning = false;
    this.isPaintingDrag = false;
    this.isBrushDragBlocked = false;
    this.lastPaintCell = null;
    this.lastPaintScale = null;
    this.lastPaintCanvasId = null;
    this.clearTabTimeout();
  }

  selectColorFromScreen(center) {
    const { renderer, store } = this;
    if (this.renderer.viewscale < 3) {
      return;
    }
    const coords = this.screenToWorld(center).map(Math.floor);
    const clrIndex = renderer.getColorIndexOfPixel(...coords);
    if (clrIndex !== null) {
      store.dispatch(selectColor(clrIndex));
    }
  }

  onAuxClick(event) {
    const { which, clientX, clientY } = event;
    // middle mouse button
    if (which !== 2) {
      return;
    }
    event.preventDefault();
    this.selectColorFromScreen([clientX, clientY]);
  }

  startHotspotFlight(target) {
    this.hotspotFlight = {
      start: Date.now(),
      from: [...this.renderer.view],
      to: [target.x, target.y, target.scale],
    };
  }

  update() {
    let time = Date.now();
    if (this.hotspotFlight) {
      const flight = this.hotspotFlight;
      const progress = Math.min(1, (time - flight.start) / 900);
      const eased = progress < 0.5
        ? 2 * progress * progress
        : 1 - ((-2 * progress + 2) ** 2) / 2;
      const [fromX, fromY, fromScale] = flight.from;
      const [toX, toY, toScale] = flight.to;
      this.renderer.updateView([
        fromX + (toX - fromX) * eased,
        fromY + (toY - fromY) * eased,
        fromScale * ((toScale / fromScale) ** eased),
      ]);
      if (progress === 1) {
        this.hotspotFlight = null;
        this.renderer.storeViewInState();
      }
      return true;
    }
    const { moveU, moveV, moveW } = this.store.getState().gui;
    const isAccelerating = (moveU || moveV || moveW);

    if (!isAccelerating) {
      this.prevTime = time;
      this.speedScalar = 0;
      return false;
    }
    // set to time since last tick, clamped so tab-switch jumps never teleport camera
    const elapsed = Math.min(100, Math.max(0, time - this.prevTime));
    this.prevTime = time;
    time = elapsed;

    this.speedScalar = Math.min(1, this.speedScalar + 0.025);

    const [x, y, scale] = this.renderer.view;

    const directionalStep = time * 0.4 / scale * this.speedScalar;
    let scaleFactor = scale >= 1.0 ? 1.0005 : 1.0003;
    scaleFactor **= moveW * this.speedScalar;

    this.renderer.updateView([
      x + directionalStep * moveU,
      y + directionalStep * moveV,
      scale * scaleFactor ** time,
    ]);

    return true;
  }
}

export default PixelPainterControls;
