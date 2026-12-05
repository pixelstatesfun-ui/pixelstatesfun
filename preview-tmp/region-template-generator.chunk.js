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
/* harmony import */ var _RegionTemplatePanels_jsx__WEBPACK_IMPORTED_MODULE_3__ = __webpack_require__(/*! ./RegionTemplatePanels.jsx */ "./src/components/windows/RegionTemplatePanels.jsx");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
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
const landmaskTileCache = new Map();
const geoBoundariesSubRegionCache = new Map();
const overpassSubRegionCache = new Map();
async function fetchGeoBoundariesDataset(iso3, admLevel) {
  const safeIso3 = String(iso3 || '').trim().toUpperCase();
  const safeAdm = String(admLevel || '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(safeIso3) || !/^ADM[1-3]$/.test(safeAdm)) {
    return null;
  }
  const cacheKey = `${safeIso3}:${safeAdm}`;
  if (geoBoundariesSubRegionCache.has(cacheKey)) {
    return geoBoundariesSubRegionCache.get(cacheKey);
  }
  const metaCtrl = new AbortController();
  const metaTimer = setTimeout(() => metaCtrl.abort(), 12000);
  try {
    const metaResp = await fetch(`${_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.GEOBOUNDARIES_API_BASE}/${safeIso3}/${safeAdm}/`, {
      signal: metaCtrl.signal
    });
    clearTimeout(metaTimer);
    if (!metaResp.ok) return null;
    const meta = await metaResp.json();
    const gjUrl = meta && (meta.simplifiedGeometryGeoJSON || meta.gjDownloadURL);
    if (typeof gjUrl !== 'string' || !gjUrl.startsWith('https://')) {
      return null;
    }
    const gjCtrl = new AbortController();
    const gjTimer = setTimeout(() => gjCtrl.abort(), 22000);
    try {
      const gjResp = await fetch(gjUrl, {
        signal: gjCtrl.signal
      });
      clearTimeout(gjTimer);
      if (!gjResp.ok) return null;
      const geojson = await gjResp.json();
      const parsed = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.extractGeoJsonSubRegions)(geojson);
      if (parsed.length > 0) {
        geoBoundariesSubRegionCache.set(cacheKey, parsed);
      }
      return parsed;
    } catch {
      clearTimeout(gjTimer);
      return null;
    }
  } catch {
    clearTimeout(metaTimer);
    return null;
  }
}
function loadCorsTileImage(url) {
  if (landmaskTileCache.has(url)) {
    return landmaskTileCache.get(url);
  }
  const promise = new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => {
      landmaskTileCache.delete(url);
      resolve(null);
    }, 15000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      landmaskTileCache.delete(url);
      resolve(null);
    };
    img.src = url;
  });
  landmaskTileCache.set(url, promise);
  return promise;
}
async function fetchLandmaskImageData(bounds, onProgress, isCancelled) {
  const plan = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.computeLandmaskTilePlan)(bounds, 160);
  const {
    tiles
  } = plan;
  const total = tiles.length;
  let completed = 0;
  let loadedCount = 0;
  let cursor = 0;
  const waterCanvas = document.createElement('canvas');
  waterCanvas.width = bounds.width;
  waterCanvas.height = bounds.height;
  const wCtx = waterCanvas.getContext('2d', {
    willReadFrequently: true
  });
  wCtx.clearRect(0, 0, bounds.width, bounds.height);
  wCtx.imageSmoothingEnabled = false;
  const runWorker = () => {
    if (isCancelled() || cursor >= total) {
      return Promise.resolve();
    }
    const tile = tiles[cursor];
    cursor += 1;
    return loadCorsTileImage(tile.url).then(img => {
      if (isCancelled()) return null;
      if (img) {
        wCtx.drawImage(img, tile.destX, tile.destY, tile.destSize, tile.destSize);
        loadedCount += 1;
      }
      completed += 1;
      if (onProgress) {
        onProgress(completed, total);
      }
      return runWorker();
    });
  };
  const workerCount = Math.min(8, total);
  const workers = Array.from({
    length: workerCount
  }, () => runWorker());
  await Promise.all(workers);
  if (isCancelled()) {
    return null;
  }
  return {
    data: wCtx.getImageData(0, 0, bounds.width, bounds.height).data,
    loadedCount,
    totalCount: total,
    zoom: plan.zoom
  };
}
function getEndpointHost(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}
function drawPixelTextOnCtx(ctx, text, centerX, centerY, scale, fgHex, outlineEnabled = true) {
  const normalized = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.normalizePixelText)(text);
  if (!normalized) return;
  const charW = 5 * scale;
  const charH = 7 * scale;
  const spacing = scale;
  const totalW = normalized.length * (charW + spacing) - spacing;
  const startX = Math.round(centerX - totalW / 2);
  const startY = Math.round(centerY - charH / 2);
  const outlinePx = Math.max(1, Math.round(scale * 0.5));
  if (outlineEnabled) {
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
function drawStyledTextOnCtx(ctx, {
  text,
  centerX,
  centerY,
  fontId = 'pixel5x7',
  customFonts = [],
  fontSize = 14,
  fgHex = '#ffffff',
  outlineEnabled = true
}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return;
  if (fontId === 'pixel5x7') {
    const scale = Math.max(1, Math.round((Number(fontSize) || 14) / 7));
    drawPixelTextOnCtx(ctx, cleanText, centerX, centerY, scale, fgHex, outlineEnabled);
    return;
  }
  const sizePx = Math.max(7, Math.min(120, Math.round(Number(fontSize) || 14)));
  const cssFamily = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.resolveFontCssFamily)(fontId, customFonts);
  const fontSpec = `700 ${sizePx}px ${cssFamily}`;
  const outlineWidth = outlineEnabled ? Math.max(2, Math.round(sizePx * 0.18)) : 0;
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  mCtx.font = fontSpec;
  const metrics = mCtx.measureText(cleanText);
  const pad = outlineWidth + 6;
  const boxW = Math.max(4, Math.ceil(metrics.width) + pad * 2);
  const boxH = Math.max(4, Math.ceil(sizePx * 1.45) + pad * 2);
  measureCanvas.width = boxW;
  measureCanvas.height = boxH;
  const tCtx = measureCanvas.getContext('2d', {
    willReadFrequently: true
  });
  tCtx.font = fontSpec;
  tCtx.textAlign = 'center';
  tCtx.textBaseline = 'middle';
  tCtx.lineJoin = 'round';
  tCtx.lineCap = 'round';
  if (outlineEnabled && outlineWidth > 0) {
    tCtx.strokeStyle = '#000000';
    tCtx.lineWidth = outlineWidth * 2;
    tCtx.strokeText(cleanText, boxW / 2, boxH / 2);
  }
  tCtx.fillStyle = fgHex;
  tCtx.fillText(cleanText, boxW / 2, boxH / 2);

  // Threshold alpha to keep crisp pixel-art edges without anti-alias halo
  const imgData = tCtx.getImageData(0, 0, boxW, boxH);
  const px = imgData.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 110) {
      px[i + 3] = 0;
    } else {
      px[i + 3] = 255;
    }
  }
  tCtx.putImageData(imgData, 0, 0);
  ctx.drawImage(measureCanvas, Math.round(centerX - boxW / 2), Math.round(centerY - boxH / 2));
}
function traceSinglePolygonPath(ctx, poly, minX, minY) {
  ctx.beginPath();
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
function fillPolygonsUnionMask(ctx, polygons, minX, minY) {
  ctx.fillStyle = '#ffffff';
  for (const poly of polygons || []) {
    traceSinglePolygonPath(ctx, poly, minX, minY);
    ctx.fill('evenodd');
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
    id: null,
    countryIso3: null,
    isCountry: false,
    adminLevel: null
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
    isIsolated: false,
    isolatedRegionIds: null
  });
  const [combinedMainRegions, setCombinedMainRegions] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([]);

  // Overpass internal sub-regions & city label typography
  const [adminLevel, setAdminLevel] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('4');
  const [isFetchingSubRegions, setIsFetchingSubRegions] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [subRegions, setSubRegions] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([]);
  const [selectedSubRegionIds, setSelectedSubRegionIds] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([]);
  const [highlightedSubRegionId, setHighlightedSubRegionId] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [showInternalBorders, setShowInternalBorders] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(true);
  const [showInternalNames, setShowInternalNames] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [internalBorderWidth, setInternalBorderWidth] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(2);
  const [internalBorderColor, setInternalBorderColor] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('#ffffff');
  const [cityFontId, setCityFontId] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('pixel5x7');
  const [cityFontSize, setCityFontSize] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(14);
  const [cityTextColor, setCityTextColor] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('#ffffff');
  const [cityTextOutline, setCityTextOutline] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(true);
  const [customFonts, setCustomFonts] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([]);

  // Fill mode, flag cover/designer, pattern & multi-band outer border builder
  const [fillMode, setFillMode] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.SOLID);
  const [patternImage, setPatternImage] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [patternDragActive, setPatternDragActive] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [patternScale, setPatternScale] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(1.0);
  const [mirrorTile, setMirrorTile] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const [solidColor, setSolidColor] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('#0083c7');

  // Full-country flag upload & striped flag designer
  const [flagImage, setFlagImage] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [flagImageName, setFlagImageName] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [flagImagePreviewUrl, setFlagImagePreviewUrl] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const [flagFitMode, setFlagFitMode] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FLAG_FIT_MODES.COVER);
  const [flagZoom, setFlagZoom] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(1.0);
  const [flagOffsetX, setFlagOffsetX] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(0);
  const [flagOffsetY, setFlagOffsetY] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(0);
  const [flagClipToBoundary, setFlagClipToBoundary] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(true);
  const [flagOrientation, setFlagOrientation] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FLAG_ORIENTATIONS.HORIZONTAL);
  const [flagStripes, setFlagStripes] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([{
    id: 'stripe-1',
    color: '#0083c7',
    ratio: 33
  }, {
    id: 'stripe-2',
    color: '#e50000',
    ratio: 34
  }, {
    id: 'stripe-3',
    color: '#02be01',
    ratio: 33
  }]);
  const [outerBorderBands, setOuterBorderBands] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([{
    id: 'band-1',
    color: '#000000',
    thickness: 3
  }]);
  const [outerBorderStyle, setOuterBorderStyle] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.BORDER_STYLES.SOLID);

  // Custom art layers & interactive manual placement
  const [artLayers, setArtLayers] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)([]);
  const [selectedArtId, setSelectedArtId] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
  const [showArtFrames, setShowArtFrames] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(true);
  const [draggingArtId, setDraggingArtId] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);

  // Maritime / coastline settings
  const [maritimeMode, setMaritimeMode] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.MARITIME_MODES.SEA_COLOR);
  const [includeInlandLakes, setIncludeInlandLakes] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);

  // Quantization & dithering
  const [useDither, setUseDither] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(true);

  // Custom text overlay
  const [customText, setCustomText] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('discord.gg/pixelstates');
  const [customTextFontId, setCustomTextFontId] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('pixel5x7');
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
  const [exportBounds, setExportBounds] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(null);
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
  const artDragRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)({
    mode: null,
    // 'move' | 'resize'
    layerId: null,
    startClientX: 0,
    startClientY: 0,
    origX: 0,
    origY: 0,
    origScale: 1,
    natWidth: 1,
    moved: false
  });

  // Keep latest config accessible for async triggers without stale closures
  const latestRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)({
    activeBoundary,
    exportBounds,
    viewTransform,
    subRegions,
    highlightedSubRegionId,
    showInternalBorders,
    showInternalNames,
    internalBorderWidth,
    internalBorderColor,
    cityFontId,
    cityFontSize,
    cityTextColor,
    cityTextOutline,
    customFonts,
    fillMode,
    patternImage,
    patternScale,
    mirrorTile,
    solidColor,
    flagImage,
    flagFitMode,
    flagZoom,
    flagOffsetX,
    flagOffsetY,
    flagClipToBoundary,
    flagOrientation,
    flagStripes,
    outerBorderBands,
    outerBorderStyle,
    artLayers,
    maritimeMode,
    includeInlandLakes,
    useDither,
    customText,
    customTextFontId,
    textScale,
    textX,
    textY,
    textColor
  });
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    latestRef.current = {
      activeBoundary,
      exportBounds,
      viewTransform,
      subRegions,
      highlightedSubRegionId,
      showInternalBorders,
      showInternalNames,
      internalBorderWidth,
      internalBorderColor,
      cityFontId,
      cityFontSize,
      cityTextColor,
      cityTextOutline,
      customFonts,
      fillMode,
      patternImage,
      patternScale,
      mirrorTile,
      solidColor,
      flagImage,
      flagFitMode,
      flagZoom,
      flagOffsetX,
      flagOffsetY,
      flagClipToBoundary,
      flagOrientation,
      flagStripes,
      outerBorderBands,
      outerBorderStyle,
      artLayers,
      maritimeMode,
      includeInlandLakes,
      useDither,
      customText,
      customTextFontId,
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
    const bounds = boundsOverride || latestRef.current.exportBounds || latestRef.current.activeBoundary.bounds;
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
      cityFontId: cFontId,
      cityFontSize: cFontSize,
      cityTextColor: cTextColor,
      cityTextOutline: cTextOutline,
      customFonts: cFonts,
      fillMode: activeFillMode,
      patternImage: patImg,
      patternScale: patScale,
      mirrorTile: patMirror,
      solidColor: fillCol,
      flagImage: flgImg,
      flagFitMode: flgFit,
      flagZoom: flgZoom,
      flagOffsetX: flgOffX,
      flagOffsetY: flgOffY,
      flagClipToBoundary: flgClip,
      flagOrientation: flgOrient,
      flagStripes: flgStripes,
      outerBorderBands: borderBands,
      outerBorderStyle: bStyle,
      artLayers: layers,
      maritimeMode: mMode,
      includeInlandLakes: inclLakes,
      useDither: ditherEnabled,
      customText: textVal,
      customTextFontId: tFontId,
      textScale: tScale,
      textX: tX,
      textY: tY,
      textColor: tCol,
      skipFit = false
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
    const isCancelled = () => !mountedRef.current || token !== renderTokenRef.current;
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
      if (isCancelled()) return;

      // 1. Polygon mask canvas (per-polygon evenodd union avoids XOR seams between adjacent regions)
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = width;
      maskCanvas.height = height;
      const mCtx = maskCanvas.getContext('2d', {
        willReadFrequently: true
      });
      mCtx.clearRect(0, 0, width, height);
      fillPolygonsUnionMask(mCtx, active.polygons, minX, minY);
      const maskData = mCtx.getImageData(0, 0, width, height).data;

      // 1b. Optional 1:1 Web Mercator coastline/sea classification
      let pixelClasses = null;
      let seaCount = 0;
      if (mMode !== _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.MARITIME_MODES.RAW) {
        setProgress({
          visible: true,
          percent: 8,
          label: "K\u0131y\u0131 \u015Feridi kara/deniz maskesi y\xFCkleniyor..."
        });
        const tileRes = await fetchLandmaskImageData(active.bounds, (doneCount, totalCount) => {
          if (!isCancelled()) {
            setProgress({
              visible: true,
              percent: 8 + doneCount / Math.max(1, totalCount) * 12,
              label: "K\u0131y\u0131 \u015Feridi kara/deniz maskesi y\xFCkleniyor..."
            });
          }
        }, isCancelled);
        if (isCancelled()) return;
        if (tileRes && tileRes.loadedCount > 0) {
          const classified = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.classifyMaritimeMask)({
            maskData,
            waterData: tileRes.data,
            width,
            height,
            includeInlandLakes: Boolean(inclLakes)
          });
          if (classified.landCount > 0) {
            pixelClasses = classified.classes;
            seaCount = classified.seaCount;
          }
        } else {
          showNotice("K\u0131y\u0131 maskesi y\xFCklenemedi; ham OSM s\u0131n\u0131r\u0131 \xE7izildi.", 'warn');
        }
      }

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

      // Base fill: Solid, Tiled Pattern, Full-Country Flag Image, or Striped Flag Designer
      const isFlagMode = activeFillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_IMAGE || activeFillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_STRIPES;
      const preserveOutsideFlag = isFlagMode && !flgClip;
      if (activeFillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_STRIPES) {
        const stripeImgData = ctx.createImageData(width, height);
        (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.fillStripedFlagBuffer)({
          data: stripeImgData.data,
          width,
          height,
          stripes: flgStripes,
          orientation: flgOrient
        });
        ctx.putImageData(stripeImgData, 0, 0);
      } else if (activeFillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_IMAGE && flgImg) {
        if (flgClip) {
          ctx.fillStyle = fillCol;
          ctx.fillRect(0, 0, width, height);
        }
        const rect = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.computeFlagImageDrawRect)({
          imgWidth: flgImg.width,
          imgHeight: flgImg.height,
          targetWidth: width,
          targetHeight: height,
          fitMode: flgFit,
          offsetXPercent: flgOffX,
          offsetYPercent: flgOffY,
          zoom: flgZoom
        });
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(flgImg, rect.x, rect.y, rect.drawW, rect.drawH);
        ctx.restore();
      } else if (activeFillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.PATTERN && patImg) {
        const tileCanvas = createPatternCanvas(patImg, Number(patScale) || 1.0, Boolean(patMirror));
        ctx.fillStyle = ctx.createPattern(tileCanvas, 'repeat');
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.fillStyle = fillCol;
        ctx.fillRect(0, 0, width, height);
      }

      // Clipped custom art layers (drawn inside boundary, before borders & labels)
      for (const layer of layers || []) {
        if (layer.visible && layer.clipToBoundary && layer.image) {
          const rect = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.computeArtLayerDrawRect)(layer);
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, Number(layer.opacity) || 1));
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(layer.image, rect.x, rect.y, rect.drawW, rect.drawH);
          ctx.restore();
        }
      }
      const visibleSubInfo = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.getVisibleSubRegionsForBoundary)(subs, active);
      const visibleSubs = visibleSubInfo.regions;

      // Highlighted sub-region fill overlay
      if (visibleSubs.length > 0 && hlId !== null) {
        const hlReg = visibleSubs.find(r => r.id === hlId);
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

      // Internal administrative borders (supports full country AND 2+ isolated regions)
      if (visibleSubInfo.drawBorders && drawIntBorders) {
        const parsedIntWidth = parseInt(intWidth, 10) || 2;
        ctx.strokeStyle = intColor;
        ctx.lineWidth = parsedIntWidth;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (const reg of visibleSubs) {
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
          const hlReg = visibleSubs.find(r => r.id === hlId);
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

      // Internal sub-region / city names (works on full country AND isolated single/multi regions)
      if (visibleSubInfo.drawNames && drawIntNames) {
        for (const reg of visibleSubs) {
          const cx = reg.center[0] - minX;
          const cy = reg.center[1] - minY;
          drawStyledTextOnCtx(ctx, {
            text: reg.name,
            centerX: cx,
            centerY: cy,
            fontId: cFontId,
            customFonts: cFonts,
            fontSize: cFontSize,
            fgHex: cTextColor,
            outlineEnabled: cTextOutline
          });
        }
      }

      // Custom text overlay
      if (String(textVal || '').trim()) {
        const parsedScale = parseInt(tScale, 10) || 5;
        const tx = Math.round((parseInt(tX, 10) || 0) / 100 * width);
        const ty = Math.round((parseInt(tY, 10) || 0) / 100 * height);
        drawStyledTextOnCtx(ctx, {
          text: textVal,
          centerX: tx,
          centerY: ty,
          fontId: tFontId,
          customFonts: cFonts,
          fontSize: parsedScale * 7,
          fgHex: tCol,
          outlineEnabled: true
        });
      }
      ctx.restore();

      // 3. 30-color game palette quantization + Floyd-Steinberg dithering
      setProgress({
        visible: true,
        percent: 22,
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
          if (isCancelled()) {
            resolve(false);
            return;
          }
          const endY = Math.min(height, currentY + CHUNK_ROWS);
          for (let y = currentY; y < endY; y += 1) {
            totalOpaque += (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.quantizeAndDitherRow)({
              data,
              maskData,
              pixelClasses,
              maritimeMode: mMode,
              preserveOutsideFlag,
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
            percent: 22 + currentY / height * 74,
            label: "30 renkli oyun paletine kilitleniyor..."
          });
          setTimeout(step, 0);
        };
        step();
      });
      const completed = await runChunks();
      if (!completed || isCancelled()) {
        return;
      }

      // 4. Multi-band layered outer border (works in maritime & raw modes)
      if (Array.isArray(borderBands) && borderBands.length > 0) {
        (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.applyLayeredBorderOutline)({
          data,
          classes: pixelClasses,
          maskData,
          width,
          height,
          bands: borderBands,
          borderStyle: bStyle
        });
      }

      // 4b. Unclipped custom art overlays (quantized to 30-color palette on top)
      for (const layer of layers || []) {
        if (layer.visible && !layer.clipToBoundary && layer.image) {
          const rect = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.computeArtLayerDrawRect)(layer);
          const artCanvas = document.createElement('canvas');
          artCanvas.width = rect.drawW;
          artCanvas.height = rect.drawH;
          const aCtx = artCanvas.getContext('2d', {
            willReadFrequently: true
          });
          aCtx.imageSmoothingEnabled = false;
          aCtx.clearRect(0, 0, rect.drawW, rect.drawH);
          aCtx.drawImage(layer.image, 0, 0, rect.drawW, rect.drawH);
          const artImgData = aCtx.getImageData(0, 0, rect.drawW, rect.drawH).data;
          const comp = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.compositeArtOverlayOnBuffer)({
            targetData: data,
            targetWidth: width,
            targetHeight: height,
            artData: artImgData,
            artWidth: rect.drawW,
            artHeight: rect.drawH,
            offsetX: rect.x,
            offsetY: rect.y,
            opacity: layer.opacity,
            useDither: ditherEnabled
          });
          totalOpaque += comp.addedOpaque;
        }
      }

      // 5. Commit pixels & tight-crop empty sea margins in CLIP mode (unless keeping full unclipped flag)
      let finalBounds = active.bounds;
      if (pixelClasses && mMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.MARITIME_MODES.CLIP && !preserveOutsideFlag) {
        const crop = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.computeTightMaskCrop)(pixelClasses, width, height, 1);
        if (!crop.isEmpty && (crop.x > 0 || crop.y > 0 || crop.width < width || crop.height < height)) {
          const tempCanvas = document.createElement('canvas');
          tempCanvas.width = width;
          tempCanvas.height = height;
          tempCanvas.getContext('2d').putImageData(imgData, 0, 0);
          canvas.width = crop.width;
          canvas.height = crop.height;
          const croppedCtx = canvas.getContext('2d');
          croppedCtx.imageSmoothingEnabled = false;
          croppedCtx.clearRect(0, 0, crop.width, crop.height);
          croppedCtx.drawImage(tempCanvas, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);
          finalBounds = {
            ...active.bounds,
            minX: minX + crop.x,
            minY: minY + crop.y,
            maxX: minX + crop.x + crop.width - 1,
            maxY: minY + crop.y + crop.height - 1,
            width: crop.width,
            height: crop.height
          };
        } else {
          ctx.putImageData(imgData, 0, 0);
        }
      } else {
        ctx.putImageData(imgData, 0, 0);
      }
      setProgress({
        visible: true,
        percent: 100,
        label: "Tamamland\u0131!"
      });
      setExportBounds(finalBounds);
      setOpaqueCount(totalOpaque);
      setHasRendered(true);
      const seaSuffix = seaCount > 0 && mMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.MARITIME_MODES.SEA_COLOR ? ` • ${"Deniz"}: ${seaCount.toLocaleString()} px` : '';
      setStatusText(`${active.name} • ${finalBounds.width}×${finalBounds.height} px` + ` • Anchor: X=${finalBounds.minX}, Y=${finalBounds.minY}${seaSuffix}`);
      if (!skipFit) {
        fitCanvasToViewport(finalBounds);
      }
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
  const applyActiveBoundary = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)((name, polygons, isIsolated = false, isolatedRegionIds = null) => {
    const bounds = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.computePolygonBounds)(polygons);
    if (bounds.width <= 0 || bounds.height <= 0 || !Number.isFinite(bounds.width)) {
      throw new Error("S\u0131n\u0131r koordinatlar\u0131 hesaplanamad\u0131.");
    }
    const nextActive = {
      name,
      polygons,
      bounds,
      isIsolated,
      isolatedRegionIds
    };
    setActiveBoundary(nextActive);
    setExportBounds(bounds);
    if (bounds.width * bounds.height > 45_000_000) {
      const areaW = bounds.width;
      const areaH = bounds.height;
      showNotice(`Uyarı: Seçilen alan çok geniş (${areaW}×${areaH} px). İşlem birkaç saniye sürebilir.`, 'warn');
    }
    return nextActive;
  }, [showNotice]);
  const featureToCombinedEntry = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)((feature, fallbackName = 'region') => {
    const polygons = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.extractPolygonsFromGeometry)(feature.geometry);
    const props = feature.properties || {};
    const osmMeta = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.extractOsmMetadataFromFeature)(feature);
    const name = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.getFeatureDisplayName)(feature, fallbackName);
    const bounds = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.computePolygonBounds)(polygons);
    const rings = polygons.map(p => p.outer).filter(r => r.length >= 3);
    const osmKey = props.osm_type && props.osm_id ? `${props.osm_type}-${props.osm_id}` : `feat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    return {
      id: osmKey,
      name,
      polygons,
      ways: rings,
      rings,
      bounds,
      center: [Math.round((bounds.minX + bounds.maxX) / 2), Math.round((bounds.minY + bounds.maxY) / 2)],
      osmType: osmMeta.type,
      osmId: osmMeta.id,
      countryIso3: osmMeta.countryIso3,
      isCountry: osmMeta.isCountry,
      adminLevel: osmMeta.adminLevel
    };
  }, []);
  const loadFeatureAsMain = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)((feature, fallbackName = 'region') => {
    const entry = featureToCombinedEntry(feature, fallbackName);
    const {
      name,
      polygons,
      bounds
    } = entry;
    setMainBoundary({
      name,
      polygons,
      bounds
    });
    setCombinedMainRegions([entry]);
    setSelectedOsm({
      type: entry.osmType,
      id: entry.osmId,
      countryIso3: entry.countryIso3,
      isCountry: entry.isCountry,
      adminLevel: entry.adminLevel
    });
    if (entry.adminLevel !== null && entry.adminLevel >= 4) {
      setAdminLevel(prev => Number(prev) <= entry.adminLevel ? '6' : prev);
    }
    setSubRegions([]);
    setSelectedSubRegionIds([]);
    setHighlightedSubRegionId(null);
    const nextActive = applyActiveBoundary(name, polygons, false, null);
    return {
      name,
      nextActive
    };
  }, [featureToCombinedEntry, applyActiveBoundary]);
  const applyCombinedMainList = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async (nextList, noticeMsg = null) => {
    const combined = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.buildCombinedRegionsBoundary)(nextList);
    if (!combined) return;
    setCombinedMainRegions(nextList);
    setMainBoundary({
      name: combined.name,
      polygons: combined.polygons,
      bounds: combined.bounds
    });
    const first = nextList[0];
    setSelectedOsm(nextList.length === 1 && first ? {
      type: first.osmType,
      id: first.osmId,
      countryIso3: first.countryIso3 || null,
      isCountry: Boolean(first.isCountry),
      adminLevel: first.adminLevel ?? null
    } : {
      type: null,
      id: null,
      countryIso3: null,
      isCountry: false,
      adminLevel: null
    });
    const nextSubs = nextList.length > 1 ? nextList : [];
    setSubRegions(nextSubs);
    setSelectedSubRegionIds([]);
    setHighlightedSubRegionId(null);
    const nextActive = applyActiveBoundary(combined.name, combined.polygons, false, null);
    if (noticeMsg) {
      showNotice(noticeMsg, 'success');
    }
    await generateTemplate({
      activeBoundary: nextActive,
      subRegions: nextSubs,
      highlightedSubRegionId: null
    });
  }, [applyActiveBoundary, showNotice, generateTemplate]);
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
  const addSearchResultToSelection = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async idx => {
    const feat = searchResults[idx];
    if (!feat) return;
    try {
      const entry = featureToCombinedEntry(feat);
      const exists = combinedMainRegions.some(r => r.id === entry.id || r.name === entry.name);
      if (exists) {
        const dupName = entry.name;
        showNotice(`"${dupName}" zaten ekli.`, 'info');
        return;
      }
      const nextList = [...combinedMainRegions, entry];
      const addedName = entry.name;
      const totalCount = nextList.length;
      await applyCombinedMainList(nextList, `"${addedName}" eklendi (${totalCount} bölge birleştirildi).`);
    } catch (err) {
      showNotice(err.message || "S\u0131n\u0131r y\xFCklenemedi.", 'error');
    }
  }, [searchResults, featureToCombinedEntry, combinedMainRegions, applyCombinedMainList, showNotice]);
  const removeCombinedMainRegion = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async regionId => {
    const nextList = combinedMainRegions.filter(r => r.id !== regionId);
    if (!nextList.length) return;
    const removed = combinedMainRegions.find(r => r.id === regionId);
    const removedName = removed ? removed.name : '';
    await applyCombinedMainList(nextList, `"${removedName}" birleştirilen bölgelerden çıkarıldı.`);
  }, [combinedMainRegions, applyCombinedMainList]);
  const isolateSubRegionsList = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(regionsToIsolate => {
    const combined = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.buildCombinedRegionsBoundary)(regionsToIsolate);
    if (!combined) {
      showNotice("Se\xE7ilen b\xF6lge(ler) i\xE7in kapal\u0131 poligon olu\u015Fturulamad\u0131.", 'warn');
      return;
    }
    setHighlightedSubRegionId(null);
    setSelectedSubRegionIds(combined.regionIds);
    const nextActive = applyActiveBoundary(combined.name, combined.polygons, true, combined.regionIds);
    const isolatedName = combined.name;
    const isolatedCount = combined.regionCount;
    showNotice(isolatedCount === 1 ? `Isolated "${isolatedName}" as a standalone template.` : `${isolatedCount} bölge (${isolatedName}) birleşik şablon olarak izole edildi.`, 'success');
    generateTemplate({
      activeBoundary: nextActive,
      highlightedSubRegionId: null
    });
  }, [applyActiveBoundary, showNotice, generateTemplate]);
  const handleBackToMainCountry = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
    if (!mainBoundary.polygons.length) return;
    const nextActive = applyActiveBoundary(mainBoundary.name, mainBoundary.polygons, false, null);
    const mainName = mainBoundary.name;
    showNotice(`Ana sınıra dönüldü: ${mainName}`, 'info');
    generateTemplate({
      activeBoundary: nextActive
    });
  }, [mainBoundary, applyActiveBoundary, showNotice, generateTemplate]);
  const handleToggleSubRegionSelect = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(regionId => {
    setSelectedSubRegionIds(prev => prev.includes(regionId) ? prev.filter(id => id !== regionId) : [...prev, regionId]);
  }, []);
  const handleSelectManySubRegions = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(ids => {
    setSelectedSubRegionIds(prev => {
      const next = new Set(prev);
      for (const id of ids || []) {
        next.add(id);
      }
      return Array.from(next);
    });
  }, []);
  const searchNominatim = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async queryInput => {
    const clean = String(queryInput || '').trim();
    if (!clean) {
      showNotice("L\xFCtfen bir \xFClke veya b\xF6lge ad\u0131 yaz\u0131n.", 'warn');
      return;
    }
    setIsSearching(true);
    setStatusText(`OpenStreetMap üzerinde "${clean}" aranıyor...`);
    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(clean)}&polygon_geojson=1&format=geojson&addressdetails=1&extratags=1&limit=5`;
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
    const hasOsmRelation = selectedOsm.type === 'relation' && Number.isFinite(selectedOsm.id);
    const hasCountryIso = Boolean(selectedOsm.countryIso3);
    if (!hasOsmRelation && !hasCountryIso) {
      showNotice("\u0130\xE7 s\u0131n\u0131rlar\u0131 \xE7ekmek i\xE7in \xF6nce OpenStreetMap aramas\u0131ndan bir \xFClke/b\xF6lge se\xE7in.", 'warn');
      return;
    }
    setIsFetchingSubRegions(true);
    const applyLoadedSubRegions = async parsedRegions => {
      if (!mountedRef.current) return;
      if (!parsedRegions.length) {
        showNotice(`Seviye ${adminLevel} için alt bölge bulunamadı. Farklı bir yönetim seviyesi (4, 5 veya 6) deneyin.`, 'warn');
        setStatusText(`Seviye ${adminLevel} alt bölge bulunamadı.`);
        return;
      }
      setSubRegions(parsedRegions);
      setSelectedSubRegionIds([]);
      setHighlightedSubRegionId(null);
      const regionCount = parsedRegions.length;
      showNotice(`${regionCount} adet iç bölge sınırı yüklendi!`, 'success');
      await generateTemplate({
        subRegions: parsedRegions,
        highlightedSubRegionId: null
      });
    };
    try {
      // 1. Primary fast path: geoBoundaries open CDN (CORS-enabled, ~0.6s, exact ADM1/ADM2)
      const admLevel = hasCountryIso ? (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.resolveGeoBoundariesAdmLevel)(adminLevel, selectedOsm) : null;
      if (admLevel) {
        const countryIso3 = selectedOsm.countryIso3;
        if (mountedRef.current) {
          setStatusText(`İç bölge sınırları yükleniyor (${countryIso3} ${admLevel})...`);
        }
        const gbRegions = await fetchGeoBoundariesDataset(countryIso3, admLevel);
        if (!mountedRef.current) return;
        if (gbRegions && gbRegions.length > 0) {
          const filtered = selectedOsm.isCountry ? gbRegions : (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.filterSubRegionsInsideBoundary)(gbRegions, mainBoundary.polygons, mainBoundary.bounds);
          if (filtered.length > 0) {
            await applyLoadedSubRegions(filtered);
            return;
          }
        }
      }
      if (!hasOsmRelation) {
        await applyLoadedSubRegions([]);
        return;
      }

      // 2. Fallback / Level-5 path: Overpass mirrors with full status retry & fast-error retry
      const overpassCacheKey = `${selectedOsm.id}:${adminLevel}`;
      if (overpassSubRegionCache.has(overpassCacheKey)) {
        await applyLoadedSubRegions(overpassSubRegionCache.get(overpassCacheKey));
        return;
      }
      const query = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.buildOverpassSubRegionQuery)(selectedOsm.id, adminLevel);
      const tryMirror = (idx, mirrorRetry = 0) => {
        const endpoint = _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.OVERPASS_ENDPOINTS[idx];
        const host = getEndpointHost(endpoint);
        if (mountedRef.current) {
          setStatusText(`Overpass sunucusu (${host}) sorgulanıyor (Seviye ${adminLevel})...`);
        }
        const startedAt = Date.now();
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 28000);
        return fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8'
          },
          body: `data=${encodeURIComponent(query)}`,
          signal: controller.signal
        }).then(resp => {
          if (!resp.ok) {
            const err = new Error(`HTTP ${resp.status}`);
            err.isRetryable = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.isRetryableOverpassStatus)(resp.status);
            throw err;
          }
          return resp.text();
        }).then(text => {
          clearTimeout(timeoutId);
          return (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.parseOverpassResponseText)(text);
        }).catch(err => {
          clearTimeout(timeoutId);
          const elapsed = Date.now() - startedAt;
          const isTimeout = err && err.name === 'AbortError';
          const canRetry = err && err.isRetryable || isTimeout || err instanceof TypeError;

          // Load-balanced Overpass mirrors occasionally hit a transient bad backend node (< 3s)
          if (canRetry && !isTimeout && mirrorRetry < 1 && elapsed < 3000 && mountedRef.current) {
            return tryMirror(idx, mirrorRetry + 1);
          }
          if (canRetry && idx + 1 < _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.OVERPASS_ENDPOINTS.length && mountedRef.current) {
            return tryMirror(idx + 1, 0);
          }
          throw err;
        });
      };
      const data = await tryMirror(0, 0);
      const parsedRegions = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.parseOverpassSubRegions)(data.elements || []);
      if (parsedRegions.length > 0) {
        overpassSubRegionCache.set(overpassCacheKey, parsedRegions);
      }
      await applyLoadedSubRegions(parsedRegions);
    } catch {
      if (mountedRef.current) {
        showNotice("T\xFCm Overpass sunucular\u0131 \u015Fu an yo\u011Fun veya zaman a\u015F\u0131m\u0131na u\u011Frad\u0131. Biraz bekleyip tekrar deneyin ya da yerel Alt B\xF6lge GeoJSON y\xFCkleyin.", 'error');
        setStatusText("\u0130\xE7 s\u0131n\u0131rlar al\u0131namad\u0131.");
      }
    } finally {
      if (mountedRef.current) {
        setIsFetchingSubRegions(false);
      }
    }
  }, [selectedOsm, adminLevel, mainBoundary, showNotice, generateTemplate]);
  const handleSubRegionsGeoJSONFile = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(file => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async ev => {
      try {
        const data = JSON.parse(ev.target.result);
        const parsedRegions = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.extractGeoJsonSubRegions)(data);
        if (!parsedRegions.length) {
          throw new Error("Dosyada poligon verisi bulunamad\u0131.");
        }
        setSubRegions(parsedRegions);
        setSelectedSubRegionIds([]);
        setHighlightedSubRegionId(null);
        const regionCount = parsedRegions.length;
        showNotice(`${regionCount} adet iç bölge sınırı yüklendi!`, 'success');
        if (latestRef.current.activeBoundary.bounds) {
          await generateTemplate({
            subRegions: parsedRegions,
            highlightedSubRegionId: null
          });
        }
      } catch (err) {
        showNotice(`${"GeoJSON okunamad\u0131:"} ${err.message || ''}`, 'error');
      }
    };
    reader.readAsText(file);
  }, [showNotice, generateTemplate]);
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
        setFillMode(_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.PATTERN);
        const imgW = img.width;
        const imgH = img.height;
        showNotice(`Desen yüklendi (${imgW}×${imgH} px).`, 'success');
        if (latestRef.current.activeBoundary.bounds) {
          generateTemplate({
            fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.PATTERN,
            patternImage: img,
            skipFit: true
          });
        }
      };
      img.onerror = () => showNotice("G\xF6rsel y\xFCklenemedi.", 'error');
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }, [showNotice, generateTemplate]);
  const handleFlagFile = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(file => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        if (!mountedRef.current) return;
        const dataUrl = ev.target.result;
        setFlagImage(img);
        setFlagImageName(file.name || "Y\xFCklenen Bayrak");
        setFlagImagePreviewUrl(dataUrl);
        setFillMode(_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_IMAGE);
        const imgW = img.width;
        const imgH = img.height;
        showNotice(`Bayrak yüklendi (${imgW}×${imgH} px).`, 'success');
        if (latestRef.current.activeBoundary.bounds) {
          generateTemplate({
            fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_IMAGE,
            flagImage: img,
            skipFit: true
          });
        }
      };
      img.onerror = () => showNotice("G\xF6rsel y\xFCklenemedi.", 'error');
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }, [showNotice, generateTemplate]);
  const handleUploadCustomFont = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(async file => {
    if (!file) return;
    try {
      if (typeof FontFace === 'undefined' || !document.fonts) {
        throw new Error("Taray\u0131c\u0131n \xF6zel font y\xFCklemeyi desteklemiyor.");
      }
      const buffer = await file.arrayBuffer();
      const existing = latestRef.current.customFonts.map(f => f.familyName);
      const familyName = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.sanitizeFontFamilyName)(file.name, existing);
      const face = new FontFace(familyName, buffer);
      await face.load();
      document.fonts.add(face);
      if (!mountedRef.current) return;
      const fontId = `custom-font-${Date.now()}`;
      const nextFonts = [...latestRef.current.customFonts, {
        id: fontId,
        familyName,
        fileName: file.name,
        face
      }];
      setCustomFonts(nextFonts);
      setCityFontId(fontId);
      showNotice(`Özel font yüklendi: ${familyName}`, 'success');
      if (latestRef.current.activeBoundary.bounds && latestRef.current.showInternalNames && latestRef.current.subRegions.length > 0) {
        generateTemplate({
          customFonts: nextFonts,
          cityFontId: fontId,
          skipFit: true
        });
      }
    } catch (err) {
      showNotice(`${"Font y\xFCklenemedi:"} ${err.message || ''}`, 'error');
    }
  }, [showNotice, generateTemplate]);
  const handleRemoveCustomFont = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(fontId => {
    const target = latestRef.current.customFonts.find(f => f.id === fontId);
    if (target && target.face && document.fonts) {
      try {
        document.fonts.delete(target.face);
      } catch {
        // ignore removal error
      }
    }
    const nextFonts = latestRef.current.customFonts.filter(f => f.id !== fontId);
    setCustomFonts(nextFonts);
    const nextCityFont = latestRef.current.cityFontId === fontId ? 'pixel5x7' : latestRef.current.cityFontId;
    const nextCustomTextFont = latestRef.current.customTextFontId === fontId ? 'pixel5x7' : latestRef.current.customTextFontId;
    setCityFontId(nextCityFont);
    setCustomTextFontId(nextCustomTextFont);
    if (latestRef.current.activeBoundary.bounds) {
      generateTemplate({
        customFonts: nextFonts,
        cityFontId: nextCityFont,
        customTextFontId: nextCustomTextFont,
        skipFit: true
      });
    }
  }, [generateTemplate]);
  const handleUploadArtFiles = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(fileList => {
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) return;
    const loadSingle = (file, idx) => new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = ev => {
        const img = new Image();
        img.onload = () => {
          const baseBounds = latestRef.current.activeBoundary.bounds;
          const visibleBounds = latestRef.current.exportBounds || baseBounds;
          const cropOffX = baseBounds && visibleBounds ? visibleBounds.minX - baseBounds.minX : 0;
          const cropOffY = baseBounds && visibleBounds ? visibleBounds.minY - baseBounds.minY : 0;
          const viewW = visibleBounds ? visibleBounds.width : 400;
          const viewH = visibleBounds ? visibleBounds.height : 400;
          let initScale = 1.0;
          if (img.width > viewW * 0.6 || img.height > viewH * 0.6) {
            const fitRatio = Math.min(viewW * 0.45 / img.width, viewH * 0.45 / img.height);
            initScale = Math.max(0.1, Math.round(fitRatio * 20) / 20);
          }
          const drawW = Math.max(1, Math.round(img.width * initScale));
          const drawH = Math.max(1, Math.round(img.height * initScale));
          resolve({
            id: `art-${Date.now()}-${idx}`,
            name: file.name || `art-${idx + 1}.png`,
            image: img,
            previewUrl: ev.target.result,
            width: img.width,
            height: img.height,
            x: cropOffX + Math.round((viewW - drawW) / 2) + idx * 12,
            y: cropOffY + Math.round((viewH - drawH) / 2) + idx * 12,
            scale: initScale,
            opacity: 1,
            clipToBoundary: true,
            visible: true
          });
        };
        img.onerror = () => resolve(null);
        img.src = ev.target.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
    Promise.all(files.map(loadSingle)).then(loaded => {
      const valid = loaded.filter(Boolean);
      if (!mountedRef.current) return;
      if (!valid.length) {
        showNotice("G\xF6rsel y\xFCklenemedi.", 'error');
        return;
      }
      const nextLayers = [...latestRef.current.artLayers, ...valid];
      setArtLayers(nextLayers);
      setSelectedArtId(valid[valid.length - 1].id);
      setShowArtFrames(true);
      const count = valid.length;
      showNotice(`${count} art katmanı eklendi. Konumlandırmak için önizleme üzerinde sürükle.`, 'success');
      if (latestRef.current.activeBoundary.bounds) {
        generateTemplate({
          artLayers: nextLayers,
          skipFit: true
        });
      }
    });
  }, [showNotice, generateTemplate]);
  const handleUpdateArtLayer = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)((layerId, patch, rerender = false) => {
    const nextLayers = latestRef.current.artLayers.map(l => l.id === layerId ? {
      ...l,
      ...patch
    } : l);
    setArtLayers(nextLayers);
    latestRef.current.artLayers = nextLayers;
    if (rerender && latestRef.current.activeBoundary.bounds) {
      generateTemplate({
        artLayers: nextLayers,
        skipFit: true
      });
    }
  }, [generateTemplate]);
  const handleRemoveArtLayer = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(layerId => {
    const nextLayers = latestRef.current.artLayers.filter(l => l.id !== layerId);
    setArtLayers(nextLayers);
    if (selectedArtId === layerId) {
      setSelectedArtId(nextLayers.length ? nextLayers[nextLayers.length - 1].id : null);
    }
    if (latestRef.current.activeBoundary.bounds) {
      generateTemplate({
        artLayers: nextLayers,
        skipFit: true
      });
    }
  }, [selectedArtId, generateTemplate]);
  const handleMoveArtLayer = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)((index, dir) => {
    const list = latestRef.current.artLayers;
    const target = index + dir;
    if (target < 0 || target >= list.length) return;
    const nextLayers = list.slice();
    const tmp = nextLayers[index];
    nextLayers[index] = nextLayers[target];
    nextLayers[target] = tmp;
    setArtLayers(nextLayers);
    if (latestRef.current.activeBoundary.bounds) {
      generateTemplate({
        artLayers: nextLayers,
        skipFit: true
      });
    }
  }, [generateTemplate]);
  const handleCenterArtLayer = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(layerId => {
    const baseBounds = latestRef.current.activeBoundary.bounds;
    const visibleBounds = latestRef.current.exportBounds || baseBounds;
    if (!baseBounds || !visibleBounds) return;
    const layer = latestRef.current.artLayers.find(l => l.id === layerId);
    if (!layer) return;
    const rect = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.computeArtLayerDrawRect)(layer);
    const cropOffX = visibleBounds.minX - baseBounds.minX;
    const cropOffY = visibleBounds.minY - baseBounds.minY;
    handleUpdateArtLayer(layerId, {
      x: cropOffX + Math.round((visibleBounds.width - rect.drawW) / 2),
      y: cropOffY + Math.round((visibleBounds.height - rect.drawH) / 2)
    }, true);
  }, [handleUpdateArtLayer]);
  const handleCopyCoords = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
    const activeB = exportBounds || activeBoundary.bounds;
    if (!activeB) return;
    const text = `${activeB.minX}, ${activeB.minY}`;
    const onSuccess = () => {
      const anchorX = activeB.minX;
      const anchorY = activeB.minY;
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
  }, [exportBounds, activeBoundary, showNotice]);
  const handleDownloadPng = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useCallback)(() => {
    const canvas = previewCanvasRef.current;
    const activeB = exportBounds || activeBoundary.bounds;
    if (!hasRendered || !activeB || !canvas) return;
    const filename = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.buildSafeTemplateFilename)(activeBoundary.name, activeB.minX, activeB.minY);
    canvas.toBlob(blob => {
      if (!blob) {
        showNotice("PNG olu\u015Fturulamad\u0131.", 'error');
        return;
      }
      js_file_download__WEBPACK_IMPORTED_MODULE_1___default()(blob, filename);
      showNotice(`İndirildi: ${filename}`, 'success');
    }, 'image/png');
  }, [hasRendered, exportBounds, activeBoundary, showNotice]);

  // Global mousemove / mouseup listeners for viewport panning & interactive art dragging/resizing
  (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useEffect)(() => {
    const onMouseMove = e => {
      if (artDragRef.current.mode) {
        const drag = artDragRef.current;
        const zoom = Math.max(0.05, latestRef.current.viewTransform.zoom || 1);
        const dx = (e.clientX - drag.startClientX) / zoom;
        const dy = (e.clientY - drag.startClientY) / zoom;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          drag.moved = true;
        }
        if (drag.mode === 'move') {
          const nextX = Math.round(drag.origX + dx);
          const nextY = Math.round(drag.origY + dy);
          handleUpdateArtLayer(drag.layerId, {
            x: nextX,
            y: nextY
          }, false);
        } else if (drag.mode === 'resize') {
          const origW = Math.max(1, drag.natWidth * drag.origScale);
          const nextScale = Math.max(0.1, Math.min(6.0, Math.round((origW + dx) / Math.max(1, drag.natWidth) * 20) / 20));
          handleUpdateArtLayer(drag.layerId, {
            scale: nextScale
          }, false);
        }
        return;
      }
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
      if (artDragRef.current.mode) {
        const didMove = artDragRef.current.moved;
        artDragRef.current.mode = null;
        artDragRef.current.layerId = null;
        setDraggingArtId(null);
        if (didMove && latestRef.current.activeBoundary.bounds) {
          generateTemplate({
            artLayers: latestRef.current.artLayers,
            skipFit: true
          });
        }
      }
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
  }, [handleUpdateArtLayer, generateTemplate]);
  const canFetchSubRegions = (selectedOsm.type === 'relation' && Number.isFinite(selectedOsm.id) || Boolean(selectedOsm.countryIso3)) && !isFetchingSubRegions;
  const bounds = exportBounds || activeBoundary.bounds;
  const cropOffsetX = bounds && activeBoundary.bounds ? bounds.minX - activeBoundary.bounds.minX : 0;
  const cropOffsetY = bounds && activeBoundary.bounds ? bounds.minY - activeBoundary.bounds.minY : 0;
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
    className: "rtg-root",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
      className: "rtg-header",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
        className: "rtg-title-group",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("h3", {
          className: "rtg-title",
          children: "\xDClke & B\xF6lge \u015Eablon \xDCretici"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("p", {
          className: "rtg-subtitle",
          children: "65536\xD765536 Web Mercator \u2022 1:1 Piksel \u2022 K\u0131y\u0131 Maskesi \u2022 Overpass \u0130\xE7 S\u0131n\u0131rlar\u0131"
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
        className: "rtg-metrics-bar",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
          className: "rtg-metric",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
            className: "rtg-metric-label",
            children: ["Anchor", ":"]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("strong", {
            className: "rtg-metric-val rtg-accent-text",
            children: bounds ? `X: ${bounds.minX}, Y: ${bounds.minY}` : '—'
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
          className: "rtg-metric",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
            className: "rtg-metric-label",
            children: ["Boyut", ":"]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("strong", {
            className: "rtg-metric-val",
            children: bounds ? `${bounds.width} × ${bounds.height} px` : '—'
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
          className: "rtg-metric",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
            className: "rtg-metric-label",
            children: ["Opak Piksel", ":"]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("strong", {
            className: "rtg-metric-val",
            children: opaqueCount !== null ? opaqueCount.toLocaleString() : '—'
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
          className: "rtg-metric",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
            className: "rtg-metric-label",
            children: ["Alt B\xF6lge", ":"]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("strong", {
            className: "rtg-metric-val",
            children: subRegions.length
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
          type: "button",
          className: "rtg-btn rtg-btn-compact",
          disabled: !bounds,
          onClick: handleCopyCoords,
          title: "Anchor X, Y koordinat\u0131n\u0131 kopyala",
          children: copiedCoords ? "Kopyaland\u0131!" : "Koordinat\u0131 Kopyala"
        })]
      })]
    }), notice && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
      className: `rtg-notice rtg-notice-${notice.type}`,
      role: "status",
      children: notice.message
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
      className: "rtg-layout",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
        className: "rtg-sidebar",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("section", {
          className: "rtg-card",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-card-head",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("h4", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                className: "rtg-step-badge",
                children: "1"
              }), "\xDClke / B\xF6lge Ara (OpenStreetMap)"]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
              className: "rtg-meta-tag",
              children: bounds ? `${activeBoundary.polygons.length} ${"poligon"} • ${bounds.totalPoints.toLocaleString()} ${"nokta"}` : "Se\xE7ilmedi"
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-search-row",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
              type: "text",
              className: "rtg-input",
              value: searchQuery,
              placeholder: "\xD6rn: Uzbekistan, T\xFCrkiye, Samarkand, Sakarya...",
              onInput: e => setSearchQuery(e.target.value),
              onKeyDown: e => {
                if (e.key === 'Enter') searchNominatim(searchQuery);
              }
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-primary",
              disabled: isSearching,
              onClick: () => searchNominatim(searchQuery),
              children: isSearching ? "Aran\u0131yor..." : "Ara"
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
            className: "rtg-quick-chips",
            children: QUICK_SEARCH_ITEMS.map(item => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
              type: "button",
              className: "rtg-chip-btn",
              disabled: isSearching,
              onClick: () => {
                setSearchQuery(item.query);
                searchNominatim(item.query);
              },
              children: item.label
            }, item.query))
          }), searchResults.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-results-wrap",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
              className: "rtg-field-hint",
              children: "E\u015Fle\u015Fen S\u0131n\u0131rlar (se\xE7mek i\xE7in t\u0131kla veya birle\u015Ftirmek i\xE7in + Ekle):"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
              className: "rtg-results-list",
              children: searchResults.map((feat, idx) => {
                const p = feat.properties || {};
                const displayName = p.display_name || p.name || `#${idx + 1}`;
                const osmBadge = p.osm_type && p.osm_id ? `${p.osm_type}/${p.osm_id}` : 'geojson';
                const isSelected = idx === selectedResultIdx;
                return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
                  className: "rtg-result-row",
                  children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("button", {
                    type: "button",
                    className: `rtg-result-item${isSelected ? ' active' : ''}`,
                    onClick: () => selectSearchResult(idx),
                    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                      className: "rtg-result-name",
                      children: displayName
                    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                      className: "rtg-result-badge",
                      children: osmBadge
                    })]
                  }), combinedMainRegions.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
                    type: "button",
                    className: "rtg-btn rtg-btn-xs rtg-btn-secondary rtg-result-add-btn",
                    title: "Bu b\xF6lgeyi mevcut \u015Fablona ekle",
                    onClick: () => addSearchResultToSelection(idx),
                    children: "+ Ekle"
                  })]
                }, `${osmBadge}-${idx}`);
              })
            })]
          }), combinedMainRegions.length > 1 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-selected-subregions-bar",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
              className: "rtg-slider-head",
              children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("strong", {
                children: ["Birle\u015Ftirilen B\xF6lgeler", " (", combinedMainRegions.length, ")"]
              })
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
              className: "rtg-selected-chips",
              children: combinedMainRegions.map(reg => {
                const regName = reg.name;
                return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
                  className: "rtg-font-chip rtg-region-chip",
                  children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                    children: regName
                  }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
                    type: "button",
                    "aria-label": `${regName} bölgesini çıkar`,
                    onClick: () => removeCombinedMainRegion(reg.id),
                    children: "\xD7"
                  })]
                }, reg.id);
              })
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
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
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("label", {
              className: "rtg-field-label",
              children: "Yedek: Yerel GeoJSON S\xFCr\xFCkle-B\u0131rak veya Se\xE7"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
              type: "file",
              className: "rtg-file-input",
              accept: ".geojson,.json,application/geo+json,application/json",
              onChange: e => handleGeoJSONFile(e.target.files?.[0])
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-divider-block",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-slider-head",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                children: "Deniz S\u0131n\u0131rlar\u0131 (Karasular\u0131)"
              }), maritimeMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.MARITIME_MODES.SEA_COLOR && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
                className: "rtg-sea-badge",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                  className: "rtg-sea-dot",
                  style: {
                    backgroundColor: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.GAME_SEA_COLOR_HEX
                  }
                }), _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.GAME_SEA_COLOR_HEX]
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("select", {
              className: "rtg-select",
              value: maritimeMode,
              onChange: e => {
                const nextMode = e.target.value;
                setMaritimeMode(nextMode);
                if (activeBoundary.bounds) {
                  generateTemplate({
                    maritimeMode: nextMode
                  });
                }
              },
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("option", {
                value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.MARITIME_MODES.SEA_COLOR,
                children: "Denizi Oyun Rengiyle Boya (#cae3ff)"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("option", {
                value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.MARITIME_MODES.CLIP,
                children: "Ger\xE7ek K\u0131y\u0131ya K\u0131rp (Deniz \u015Eeffaf)"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("option", {
                value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.MARITIME_MODES.RAW,
                children: "Ham OSM S\u0131n\u0131r\u0131 (Karasular\u0131 Dahil)"
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-field-hint",
              children: [maritimeMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.MARITIME_MODES.SEA_COLOR && "Ger\xE7ek k\u0131y\u0131 \u015Feridini korur; OSM karasular\u0131n\u0131 oyunun deniz rengiyle (#cae3ff) boyar ve d\u0131\u015F s\u0131n\u0131r\u0131 yaln\u0131zca kara k\u0131y\u0131lar\u0131na \xE7izer.", maritimeMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.MARITIME_MODES.CLIP && "OSM karasular\u0131n\u0131 tamamen \u015Feffaf yapar, ger\xE7ek k\u0131y\u0131 \u015Feridini \xE7izer ve Anchor X, Y koordinat\u0131n\u0131 karaya g\xF6re otomatik k\u0131rpar.", maritimeMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.MARITIME_MODES.RAW && "Karasular\u0131 dahil ham OpenStreetMap poligon s\u0131n\u0131r\u0131n\u0131 aynen kullan\u0131r."]
            }), maritimeMode !== _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.MARITIME_MODES.RAW && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("label", {
              className: "rtg-check-label",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
                type: "checkbox",
                checked: includeInlandLakes,
                onChange: e => {
                  const nextLakes = e.target.checked;
                  setIncludeInlandLakes(nextLakes);
                  if (activeBoundary.bounds) {
                    generateTemplate({
                      includeInlandLakes: nextLakes
                    });
                  }
                }
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                children: "\u0130\xE7 g\xF6lleri de deniz olarak say"
              })]
            })]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("section", {
          className: "rtg-card",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-card-head",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("h4", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                className: "rtg-step-badge",
                children: "2"
              }), "\u0130\xE7 B\xF6lge S\u0131n\u0131rlar\u0131"]
            }), activeBoundary.isIsolated && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-warn rtg-btn-xs",
              onClick: handleBackToMainCountry,
              children: "Ana \xDClkeye D\xF6n"
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-two-col",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("select", {
              className: "rtg-select",
              value: adminLevel,
              onChange: e => setAdminLevel(e.target.value),
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("option", {
                value: "4",
                children: "Seviye 4 (\u0130l / Eyalet / Vilayet)"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("option", {
                value: "5",
                children: "Seviye 5 (B\xF6lge / Alt Eyalet)"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("option", {
                value: "6",
                children: "Seviye 6 (\u0130l\xE7e / Alt B\xF6lge)"
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-secondary",
              disabled: !canFetchSubRegions,
              title: selectedOsm.type === 'relation' && Number.isFinite(selectedOsm.id) ? `OSM Relation ID: ${selectedOsm.id}` : "\u0130\xE7 s\u0131n\u0131rlar i\xE7in OpenStreetMap aramas\u0131ndan bir relation se\xE7in.",
              onClick: fetchInternalSubRegions,
              children: isFetchingSubRegions ? "Overpass Bekleniyor..." : "\u0130\xE7 S\u0131n\u0131rlar\u0131 Getir (Overpass)"
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-dropzone",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("label", {
              className: "rtg-field-label",
              children: "Yedek: Yerel Alt B\xF6lgeler GeoJSON Y\xFCkle (FeatureCollection)"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
              type: "file",
              className: "rtg-file-input",
              accept: ".geojson,.json,application/geo+json,application/json",
              onChange: e => handleSubRegionsGeoJSONFile(e.target.files?.[0])
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-divider-block",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-check-row",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("label", {
                className: "rtg-check-label",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
                  type: "checkbox",
                  checked: showInternalBorders,
                  onChange: e => setShowInternalBorders(e.target.checked)
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                  children: "\u0130\xE7 S\u0131n\u0131rlar\u0131 G\xF6ster"
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("label", {
                className: "rtg-check-label",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
                  type: "checkbox",
                  checked: showInternalNames,
                  onChange: e => setShowInternalNames(e.target.checked)
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                  children: "\u015Eehir / B\xF6lge \u0130simlerini Yaz"
                })]
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)(_RegionTemplatePanels_jsx__WEBPACK_IMPORTED_MODULE_3__.CityFontControls, {
              fontId: cityFontId,
              onChangeFontId: setCityFontId,
              fontSize: cityFontSize,
              onChangeFontSize: setCityFontSize,
              textColor: cityTextColor,
              onChangeTextColor: setCityTextColor,
              outlineEnabled: cityTextOutline,
              onChangeOutlineEnabled: setCityTextOutline,
              customFonts: customFonts,
              onUploadFontFile: handleUploadCustomFont,
              onRemoveCustomFont: handleRemoveCustomFont
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-slider-group",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                  children: "\u0130\xE7 S\u0131n\u0131r Kal\u0131nl\u0131\u011F\u0131"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
                  className: "rtg-mono",
                  children: [internalBorderWidth, " px"]
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
                type: "range",
                min: "1",
                max: "6",
                step: "1",
                value: internalBorderWidth,
                onInput: e => setInternalBorderWidth(Number(e.target.value))
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-palette-block",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                  children: "\u0130\xE7 S\u0131n\u0131r Rengi"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                  className: "rtg-mono",
                  children: internalBorderColor
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)(_RegionTemplatePanels_jsx__WEBPACK_IMPORTED_MODULE_3__.PaletteSwatches, {
                selectedHex: internalBorderColor,
                onSelect: setInternalBorderColor
              })]
            })]
          }), subRegions.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)(_RegionTemplatePanels_jsx__WEBPACK_IMPORTED_MODULE_3__.SubRegionSelector, {
            subRegions: subRegions,
            selectedIds: selectedSubRegionIds,
            highlightedSubRegionId: highlightedSubRegionId,
            isIsolated: activeBoundary.isIsolated,
            isolatedRegionIds: activeBoundary.isolatedRegionIds,
            onToggleSelect: handleToggleSubRegionSelect,
            onSelectMany: handleSelectManySubRegions,
            onClearSelection: () => setSelectedSubRegionIds([]),
            onIsolateSelected: isolateSubRegionsList,
            onIsolateSingle: reg => isolateSubRegionsList([reg]),
            onToggleHighlight: regId => {
              const nextHl = highlightedSubRegionId === regId ? null : regId;
              setHighlightedSubRegionId(nextHl);
              generateTemplate({
                highlightedSubRegionId: nextHl
              });
            },
            onClearHighlight: () => {
              setHighlightedSubRegionId(null);
              generateTemplate({
                highlightedSubRegionId: null
              });
            },
            onBackToMain: handleBackToMainCountry
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("section", {
          className: "rtg-card",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
            className: "rtg-card-head",
            children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("h4", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                className: "rtg-step-badge",
                children: "3"
              }), "Bayrak, Desen & Dolgu Ayarlar\u0131"]
            })
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-fill-mode-tabs",
            role: "tablist",
            "aria-label": "Dolgu Modu",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
              type: "button",
              role: "tab",
              "aria-selected": fillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.SOLID,
              className: `rtg-mode-tab${fillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.SOLID ? ' active' : ''}`,
              onClick: () => {
                setFillMode(_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.SOLID);
                if (activeBoundary.bounds) {
                  generateTemplate({
                    fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.SOLID,
                    skipFit: true
                  });
                }
              },
              children: "D\xFCz Renk"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
              type: "button",
              role: "tab",
              "aria-selected": fillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_IMAGE,
              className: `rtg-mode-tab${fillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_IMAGE ? ' active' : ''}`,
              onClick: () => {
                setFillMode(_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_IMAGE);
                if (activeBoundary.bounds && flagImage) {
                  generateTemplate({
                    fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_IMAGE,
                    skipFit: true
                  });
                }
              },
              children: "Bayrak Y\xFCkle"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
              type: "button",
              role: "tab",
              "aria-selected": fillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_STRIPES,
              className: `rtg-mode-tab${fillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_STRIPES ? ' active' : ''}`,
              onClick: () => {
                setFillMode(_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_STRIPES);
                if (activeBoundary.bounds) {
                  generateTemplate({
                    fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_STRIPES,
                    skipFit: true
                  });
                }
              },
              children: "\u015Eeritli Bayrak"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
              type: "button",
              role: "tab",
              "aria-selected": fillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.PATTERN,
              className: `rtg-mode-tab${fillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.PATTERN ? ' active' : ''}`,
              onClick: () => {
                setFillMode(_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.PATTERN);
                if (activeBoundary.bounds && patternImage) {
                  generateTemplate({
                    fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.PATTERN,
                    skipFit: true
                  });
                }
              },
              children: "Tekrarl\u0131 Desen"
            })]
          }), fillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.SOLID && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-palette-block",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-slider-head",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                children: "D\xFCz Dolgu Rengi"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                className: "rtg-mono",
                children: solidColor
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)(_RegionTemplatePanels_jsx__WEBPACK_IMPORTED_MODULE_3__.PaletteSwatches, {
              selectedHex: solidColor,
              onSelect: hex => {
                setSolidColor(hex);
                if (activeBoundary.bounds) {
                  generateTemplate({
                    fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.SOLID,
                    solidColor: hex,
                    skipFit: true
                  });
                }
              }
            })]
          }), fillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_IMAGE && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)(_RegionTemplatePanels_jsx__WEBPACK_IMPORTED_MODULE_3__.FlagImageControls, {
            flagImage: flagImage,
            flagImageName: flagImageName,
            flagImagePreviewUrl: flagImagePreviewUrl,
            fitMode: flagFitMode,
            onChangeFitMode: nextFit => {
              setFlagFitMode(nextFit);
              if (activeBoundary.bounds && flagImage) {
                generateTemplate({
                  fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_IMAGE,
                  flagFitMode: nextFit,
                  skipFit: true
                });
              }
            },
            zoom: flagZoom,
            onChangeZoom: setFlagZoom,
            offsetX: flagOffsetX,
            onChangeOffsetX: setFlagOffsetX,
            offsetY: flagOffsetY,
            onChangeOffsetY: setFlagOffsetY,
            clipToBoundary: flagClipToBoundary,
            onChangeClipToBoundary: nextClip => {
              setFlagClipToBoundary(nextClip);
              if (activeBoundary.bounds && flagImage) {
                generateTemplate({
                  fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_IMAGE,
                  flagClipToBoundary: nextClip,
                  skipFit: true
                });
              }
            },
            onUploadFlagFile: handleFlagFile,
            onRemoveFlagImage: () => {
              setFlagImage(null);
              setFlagImageName('');
              setFlagImagePreviewUrl('');
              showNotice("Bayrak g\xF6rseli kald\u0131r\u0131ld\u0131.", 'info');
              if (activeBoundary.bounds) {
                generateTemplate({
                  fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.SOLID,
                  flagImage: null,
                  skipFit: true
                });
              }
            },
            onApplyFlag: () => generateTemplate({
              fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_IMAGE,
              skipFit: true
            }),
            hasBounds: Boolean(bounds)
          }), fillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_STRIPES && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)(_RegionTemplatePanels_jsx__WEBPACK_IMPORTED_MODULE_3__.StripedFlagDesigner, {
            stripes: flagStripes,
            onChangeStripes: setFlagStripes,
            orientation: flagOrientation,
            onChangeOrientation: setFlagOrientation,
            clipToBoundary: flagClipToBoundary,
            onChangeClipToBoundary: nextClip => {
              setFlagClipToBoundary(nextClip);
              if (activeBoundary.bounds) {
                generateTemplate({
                  fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_STRIPES,
                  flagClipToBoundary: nextClip,
                  skipFit: true
                });
              }
            },
            onApplyFlag: () => generateTemplate({
              fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.FLAG_STRIPES,
              skipFit: true
            }),
            hasBounds: Boolean(bounds)
          }), fillMode === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.PATTERN && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)(preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.Fragment, {
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-slider-head",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("strong", {
                children: "Tekrarl\u0131 Desen G\xF6rseli"
              }), patternImage && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
                type: "button",
                className: "rtg-link-btn rtg-danger-link",
                onClick: () => {
                  setPatternImage(null);
                  if (patternInputRef.current) {
                    patternInputRef.current.value = '';
                  }
                  showNotice("Desen kald\u0131r\u0131ld\u0131, d\xFCz dolgu rengine ge\xE7ildi.", 'info');
                  setFillMode(_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.SOLID);
                  if (activeBoundary.bounds) {
                    generateTemplate({
                      fillMode: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FILL_MODES.SOLID,
                      patternImage: null,
                      skipFit: true
                    });
                  }
                },
                children: "Deseni Kald\u0131r"
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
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
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("label", {
                className: "rtg-field-label",
                children: "Kendi Desen G\xF6rselini Y\xFCkle veya S\xFCr\xFCkle (PNG/JPG/WebP)"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
                ref: patternInputRef,
                type: "file",
                className: "rtg-file-input",
                accept: "image/png,image/jpeg,image/webp",
                onChange: e => handlePatternFile(e.target.files?.[0])
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-slider-group",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                  children: "Desen \xD6l\xE7e\u011Fi (Nearest-Neighbor)"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
                  className: "rtg-mono",
                  children: [patternScale.toFixed(2), "x"]
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
                type: "range",
                min: "0.25",
                max: "4.0",
                step: "0.25",
                value: patternScale,
                onInput: e => setPatternScale(parseFloat(e.target.value))
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("label", {
              className: "rtg-check-label",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
                type: "checkbox",
                checked: mirrorTile,
                onChange: e => setMirrorTile(e.target.checked)
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                children: "Kesintisiz 2\xD72 Aynal\u0131 D\xF6\u015Feme (Seamless Mirror)"
              })]
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
            className: "rtg-divider-block",
            children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)(_RegionTemplatePanels_jsx__WEBPACK_IMPORTED_MODULE_3__.BorderStyleBox, {
              bands: outerBorderBands,
              onChangeBands: setOuterBorderBands,
              borderStyle: outerBorderStyle,
              onChangeBorderStyle: setOuterBorderStyle
            })
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)(_RegionTemplatePanels_jsx__WEBPACK_IMPORTED_MODULE_3__.CustomArtManager, {
          artLayers: artLayers,
          selectedArtId: selectedArtId,
          onSelectArtId: setSelectedArtId,
          onUploadArtFiles: handleUploadArtFiles,
          onUpdateArtLayer: handleUpdateArtLayer,
          onRemoveArtLayer: handleRemoveArtLayer,
          onMoveArtLayer: handleMoveArtLayer,
          onCenterArtLayer: handleCenterArtLayer,
          showArtFrames: showArtFrames,
          onToggleArtFrames: setShowArtFrames,
          hasBounds: Boolean(bounds)
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("section", {
          className: "rtg-card",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-card-head",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("h4", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                className: "rtg-step-badge",
                children: "5"
              }), "30 Renkli Oyun Paleti"]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
              className: "rtg-locked-badge",
              children: "%100 Kilitli"
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)(_RegionTemplatePanels_jsx__WEBPACK_IMPORTED_MODULE_3__.PaletteSwatches, {
            readOnly: true
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("label", {
            className: "rtg-dither-box",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
                className: "rtg-dither-title",
                children: "Floyd-Steinberg Dithering"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
                className: "rtg-field-hint",
                children: "Renk ge\xE7i\u015Flerini noktal\u0131 dokuyla yumu\u015Fat\u0131r"
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
              type: "checkbox",
              checked: useDither,
              onChange: e => setUseDither(e.target.checked)
            })]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("section", {
          className: "rtg-card",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
            className: "rtg-card-head",
            children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("h4", {
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                className: "rtg-step-badge",
                children: "6"
              }), "\xD6zel Metin Katman\u0131"]
            })
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
            type: "text",
            className: "rtg-input rtg-mono",
            value: customText,
            placeholder: "Metin yaz\u0131n (bo\u015F b\u0131rak\u0131labilir)",
            onInput: e => setCustomText(e.target.value)
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("select", {
            className: "rtg-select",
            "aria-label": "Metin Katman\u0131 Fontu",
            value: customTextFontId,
            onChange: e => setCustomTextFontId(e.target.value),
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("optgroup", {
              label: "Haz\u0131r Fontlar",
              children: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.FONT_PRESETS.map(f => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("option", {
                value: f.id,
                children: f.label
              }, f.id))
            }), customFonts.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("optgroup", {
              label: "Y\xFCklenen \xD6zel Fontlar",
              children: customFonts.map(cf => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("option", {
                value: cf.id,
                children: cf.familyName
              }, cf.id))
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-three-col",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-slider-group",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                  children: "\xD6l\xE7ek"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                  className: "rtg-mono",
                  children: textScale
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
                type: "range",
                min: "1",
                max: "14",
                step: "1",
                value: textScale,
                onInput: e => setTextScale(Number(e.target.value))
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-slider-group",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                  children: "X (%)"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
                  className: "rtg-mono",
                  children: [textX, "%"]
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
                type: "range",
                min: "0",
                max: "100",
                step: "1",
                value: textX,
                onInput: e => setTextX(Number(e.target.value))
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-slider-group",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
                className: "rtg-slider-head",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                  children: "Y (%)"
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
                  className: "rtg-mono",
                  children: [textY, "%"]
                })]
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("input", {
                type: "range",
                min: "0",
                max: "100",
                step: "1",
                value: textY,
                onInput: e => setTextY(Number(e.target.value))
              })]
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-palette-block",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-slider-head",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                children: "Metin Rengi"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                className: "rtg-mono",
                children: textColor
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)(_RegionTemplatePanels_jsx__WEBPACK_IMPORTED_MODULE_3__.PaletteSwatches, {
              selectedHex: textColor,
              onSelect: setTextColor
            })]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
          className: "rtg-actions-footer",
          children: [progress.visible && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-progress-wrap",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
              className: "rtg-slider-head",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
                className: "rtg-accent-text",
                children: progress.label
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
                className: "rtg-mono",
                children: [Math.round(progress.percent), "%"]
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
              className: "rtg-progress-track",
              children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
                className: "rtg-progress-fill",
                style: {
                  width: `${Math.min(100, Math.max(0, progress.percent))}%`
                }
              })
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
            type: "button",
            className: "rtg-btn rtg-btn-primary rtg-btn-full",
            disabled: !bounds || isProcessing,
            onClick: () => generateTemplate(),
            children: isProcessing ? "Olu\u015Fturuluyor..." : "\u015Eablonu Olu\u015Ftur / G\xFCncelle"
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
            type: "button",
            className: "rtg-btn rtg-btn-success rtg-btn-full",
            disabled: !hasRendered || isProcessing,
            onClick: handleDownloadPng,
            children: "PNG \u0130ndir (1:1 \u015Eeffaf)"
          })]
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
        className: "rtg-preview-pane",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
          className: "rtg-preview-toolbar",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-status-line",
            title: statusText,
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
              className: `rtg-status-dot${isProcessing ? ' busy' : ''}`
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("span", {
              className: "rtg-status-text",
              children: statusText
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-zoom-controls",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs rtg-mono",
              title: "Haritay\u0131 Uzakla\u015Ft\u0131r",
              onClick: () => setViewTransform(prev => ({
                ...prev,
                zoom: Math.max(0.05, prev.zoom * 0.8)
              })),
              children: "\u2212"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
              className: "rtg-zoom-readout",
              children: [Math.round(viewTransform.zoom * 100), "%"]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs rtg-mono",
              title: "Haritay\u0131 Yak\u0131nla\u015Ft\u0131r",
              onClick: () => setViewTransform(prev => ({
                ...prev,
                zoom: Math.min(16, prev.zoom * 1.25)
              })),
              children: "+"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs",
              onClick: () => fitCanvasToViewport(),
              children: "S\u0131\u011Fd\u0131r"
            })]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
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
          children: [!hasRendered && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: "rtg-empty-state",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("h4", {
              children: "Hen\xFCz \u015Eablon Olu\u015Fturulmad\u0131"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("p", {
              children: "Sol panelden herhangi bir \xFClke veya b\xF6lge aray\u0131n. Ard\u0131ndan \u0130\xE7 S\u0131n\u0131rlar\u0131 Getir ile il/eyalet s\u0131n\u0131rlar\u0131n\u0131 ekleyebilir, tek bir b\xF6lgeyi izole edebilir veya kendi desen g\xF6rselinizi y\xFCkleyip 1:1 \u015Feffaf PNG indirebilirsiniz."
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
            className: `rtg-canvas-wrapper${hasRendered ? '' : ' hidden'}`,
            style: {
              '--rtg-zoom': viewTransform.zoom,
              transform: `translate(${viewTransform.panX}px, ${viewTransform.panY}px) scale(${viewTransform.zoom})`
            },
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("canvas", {
              ref: previewCanvasRef,
              className: "rtg-preview-canvas"
            }), hasRendered && showArtFrames && artLayers.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("div", {
              className: "rtg-art-overlay-layer",
              children: artLayers.map(layer => {
                if (!layer.visible) return null;
                const rect = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_2__.computeArtLayerDrawRect)(layer);
                const isSelected = layer.id === selectedArtId;
                const isBeingDragged = layer.id === draggingArtId;
                const layerName = layer.name;
                return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("div", {
                  role: "button",
                  tabIndex: 0,
                  "aria-label": `${layerName} art katmanını taşı`,
                  "data-testid": `rtg-art-frame-${layer.id}`,
                  className: `rtg-art-frame${isSelected ? ' selected' : ''}` + `${isBeingDragged ? ' dragging' : ''}`,
                  style: {
                    left: `${rect.x - cropOffsetX}px`,
                    top: `${rect.y - cropOffsetY}px`,
                    width: `${rect.drawW}px`,
                    height: `${rect.drawH}px`
                  },
                  onKeyDown: e => {
                    const step = e.shiftKey ? 10 : 1;
                    if (e.key === 'ArrowLeft') {
                      e.preventDefault();
                      handleUpdateArtLayer(layer.id, {
                        x: layer.x - step
                      }, true);
                    } else if (e.key === 'ArrowRight') {
                      e.preventDefault();
                      handleUpdateArtLayer(layer.id, {
                        x: layer.x + step
                      }, true);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      handleUpdateArtLayer(layer.id, {
                        y: layer.y - step
                      }, true);
                    } else if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      handleUpdateArtLayer(layer.id, {
                        y: layer.y + step
                      }, true);
                    }
                  },
                  onMouseDown: e => {
                    e.stopPropagation();
                    e.preventDefault();
                    setSelectedArtId(layer.id);
                    setDraggingArtId(layer.id);
                    artDragRef.current = {
                      mode: 'move',
                      layerId: layer.id,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origX: layer.x,
                      origY: layer.y,
                      origScale: layer.scale,
                      natWidth: layer.width,
                      moved: false
                    };
                  },
                  children: [isBeingDragged && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("img", {
                    src: layer.previewUrl,
                    alt: "",
                    className: "rtg-art-ghost-img",
                    style: {
                      opacity: layer.opacity
                    },
                    draggable: false
                  }), isSelected && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)(preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.Fragment, {
                    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsxs)("span", {
                      className: "rtg-art-tag",
                      children: [layerName, " (", rect.x, ", ", rect.y, ")"]
                    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_4__.jsx)("button", {
                      type: "button",
                      className: "rtg-art-resize-handle",
                      "aria-label": `${layerName} art katmanını boyutlandır`,
                      title: "Boyutland\u0131rmak i\xE7in s\xFCr\xFCkle",
                      onMouseDown: e => {
                        e.stopPropagation();
                        e.preventDefault();
                        setDraggingArtId(layer.id);
                        artDragRef.current = {
                          mode: 'resize',
                          layerId: layer.id,
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          origX: layer.x,
                          origY: layer.y,
                          origScale: layer.scale,
                          natWidth: layer.width,
                          moved: false
                        };
                      }
                    })]
                  })]
                }, layer.id);
              })
            })]
          })]
        })]
      })]
    })]
  });
}
/* harmony default export */ __webpack_exports__["default"] = (RegionTemplateGenerator);

/***/ }),

/***/ "./src/components/windows/RegionTemplatePanels.jsx":
/*!*********************************************************!*\
  !*** ./src/components/windows/RegionTemplatePanels.jsx ***!
  \*********************************************************/
/***/ (function(__unused_webpack_module, __webpack_exports__, __webpack_require__) {

__webpack_require__.r(__webpack_exports__);
/* harmony export */ __webpack_require__.d(__webpack_exports__, {
/* harmony export */   BorderStyleBox: function() { return /* binding */ BorderStyleBox; },
/* harmony export */   CityFontControls: function() { return /* binding */ CityFontControls; },
/* harmony export */   CustomArtManager: function() { return /* binding */ CustomArtManager; },
/* harmony export */   FILL_MODES: function() { return /* reexport safe */ _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.FILL_MODES; },
/* harmony export */   FlagImageControls: function() { return /* binding */ FlagImageControls; },
/* harmony export */   PaletteSwatches: function() { return /* binding */ PaletteSwatches; },
/* harmony export */   StripedFlagDesigner: function() { return /* binding */ StripedFlagDesigner; },
/* harmony export */   SubRegionSelector: function() { return /* binding */ SubRegionSelector; }
/* harmony export */ });
/* harmony import */ var preact_hooks__WEBPACK_IMPORTED_MODULE_0__ = __webpack_require__(/*! preact/hooks */ "./node_modules/preact/hooks/dist/hooks.module.js");
/* harmony import */ var _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__ = __webpack_require__(/*! ../../utils/regionTemplateEngine.js */ "./src/utils/regionTemplateEngine.js");
/* harmony import */ var preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__ = __webpack_require__(/*! preact/jsx-runtime */ "./node_modules/preact/jsx-runtime/dist/jsxRuntime.module.js");
/**
 * Modular control panels for RegionTemplateGenerator:
 * - PaletteSwatches (30-color locked PixelStates palette)
 * - BorderStyleBox (ordered 1..N color bands, thickness, border pattern style)
 * - CityFontControls (font family, custom font upload, size, color & outline)
 * - CustomArtManager (multi-layer art uploader + manual placement controls)
 */




const DEFAULT_NEXT_BAND_COLORS = ['#000000', '#ffffff', '#e50000', '#fff889', '#0083c7', '#02be01', '#cf6ee4', '#e59500'];
function PaletteSwatches({
  selectedHex,
  onSelect,
  readOnly = false
}) {
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
    className: "rtg-swatch-grid",
    children: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.REGION_GAME_PALETTE_HEX.map(hex => {
      const isSelected = !readOnly && hex.toLowerCase() === String(selectedHex || '').toLowerCase();
      if (readOnly) {
        return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          className: "rtg-swatch rtg-swatch-readonly",
          style: {
            backgroundColor: hex
          },
          title: hex
        }, hex);
      }
      return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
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
function BorderStyleBox({
  bands,
  onChangeBands,
  borderStyle,
  onChangeBorderStyle
}) {
  const [selectedBandIdx, setSelectedBandIdx] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(0);
  const safeIdx = Math.max(0, Math.min(selectedBandIdx, Math.max(0, bands.length - 1)));
  const activeBand = bands[safeIdx] || null;
  const totalPx = bands.reduce((sum, b) => sum + Math.max(0, Math.round(Number(b.thickness) || 0)), 0);
  const addBand = () => {
    if (bands.length >= _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.MAX_BORDER_BANDS) return;
    const nextColor = DEFAULT_NEXT_BAND_COLORS[bands.length % DEFAULT_NEXT_BAND_COLORS.length];
    const next = [...bands, {
      id: `band-${Date.now()}-${bands.length}`,
      color: nextColor,
      thickness: 2
    }];
    onChangeBands(next);
    setSelectedBandIdx(next.length - 1);
  };
  const updateBand = (index, patch) => {
    const next = bands.map((b, i) => i === index ? {
      ...b,
      ...patch
    } : b);
    onChangeBands(next);
  };
  const removeBand = index => {
    const next = bands.filter((_, i) => i !== index);
    onChangeBands(next);
    setSelectedBandIdx(Math.max(0, Math.min(safeIdx, next.length - 1)));
  };
  const moveBand = (index, dir) => {
    const target = index + dir;
    if (target < 0 || target >= bands.length) return;
    const next = bands.slice();
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    onChangeBands(next);
    setSelectedBandIdx(target);
  };
  const applyPreset = (presetBands, style = borderStyle) => {
    const stamped = presetBands.map((b, i) => ({
      id: `preset-${Date.now()}-${i}`,
      color: b.color,
      thickness: b.thickness
    }));
    onChangeBands(stamped);
    onChangeBorderStyle(style);
    setSelectedBandIdx(0);
  };
  const activeNum = safeIdx + 1;
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
    className: "rtg-border-box",
    "data-testid": "rtg-border-style-box",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-slider-head",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("strong", {
        children: "D\u0131\u015F S\u0131n\u0131r Tarz\u0131 & Renk Katmanlar\u0131"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
        className: "rtg-mono",
        children: ["Toplam", ": ", totalPx, " px"]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-two-col",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("select", {
        className: "rtg-select",
        "aria-label": "S\u0131n\u0131r Desen Tarz\u0131",
        value: borderStyle,
        onChange: e => onChangeBorderStyle(e.target.value),
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.BORDER_STYLES.SOLID,
          children: "D\xFCz (Kesintisiz)"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.BORDER_STYLES.DASHED,
          children: "Kesikli (Dashed)"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.BORDER_STYLES.DOTTED,
          children: "Noktal\u0131 (Dotted)"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.BORDER_STYLES.CHECKER,
          children: "Dama / \u0130ki Tonlu (Checker)"
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("button", {
        type: "button",
        className: "rtg-btn rtg-btn-secondary",
        disabled: bands.length >= _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.MAX_BORDER_BANDS,
        onClick: addBand,
        children: ["+ ", "Renk Katman\u0131 Ekle"]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-quick-chips",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-chip-btn",
        onClick: () => applyPreset([{
          color: '#000000',
          thickness: 3
        }], _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.BORDER_STYLES.SOLID),
        children: "Tek Renk (3px)"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-chip-btn",
        onClick: () => applyPreset([{
          color: '#000000',
          thickness: 2
        }, {
          color: '#ffffff',
          thickness: 2
        }], _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.BORDER_STYLES.SOLID),
        children: "\xC7ift (Siyah-Beyaz)"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-chip-btn",
        onClick: () => applyPreset([{
          color: '#000000',
          thickness: 2
        }, {
          color: '#ffffff',
          thickness: 1
        }, {
          color: '#e50000',
          thickness: 2
        }], _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.BORDER_STYLES.SOLID),
        children: "3'l\xFC \u015Eerit"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-chip-btn",
        onClick: () => applyPreset([{
          color: '#000000',
          thickness: 1
        }, {
          color: '#e50000',
          thickness: 1
        }, {
          color: '#fff889',
          thickness: 1
        }, {
          color: '#02be01',
          thickness: 1
        }, {
          color: '#0083c7',
          thickness: 1
        }], _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.BORDER_STYLES.SOLID),
        children: "5 Renkli \u015Eerit"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-chip-btn",
        onClick: () => applyPreset([], _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.BORDER_STYLES.SOLID),
        children: "S\u0131n\u0131rs\u0131z (0px)"
      })]
    }), bands.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
      className: "rtg-band-preview",
      title: "En D\u0131\u015Ftan (1. Renk) \u0130\xE7e Do\u011Fru",
      children: bands.map((b, i) => {
        const bandNum = i + 1;
        const bandW = Math.max(1, Number(b.thickness) || 1);
        return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
          className: "rtg-band-preview-seg",
          style: {
            backgroundColor: b.color,
            flexGrow: bandW
          },
          title: `${bandNum}. ${"Renk"}: ${b.color} (${bandW} px)`
        }, b.id);
      })
    }), bands.length === 0 ? (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
      className: "rtg-field-hint",
      children: "D\u0131\u015F s\u0131n\u0131r yok. 1., 2., 3. renk katmanlar\u0131n\u0131 eklemek i\xE7in \"+ Renk Katman\u0131 Ekle\" butonuna t\u0131kla."
    }) : (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
      className: "rtg-band-list",
      children: bands.map((band, idx) => {
        const isSelected = idx === safeIdx;
        const orderNum = idx + 1;
        return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
          className: `rtg-band-row${isSelected ? ' active' : ''}`,
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("button", {
            type: "button",
            className: "rtg-band-select-btn",
            onClick: () => setSelectedBandIdx(idx),
            "aria-pressed": isSelected,
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
              className: "rtg-band-swatch",
              style: {
                backgroundColor: band.color
              }
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
              className: "rtg-band-label",
              children: `${orderNum}. Renk`
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
            className: "rtg-band-thick-ctrl",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
              type: "range",
              min: "1",
              max: "12",
              step: "1",
              "aria-label": `${orderNum}. Renk Kalınlığı`,
              value: band.thickness,
              onInput: e => updateBand(idx, {
                thickness: Number(e.target.value)
              })
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
              className: "rtg-mono rtg-band-px",
              children: [band.thickness, "px"]
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
            className: "rtg-band-actions",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs",
              disabled: idx === 0,
              "aria-label": `${orderNum}. rengi dışa taşı`,
              title: "D\u0131\u015Fa Ta\u015F\u0131",
              onClick: () => moveBand(idx, -1),
              children: "\u2191"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs",
              disabled: idx === bands.length - 1,
              "aria-label": `${orderNum}. rengi içe taşı`,
              title: "\u0130\xE7e Ta\u015F\u0131",
              onClick: () => moveBand(idx, 1),
              children: "\u2193"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs rtg-danger-btn",
              "aria-label": `${orderNum}. rengi kaldır`,
              title: "Kald\u0131r",
              onClick: () => removeBand(idx),
              children: "\xD7"
            })]
          })]
        }, band.id);
      })
    }), activeBand && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-palette-block",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
        className: "rtg-slider-head",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          children: `${activeNum}. Renk için renk seç`
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          className: "rtg-mono",
          children: activeBand.color
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)(PaletteSwatches, {
        selectedHex: activeBand.color,
        onSelect: hex => updateBand(safeIdx, {
          color: hex
        })
      })]
    })]
  });
}
function CityFontControls({
  fontId,
  onChangeFontId,
  fontSize,
  onChangeFontSize,
  textColor,
  onChangeTextColor,
  outlineEnabled,
  onChangeOutlineEnabled,
  customFonts,
  onUploadFontFile,
  onRemoveCustomFont
}) {
  const fontInputRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
    className: "rtg-font-box",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-slider-head",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("strong", {
        children: "\u015Eehir / B\xF6lge \u0130sim Fontu & Boyutu"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
        className: "rtg-mono",
        children: [fontSize, " px"]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("select", {
      className: "rtg-select",
      "aria-label": "\u015Eehir / B\xF6lge Fontu",
      value: fontId,
      onChange: e => onChangeFontId(e.target.value),
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("optgroup", {
        label: "Haz\u0131r Fontlar",
        children: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.FONT_PRESETS.map(f => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: f.id,
          children: f.label
        }, f.id))
      }), customFonts.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("optgroup", {
        label: "Y\xFCklenen \xD6zel Fontlar",
        children: customFonts.map(cf => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: cf.id,
          children: cf.familyName
        }, cf.id))
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-slider-group",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
        className: "rtg-slider-head",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          children: "\u015Eehir \u0130sim Boyutu"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
          className: "rtg-mono",
          children: [fontSize, " px"]
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
        type: "range",
        min: "7",
        max: "72",
        step: "1",
        "aria-label": "\u015Eehir \u0130sim Boyutu",
        value: fontSize,
        onInput: e => onChangeFontSize(Number(e.target.value))
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("label", {
      className: "rtg-check-label",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
        type: "checkbox",
        checked: outlineEnabled,
        onChange: e => onChangeOutlineEnabled(e.target.checked)
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
        children: "\u015Eehir \u0130simlerinin Arkas\u0131na Siyah Kontur Ekle"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-palette-block",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
        className: "rtg-slider-head",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          children: "\u015Eehir \u0130sim Rengi"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          className: "rtg-mono",
          children: textColor
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)(PaletteSwatches, {
        selectedHex: textColor,
        onSelect: onChangeTextColor
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-dropzone",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("label", {
        className: "rtg-field-label",
        children: "Kendi Fontunu Y\xFCkle (.ttf, .otf, .woff, .woff2)"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
        ref: fontInputRef,
        type: "file",
        className: "rtg-file-input",
        accept: ".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2",
        onChange: e => {
          const file = e.target.files?.[0];
          if (file) {
            onUploadFontFile(file);
            if (fontInputRef.current) fontInputRef.current.value = '';
          }
        }
      })]
    }), customFonts.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
      className: "rtg-custom-font-list",
      children: customFonts.map(cf => (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
        className: "rtg-font-chip",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          style: {
            fontFamily: `"${cf.familyName}", sans-serif`
          },
          children: cf.familyName
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
          type: "button",
          className: "rtg-font-chip-del",
          "aria-label": "Fontu kald\u0131r",
          onClick: () => onRemoveCustomFont(cf.id),
          children: "\xD7"
        })]
      }, cf.id))
    })]
  });
}
function CustomArtManager({
  artLayers,
  selectedArtId,
  onSelectArtId,
  onUploadArtFiles,
  onUpdateArtLayer,
  onRemoveArtLayer,
  onMoveArtLayer,
  onCenterArtLayer,
  showArtFrames,
  onToggleArtFrames,
  hasBounds
}) {
  const [dragActive, setDragActive] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const inputRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  const selectedLayer = artLayers.find(l => l.id === selectedArtId) || null;
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("section", {
    className: "rtg-card",
    "data-testid": "rtg-custom-art-card",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-card-head",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("h4", {
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          className: "rtg-step-badge",
          children: "4"
        }), "\xD6zel Art Y\xFCkleme & Elle Yerle\u015Ftirme"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
        className: "rtg-meta-tag",
        children: [artLayers.length, " ", "katman"]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: `rtg-dropzone${dragActive ? ' drag-active' : ''}`,
      onDragOver: e => {
        e.preventDefault();
        setDragActive(true);
      },
      onDragLeave: () => setDragActive(false),
      onDrop: e => {
        e.preventDefault();
        setDragActive(false);
        if (e.dataTransfer.files?.length) {
          onUploadArtFiles(e.dataTransfer.files);
        }
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("label", {
        className: "rtg-field-label",
        children: "Kendi Art / Logo / Bayra\u011F\u0131n\u0131 Y\xFCkle (PNG/JPG/WebP)"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
        ref: inputRef,
        type: "file",
        multiple: true,
        className: "rtg-file-input",
        accept: "image/png,image/jpeg,image/webp,image/gif",
        onChange: e => {
          if (e.target.files?.length) {
            onUploadArtFiles(e.target.files);
            if (inputRef.current) inputRef.current.value = '';
          }
        }
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
      className: "rtg-field-hint",
      children: "Y\xFCkledi\u011Fin art\u0131 sa\u011Fdaki \xF6nizleme \xFCzerinde fare ile s\xFCr\xFCkleyip konumland\u0131rabilir veya sa\u011F alt k\xF6\u015Fesinden boyutland\u0131rabilirsin."
    }), artLayers.length > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)(preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.Fragment, {
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("label", {
        className: "rtg-check-label",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
          type: "checkbox",
          checked: showArtFrames,
          onChange: e => onToggleArtFrames(e.target.checked)
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          children: "\xD6nizlemede S\xFCr\xFCkleme \xC7er\xE7evelerini G\xF6ster"
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
        className: "rtg-art-list",
        children: artLayers.map((layer, idx) => {
          const isSelected = layer.id === selectedArtId;
          return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
            className: `rtg-art-row${isSelected ? ' active' : ''}`,
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("button", {
              type: "button",
              className: "rtg-art-row-main",
              onClick: () => onSelectArtId(layer.id),
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("img", {
                src: layer.previewUrl,
                alt: layer.name,
                className: "rtg-art-thumb"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
                className: "rtg-art-meta",
                children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
                  className: "rtg-art-name",
                  children: layer.name
                }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
                  className: "rtg-art-dims",
                  children: [Math.round(layer.width * layer.scale), "\xD7", Math.round(layer.height * layer.scale), " px", ' • ', "X:", Math.round(layer.x), " Y:", Math.round(layer.y)]
                })]
              })]
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
              className: "rtg-band-actions",
              children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
                type: "button",
                className: "rtg-btn rtg-btn-xs",
                title: layer.visible ? "Katman\u0131 Gizle" : "Katman\u0131 G\xF6ster",
                "aria-label": layer.visible ? "Katman\u0131 Gizle" : "Katman\u0131 G\xF6ster",
                onClick: () => onUpdateArtLayer(layer.id, {
                  visible: !layer.visible
                }, true),
                children: layer.visible ? '👁' : '🚫'
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
                type: "button",
                className: "rtg-btn rtg-btn-xs",
                disabled: idx === 0,
                title: "Yukar\u0131 Ta\u015F\u0131",
                "aria-label": "Yukar\u0131 Ta\u015F\u0131",
                onClick: () => onMoveArtLayer(idx, -1),
                children: "\u2191"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
                type: "button",
                className: "rtg-btn rtg-btn-xs",
                disabled: idx === artLayers.length - 1,
                title: "A\u015Fa\u011F\u0131 Ta\u015F\u0131",
                "aria-label": "A\u015Fa\u011F\u0131 Ta\u015F\u0131",
                onClick: () => onMoveArtLayer(idx, 1),
                children: "\u2193"
              }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
                type: "button",
                className: "rtg-btn rtg-btn-xs rtg-danger-btn",
                title: "Art\u0131 Sil",
                "aria-label": "Art\u0131 Sil",
                onClick: () => onRemoveArtLayer(layer.id),
                children: "\xD7"
              })]
            })]
          }, layer.id);
        })
      }), selectedLayer && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
        className: "rtg-divider-block",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
          className: "rtg-slider-head",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("strong", {
            children: selectedLayer.name
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
            className: "rtg-subregion-actions",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs",
              disabled: !hasBounds,
              onClick: () => onCenterArtLayer(selectedLayer.id),
              children: "Ortala"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs",
              onClick: () => onUpdateArtLayer(selectedLayer.id, {
                scale: 1
              }, true),
              children: "1x"
            })]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
          className: "rtg-two-col",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("label", {
            className: "rtg-num-field",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
              children: "X (px)"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
              type: "number",
              className: "rtg-input rtg-mono",
              value: Math.round(selectedLayer.x),
              onInput: e => onUpdateArtLayer(selectedLayer.id, {
                x: Number(e.target.value) || 0
              }, false),
              onChange: e => onUpdateArtLayer(selectedLayer.id, {
                x: Number(e.target.value) || 0
              }, true)
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("label", {
            className: "rtg-num-field",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
              children: "Y (px)"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
              type: "number",
              className: "rtg-input rtg-mono",
              value: Math.round(selectedLayer.y),
              onInput: e => onUpdateArtLayer(selectedLayer.id, {
                y: Number(e.target.value) || 0
              }, false),
              onChange: e => onUpdateArtLayer(selectedLayer.id, {
                y: Number(e.target.value) || 0
              }, true)
            })]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
          className: "rtg-slider-group",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
            className: "rtg-slider-head",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
              children: "Art \xD6l\xE7e\u011Fi"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
              className: "rtg-mono",
              children: [selectedLayer.scale.toFixed(2), "x"]
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
            type: "range",
            min: "0.1",
            max: "6.0",
            step: "0.05",
            "aria-label": "Art \xD6l\xE7e\u011Fi",
            value: selectedLayer.scale,
            onInput: e => onUpdateArtLayer(selectedLayer.id, {
              scale: parseFloat(e.target.value) || 1
            }, false),
            onChange: e => onUpdateArtLayer(selectedLayer.id, {
              scale: parseFloat(e.target.value) || 1
            }, true)
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
          className: "rtg-slider-group",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
            className: "rtg-slider-head",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
              children: "Opakl\u0131k"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
              className: "rtg-mono",
              children: [Math.round(selectedLayer.opacity * 100), "%"]
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
            type: "range",
            min: "0.1",
            max: "1",
            step: "0.05",
            "aria-label": "Opakl\u0131k",
            value: selectedLayer.opacity,
            onInput: e => onUpdateArtLayer(selectedLayer.id, {
              opacity: parseFloat(e.target.value) || 1
            }, false),
            onChange: e => onUpdateArtLayer(selectedLayer.id, {
              opacity: parseFloat(e.target.value) || 1
            }, true)
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("label", {
          className: "rtg-check-label",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
            type: "checkbox",
            checked: selectedLayer.clipToBoundary,
            onChange: e => onUpdateArtLayer(selectedLayer.id, {
              clipToBoundary: e.target.checked
            }, true)
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
            children: "Art\u0131 \xDClke S\u0131n\u0131r\u0131 \u0130\xE7inde K\u0131rp"
          })]
        })]
      })]
    })]
  });
}
function SubRegionSelector({
  subRegions,
  selectedIds,
  highlightedSubRegionId,
  isIsolated,
  isolatedRegionIds,
  onToggleSelect,
  onSelectMany,
  onClearSelection,
  onIsolateSelected,
  onIsolateSingle,
  onToggleHighlight,
  onClearHighlight,
  onBackToMain
}) {
  const [filterQuery, setFilterQuery] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)('');
  const selectedSet = new Set(selectedIds || []);
  const isolatedSet = new Set(isolatedRegionIds || []);
  const filteredRegions = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.filterSubRegionsByQuery)(subRegions, filterQuery);
  const selectedRegions = subRegions.filter(r => selectedSet.has(r.id));
  const selectedCount = selectedRegions.length;
  const visibleCount = filteredRegions.length;
  const totalCount = subRegions.length;
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
    className: "rtg-divider-block rtg-subregion-box",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-slider-head",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("strong", {
        children: ["Alt B\xF6lge", " (", totalCount, ")"]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
        className: "rtg-subregion-actions",
        children: [highlightedSubRegionId !== null && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
          type: "button",
          className: "rtg-link-btn",
          onClick: onClearHighlight,
          children: "Vurguyu Temizle"
        }), selectedCount > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
          type: "button",
          className: "rtg-link-btn rtg-danger-link",
          onClick: onClearSelection,
          children: "Se\xE7imi Temizle"
        })]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-subregion-filter-row",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
        type: "text",
        className: "rtg-input",
        value: filterQuery,
        "aria-label": "Alt b\xF6lgeleri filtrele",
        placeholder: "B\xF6lge ara (\xF6rn: Diyarbak\u0131r, Urfa, Mardin)",
        onInput: e => setFilterQuery(e.target.value)
      }), visibleCount > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-btn rtg-btn-xs",
        title: "G\xF6r\xFCnen t\xFCm b\xF6lgeleri se\xE7",
        onClick: () => onSelectMany(filteredRegions.map(r => r.id)),
        children: filterQuery.trim() ? `Eşleşenleri Seç (${visibleCount})` : "T\xFCm\xFCn\xFC Se\xE7"
      })]
    }), selectedCount > 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-selected-subregions-bar",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
        className: "rtg-selected-chips",
        children: selectedRegions.map(reg => {
          const regName = reg.name;
          return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
            className: "rtg-font-chip rtg-region-chip",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
              children: regName
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
              type: "button",
              "aria-label": `${regName} seçimini kaldır`,
              onClick: () => onToggleSelect(reg.id),
              children: "\xD7"
            })]
          }, reg.id);
        })
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
        className: "rtg-selected-actions",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
          type: "button",
          className: "rtg-btn rtg-btn-primary rtg-btn-full",
          onClick: () => onIsolateSelected(selectedRegions),
          children: `Seçilen Bölgeleri İzole Et (${selectedCount})`
        }), isIsolated && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
          type: "button",
          className: "rtg-btn rtg-btn-warn rtg-btn-xs",
          onClick: onBackToMain,
          children: "Ana \xDClkeye D\xF6n"
        })]
      })]
    }), selectedCount === 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
      className: "rtg-field-hint",
      children: "Birden fazla il veya il\xE7eyi (\xF6rn: Diyarbak\u0131r, \u015Eanl\u0131urfa, Mardin) i\u015Faretleyip tek bir birle\u015Fik \u015Fablon olu\u015Fturabilirsin."
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-subregion-list",
      children: [filteredRegions.length === 0 && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
        className: "rtg-subregion-empty",
        children: "E\u015Fle\u015Fen alt b\xF6lge bulunamad\u0131."
      }), filteredRegions.map(reg => {
        const isHighlighted = highlightedSubRegionId === reg.id;
        const isChecked = selectedSet.has(reg.id);
        const isActiveIsolated = isIsolated && isolatedSet.has(reg.id);
        return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
          className: `rtg-subregion-row${isHighlighted ? ' highlighted' : ''}` + `${isChecked ? ' selected' : ''}` + `${isActiveIsolated ? ' isolated-active' : ''}`,
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("label", {
            className: "rtg-subregion-check",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
              type: "checkbox",
              checked: isChecked,
              onChange: () => onToggleSelect(reg.id)
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
              className: "rtg-subregion-name",
              title: reg.name,
              children: reg.name
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
            className: "rtg-subregion-actions",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
              type: "button",
              className: `rtg-btn rtg-btn-xs${isHighlighted ? ' rtg-btn-primary' : ''}`,
              onClick: () => onToggleHighlight(reg.id),
              children: isHighlighted ? "Vurgulu" : "Vurgula"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs rtg-btn-secondary",
              onClick: () => onIsolateSingle(reg),
              children: "\u0130zole Et"
            })]
          })]
        }, reg.id);
      })]
    })]
  });
}
const DEFAULT_STRIPE_COLORS = ['#0083c7', '#e50000', '#02be01', '#ffffff', '#e5d900', '#000000', '#e59500', '#0000ea'];
function buildFlagPreviewGradient(normalizedStripes, orientation) {
  let angle = '180deg';
  if (orientation === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.FLAG_ORIENTATIONS.VERTICAL) {
    angle = '90deg';
  } else if (orientation === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.FLAG_ORIENTATIONS.DIAGONAL_DOWN) {
    angle = '135deg';
  } else if (orientation === _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.FLAG_ORIENTATIONS.DIAGONAL_UP) {
    angle = '45deg';
  }
  const stops = [];
  for (const s of normalizedStripes) {
    const startPct = (s.startT * 100).toFixed(2);
    const endPct = (s.endT * 100).toFixed(2);
    stops.push(`${s.color} ${startPct}%`, `${s.color} ${endPct}%`);
  }
  return `linear-gradient(${angle}, ${stops.join(', ')})`;
}
function FlagImageControls({
  flagImage,
  flagImageName,
  flagImagePreviewUrl,
  fitMode,
  onChangeFitMode,
  zoom,
  onChangeZoom,
  offsetX,
  onChangeOffsetX,
  offsetY,
  onChangeOffsetY,
  clipToBoundary,
  onChangeClipToBoundary,
  onUploadFlagFile,
  onRemoveFlagImage,
  onApplyFlag,
  hasBounds
}) {
  const [dragActive, setDragActive] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(false);
  const inputRef = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useRef)(null);
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
    className: "rtg-flag-box",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-slider-head",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("strong", {
        children: "T\xFCm \xDClkeyi Kaplayan Bayrak"
      }), flagImage && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-link-btn rtg-danger-link",
        onClick: () => {
          if (inputRef.current) inputRef.current.value = '';
          onRemoveFlagImage();
        },
        children: "Bayra\u011F\u0131 Kald\u0131r"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: `rtg-dropzone${dragActive ? ' drag-active' : ''}`,
      onDragOver: e => {
        e.preventDefault();
        setDragActive(true);
      },
      onDragLeave: () => setDragActive(false),
      onDrop: e => {
        e.preventDefault();
        setDragActive(false);
        if (e.dataTransfer.files?.length) {
          onUploadFlagFile(e.dataTransfer.files[0]);
        }
      },
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("label", {
        className: "rtg-field-label",
        children: "Bayrak Dosyas\u0131 Y\xFCkle veya S\xFCr\xFCkle (PNG/JPG/WebP/SVG)"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
        ref: inputRef,
        type: "file",
        className: "rtg-file-input",
        "aria-label": "Bayrak G\xF6rseli Y\xFCkle",
        accept: "image/png,image/jpeg,image/webp,image/svg+xml",
        onChange: e => onUploadFlagFile(e.target.files?.[0])
      })]
    }), flagImage && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-flag-loaded-row",
      children: [flagImagePreviewUrl && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("img", {
        src: flagImagePreviewUrl,
        alt: "",
        className: "rtg-flag-thumb"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
        className: "rtg-art-meta",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          className: "rtg-art-name",
          children: flagImageName || "Y\xFCklenen Bayrak"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
          className: "rtg-art-dims",
          children: [flagImage.width, "\xD7", flagImage.height, " px"]
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-btn rtg-btn-xs",
        onClick: () => {
          onChangeZoom(1);
          onChangeOffsetX(0);
          onChangeOffsetY(0);
        },
        children: "S\u0131f\u0131rla"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-slider-group",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
        className: "rtg-slider-head",
        children: (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          children: "Bayrak Yerle\u015Fim Modu"
        })
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("select", {
        className: "rtg-select",
        "aria-label": "Bayrak Yerle\u015Fim Modu",
        value: fitMode,
        onChange: e => onChangeFitMode(e.target.value),
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.FLAG_FIT_MODES.COVER,
          children: "\xDClkeyi Kapla (Oran\u0131 Koru)"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.FLAG_FIT_MODES.STRETCH,
          children: "\xDClkeye Tam S\u0131\u011Fd\u0131r (Esnet)"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.FLAG_FIT_MODES.CONTAIN,
          children: "\u0130\xE7ine S\u0131\u011Fd\u0131r (Oran\u0131 Koru)"
        })]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-three-col",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
        className: "rtg-slider-group",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
          className: "rtg-slider-head",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
            children: "Yak\u0131nla\u015Ft\u0131r"
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
            className: "rtg-mono",
            children: [Math.round(zoom * 100), "%"]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
          type: "range",
          min: "0.5",
          max: "2.5",
          step: "0.05",
          "aria-label": "Bayrak Yak\u0131nla\u015Ft\u0131rma",
          value: zoom,
          onInput: e => onChangeZoom(parseFloat(e.target.value) || 1)
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
        className: "rtg-slider-group",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
          className: "rtg-slider-head",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
            children: "X (%)"
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
            className: "rtg-mono",
            children: [offsetX, "%"]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
          type: "range",
          min: "-50",
          max: "50",
          step: "1",
          "aria-label": "Bayrak Yatay Kayd\u0131rma",
          value: offsetX,
          onInput: e => onChangeOffsetX(Number(e.target.value) || 0)
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
        className: "rtg-slider-group",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
          className: "rtg-slider-head",
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
            children: "Y (%)"
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
            className: "rtg-mono",
            children: [offsetY, "%"]
          })]
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
          type: "range",
          min: "-50",
          max: "50",
          step: "1",
          "aria-label": "Bayrak Dikey Kayd\u0131rma",
          value: offsetY,
          onInput: e => onChangeOffsetY(Number(e.target.value) || 0)
        })]
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("label", {
      className: "rtg-check-label",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
        type: "checkbox",
        checked: clipToBoundary,
        onChange: e => onChangeClipToBoundary(e.target.checked)
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
        children: "\xDClke S\u0131n\u0131rlar\u0131n\u0131n D\u0131\u015F\u0131n\u0131 Kes"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
      className: "rtg-field-hint",
      children: clipToBoundary ? "Bayra\u011F\u0131 \xFClkenin kara s\u0131n\u0131rlar\u0131 ve k\u0131y\u0131lar\u0131 boyunca temizce keser." : "Bayra\u011F\u0131 s\u0131n\u0131rlar\u0131n d\u0131\u015F\u0131nda da kesmeden tam dikd\xF6rtgen olarak b\u0131rak\u0131r, \xFClke s\u0131n\u0131r\u0131n\u0131 \xFCst\xFCne \xE7izer."
    }), flagImage && hasBounds && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
      type: "button",
      className: "rtg-btn rtg-btn-secondary rtg-btn-full",
      onClick: onApplyFlag,
      children: "Bayra\u011F\u0131 \xDClkeye Uygula"
    })]
  });
}
function StripedFlagDesigner({
  stripes,
  onChangeStripes,
  orientation,
  onChangeOrientation,
  clipToBoundary,
  onChangeClipToBoundary,
  onApplyFlag,
  hasBounds
}) {
  const [selectedIdx, setSelectedIdx] = (0,preact_hooks__WEBPACK_IMPORTED_MODULE_0__.useState)(0);
  const safeStripes = Array.isArray(stripes) && stripes.length > 0 ? stripes : [{
    id: 's-1',
    color: '#0083c7',
    ratio: 33
  }, {
    id: 's-2',
    color: '#e50000',
    ratio: 34
  }, {
    id: 's-3',
    color: '#02be01',
    ratio: 33
  }];
  const normalized = (0,_utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.normalizeFlagStripes)(safeStripes);
  const safeIdx = Math.min(selectedIdx, Math.max(0, safeStripes.length - 1));
  const activeStripe = safeStripes[safeIdx] || null;
  const activeNum = safeIdx + 1;
  const updateStripe = (idx, patch) => {
    const next = safeStripes.map((s, i) => i === idx ? {
      ...s,
      ...patch
    } : s);
    onChangeStripes(next);
  };
  const addStripe = () => {
    if (safeStripes.length >= _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.MAX_FLAG_STRIPES) return;
    const nextColor = DEFAULT_STRIPE_COLORS[safeStripes.length % DEFAULT_STRIPE_COLORS.length];
    const next = [...safeStripes, {
      id: `stripe-${Date.now()}-${safeStripes.length + 1}`,
      color: nextColor,
      ratio: 25
    }];
    onChangeStripes(next);
    setSelectedIdx(next.length - 1);
  };
  const removeStripe = idx => {
    if (safeStripes.length <= 1) return;
    const next = safeStripes.filter((_, i) => i !== idx);
    onChangeStripes(next);
    if (safeIdx >= next.length) {
      setSelectedIdx(Math.max(0, next.length - 1));
    }
  };
  const moveStripe = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= safeStripes.length) return;
    const next = safeStripes.slice();
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    onChangeStripes(next);
    setSelectedIdx(target);
  };
  const applyPreset = presetKey => {
    if (presetKey === 'equal3') {
      onChangeStripes([{
        id: 's-1',
        color: safeStripes[0]?.color || '#0083c7',
        ratio: 33
      }, {
        id: 's-2',
        color: safeStripes[1]?.color || '#e50000',
        ratio: 33
      }, {
        id: 's-3',
        color: safeStripes[2]?.color || '#02be01',
        ratio: 33
      }]);
      setSelectedIdx(0);
    } else if (presetKey === 'spain') {
      onChangeStripes([{
        id: 's-1',
        color: '#e50000',
        ratio: 25
      }, {
        id: 's-2',
        color: '#e5d900',
        ratio: 50
      }, {
        id: 's-3',
        color: '#e50000',
        ratio: 25
      }]);
      setSelectedIdx(1);
    } else if (presetKey === 'colombia') {
      onChangeStripes([{
        id: 's-1',
        color: '#e5d900',
        ratio: 50
      }, {
        id: 's-2',
        color: '#0000ea',
        ratio: 25
      }, {
        id: 's-3',
        color: '#e50000',
        ratio: 25
      }]);
      setSelectedIdx(0);
    } else if (presetKey === 'uzbek') {
      onChangeStripes([{
        id: 's-1',
        color: '#0083c7',
        ratio: 31
      }, {
        id: 's-2',
        color: '#e50000',
        ratio: 3
      }, {
        id: 's-3',
        color: '#ffffff',
        ratio: 32
      }, {
        id: 's-4',
        color: '#e50000',
        ratio: 3
      }, {
        id: 's-5',
        color: '#02be01',
        ratio: 31
      }]);
      setSelectedIdx(0);
    } else if (presetKey === 'equal2') {
      onChangeStripes([{
        id: 's-1',
        color: '#0083c7',
        ratio: 50
      }, {
        id: 's-2',
        color: '#e5d900',
        ratio: 50
      }]);
      setSelectedIdx(0);
    }
  };
  const stripeCount = safeStripes.length;
  return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
    className: "rtg-flag-box",
    children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-slider-head",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("strong", {
        children: "\u015Eeritli Bayrak Tasar\u0131mc\u0131s\u0131"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
        className: "rtg-mono",
        children: `${stripeCount} şerit`
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-two-col",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("select", {
        className: "rtg-select",
        "aria-label": "Bayrak \u015Eerit Y\xF6n\xFC",
        value: orientation,
        onChange: e => onChangeOrientation(e.target.value),
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.FLAG_ORIENTATIONS.HORIZONTAL,
          children: "Yatay \u015Eeritler"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.FLAG_ORIENTATIONS.VERTICAL,
          children: "Dikey \u015Eeritler"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.FLAG_ORIENTATIONS.DIAGONAL_DOWN,
          children: "\xC7apraz (Sol-\xDCst \u2192 Sa\u011F-Alt)"
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("option", {
          value: _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.FLAG_ORIENTATIONS.DIAGONAL_UP,
          children: "\xC7apraz (Sol-Alt \u2192 Sa\u011F-\xDCst)"
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-btn rtg-btn-secondary",
        disabled: safeStripes.length >= _utils_regionTemplateEngine_js__WEBPACK_IMPORTED_MODULE_1__.MAX_FLAG_STRIPES,
        onClick: addStripe,
        children: "+ \u015Eerit Ekle"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-quick-chips",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-chip-btn",
        onClick: () => applyPreset('equal3'),
        children: "3 E\u015Fit (1:1:1)"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-chip-btn",
        onClick: () => applyPreset('spain'),
        children: "Geni\u015F Orta (1:2:1)"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-chip-btn",
        onClick: () => applyPreset('colombia'),
        children: "\xDCst Geni\u015F (2:1:1)"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-chip-btn",
        onClick: () => applyPreset('uzbek'),
        children: "5 \u015Eerit (\u0130nce Ara)"
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
        type: "button",
        className: "rtg-chip-btn",
        onClick: () => applyPreset('equal2'),
        children: "2 E\u015Fit (1:1)"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
      className: "rtg-flag-live-preview",
      "aria-label": "Bayrak \xF6nizlemesi",
      style: {
        background: buildFlagPreviewGradient(normalized, orientation)
      }
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
      className: "rtg-band-list",
      children: safeStripes.map((stripe, idx) => {
        const isSelected = idx === safeIdx;
        const stripeNum = idx + 1;
        const pct = normalized[idx] ? normalized[idx].percent : 0;
        return (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
          className: `rtg-band-row${isSelected ? ' active' : ''}`,
          children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("button", {
            type: "button",
            className: "rtg-band-select-btn",
            onClick: () => setSelectedIdx(idx),
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
              className: "rtg-band-swatch",
              style: {
                backgroundColor: stripe.color
              }
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
              className: "rtg-band-label",
              children: `${stripeNum}. Şerit`
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
            className: "rtg-stripe-ratio-ctrl",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
              type: "range",
              min: "1",
              max: "100",
              step: "1",
              "aria-label": `${stripeNum}. Şerit Oranı`,
              value: stripe.ratio,
              onInput: e => updateStripe(idx, {
                ratio: Number(e.target.value)
              })
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("span", {
              className: "rtg-mono rtg-stripe-pct",
              children: [pct, "%"]
            })]
          }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
            className: "rtg-band-actions",
            children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs",
              disabled: idx === 0,
              title: "Yukar\u0131 Ta\u015F\u0131",
              "aria-label": "Yukar\u0131 Ta\u015F\u0131",
              onClick: () => moveStripe(idx, -1),
              children: "\u2191"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs",
              disabled: idx === safeStripes.length - 1,
              title: "A\u015Fa\u011F\u0131 Ta\u015F\u0131",
              "aria-label": "A\u015Fa\u011F\u0131 Ta\u015F\u0131",
              onClick: () => moveStripe(idx, 1),
              children: "\u2193"
            }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
              type: "button",
              className: "rtg-btn rtg-btn-xs rtg-danger-btn",
              disabled: safeStripes.length <= 1,
              title: "\u015Eeridi Sil",
              "aria-label": "\u015Eeridi Sil",
              onClick: () => removeStripe(idx),
              children: "\xD7"
            })]
          })]
        }, stripe.id);
      })
    }), activeStripe && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
      className: "rtg-palette-block",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("div", {
        className: "rtg-slider-head",
        children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          children: `${activeNum}. Şerit için renk seç`
        }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
          className: "rtg-mono",
          children: activeStripe.color
        })]
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)(PaletteSwatches, {
        selectedHex: activeStripe.color,
        onSelect: hex => updateStripe(safeIdx, {
          color: hex
        })
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsxs)("label", {
      className: "rtg-check-label",
      children: [(0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("input", {
        type: "checkbox",
        checked: clipToBoundary,
        onChange: e => onChangeClipToBoundary(e.target.checked)
      }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("span", {
        children: "\xDClke S\u0131n\u0131rlar\u0131n\u0131n D\u0131\u015F\u0131n\u0131 Kes"
      })]
    }), (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("div", {
      className: "rtg-field-hint",
      children: clipToBoundary ? "Bayra\u011F\u0131 \xFClkenin kara s\u0131n\u0131rlar\u0131 ve k\u0131y\u0131lar\u0131 boyunca temizce keser." : "Bayra\u011F\u0131 s\u0131n\u0131rlar\u0131n d\u0131\u015F\u0131nda da kesmeden tam dikd\xF6rtgen olarak b\u0131rak\u0131r, \xFClke s\u0131n\u0131r\u0131n\u0131 \xFCst\xFCne \xE7izer."
    }), hasBounds && (0,preact_jsx_runtime__WEBPACK_IMPORTED_MODULE_2__.jsx)("button", {
      type: "button",
      className: "rtg-btn rtg-btn-primary rtg-btn-full",
      onClick: onApplyFlag,
      children: "Bayra\u011F\u0131 \xDClkeye Uygula"
    })]
  });
}


/***/ })

}]);