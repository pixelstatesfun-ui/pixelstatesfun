"use strict";
(self["webpackChunkpixelstates"] = self["webpackChunkpixelstates"] || []).push([["region-template-generator"],{

/***/ "./src/components/windows/RegionTemplateGenerator.jsx":
/*!************************************************************!*\
  !*** ./src/components/windows/RegionTemplateGenerator.jsx ***!
  \************************************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var js_file_download__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! js-file-download */ "./node_modules/js-file-download/file-download.js");
/* harmony import */ var js_file_download__WEBPACK_IMPORTED_MODULE_1___default = /*#__PURE__*/__webpack_require__.n(js_file_download__WEBPACK_IMPORTED_MODULE_1__);
/* harmony import */ var _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! ../../utils/regionTemplateEngine.js */ "./src/utils/regionTemplateEngine.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/**
 * Country & Region 1:1 Pixel Template Generator
 * Integrated natively into the game's Template Workshop & theme system.
 */





const QUICK_SEARCH_ITEMS = [{
  query: 'Uzbekistan',
  label: 'Özbekistan'
}, {
  query: 'Türkiye',
  label: 'Türkiye'
}, {
  query: 'Samarkand',
  label: 'Semerkant'
}, {
  query: 'Sakarya',
  label: 'Sakarya'
}, {
  query: 'Azerbaijan',
  label: 'Azerbaycan'
}];
function drawPixelTextOnCtx(ctx, text, centerX, centerY, scale, fgHex) {
  const normalized = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.normalizePixelText)(text);
  if (!normalized) return;
  const charW = 5 * scale;
  const charH = 7 * scale;
  const spacing = scale;
  const totalW = normalized.length * (charW + spacing) - spacing;
  const startX = Math.round(centerX - totalW / 2);
  const startY = Math.round(centerY - charH / 2);
  const outlinePx = Math.max(1, Math.round(scale * 0.5));
  ctx.fillStyle = '#000000';
  for (let dx = -outlinePx; dx <= outlinePx; dx += 1) {
    for (let dy = -outlinePx; dy <= outlinePx; dy += 1) {
      if (dx !== 0 || dy !== 0) {
        let cx = startX + dx;
        for (const ch of normalized) {
          const glyph = _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.PIXEL_FONT_5X7[ch] || _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.PIXEL_FONT_5X7[' '];
          for (let r = 0; r < 7; r += 1) {
            for (let c = 0; c < 5; c += 1) {
              if (glyph[r][c] === '1') {
                ctx.fillRect(cx + c * scale, startY + dy + r * scale, scale, scale);
              }
            }
          }
          cx += charW + spacing;
        }
      }
    }
  }
  ctx.fillStyle = fgHex;
  let cx = startX;
  for (const ch of normalized) {
    const glyph = _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.PIXEL_FONT_5X7[ch] || _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.PIXEL_FONT_5X7[' '];
    for (let r = 0; r < 7; r += 1) {
      for (let c = 0; c < 5; c += 1) {
        if (glyph[r][c] === '1') {
          ctx.fillRect(cx + c * scale, startY + r * scale, scale, scale);
        }
      }
    }
    cx += charW + spacing;
  }
}
function tracePolygonsPath(ctx, polygons, minX, minY) {
  ctx.beginPath();
  for (const poly of polygons) {
    if (poly.outer.length >= 3) {
      ctx.moveTo(poly.outer[0][0] - minX, poly.outer[0][1] - minY);
      for (let i = 1; i < poly.outer.length; i += 1) {
        ctx.lineTo(poly.outer[i][0] - minX, poly.outer[i][1] - minY);
      }
      ctx.closePath();
    }
    for (const hole of poly.holes || []) {
      if (hole.length >= 3) {
        ctx.moveTo(hole[0][0] - minX, hole[0][1] - minY);
        for (let i = 1; i < hole.length; i += 1) {
          ctx.lineTo(hole[i][0] - minX, hole[i][1] - minY);
        }
        ctx.closePath();
      }
    }
  }
}
function createPatternCanvas(img, scale, mirror) {
  const tileW = Math.max(1, Math.round(img.width * scale));
  const tileH = Math.max(1, Math.round(img.height * scale));
  const c = document.createElement('canvas');
  c.width = mirror ? tileW * 2 : tileW;
  c.height = mirror ? tileH * 2 : tileH;
  const tCtx = c.getContext('2d');
  tCtx.imageSmoothingEnabled = false;
  if (!mirror) {
    tCtx.drawImage(img, 0, 0, tileW, tileH);
  } else {
    tCtx.drawImage(img, 0, 0, tileW, tileH);
    tCtx.save();
    tCtx.translate(tileW * 2, 0);
    tCtx.scale(-1, 1);
    tCtx.drawImage(img, 0, 0, tileW, tileH);
    tCtx.restore();
    tCtx.save();
    tCtx.translate(0, tileH * 2);
    tCtx.scale(1, -1);
    tCtx.drawImage(img, 0, 0, tileW, tileH);
    tCtx.restore();
    tCtx.save();
    tCtx.translate(tileW * 2, tileH * 2);
    tCtx.scale(-1, -1);
    tCtx.drawImage(img, 0, 0, tileW, tileH);
    tCtx.restore();
  }
  return c;
}
function PaletteSwatches({
  selectedHex,
  onSelect,
  readOnly = false
}) {
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("div", {
    className: "rtg-swatch-grid",
    children: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.REGION_GAME_PALETTE_HEX.map(hex => {
      const isSelected = !readOnly && hex.toLowerCase() === String(selectedHex || '').toLowerCase();
      if (readOnly) {
        return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
          className: "rtg-swatch rtg-swatch-readonly",
          style: {
            backgroundColor: hex
          },
          title: hex
        }, hex);
      }
      return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
        type: "button",
        className: `rtg-swatch${isSelected ? ' selected' : ''}`,
        style: {
          backgroundColor: hex
        },
        title: hex,
        "aria-label": hex,
        "aria-pressed": isSelected,
        onClick: () => onSelect(hex)
      }, hex);
    })
  });
}
function RegionTemplateGenerator() {
  // Search & GeoJSON state
  const [searchQuery, setSearchQuery] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('Uzbekistan');
  const [isSearching, setIsSearching] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [searchResults, setSearchResults] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([]);
  const [selectedResultIdx, setSelectedResultIdx] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(-1);
  const [geoDragActive, setGeoDragActive] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);

  // Main country & active boundary state
  const [selectedOsm, setSelectedOsm] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({
    type: null,
    id: null
  });
  const [mainBoundary, setMainBoundary] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({
    name: '',
    polygons: [],
    bounds: null
  });
  const [activeBoundary, setActiveBoundary] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({
    name: '',
    polygons: [],
    bounds: null,
    isIsolated: false
  });

  // Overpass internal sub-regions
  const [adminLevel, setAdminLevel] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('4');
  const [isFetchingSubRegions, setIsFetchingSubRegions] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [subRegions, setSubRegions] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([]);
  const [highlightedSubRegionId, setHighlightedSubRegionId] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [showInternalBorders, setShowInternalBorders] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(true);
  const [showInternalNames, setShowInternalNames] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [internalBorderWidth, setInternalBorderWidth] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(2);
  const [internalBorderColor, setInternalBorderColor] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('#ffffff');

  // Pattern & fill
  const [patternImage, setPatternImage] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [patternDragActive, setPatternDragActive] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [patternScale, setPatternScale] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(1.0);
  const [mirrorTile, setMirrorTile] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [solidColor, setSolidColor] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('#0083c7');
  const [outerBorderWidth, setOuterBorderWidth] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(3);
  const [outerBorderColor, setOuterBorderColor] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('#000000');

  // Quantization & dithering
  const [useDither, setUseDither] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(true);

  // 5x7 Pixel text overlay
  const [customText, setCustomText] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('discord.gg/pixelstates');
  const [textScale, setTextScale] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(5);
  const [textX, setTextX] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(50);
  const [textY, setTextY] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(50);
  const [textColor, setTextColor] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('#fff889');

  // Rendering, progress & UI feedback
  const [isProcessing, setIsProcessing] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [progress, setProgress] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({
    visible: false,
    percent: 0,
    label: ''
  });
  const [hasRendered, setHasRendered] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [opaqueCount, setOpaqueCount] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [statusText, setStatusText] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(() => "Ba\u015Flamak i\xE7in bir \xFClke veya b\xF6lge aray\u0131n.");
  const [notice, setNotice] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [copiedCoords, setCopiedCoords] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);

  // Preview pan & zoom
  const [viewTransform, setViewTransform] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)({
    zoom: 1,
    panX: 0,
    panY: 0
  });
  const [isPanning, setIsPanning] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const viewportRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  const previewCanvasRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  const patternInputRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  const mountedRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(true);
  const renderTokenRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(0);
  const noticeTimerRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  const copyTimerRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  const progressHideTimerRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  const panStateRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)({
    dragging: false,
    startX: 0,
    startY: 0
  });

  // Keep latest config accessible for async triggers without stale closures
  const latestRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)({
    activeBoundary,
    subRegions,
    highlightedSubRegionId,
    showInternalBorders,
    showInternalNames,
    internalBorderWidth,
    internalBorderColor,
    patternImage,
    patternScale,
    mirrorTile,
    solidColor,
    outerBorderWidth,
    outerBorderColor,
    useDither,
    customText,
    textScale,
    textX,
    textY,
    textColor
  });
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    latestRef.current = {
      activeBoundary,
      subRegions,
      highlightedSubRegionId,
      showInternalBorders,
      showInternalNames,
      internalBorderWidth,
      internalBorderColor,
      patternImage,
      patternScale,
      mirrorTile,
      solidColor,
      outerBorderWidth,
      outerBorderColor,
      useDither,
      customText,
      textScale,
      textX,
      textY,
      textColor
    };
  });
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      renderTokenRef.current += 1;
      clearTimeout(noticeTimerRef.current);
      clearTimeout(copyTimerRef.current);
      clearTimeout(progressHideTimerRef.current);
    };
  }, []);
  const showNotice = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)((message, type = 'info') => {
    if (!mountedRef.current) return;
    setNotice({
      message,
      type
    });
    clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setNotice(null);
    }, 4500);
  }, []);
  const fitCanvasToViewport = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)((boundsOverride = null) => {
    const bounds = boundsOverride || latestRef.current.activeBoundary.bounds;
    const vp = viewportRef.current;
    if (!bounds || !vp) return;
    const vw = Math.max(120, vp.clientWidth - 40);
    const vh = Math.max(120, vp.clientHeight - 40);
    const scale = Math.min(vw / bounds.width, vh / bounds.height, 1);
    setViewTransform({
      zoom: Math.max(0.05, scale),
      panX: 0,
      panY: 0
    });
  }, []);
  const generateTemplate = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async (overrides = {}) => {
    const cfg = {
      ...latestRef.current,
      ...overrides
    };
    const {
      activeBoundary: active,
      subRegions: subs,
      highlightedSubRegionId: hlId,
      showInternalBorders: drawIntBorders,
      showInternalNames: drawIntNames,
      internalBorderWidth: intWidth,
      internalBorderColor: intColor,
      patternImage: patImg,
      patternScale: patScale,
      mirrorTile: patMirror,
      solidColor: fillCol,
      outerBorderWidth: outerW,
      outerBorderColor: outerCol,
      useDither: ditherEnabled,
      customText: textVal,
      textScale: tScale,
      textX: tX,
      textY: tY,
      textColor: tCol
    } = cfg;
    if (!active || !active.bounds) return;
    renderTokenRef.current += 1;
    const token = renderTokenRef.current;
    clearTimeout(progressHideTimerRef.current);
    setIsProcessing(true);
    setProgress({
      visible: true,
      percent: 5,
      label: "Maske ve desen haz\u0131rlan\u0131yor..."
    });
    try {
      const {
        minX,
        minY,
        width,
        height
      } = active.bounds;
      await new Promise(resolve => {
        setTimeout(resolve, 10);
      });
      if (!mountedRef.current || token !== renderTokenRef.current) return;

      // 1. Polygon mask canvas
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = width;
      maskCanvas.height = height;
      const mCtx = maskCanvas.getContext('2d', {
        willReadFrequently: true
      });
      mCtx.clearRect(0, 0, width, height);
      tracePolygonsPath(mCtx, active.polygons, minX, minY);
      mCtx.fillStyle = '#ffffff';
      mCtx.fill('evenodd');
      const maskData = mCtx.getImageData(0, 0, width, height).data;

      // 2. Main render canvas
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', {
        willReadFrequently: true
      });
      ctx.clearRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = false;
      ctx.save();
      tracePolygonsPath(ctx, active.polygons, minX, minY);
      ctx.clip('evenodd');

      // Pattern or solid fill
      if (patImg) {
        const tileCanvas = createPatternCanvas(patImg, Number(patScale) || 1.0, Boolean(patMirror));
        ctx.fillStyle = ctx.createPattern(tileCanvas, 'repeat');
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.fillStyle = fillCol;
        ctx.fillRect(0, 0, width, height);
      }

      // Highlighted sub-region fill overlay
      if (!active.isIsolated && hlId !== null) {
        const hlReg = subs.find(r => r.id === hlId);
        if (hlReg && hlReg.rings.length > 0) {
          ctx.save();
          const hlPolys = hlReg.rings.map(r => ({
            outer: r,
            holes: []
          }));
          tracePolygonsPath(ctx, hlPolys, minX, minY);
          ctx.fillStyle = 'rgba(255, 248, 137, 0.45)';
          ctx.fill('evenodd');
          ctx.restore();
        }
      }

      // Internal administrative borders
      if (!active.isIsolated && subs.length > 0 && drawIntBorders) {
        const parsedIntWidth = parseInt(intWidth, 10) || 2;
        ctx.strokeStyle = intColor;
        ctx.lineWidth = parsedIntWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (const reg of subs) {
          for (const way of reg.ways) {
            if (way.length >= 2) {
              ctx.moveTo(way[0][0] - minX, way[0][1] - minY);
              for (let i = 1; i < way.length; i += 1) {
                ctx.lineTo(way[i][0] - minX, way[i][1] - minY);
              }
            }
          }
        }
        ctx.stroke();
        if (hlId !== null) {
          const hlReg = subs.find(r => r.id === hlId);
          if (hlReg) {
            ctx.strokeStyle = '#fff889';
            ctx.lineWidth = parsedIntWidth + 2;
            ctx.beginPath();
            for (const way of hlReg.ways) {
              if (way.length >= 2) {
                ctx.moveTo(way[0][0] - minX, way[0][1] - minY);
                for (let i = 1; i < way.length; i += 1) {
                  ctx.lineTo(way[i][0] - minX, way[i][1] - minY);
                }
              }
            }
            ctx.stroke();
          }
        }
      }

      // Internal sub-region names (5x7 pixel font)
      if (!active.isIsolated && subs.length > 0 && drawIntNames) {
        const labelScale = Math.max(1, Math.min(3, Math.round(width / 1200)));
        for (const reg of subs) {
          const cx = reg.center[0] - minX;
          const cy = reg.center[1] - minY;
          drawPixelTextOnCtx(ctx, reg.name, cx, cy, labelScale, '#ffffff');
        }
      }

      // Custom 5x7 pixel text overlay
      if (String(textVal || '').trim()) {
        const parsedScale = parseInt(tScale, 10) || 5;
        const tx = Math.round((parseInt(tX, 10) || 0) / 100 * width);
        const ty = Math.round((parseInt(tY, 10) || 0) / 100 * height);
        drawPixelTextOnCtx(ctx, textVal, tx, ty, parsedScale, tCol);
      }

      // Outer border stroke
      const parsedOuterW = parseInt(outerW, 10) || 0;
      if (parsedOuterW > 0) {
        tracePolygonsPath(ctx, active.polygons, minX, minY);
        ctx.strokeStyle = outerCol;
        ctx.lineWidth = parsedOuterW * 2;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
      ctx.restore();

      // 3. 30-color game palette quantization + Floyd-Steinberg dithering
      setProgress({
        visible: true,
        percent: 20,
        label: "30 renkli oyun paletine kilitleniyor..."
      });
      const imgData = ctx.getImageData(0, 0, width, height);
      const {
        data
      } = imgData;
      let totalOpaque = 0;
      let errCurrR = null;
      let errCurrG = null;
      let errCurrB = null;
      let errNextR = null;
      let errNextG = null;
      let errNextB = null;
      if (ditherEnabled) {
        errCurrR = new Float32Array(width + 2);
        errCurrG = new Float32Array(width + 2);
        errCurrB = new Float32Array(width + 2);
        errNextR = new Float32Array(width + 2);
        errNextG = new Float32Array(width + 2);
        errNextB = new Float32Array(width + 2);
      }
      const CHUNK_ROWS = 80;
      const runChunks = () => new Promise(resolve => {
        let currentY = 0;
        const step = () => {
          if (!mountedRef.current || token !== renderTokenRef.current) {
            resolve(false);
            return;
          }
          const endY = Math.min(height, currentY + CHUNK_ROWS);
          for (let y = currentY; y < endY; y += 1) {
            totalOpaque += (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.quantizeAndDitherRow)({
              data,
              maskData,
              width,
              y,
              useDither: ditherEnabled,
              errCurrR,
              errCurrG,
              errCurrB,
              errNextR,
              errNextG,
              errNextB
            });
            if (ditherEnabled) {
              [errCurrR, errNextR] = [errNextR, errCurrR];
              [errCurrG, errNextG] = [errNextG, errCurrG];
              [errCurrB, errNextB] = [errNextB, errCurrB];
              errNextR.fill(0);
              errNextG.fill(0);
              errNextB.fill(0);
            }
          }
          currentY = endY;
          if (currentY >= height) {
            resolve(true);
            return;
          }
          setProgress({
            visible: true,
            percent: 20 + currentY / height * 78,
            label: "30 renkli oyun paletine kilitleniyor..."
          });
          setTimeout(step, 0);
        };
        step();
      });
      const completed = await runChunks();
      if (!completed || !mountedRef.current || token !== renderTokenRef.current) {
        return;
      }
      ctx.putImageData(imgData, 0, 0);
      setProgress({
        visible: true,
        percent: 100,
        label: "Tamamland\u0131!"
      });
      setOpaqueCount(totalOpaque);
      setHasRendered(true);
      setStatusText(`${active.name} • ${width}×${height} px • Anchor: X=${minX}, Y=${minY}`);
      fitCanvasToViewport(active.bounds);
      progressHideTimerRef.current = setTimeout(() => {
        if (mountedRef.current && token === renderTokenRef.current) {
          setProgress(prev => ({
            ...prev,
            visible: false
          }));
        }
      }, 1200);
    } catch (err) {
      if (mountedRef.current && token === renderTokenRef.current) {
        showNotice(`${"\u015Eablon olu\u015Fturulurken hata olu\u015Ftu:"} ${err.message || ''}`, 'error');
        setProgress(prev => ({
          ...prev,
          visible: false
        }));
      }
    } finally {
      if (mountedRef.current && token === renderTokenRef.current) {
        setIsProcessing(false);
      }
    }
  }, [fitCanvasToViewport, showNotice]);
  const applyActiveBoundary = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)((name, polygons, isIsolated = false) => {
    const bounds = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.computePolygonBounds)(polygons);
    if (bounds.width <= 0 || bounds.height <= 0 || !Number.isFinite(bounds.width)) {
      throw new Error("S\u0131n\u0131r koordinatlar\u0131 hesaplanamad\u0131.");
    }
    const nextActive = {
      name,
      polygons,
      bounds,
      isIsolated
    };
    setActiveBoundary(nextActive);
    if (bounds.width * bounds.height > 45_000_000) {
      const areaW = bounds.width;
      const areaH = bounds.height;
      showNotice(`Uyarı: Seçilen alan çok geniş (${areaW}×${areaH} px). İşlem birkaç saniye sürebilir.`, 'warn');
    }
    return nextActive;
  }, [showNotice]);
  const loadFeatureAsMain = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)((feature, fallbackName = 'region') => {
    const polygons = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.extractPolygonsFromGeometry)(feature.geometry);
    const props = feature.properties || {};
    const name = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.getFeatureDisplayName)(feature, fallbackName);
    const bounds = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.computePolygonBounds)(polygons);
    setMainBoundary({
      name,
      polygons,
      bounds
    });
    setSelectedOsm({
      type: props.osm_type || null,
      id: props.osm_id ? Number(props.osm_id) : null
    });
    setSubRegions([]);
    setHighlightedSubRegionId(null);
    const nextActive = applyActiveBoundary(name, polygons, false);
    return {
      name,
      nextActive
    };
  }, [applyActiveBoundary]);
  const selectSearchResult = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async (idx, resultsList = null) => {
    const list = resultsList || searchResults;
    const feat = list[idx];
    if (!feat) return;
    setSelectedResultIdx(idx);
    try {
      const {
        name,
        nextActive
      } = loadFeatureAsMain(feat);
      showNotice(`${name} sınırı seçildi.`, 'success');
      await generateTemplate({
        activeBoundary: nextActive,
        subRegions: [],
        highlightedSubRegionId: null
      });
    } catch (err) {
      showNotice(err.message || "S\u0131n\u0131r y\xFCklenemedi.", 'error');
    }
  }, [searchResults, loadFeatureAsMain, showNotice, generateTemplate]);
  const searchNominatim = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async queryInput => {
    const clean = String(queryInput || '').trim();
    if (!clean) {
      showNotice("L\xFCtfen bir \xFClke veya b\xF6lge ad\u0131 yaz\u0131n.", 'warn');
      return;
    }
    setIsSearching(true);
    setStatusText(`OpenStreetMap üzerinde "${clean}" aranıyor...`);
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(clean)}&polygon_geojson=1&format=geojson&limit=5`;
      const resp = await fetch(url, {
        headers: {
          Accept: 'application/json'
        }
      });
      if (resp.status === 429) {
        throw new Error("OpenStreetMap istek limiti a\u015F\u0131ld\u0131. L\xFCtfen birka\xE7 saniye bekleyip tekrar deneyin.");
      }
      if (!resp.ok) {
        const statusCode = resp.status;
        throw new Error(`Nominatim sunucu hatası (${statusCode}).`);
      }
      const data = await resp.json();
      const validFeatures = (data.features || []).filter(f => f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'));
      if (!validFeatures.length) {
        throw new Error(`"${clean}" için poligon sınırı bulunamadı. Farklı bir yazım deneyin.`);
      }
      if (!mountedRef.current) return;
      setSearchResults(validFeatures);
      await selectSearchResult(0, validFeatures);
    } catch (err) {
      if (mountedRef.current) {
        showNotice(err.message || "Arama ba\u015Far\u0131s\u0131z oldu.", 'error');
        setStatusText("Arama ba\u015Far\u0131s\u0131z oldu.");
      }
    } finally {
      if (mountedRef.current) {
        setIsSearching(false);
      }
    }
  }, [selectSearchResult, showNotice]);
  const fetchInternalSubRegions = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async () => {
    if (selectedOsm.type !== 'relation' || !Number.isFinite(selectedOsm.id)) {
      showNotice("\u0130\xE7 s\u0131n\u0131rlar\u0131 \xE7ekmek i\xE7in \xF6nce OpenStreetMap aramas\u0131ndan bir \xFClke/b\xF6lge se\xE7in.", 'warn');
      return;
    }
    const query = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.buildOverpassSubRegionQuery)(selectedOsm.id, adminLevel);
    setIsFetchingSubRegions(true);
    setStatusText(`Overpass API'den seviye ${adminLevel} iç bölge sınırları çekiliyor...`);
    try {
      const resp = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
        },
        body: `data=${encodeURIComponent(query)}`
      });
      if (resp.status === 429) {
        throw new Error("Overpass API \u015Fu an yo\u011Fun (429). 10-15 saniye bekleyip tekrar deneyin.");
      }
      if (resp.status === 504) {
        throw new Error("Overpass API zaman a\u015F\u0131m\u0131na u\u011Frad\u0131 (504). Daha k\xFC\xE7\xFCk bir seviye veya tekrar deneyin.");
      }
      if (!resp.ok) {
        const statusCode = resp.status;
        throw new Error(`Overpass API hatası (${statusCode}).`);
      }
      const data = await resp.json();
      const parsedRegions = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.parseOverpassSubRegions)(data.elements || []);
      if (!mountedRef.current) return;
      if (!parsedRegions.length) {
        showNotice(`Seviye ${adminLevel} için alt bölge bulunamadı. Farklı bir yönetim seviyesi (4, 5 veya 6) deneyin.`, 'warn');
        setStatusText(`Seviye ${adminLevel} alt bölge bulunamadı.`);
        return;
      }
      setSubRegions(parsedRegions);
      setHighlightedSubRegionId(null);
      const regionCount = parsedRegions.length;
      showNotice(`${regionCount} adet iç bölge sınırı yüklendi!`, 'success');
      await generateTemplate({
        subRegions: parsedRegions,
        highlightedSubRegionId: null
      });
    } catch (err) {
      if (mountedRef.current) {
        showNotice(err.message || "Overpass iste\u011Fi ba\u015Far\u0131s\u0131z oldu.", 'error');
        setStatusText("\u0130\xE7 s\u0131n\u0131rlar al\u0131namad\u0131.");
      }
    } finally {
      if (mountedRef.current) {
        setIsFetchingSubRegions(false);
      }
    }
  }, [selectedOsm, adminLevel, showNotice, generateTemplate]);
  const handleGeoJSONFile = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(file => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async ev => {
      try {
        const data = JSON.parse(ev.target.result);
        const feat = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.extractGeoJsonFeature)(data);
        const baseName = file.name.replace(/\.(geo)?json$/i, '');
        const {
          name,
          nextActive
        } = loadFeatureAsMain(feat, baseName);
        setSearchResults([]);
        setSelectedResultIdx(-1);
        showNotice(`Yerel GeoJSON yüklendi: ${name}`, 'success');
        await generateTemplate({
          activeBoundary: nextActive,
          subRegions: [],
          highlightedSubRegionId: null
        });
      } catch (err) {
        showNotice(`${"GeoJSON okunamad\u0131:"} ${err.message || ''}`, 'error');
      }
    };
    reader.readAsText(file);
  }, [loadFeatureAsMain, showNotice, generateTemplate]);
  const handlePatternFile = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(file => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        if (!mountedRef.current) return;
        setPatternImage(img);
        const imgW = img.width;
        const imgH = img.height;
        showNotice(`Desen yüklendi (${imgW}×${imgH} px).`, 'success');
        if (latestRef.current.activeBoundary.bounds) {
          generateTemplate({
            patternImage: img
          });
        }
      };
      img.onerror = () => showNotice("G\xF6rsel y\xFCklenemedi.", 'error');
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }, [showNotice, generateTemplate]);
  const handleCopyCoords = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
    const {
      bounds
    } = activeBoundary;
    if (!bounds) return;
    const text = `${bounds.minX}, ${bounds.minY}`;
    const onSuccess = () => {
      const anchorX = bounds.minX;
      const anchorY = bounds.minY;
      setCopiedCoords(true);
      showNotice(`Koordinat kopyalandı: X=${anchorX}, Y=${anchorY}`, 'success');
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setCopiedCoords(false);
      }, 1800);
    };
    const fallbackCopy = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        onSuccess();
      } catch {
        showNotice("Kopyalama ba\u015Far\u0131s\u0131z oldu.", 'error');
      } finally {
        ta.remove();
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onSuccess).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  }, [activeBoundary, showNotice]);
  const handleDownloadPng = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
    const canvas = previewCanvasRef.current;
    if (!hasRendered || !activeBoundary.bounds || !canvas) return;
    const filename = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.buildSafeTemplateFilename)(activeBoundary.name, activeBoundary.bounds.minX, activeBoundary.bounds.minY);
    canvas.toBlob(blob => {
      if (!blob) {
        showNotice("PNG olu\u015Fturulamad\u0131.", 'error');
        return;
      }
      js_file_download__WEBPACK_IMPORTED_MODULE_1___default()(blob, filename);
      showNotice(`İndirildi: ${filename}`, 'success');
    }, 'image/png');
  }, [hasRendered, activeBoundary, showNotice]);

  // Global mousemove / mouseup listeners for smooth panning
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    const onMouseMove = e => {
      if (!panStateRef.current.dragging) return;
      const nextPanX = e.clientX - panStateRef.current.startX;
      const nextPanY = e.clientY - panStateRef.current.startY;
      setViewTransform(prev => ({
        ...prev,
        panX: nextPanX,
        panY: nextPanY
      }));
    };
    const onMouseUp = () => {
      if (panStateRef.current.dragging) {
        panStateRef.current.dragging = false;
        setIsPanning(false);
      }
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);
  const canFetchSubRegions = selectedOsm.type === 'relation' && Number.isFinite(selectedOsm.id) && !isFetchingSubRegions;
  const {
    bounds
  } = activeBoundary;
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
    className: "rtg-root",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
      className: "rtg-header",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
        className: "rtg-title-group",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("h3", {
          className: "rtg-title",
          children: "\xDClke & B\xF6lge \u015Eablon \xDCretici"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("p", {
          className: "rtg-subtitle",
          children: "65536\xD765536 Web Mercator \u2022 1:1 Piksel \u2022 Overpass \u0130\xE7 S\u0131n\u0131rlar \u2022 30 Renk Paleti"
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
        className: "rtg-metrics-bar",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
          className: "rtg-metric",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("span", {
            className: "rtg-metric-label",
            children: ["Anchor", ":"]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("strong", {
            className: "rtg-metric-val rtg-accent-text",
            children: bounds ? `X: ${bounds.minX}, Y: ${bounds.minY}` : '—'
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
          className: "rtg-metric",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("span", {
            className: "rtg-metric-label",
            children: ["Boyut", ":"]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("strong", {
            className: "rtg-metric-val",
            children: bounds ? `${bounds.width} × ${bounds.height} px` : '—'
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
          className: "rtg-metric",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("span", {
            className: "rtg-metric-label",
            children: ["Opak Piksel", ":"]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("strong", {
            className: "rtg-metric-val",
            children: opaqueCount !== null ? opaqueCount.toLocaleString() : '—'
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
          className: "rtg-metric",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("span", {
            className: "rtg-metric-label",
            children: ["Alt B\xF6lge", ":"]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("strong", {
            className: "rtg-metric-val",
            children: subRegions.length
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
          type: "button",
          className: "rtg-btn rtg-btn-compact",
          disabled: !bounds,
          onClick: handleCopyCoords,
          title: "Anchor X, Y koordinat\u0131n\u0131 kopyala",
          children: copiedCoords ? "Kopyaland\u0131!" : "Koordinat\u0131 Kopyala"
        })]
      })]
    }), notice && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("div", {
      className: `rtg-notice rtg-notice-${notice.type}`,
      role: "status",
      children: notice.message
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
      className: "rtg-layout",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
        className: "rtg-sidebar",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("section", {
          className: "rtg-card",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-card-head",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("h4", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                className: "rtg-step-badge",
                children: "1"
              }), "\xDClke / B\xF6lge Ara (OpenStreetMap)"]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
              className: "rtg-meta-tag",
              children: bounds ? `${activeBoundary.polygons.length} ${"poligon"} • ${bounds.totalPoints.toLocaleString()} ${"nokta"}` : "Se\xE7ilmedi"
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-search-row",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
              type: "text",
              className: "rtg-input",
              value: searchQuery,
              placeholder: "\xD6rn: Uzbekistan, T\xFCrkiye, Samarkand, Sakarya...",
              onInput: e => setSearchQuery(e.target.value),
              onKeyDown: e => {
                if (e.key === 'Enter') searchNominatim(searchQuery);
              }
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-primary",
              disabled: isSearching,
              onClick: () => searchNominatim(searchQuery),
              children: isSearching ? "Aran\u0131yor..." : "Ara"
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("div", {
            className: "rtg-quick-chips",
            children: QUICK_SEARCH_ITEMS.map(item => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
              type: "button",
              className: "rtg-chip-btn",
              disabled: isSearching,
              onClick: () => {
                setSearchQuery(item.query);
                searchNominatim(item.query);
              },
              children: item.label
            }, item.query))
          }), searchResults.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-results-wrap",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("div", {
              className: "rtg-field-hint",
              children: "E\u015Fle\u015Fen S\u0131n\u0131rlar (se\xE7mek i\xE7in t\u0131klay\u0131n):"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("div", {
              className: "rtg-results-list",
              children: searchResults.map((feat, idx) => {
                const p = feat.properties || {};
                const displayName = p.display_name || p.name || `#${idx + 1}`;
                const osmBadge = p.osm_type && p.osm_id ? `${p.osm_type}/${p.osm_id}` : 'geojson';
                const isSelected = idx === selectedResultIdx;
                return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("button", {
                  type: "button",
                  className: `rtg-result-item${isSelected ? ' active' : ''}`,
                  onClick: () => selectSearchResult(idx),
                  children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                    className: "rtg-result-name",
                    children: displayName
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                    className: "rtg-result-badge",
                    children: osmBadge
                  })]
                }, `${osmBadge}-${idx}`);
              })
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: `rtg-dropzone${geoDragActive ? ' drag-active' : ''}`,
            onDragOver: e => {
              e.preventDefault();
              setGeoDragActive(true);
            },
            onDragLeave: () => setGeoDragActive(false),
            onDrop: e => {
              e.preventDefault();
              setGeoDragActive(false);
              if (e.dataTransfer.files?.length) {
                handleGeoJSONFile(e.dataTransfer.files[0]);
              }
            },
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("label", {
              className: "rtg-field-label",
              children: "Yedek: Yerel GeoJSON S\xFCr\xFCkle-B\u0131rak veya Se\xE7"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
              type: "file",
              className: "rtg-file-input",
              accept: ".geojson,.json,application/geo+json,application/json",
              onChange: e => handleGeoJSONFile(e.target.files?.[0])
            })]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("section", {
          className: "rtg-card",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-card-head",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("h4", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                className: "rtg-step-badge",
                children: "2"
              }), "\u0130\xE7 B\xF6lge S\u0131n\u0131rlar\u0131"]
            }), activeBoundary.isIsolated && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-warn rtg-btn-xs",
              onClick: () => {
                if (!mainBoundary.polygons.length) return;
                const nextActive = applyActiveBoundary(mainBoundary.name, mainBoundary.polygons, false);
                const mainName = mainBoundary.name;
                showNotice(`Ana sınıra dönüldü: ${mainName}`, 'info');
                generateTemplate({
                  activeBoundary: nextActive
                });
              },
              children: "Ana \xDClkeye D\xF6n"
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-two-col",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("select", {
              className: "rtg-select",
              value: adminLevel,
              onChange: e => setAdminLevel(e.target.value),
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("option", {
                value: "4",
                children: "Seviye 4 (\u0130l / Eyalet / Vilayet)"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("option", {
                value: "5",
                children: "Seviye 5 (B\xF6lge / Alt Eyalet)"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("option", {
                value: "6",
                children: "Seviye 6 (\u0130l\xE7e / Alt B\xF6lge)"
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-secondary",
              disabled: !canFetchSubRegions,
              title: selectedOsm.type === 'relation' && Number.isFinite(selectedOsm.id) ? `OSM Relation ID: ${selectedOsm.id}` : "\u0130\xE7 s\u0131n\u0131rlar i\xE7in OpenStreetMap aramas\u0131ndan bir relation se\xE7in.",
              onClick: fetchInternalSubRegions,
              children: isFetchingSubRegions ? "Overpass Bekleniyor..." : "\u0130\xE7 S\u0131n\u0131rlar\u0131 Getir (Overpass)"
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-divider-block",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-check-row",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("label", {
                className: "rtg-check-label",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
                  type: "checkbox",
                  checked: showInternalBorders,
                  onChange: e => setShowInternalBorders(e.target.checked)
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                  children: "\u0130\xE7 S\u0131n\u0131rlar\u0131 G\xF6ster"
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("label", {
                className: "rtg-check-label",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
                  type: "checkbox",
                  checked: showInternalNames,
                  onChange: e => setShowInternalNames(e.target.checked)
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                  children: "B\xF6lge \u0130simlerini Yaz (5\xD77)"
                })]
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-slider-group",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                  children: "\u0130\xE7 S\u0131n\u0131r Kal\u0131nl\u0131\u011F\u0131"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("span", {
                  className: "rtg-mono",
                  children: [internalBorderWidth, " px"]
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
                type: "range",
                min: "1",
                max: "6",
                step: "1",
                value: internalBorderWidth,
                onInput: e => setInternalBorderWidth(Number(e.target.value))
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-palette-block",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                  children: "\u0130\xE7 S\u0131n\u0131r Rengi"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                  className: "rtg-mono",
                  children: internalBorderColor
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)(PaletteSwatches, {
                selectedHex: internalBorderColor,
                onSelect: setInternalBorderColor
              })]
            })]
          }), subRegions.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-divider-block",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-slider-head",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("strong", {
                children: ["Alt B\xF6lge", " (", subRegions.length, ")"]
              }), highlightedSubRegionId !== null && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
                type: "button",
                className: "rtg-link-btn",
                onClick: () => {
                  setHighlightedSubRegionId(null);
                  generateTemplate({
                    highlightedSubRegionId: null
                  });
                },
                children: "Vurguyu Temizle"
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("div", {
              className: "rtg-subregion-list",
              children: subRegions.map(reg => {
                const isHighlighted = highlightedSubRegionId === reg.id;
                return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
                  className: `rtg-subregion-row${isHighlighted ? ' highlighted' : ''}`,
                  children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                    className: "rtg-subregion-name",
                    title: reg.name,
                    children: reg.name
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
                    className: "rtg-subregion-actions",
                    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
                      type: "button",
                      className: `rtg-btn rtg-btn-xs${isHighlighted ? ' rtg-btn-primary' : ''}`,
                      onClick: () => {
                        const nextHl = isHighlighted ? null : reg.id;
                        setHighlightedSubRegionId(nextHl);
                        generateTemplate({
                          highlightedSubRegionId: nextHl
                        });
                      },
                      children: isHighlighted ? "Vurgulu" : "Vurgula"
                    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
                      type: "button",
                      className: "rtg-btn rtg-btn-xs rtg-btn-secondary",
                      onClick: () => {
                        const polys = reg.rings.map(r => ({
                          outer: r,
                          holes: []
                        }));
                        if (!polys.length) {
                          showNotice("Bu b\xF6lge i\xE7in kapal\u0131 poligon olu\u015Fturulamad\u0131.", 'warn');
                          return;
                        }
                        setHighlightedSubRegionId(null);
                        const nextActive = applyActiveBoundary(reg.name, polys, true);
                        const regName = reg.name;
                        showNotice(`"${regName}" tek başına şablon olarak izole edildi.`, 'info');
                        generateTemplate({
                          activeBoundary: nextActive,
                          highlightedSubRegionId: null
                        });
                      },
                      children: "\u0130zole Et"
                    })]
                  })]
                }, reg.id);
              })
            })]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("section", {
          className: "rtg-card",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-card-head",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("h4", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                className: "rtg-step-badge",
                children: "3"
              }), "Desen & Dolgu Ayarlar\u0131"]
            }), patternImage && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
              type: "button",
              className: "rtg-link-btn rtg-danger-link",
              onClick: () => {
                setPatternImage(null);
                if (patternInputRef.current) {
                  patternInputRef.current.value = '';
                }
                showNotice("Desen kald\u0131r\u0131ld\u0131, d\xFCz dolgu rengine ge\xE7ildi.", 'info');
                if (activeBoundary.bounds) {
                  generateTemplate({
                    patternImage: null
                  });
                }
              },
              children: "Deseni Kald\u0131r"
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: `rtg-dropzone${patternDragActive ? ' drag-active' : ''}`,
            onDragOver: e => {
              e.preventDefault();
              setPatternDragActive(true);
            },
            onDragLeave: () => setPatternDragActive(false),
            onDrop: e => {
              e.preventDefault();
              setPatternDragActive(false);
              if (e.dataTransfer.files?.length) {
                handlePatternFile(e.dataTransfer.files[0]);
              }
            },
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("label", {
              className: "rtg-field-label",
              children: "Kendi Desen G\xF6rselini Y\xFCkle veya S\xFCr\xFCkle (PNG/JPG/WebP)"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
              ref: patternInputRef,
              type: "file",
              className: "rtg-file-input",
              accept: "image/png,image/jpeg,image/webp",
              onChange: e => handlePatternFile(e.target.files?.[0])
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-slider-group",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-slider-head",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                children: "Desen \xD6l\xE7e\u011Fi (Nearest-Neighbor)"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("span", {
                className: "rtg-mono",
                children: [patternScale.toFixed(2), "x"]
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
              type: "range",
              min: "0.25",
              max: "4.0",
              step: "0.25",
              value: patternScale,
              onInput: e => setPatternScale(parseFloat(e.target.value))
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("label", {
            className: "rtg-check-label",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
              type: "checkbox",
              checked: mirrorTile,
              onChange: e => setMirrorTile(e.target.checked)
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
              children: "Kesintisiz 2\xD72 Aynal\u0131 D\xF6\u015Feme (Seamless Mirror)"
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-divider-block",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-slider-head",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                children: "D\xFCz Dolgu Rengi (desen yoksa)"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                className: "rtg-mono",
                children: solidColor
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)(PaletteSwatches, {
              selectedHex: solidColor,
              onSelect: setSolidColor
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-divider-block",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-slider-group",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                  children: "D\u0131\u015F S\u0131n\u0131r Kal\u0131nl\u0131\u011F\u0131"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("span", {
                  className: "rtg-mono",
                  children: [outerBorderWidth, " px"]
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
                type: "range",
                min: "0",
                max: "8",
                step: "1",
                value: outerBorderWidth,
                onInput: e => setOuterBorderWidth(Number(e.target.value))
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-palette-block",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                  children: "D\u0131\u015F S\u0131n\u0131r Rengi"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                  className: "rtg-mono",
                  children: outerBorderColor
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)(PaletteSwatches, {
                selectedHex: outerBorderColor,
                onSelect: setOuterBorderColor
              })]
            })]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("section", {
          className: "rtg-card",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-card-head",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("h4", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                className: "rtg-step-badge",
                children: "4"
              }), "30 Renkli Oyun Paleti"]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
              className: "rtg-locked-badge",
              children: "%100 Kilitli"
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)(PaletteSwatches, {
            readOnly: true
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("label", {
            className: "rtg-dither-box",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("div", {
                className: "rtg-dither-title",
                children: "Floyd-Steinberg Dithering"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("div", {
                className: "rtg-field-hint",
                children: "Renk ge\xE7i\u015Flerini noktal\u0131 dokuyla yumu\u015Fat\u0131r"
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
              type: "checkbox",
              checked: useDither,
              onChange: e => setUseDither(e.target.checked)
            })]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("section", {
          className: "rtg-card",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("div", {
            className: "rtg-card-head",
            children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("h4", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                className: "rtg-step-badge",
                children: "5"
              }), "5\xD77 Piksel Metin Katman\u0131"]
            })
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
            type: "text",
            className: "rtg-input rtg-mono",
            value: customText,
            placeholder: "Metin yaz\u0131n (bo\u015F b\u0131rak\u0131labilir)",
            onInput: e => setCustomText(e.target.value)
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-three-col",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-slider-group",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                  children: "\xD6l\xE7ek"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                  className: "rtg-mono",
                  children: textScale
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
                type: "range",
                min: "1",
                max: "14",
                step: "1",
                value: textScale,
                onInput: e => setTextScale(Number(e.target.value))
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-slider-group",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                  children: "X (%)"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("span", {
                  className: "rtg-mono",
                  children: [textX, "%"]
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
                type: "range",
                min: "0",
                max: "100",
                step: "1",
                value: textX,
                onInput: e => setTextX(Number(e.target.value))
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-slider-group",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                  children: "Y (%)"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("span", {
                  className: "rtg-mono",
                  children: [textY, "%"]
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("input", {
                type: "range",
                min: "0",
                max: "100",
                step: "1",
                value: textY,
                onInput: e => setTextY(Number(e.target.value))
              })]
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-palette-block",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-slider-head",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                children: "Metin Rengi"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                className: "rtg-mono",
                children: textColor
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)(PaletteSwatches, {
              selectedHex: textColor,
              onSelect: setTextColor
            })]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
          className: "rtg-actions-footer",
          children: [progress.visible && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-progress-wrap",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
              className: "rtg-slider-head",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
                className: "rtg-accent-text",
                children: progress.label
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("span", {
                className: "rtg-mono",
                children: [Math.round(progress.percent), "%"]
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("div", {
              className: "rtg-progress-track",
              children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("div", {
                className: "rtg-progress-fill",
                style: {
                  width: `${Math.min(100, Math.max(0, progress.percent))}%`
                }
              })
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
            type: "button",
            className: "rtg-btn rtg-btn-primary rtg-btn-full",
            disabled: !bounds || isProcessing,
            onClick: () => generateTemplate(),
            children: isProcessing ? "Olu\u015Fturuluyor..." : "\u015Eablonu Olu\u015Ftur / G\xFCncelle"
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
            type: "button",
            className: "rtg-btn rtg-btn-success rtg-btn-full",
            disabled: !hasRendered || isProcessing,
            onClick: handleDownloadPng,
            children: "PNG \u0130ndir (1:1 \u015Eeffaf)"
          })]
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
        className: "rtg-preview-pane",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
          className: "rtg-preview-toolbar",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-status-line",
            title: statusText,
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
              className: `rtg-status-dot${isProcessing ? ' busy' : ''}`
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("span", {
              className: "rtg-status-text",
              children: statusText
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-zoom-controls",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs rtg-mono",
              title: "Haritay\u0131 Uzakla\u015Ft\u0131r",
              onClick: () => setViewTransform(prev => ({
                ...prev,
                zoom: Math.max(0.05, prev.zoom * 0.8)
              })),
              children: "\u2212"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("span", {
              className: "rtg-zoom-readout",
              children: [Math.round(viewTransform.zoom * 100), "%"]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs rtg-mono",
              title: "Haritay\u0131 Yak\u0131nla\u015Ft\u0131r",
              onClick: () => setViewTransform(prev => ({
                ...prev,
                zoom: Math.min(16, prev.zoom * 1.25)
              })),
              children: "+"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs",
              onClick: () => fitCanvasToViewport(),
              children: "S\u0131\u011Fd\u0131r"
            })]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
          ref: viewportRef,
          className: `rtg-viewport rtg-checkerboard${isPanning ? ' panning' : ''}`,
          onMouseDown: e => {
            if (!hasRendered) return;
            panStateRef.current = {
              dragging: true,
              startX: e.clientX - viewTransform.panX,
              startY: e.clientY - viewTransform.panY
            };
            setIsPanning(true);
          },
          onWheel: e => {
            if (!hasRendered) return;
            e.preventDefault();
            const factor = e.deltaY < 0 ? 1.15 : 0.87;
            setViewTransform(prev => ({
              ...prev,
              zoom: Math.max(0.05, Math.min(16, prev.zoom * factor))
            }));
          },
          children: [!hasRendered && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsxs)("div", {
            className: "rtg-empty-state",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("h4", {
              children: "Hen\xFCz \u015Eablon Olu\u015Fturulmad\u0131"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("p", {
              children: "Sol panelden herhangi bir \xFClke veya b\xF6lge aray\u0131n. Ard\u0131ndan \u0130\xE7 S\u0131n\u0131rlar\u0131 Getir ile il/eyalet s\u0131n\u0131rlar\u0131n\u0131 ekleyebilir, tek bir b\xF6lgeyi izole edebilir veya kendi desen g\xF6rselinizi y\xFCkleyip 1:1 \u015Feffaf PNG indirebilirsiniz."
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("div", {
            className: `rtg-canvas-wrapper${hasRendered ? '' : ' hidden'}`,
            style: {
              transform: `translate(${viewTransform.panX}px, ${viewTransform.panY}px) scale(${viewTransform.zoom})`
            },
            children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_3__.jsx)("canvas", {
              ref: previewCanvasRef,
              className: "rtg-preview-canvas"
            })
          })]
        })]
      })]
    })]
  });
}
/* harmony default export */ __webpack_exports__["default"] = (RegionTemplateGenerator);

/***/ })

}]);