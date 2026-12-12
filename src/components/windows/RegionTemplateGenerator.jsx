/**
 * Country & Region 1:1 Pixel Template Generator
 * Integrated natively into the game's Template Workshop & theme system.
 */

import {
  useState,
  useEffect,
  useRef,
  useCallback,
} from 'preact/hooks';
import fileDownload from 'js-file-download';
import { t } from 'ttag';

import {
  REGION_MAP_SIZE,
  SUPPORTED_MAP_SIZES,
  normalizeMapSize,
  GAME_SEA_COLOR_HEX,
  MARITIME_MODES,
  BORDER_STYLES,
  FILL_MODES,
  FLAG_FIT_MODES,
  FLAG_ORIENTATIONS,
  FONT_PRESETS,
  OVERPASS_ENDPOINTS,
  GEOBOUNDARIES_API_BASE,
  PIXEL_FONT_5X7,
  normalizePixelText,
  computePolygonBounds,
  extractPolygonsFromGeometry,
  extractGeoJsonFeature,
  extractGeoJsonSubRegions,
  getFeatureDisplayName,
  extractOsmMetadataFromFeature,
  resolveGeoBoundariesAdmLevel,
  isRetryableOverpassStatus,
  filterSubRegionsInsideBoundary,
  buildOverpassSubRegionQuery,
  parseOverpassResponseText,
  parseOverpassSubRegions,
  computeLandmaskTilePlan,
  classifyMaritimeMask,
  computeTightMaskCrop,
  applyLayeredBorderOutline,
  sanitizeFontFamilyName,
  resolveFontCssFamily,
  computeArtLayerDrawRect,
  compositeArtOverlayOnBuffer,
  quantizeAndDitherRow,
  buildCombinedRegionsBoundary,
  getVisibleSubRegionsForBoundary,
  computeFlagImageDrawRect,
  fillStripedFlagBuffer,
  buildSafeTemplateFilename,
  reprojectRegionEntry,
  makeNamespacedRegionId,
  upsertRegionsIntoBasket,
  removeRegionFromBasket,
  DEFAULT_OPEN_SECTIONS,
  toggleCollapsibleSection,
} from '../../utils/regionTemplateEngine.js';
import {
  PaletteSwatches,
  BorderStyleBox,
  CityFontControls,
  CollapsibleCard,
  CustomArtManager,
  SubRegionSelector,
  FlagImageControls,
  StripedFlagDesigner,
} from './RegionTemplatePanels.jsx';

const QUICK_SEARCH_ITEMS = [
  { query: 'Uzbekistan', label: 'Özbekistan' },
  { query: 'Türkiye', label: 'Türkiye' },
  { query: 'Samarkand', label: 'Semerkant' },
  { query: 'Sakarya', label: 'Sakarya' },
  { query: 'Azerbaijan', label: 'Azerbaycan' },
];

const landmaskTileCache = new Map();
const geoBoundariesSubRegionCache = new Map();
const overpassSubRegionCache = new Map();

async function fetchGeoBoundariesDataset(iso3, admLevel, mapSize = REGION_MAP_SIZE) {
  const safeIso3 = String(iso3 || '').trim().toUpperCase();
  const safeAdm = String(admLevel || '').trim().toUpperCase();
  const safeMapSize = normalizeMapSize(mapSize);
  if (!/^[A-Z]{3}$/.test(safeIso3) || !/^ADM[1-3]$/.test(safeAdm)) {
    return null;
  }

  const cacheKey = `${safeIso3}:${safeAdm}:${safeMapSize}`;
  if (geoBoundariesSubRegionCache.has(cacheKey)) {
    return geoBoundariesSubRegionCache.get(cacheKey);
  }

  const metaCtrl = new AbortController();
  const metaTimer = setTimeout(() => metaCtrl.abort(), 12000);
  try {
    const metaResp = await fetch(
      `${GEOBOUNDARIES_API_BASE}/${safeIso3}/${safeAdm}/`,
      { signal: metaCtrl.signal },
    );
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
      const gjResp = await fetch(gjUrl, { signal: gjCtrl.signal });
      clearTimeout(gjTimer);
      if (!gjResp.ok) return null;

      const geojson = await gjResp.json();
      const parsed = extractGeoJsonSubRegions(geojson, safeMapSize);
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
  const promise = new Promise((resolve) => {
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

async function fetchLandmaskImageData(
  bounds,
  onProgress,
  isCancelled,
  mapSize = REGION_MAP_SIZE,
) {
  const plan = computeLandmaskTilePlan(bounds, 160, normalizeMapSize(mapSize));
  const { tiles } = plan;
  const total = tiles.length;
  let completed = 0;
  let loadedCount = 0;
  let cursor = 0;

  const waterCanvas = document.createElement('canvas');
  waterCanvas.width = bounds.width;
  waterCanvas.height = bounds.height;
  const wCtx = waterCanvas.getContext('2d', { willReadFrequently: true });
  wCtx.clearRect(0, 0, bounds.width, bounds.height);
  wCtx.imageSmoothingEnabled = false;

  const runWorker = () => {
    if (isCancelled() || cursor >= total) {
      return Promise.resolve();
    }
    const tile = tiles[cursor];
    cursor += 1;

    return loadCorsTileImage(tile.url).then((img) => {
      if (isCancelled()) return null;
      if (img) {
        wCtx.drawImage(
          img,
          tile.destX,
          tile.destY,
          tile.destSize,
          tile.destSize,
        );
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
  const workers = Array.from({ length: workerCount }, () => runWorker());
  await Promise.all(workers);

  if (isCancelled()) {
    return null;
  }

  return {
    data: wCtx.getImageData(0, 0, bounds.width, bounds.height).data,
    loadedCount,
    totalCount: total,
    zoom: plan.zoom,
  };
}

function getEndpointHost(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function drawPixelTextOnCtx(
  ctx,
  text,
  centerX,
  centerY,
  scale,
  fgHex,
  outlineEnabled = true,
) {
  const normalized = normalizePixelText(text);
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
            const glyph = PIXEL_FONT_5X7[ch] || PIXEL_FONT_5X7[' '];
            for (let r = 0; r < 7; r += 1) {
              for (let c = 0; c < 5; c += 1) {
                if (glyph[r][c] === '1') {
                  ctx.fillRect(
                    cx + c * scale,
                    startY + dy + r * scale,
                    scale,
                    scale,
                  );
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
    const glyph = PIXEL_FONT_5X7[ch] || PIXEL_FONT_5X7[' '];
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
  outlineEnabled = true,
}) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return;

  if (fontId === 'pixel5x7') {
    const scale = Math.max(1, Math.round((Number(fontSize) || 14) / 7));
    drawPixelTextOnCtx(
      ctx,
      cleanText,
      centerX,
      centerY,
      scale,
      fgHex,
      outlineEnabled,
    );
    return;
  }

  const sizePx = Math.max(7, Math.min(120, Math.round(Number(fontSize) || 14)));
  const cssFamily = resolveFontCssFamily(fontId, customFonts);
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
  const tCtx = measureCanvas.getContext('2d', { willReadFrequently: true });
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

  ctx.drawImage(
    measureCanvas,
    Math.round(centerX - boxW / 2),
    Math.round(centerY - boxH / 2),
  );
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
  // Collapsible sidebar menus (Country / Region search open by default, others closed)
  const [openSections, setOpenSections] = useState(() => ({ ...DEFAULT_OPEN_SECTIONS }));
  const handleToggleSection = useCallback((sectionKey) => {
    setOpenSections((prev) => toggleCollapsibleSection(prev, sectionKey));
  }, []);

  // Search & GeoJSON state
  const [searchQuery, setSearchQuery] = useState('Uzbekistan');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [selectedResultIdx, setSelectedResultIdx] = useState(-1);
  const [geoDragActive, setGeoDragActive] = useState(false);

  // Target map resolution (65536 = Earth, 16384 = Medium Earth, 8192 = Mini Earth)
  const [mapSize, setMapSize] = useState(REGION_MAP_SIZE);

  // Main country & active boundary state
  const [selectedOsm, setSelectedOsm] = useState({
    type: null,
    id: null,
    countryIso3: null,
    isCountry: false,
    adminLevel: null,
  });
  const [mainBoundary, setMainBoundary] = useState({
    name: '',
    polygons: [],
    bounds: null,
    rawGeometry: null,
    mapSize: REGION_MAP_SIZE,
  });
  const [activeBoundary, setActiveBoundary] = useState({
    name: '',
    polygons: [],
    bounds: null,
    isIsolated: false,
    isolatedRegionIds: null,
    isBasket: false,
    rawGeometry: null,
    mapSize: REGION_MAP_SIZE,
  });
  const [combinedMainRegions, setCombinedMainRegions] = useState([]);
  // Persistent cross-country / multi-search region basket (survives new searches!)
  const [regionBasket, setRegionBasket] = useState([]);

  // Overpass internal sub-regions & city label typography
  const [adminLevel, setAdminLevel] = useState('4');
  const [isFetchingSubRegions, setIsFetchingSubRegions] = useState(false);
  const [subRegions, setSubRegions] = useState([]);
  const [selectedSubRegionIds, setSelectedSubRegionIds] = useState([]);
  const [highlightedSubRegionId, setHighlightedSubRegionId] = useState(null);
  const [showInternalBorders, setShowInternalBorders] = useState(true);
  const [showInternalNames, setShowInternalNames] = useState(false);
  const [internalBorderWidth, setInternalBorderWidth] = useState(2);
  const [internalBorderColor, setInternalBorderColor] = useState('#ffffff');
  const [cityFontId, setCityFontId] = useState('pixel5x7');
  const [cityFontSize, setCityFontSize] = useState(14);
  const [cityTextColor, setCityTextColor] = useState('#ffffff');
  const [cityTextOutline, setCityTextOutline] = useState(true);
  const [customFonts, setCustomFonts] = useState([]);

  // Fill mode, flag cover/designer, pattern & multi-band outer border builder
  const [fillMode, setFillMode] = useState(FILL_MODES.SOLID);
  const [patternImage, setPatternImage] = useState(null);
  const [patternDragActive, setPatternDragActive] = useState(false);
  const [patternScale, setPatternScale] = useState(1.0);
  const [mirrorTile, setMirrorTile] = useState(false);
  const [solidColor, setSolidColor] = useState('#0083c7');

  // Full-country flag upload & striped flag designer
  const [flagImage, setFlagImage] = useState(null);
  const [flagImageName, setFlagImageName] = useState('');
  const [flagImagePreviewUrl, setFlagImagePreviewUrl] = useState('');
  const [flagFitMode, setFlagFitMode] = useState(FLAG_FIT_MODES.COVER);
  const [flagZoom, setFlagZoom] = useState(1.0);
  const [flagOffsetX, setFlagOffsetX] = useState(0);
  const [flagOffsetY, setFlagOffsetY] = useState(0);
  const [flagClipToBoundary, setFlagClipToBoundary] = useState(true);
  const [flagOrientation, setFlagOrientation] = useState(FLAG_ORIENTATIONS.HORIZONTAL);
  const [flagStripes, setFlagStripes] = useState([
    { id: 'stripe-1', color: '#0083c7', ratio: 33 },
    { id: 'stripe-2', color: '#e50000', ratio: 34 },
    { id: 'stripe-3', color: '#02be01', ratio: 33 },
  ]);

  const [outerBorderBands, setOuterBorderBands] = useState([
    { id: 'band-1', color: '#000000', thickness: 3 },
  ]);
  const [outerBorderStyle, setOuterBorderStyle] = useState(BORDER_STYLES.SOLID);

  // Custom art layers & interactive manual placement
  const [artLayers, setArtLayers] = useState([]);
  const [selectedArtId, setSelectedArtId] = useState(null);
  const [showArtFrames, setShowArtFrames] = useState(true);
  const [draggingArtId, setDraggingArtId] = useState(null);

  // Maritime / coastline settings
  const [maritimeMode, setMaritimeMode] = useState(MARITIME_MODES.SEA_COLOR);
  const [includeInlandLakes, setIncludeInlandLakes] = useState(false);

  // Quantization & dithering
  const [useDither, setUseDither] = useState(true);

  // Custom text overlay
  const [customText, setCustomText] = useState('discord.gg/pixelstates');
  const [customTextFontId, setCustomTextFontId] = useState('pixel5x7');
  const [textScale, setTextScale] = useState(5);
  const [textX, setTextX] = useState(50);
  const [textY, setTextY] = useState(50);
  const [textColor, setTextColor] = useState('#fff889');

  // Rendering, progress & UI feedback
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState({ visible: false, percent: 0, label: '' });
  const [hasRendered, setHasRendered] = useState(false);
  const [exportBounds, setExportBounds] = useState(null);
  const [opaqueCount, setOpaqueCount] = useState(null);
  const [statusText, setStatusText] = useState(
    () => t`Search for a country or region to get started.`,
  );
  const [notice, setNotice] = useState(null);
  const [copiedCoords, setCopiedCoords] = useState(false);

  // Preview pan & zoom
  const [viewTransform, setViewTransform] = useState({ zoom: 1, panX: 0, panY: 0 });
  const [isPanning, setIsPanning] = useState(false);

  const viewportRef = useRef(null);
  const previewCanvasRef = useRef(null);
  const patternInputRef = useRef(null);
  const mountedRef = useRef(true);
  const renderTokenRef = useRef(0);
  const noticeTimerRef = useRef(null);
  const copyTimerRef = useRef(null);
  const progressHideTimerRef = useRef(null);
  const panStateRef = useRef({
    dragging: false,
    startX: 0,
    startY: 0,
  });
  const artDragRef = useRef({
    mode: null, // 'move' | 'resize'
    layerId: null,
    startClientX: 0,
    startClientY: 0,
    origX: 0,
    origY: 0,
    origScale: 1,
    natWidth: 1,
    moved: false,
  });

  // Keep latest config accessible for async triggers without stale closures
  const latestRef = useRef({
    mapSize,
    mainBoundary,
    activeBoundary,
    regionBasket,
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
    textColor,
  });

  useEffect(() => {
    latestRef.current = {
      mapSize,
      mainBoundary,
      activeBoundary,
      regionBasket,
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
      textColor,
    };
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      renderTokenRef.current += 1;
      clearTimeout(noticeTimerRef.current);
      clearTimeout(copyTimerRef.current);
      clearTimeout(progressHideTimerRef.current);
    };
  }, []);

  const showNotice = useCallback((message, type = 'info') => {
    if (!mountedRef.current) return;
    setNotice({ message, type });
    clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setNotice(null);
    }, 4500);
  }, []);

  const fitCanvasToViewport = useCallback((boundsOverride = null) => {
    const bounds = boundsOverride
      || latestRef.current.exportBounds
      || latestRef.current.activeBoundary.bounds;
    const vp = viewportRef.current;
    if (!bounds || !vp) return;
    const vw = Math.max(120, vp.clientWidth - 40);
    const vh = Math.max(120, vp.clientHeight - 40);
    const scale = Math.min(vw / bounds.width, vh / bounds.height, 1);
    setViewTransform({
      zoom: Math.max(0.05, scale),
      panX: 0,
      panY: 0,
    });
  }, []);

  const generateTemplate = useCallback(async (overrides = {}) => {
    const cfg = { ...latestRef.current, ...overrides };
    const {
      mapSize: activeMapSize,
      activeBoundary: active,
      regionBasket: activeBasket,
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
      skipFit = false,
    } = cfg;

    if (!active || !active.bounds) return;

    renderTokenRef.current += 1;
    const token = renderTokenRef.current;
    clearTimeout(progressHideTimerRef.current);

    setIsProcessing(true);
    setProgress({
      visible: true,
      percent: 5,
      label: t`Preparing mask and pattern...`,
    });

    const isCancelled = () => !mountedRef.current || token !== renderTokenRef.current;

    try {
      const {
        minX,
        minY,
        width,
        height,
      } = active.bounds;

      await new Promise((resolve) => {
        setTimeout(resolve, 10);
      });
      if (isCancelled()) return;

      // 1. Polygon mask canvas (per-polygon evenodd union avoids XOR seams between adjacent regions)
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = width;
      maskCanvas.height = height;
      const mCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
      mCtx.clearRect(0, 0, width, height);
      fillPolygonsUnionMask(mCtx, active.polygons, minX, minY);
      const maskData = mCtx.getImageData(0, 0, width, height).data;

      // 1b. Optional 1:1 Web Mercator coastline/sea classification
      let pixelClasses = null;
      let seaCount = 0;

      if (mMode !== MARITIME_MODES.RAW) {
        setProgress({
          visible: true,
          percent: 8,
          label: t`Loading coastline landmask tiles...`,
        });

        const tileRes = await fetchLandmaskImageData(
          active.bounds,
          (doneCount, totalCount) => {
            if (!isCancelled()) {
              setProgress({
                visible: true,
                percent: 8 + (doneCount / Math.max(1, totalCount)) * 12,
                label: t`Loading coastline landmask tiles...`,
              });
            }
          },
          isCancelled,
          activeMapSize,
        );

        if (isCancelled()) return;

        if (tileRes && tileRes.loadedCount > 0) {
          const classified = classifyMaritimeMask({
            maskData,
            waterData: tileRes.data,
            width,
            height,
            includeInlandLakes: Boolean(inclLakes),
          });
          if (classified.landCount > 0) {
            pixelClasses = classified.classes;
            seaCount = classified.seaCount;
          }
        } else {
          showNotice(
            t`Coastline tiles could not be loaded; rendered raw OSM boundary instead.`,
            'warn',
          );
        }
      }

      // 2. Main render canvas
      const canvas = previewCanvasRef.current;
      if (!canvas) return;
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.clearRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = false;

      ctx.save();

      // Base fill: Solid, Tiled Pattern, Full-Country Flag Image, or Striped Flag Designer
      const isFlagMode = activeFillMode === FILL_MODES.FLAG_IMAGE
        || activeFillMode === FILL_MODES.FLAG_STRIPES;
      const preserveOutsideFlag = isFlagMode && !flgClip;

      if (activeFillMode === FILL_MODES.FLAG_STRIPES) {
        const stripeImgData = ctx.createImageData(width, height);
        fillStripedFlagBuffer({
          data: stripeImgData.data,
          width,
          height,
          stripes: flgStripes,
          orientation: flgOrient,
        });
        ctx.putImageData(stripeImgData, 0, 0);
      } else if (activeFillMode === FILL_MODES.FLAG_IMAGE && flgImg) {
        if (flgClip) {
          ctx.fillStyle = fillCol;
          ctx.fillRect(0, 0, width, height);
        }
        const rect = computeFlagImageDrawRect({
          imgWidth: flgImg.width,
          imgHeight: flgImg.height,
          targetWidth: width,
          targetHeight: height,
          fitMode: flgFit,
          offsetXPercent: flgOffX,
          offsetYPercent: flgOffY,
          zoom: flgZoom,
        });
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(flgImg, rect.x, rect.y, rect.drawW, rect.drawH);
        ctx.restore();
      } else if (activeFillMode === FILL_MODES.PATTERN && patImg) {
        const tileCanvas = createPatternCanvas(
          patImg,
          Number(patScale) || 1.0,
          Boolean(patMirror),
        );
        ctx.fillStyle = ctx.createPattern(tileCanvas, 'repeat');
        ctx.fillRect(0, 0, width, height);
      } else {
        ctx.fillStyle = fillCol;
        ctx.fillRect(0, 0, width, height);
      }

      // Clipped custom art layers (drawn inside boundary, before borders & labels)
      for (const layer of layers || []) {
        if (layer.visible && layer.clipToBoundary && layer.image) {
          const rect = computeArtLayerDrawRect(layer);
          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, Number(layer.opacity) || 1));
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(layer.image, rect.x, rect.y, rect.drawW, rect.drawH);
          ctx.restore();
        }
      }

      const effectiveSubs = active.isBasket && Array.isArray(activeBasket) && activeBasket.length > 0
        ? activeBasket
        : subs;
      const visibleSubInfo = getVisibleSubRegionsForBoundary(effectiveSubs, active);
      const visibleSubs = visibleSubInfo.regions;

      // Highlighted sub-region fill overlay
      if (visibleSubs.length > 0 && hlId !== null) {
        const hlReg = visibleSubs.find((r) => r.id === hlId);
        if (hlReg && hlReg.rings.length > 0) {
          ctx.save();
          const hlPolys = hlReg.rings.map((r) => ({ outer: r, holes: [] }));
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
          const hlReg = visibleSubs.find((r) => r.id === hlId);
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
            outlineEnabled: cTextOutline,
          });
        }
      }

      // Custom text overlay
      if (String(textVal || '').trim()) {
        const parsedScale = parseInt(tScale, 10) || 5;
        const tx = Math.round(((parseInt(tX, 10) || 0) / 100) * width);
        const ty = Math.round(((parseInt(tY, 10) || 0) / 100) * height);
        drawStyledTextOnCtx(ctx, {
          text: textVal,
          centerX: tx,
          centerY: ty,
          fontId: tFontId,
          customFonts: cFonts,
          fontSize: parsedScale * 7,
          fgHex: tCol,
          outlineEnabled: true,
        });
      }

      ctx.restore();

      // 3. 30-color game palette quantization + Floyd-Steinberg dithering
      setProgress({
        visible: true,
        percent: 22,
        label: t`Locking to 30-color game palette...`,
      });

      const imgData = ctx.getImageData(0, 0, width, height);
      const { data } = imgData;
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
      const runChunks = () => new Promise((resolve) => {
        let currentY = 0;

        const step = () => {
          if (isCancelled()) {
            resolve(false);
            return;
          }

          const endY = Math.min(height, currentY + CHUNK_ROWS);
          for (let y = currentY; y < endY; y += 1) {
            totalOpaque += quantizeAndDitherRow({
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
              errNextB,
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
            percent: 22 + (currentY / height) * 74,
            label: t`Locking to 30-color game palette...`,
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
        applyLayeredBorderOutline({
          data,
          classes: pixelClasses,
          maskData,
          width,
          height,
          bands: borderBands,
          borderStyle: bStyle,
        });
      }

      // 4b. Unclipped custom art overlays (quantized to 30-color palette on top)
      for (const layer of layers || []) {
        if (layer.visible && !layer.clipToBoundary && layer.image) {
          const rect = computeArtLayerDrawRect(layer);
          const artCanvas = document.createElement('canvas');
          artCanvas.width = rect.drawW;
          artCanvas.height = rect.drawH;
          const aCtx = artCanvas.getContext('2d', { willReadFrequently: true });
          aCtx.imageSmoothingEnabled = false;
          aCtx.clearRect(0, 0, rect.drawW, rect.drawH);
          aCtx.drawImage(layer.image, 0, 0, rect.drawW, rect.drawH);
          const artImgData = aCtx.getImageData(0, 0, rect.drawW, rect.drawH).data;
          const comp = compositeArtOverlayOnBuffer({
            targetData: data,
            targetWidth: width,
            targetHeight: height,
            artData: artImgData,
            artWidth: rect.drawW,
            artHeight: rect.drawH,
            offsetX: rect.x,
            offsetY: rect.y,
            opacity: layer.opacity,
            useDither: ditherEnabled,
          });
          totalOpaque += comp.addedOpaque;
        }
      }

      // 5. Commit pixels & tight-crop empty sea margins in CLIP mode (unless keeping full unclipped flag)
      let finalBounds = active.bounds;
      if (pixelClasses && mMode === MARITIME_MODES.CLIP && !preserveOutsideFlag) {
        const crop = computeTightMaskCrop(pixelClasses, width, height, 1);
        if (
          !crop.isEmpty
          && (
            crop.x > 0
            || crop.y > 0
            || crop.width < width
            || crop.height < height
          )
        ) {
          const tempCanvas = document.createElement('canvas');
          tempCanvas.width = width;
          tempCanvas.height = height;
          tempCanvas.getContext('2d').putImageData(imgData, 0, 0);

          canvas.width = crop.width;
          canvas.height = crop.height;
          const croppedCtx = canvas.getContext('2d');
          croppedCtx.imageSmoothingEnabled = false;
          croppedCtx.clearRect(0, 0, crop.width, crop.height);
          croppedCtx.drawImage(
            tempCanvas,
            crop.x,
            crop.y,
            crop.width,
            crop.height,
            0,
            0,
            crop.width,
            crop.height,
          );

          finalBounds = {
            ...active.bounds,
            minX: minX + crop.x,
            minY: minY + crop.y,
            maxX: minX + crop.x + crop.width - 1,
            maxY: minY + crop.y + crop.height - 1,
            width: crop.width,
            height: crop.height,
          };
        } else {
          ctx.putImageData(imgData, 0, 0);
        }
      } else {
        ctx.putImageData(imgData, 0, 0);
      }

      setProgress({ visible: true, percent: 100, label: t`Done!` });
      setExportBounds(finalBounds);
      setOpaqueCount(totalOpaque);
      setHasRendered(true);

      const seaSuffix = seaCount > 0 && mMode === MARITIME_MODES.SEA_COLOR
        ? ` • ${t`Sea`}: ${seaCount.toLocaleString()} px`
        : '';
      setStatusText(
        `${active.name} • ${finalBounds.width}×${finalBounds.height} px`
        + ` • Anchor: X=${finalBounds.minX}, Y=${finalBounds.minY}${seaSuffix}`,
      );
      if (!skipFit) {
        fitCanvasToViewport(finalBounds);
      }

      progressHideTimerRef.current = setTimeout(() => {
        if (mountedRef.current && token === renderTokenRef.current) {
          setProgress((prev) => ({ ...prev, visible: false }));
        }
      }, 1200);
    } catch (err) {
      if (mountedRef.current && token === renderTokenRef.current) {
        showNotice(
          `${t`Template generation failed:`} ${err.message || ''}`,
          'error',
        );
        setProgress((prev) => ({ ...prev, visible: false }));
      }
    } finally {
      if (mountedRef.current && token === renderTokenRef.current) {
        setIsProcessing(false);
      }
    }
  }, [fitCanvasToViewport, showNotice]);

  const applyActiveBoundary = useCallback((
    name,
    polygons,
    isIsolated = false,
    isolatedRegionIds = null,
    extraMeta = {},
  ) => {
    const bounds = computePolygonBounds(polygons);
    if (bounds.width <= 0 || bounds.height <= 0 || !Number.isFinite(bounds.width)) {
      throw new Error(t`Could not compute boundary coordinates.`);
    }
    const nextActive = {
      name,
      polygons,
      bounds,
      isIsolated,
      isolatedRegionIds,
      isBasket: Boolean(extraMeta.isBasket),
      rawGeometry: extraMeta.rawGeometry || null,
      mapSize: normalizeMapSize(extraMeta.mapSize || latestRef.current.mapSize),
    };
    setActiveBoundary(nextActive);
    setExportBounds(bounds);

    if (bounds.width * bounds.height > 45_000_000) {
      const areaW = bounds.width;
      const areaH = bounds.height;
      showNotice(
        t`Warning: Selected area is very large (${areaW}×${areaH} px). Processing may take a few seconds.`,
        'warn',
      );
    }
    return nextActive;
  }, [showNotice]);

  const featureToCombinedEntry = useCallback((
    feature,
    fallbackName = 'region',
    targetMapSize = null,
  ) => {
    const effectiveMapSize = normalizeMapSize(targetMapSize || latestRef.current.mapSize);
    const polygons = extractPolygonsFromGeometry(feature.geometry, effectiveMapSize);
    const props = feature.properties || {};
    const osmMeta = extractOsmMetadataFromFeature(feature);
    const name = getFeatureDisplayName(feature, fallbackName);
    const bounds = computePolygonBounds(polygons);
    const rings = polygons.map((p) => p.outer).filter((r) => r.length >= 3);
    const osmKey = props.osm_type && props.osm_id
      ? `${props.osm_type}-${props.osm_id}`
      : makeNamespacedRegionId('search', name);
    const countryName = props.address?.country || '';
    return {
      id: osmKey,
      name,
      sourceLabel: countryName && countryName !== name ? countryName : '',
      polygons,
      ways: rings,
      rings,
      bounds,
      rawGeometry: feature.geometry,
      mapSize: effectiveMapSize,
      center: [
        Math.round((bounds.minX + bounds.maxX) / 2),
        Math.round((bounds.minY + bounds.maxY) / 2),
      ],
      osmType: osmMeta.type,
      osmId: osmMeta.id,
      countryIso3: osmMeta.countryIso3,
      isCountry: osmMeta.isCountry,
      adminLevel: osmMeta.adminLevel,
    };
  }, []);

  const loadFeatureAsMain = useCallback((feature, fallbackName = 'region', options = {}) => {
    const { preserveBasket = false } = options;
    const entry = featureToCombinedEntry(feature, fallbackName);
    const { name, polygons, bounds } = entry;

    setMainBoundary({
      name,
      polygons,
      bounds,
      rawGeometry: entry.rawGeometry,
      mapSize: entry.mapSize,
    });
    setSelectedOsm({
      type: entry.osmType,
      id: entry.osmId,
      countryIso3: entry.countryIso3,
      isCountry: entry.isCountry,
      adminLevel: entry.adminLevel,
    });
    if (entry.adminLevel !== null && entry.adminLevel >= 4) {
      setAdminLevel((prev) => (Number(prev) <= entry.adminLevel ? '6' : prev));
    }
    setSubRegions([]);
    setSelectedSubRegionIds([]);
    setHighlightedSubRegionId(null);

    if (preserveBasket) {
      return { name, entry, nextActive: null };
    }

    setCombinedMainRegions([entry]);
    const nextActive = applyActiveBoundary(name, polygons, false, null, {
      isBasket: false,
      rawGeometry: entry.rawGeometry,
      mapSize: entry.mapSize,
    });
    return {
      name,
      entry,
      nextActive,
    };
  }, [featureToCombinedEntry, applyActiveBoundary]);

  const applyRegionBasket = useCallback(async (nextBasket, noticeMsg = null, targetMapSize = null) => {
    const effectiveMapSize = normalizeMapSize(targetMapSize || latestRef.current.mapSize);
    setRegionBasket(nextBasket);
    setCombinedMainRegions(nextBasket);

    if (!nextBasket.length) {
      const mainB = latestRef.current.mainBoundary;
      if (mainB && mainB.polygons?.length) {
        const nextActive = applyActiveBoundary(mainB.name, mainB.polygons, false, null, {
          isBasket: false,
          rawGeometry: mainB.rawGeometry || null,
          mapSize: effectiveMapSize,
        });
        if (noticeMsg) showNotice(noticeMsg, 'info');
        await generateTemplate({
          activeBoundary: nextActive,
          regionBasket: [],
          mapSize: effectiveMapSize,
          highlightedSubRegionId: null,
        });
      } else if (noticeMsg) {
        showNotice(noticeMsg, 'info');
      }
      return;
    }

    const combined = buildCombinedRegionsBoundary(nextBasket);
    if (!combined) return;
    const nextActive = applyActiveBoundary(
      combined.name,
      combined.polygons,
      true,
      combined.regionIds,
      {
        isBasket: true,
        mapSize: effectiveMapSize,
      },
    );
    if (noticeMsg) {
      showNotice(noticeMsg, 'success');
    }
    await generateTemplate({
      activeBoundary: nextActive,
      regionBasket: nextBasket,
      mapSize: effectiveMapSize,
      highlightedSubRegionId: null,
    });
  }, [applyActiveBoundary, showNotice, generateTemplate]);

  const selectSearchResult = useCallback(async (idx, resultsList = null) => {
    const list = resultsList || searchResults;
    const feat = list[idx];
    if (!feat) return;
    setSelectedResultIdx(idx);

    const hasPinnedBasket = latestRef.current.regionBasket.length > 0;
    try {
      if (hasPinnedBasket) {
        const { name } = loadFeatureAsMain(feat, 'region', { preserveBasket: true });
        showNotice(
          t`Browsing "${name}". Press + Add to combine it with your selected regions, or fetch its internal borders.`,
          'info',
        );
        return;
      }
      const { name, nextActive } = loadFeatureAsMain(feat);
      showNotice(t`Selected boundary: ${name}`, 'success');
      await generateTemplate({
        activeBoundary: nextActive,
        subRegions: [],
        highlightedSubRegionId: null,
      });
    } catch (err) {
      showNotice(err.message || t`Failed to load boundary.`, 'error');
    }
  }, [searchResults, loadFeatureAsMain, showNotice, generateTemplate]);

  const addSearchResultToSelection = useCallback(async (idx) => {
    const feat = searchResults[idx];
    if (!feat) return;
    try {
      const entry = featureToCombinedEntry(feat);
      const currentBasket = latestRef.current.regionBasket;
      const { basket: nextBasket, addedCount } = upsertRegionsIntoBasket(currentBasket, [entry]);
      if (!addedCount) {
        const dupName = entry.name;
        showNotice(t`"${dupName}" is already added.`, 'info');
        return;
      }
      const addedName = entry.name;
      const totalCount = nextBasket.length;
      await applyRegionBasket(
        nextBasket,
        totalCount === 1
          ? t`Added "${addedName}". Search another region and press + Add to combine them.`
          : t`Added "${addedName}" (${totalCount} regions combined).`,
      );
    } catch (err) {
      showNotice(err.message || t`Failed to load boundary.`, 'error');
    }
  }, [searchResults, featureToCombinedEntry, applyRegionBasket, showNotice]);

  const addActiveRegionToBasket = useCallback(async () => {
    const active = latestRef.current.activeBoundary;
    if (!active || !active.polygons?.length) return;
    const baseEntry = combinedMainRegions[0] || {
      id: makeNamespacedRegionId(selectedOsm.countryIso3 || 'main', active.name || 'region'),
      name: active.name || t`Region`,
      polygons: active.polygons,
      ways: active.polygons.map((p) => p.outer).filter((r) => r.length >= 3),
      rings: active.polygons.map((p) => p.outer).filter((r) => r.length >= 3),
      bounds: active.bounds,
      rawGeometry: active.rawGeometry || mainBoundary.rawGeometry || null,
      mapSize: latestRef.current.mapSize,
      center: active.bounds
        ? [
            Math.round((active.bounds.minX + active.bounds.maxX) / 2),
            Math.round((active.bounds.minY + active.bounds.maxY) / 2),
          ]
        : [0, 0],
    };
    const { basket: nextBasket, addedCount } = upsertRegionsIntoBasket(
      latestRef.current.regionBasket,
      [baseEntry],
    );
    if (!addedCount) {
      showNotice(t`"${baseEntry.name}" is already in the combined list.`, 'info');
      return;
    }
    await applyRegionBasket(
      nextBasket,
      t`Pinned "${baseEntry.name}". You can now search another country or region without losing it.`,
    );
  }, [combinedMainRegions, selectedOsm, mainBoundary, applyRegionBasket, showNotice]);

  const addSubRegionsToBasket = useCallback(async (regionsToAdd) => {
    const list = (Array.isArray(regionsToAdd) ? regionsToAdd : [regionsToAdd]).filter(Boolean);
    if (!list.length) return;
    const sourceTag = selectedOsm.countryIso3 || mainBoundary.name || 'sub';
    const sourceLabel = mainBoundary.name || selectedOsm.countryIso3 || '';
    const effectiveMapSize = normalizeMapSize(latestRef.current.mapSize);

    const prepared = list.map((reg) => {
      const namespacedId = reg.basketKey || makeNamespacedRegionId(sourceTag, reg.id);
      return {
        ...reg,
        id: namespacedId,
        sourceLabel: reg.sourceLabel || sourceLabel,
        mapSize: normalizeMapSize(reg.mapSize || effectiveMapSize),
      };
    });

    const { basket: nextBasket, addedCount } = upsertRegionsIntoBasket(
      latestRef.current.regionBasket,
      prepared,
    );
    if (!addedCount) {
      showNotice(t`Selected region(s) are already in the combined template.`, 'info');
      return;
    }
    const totalCount = nextBasket.length;
    await applyRegionBasket(
      nextBasket,
      t`Added ${addedCount} region(s) to combined template (${totalCount} total).`,
    );
  }, [selectedOsm, mainBoundary, applyRegionBasket, showNotice]);

  const removeRegionFromCombinedBasket = useCallback(async (regionId) => {
    const currentBasket = latestRef.current.regionBasket;
    const removed = currentBasket.find((r) => String(r.id) === String(regionId));
    const removedName = removed ? removed.name : '';
    const nextBasket = removeRegionFromBasket(currentBasket, regionId);
    await applyRegionBasket(
      nextBasket,
      nextBasket.length > 0
        ? t`Removed "${removedName}" from combined regions.`
        : t`Cleared combined regions.`,
    );
  }, [applyRegionBasket]);

  const clearCombinedBasket = useCallback(async () => {
    await applyRegionBasket([], t`Cleared combined region selection.`);
  }, [applyRegionBasket]);

  const handleMapSizeChange = useCallback(async (rawNextSize) => {
    const nextSize = normalizeMapSize(rawNextSize);
    const prevSize = normalizeMapSize(latestRef.current.mapSize);
    if (nextSize === prevSize) return;

    setMapSize(nextSize);
    const nextSubRegions = latestRef.current.subRegions.map(
      (reg) => reprojectRegionEntry(reg, nextSize),
    );
    setSubRegions(nextSubRegions);

    const prevMain = latestRef.current.mainBoundary;
    const reprojectedMain = prevMain && prevMain.polygons?.length
      ? reprojectRegionEntry({ ...prevMain, mapSize: prevMain.mapSize || prevSize }, nextSize)
      : prevMain;
    if (reprojectedMain && reprojectedMain.polygons?.length) {
      setMainBoundary({
        name: reprojectedMain.name,
        polygons: reprojectedMain.polygons,
        bounds: reprojectedMain.bounds,
        rawGeometry: reprojectedMain.rawGeometry || null,
        mapSize: nextSize,
      });
    }

    const prevBasket = latestRef.current.regionBasket;
    if (prevBasket.length > 0) {
      const nextBasket = prevBasket.map(
        (reg) => reprojectRegionEntry({ ...reg, mapSize: reg.mapSize || prevSize }, nextSize),
      );
      await applyRegionBasket(
        nextBasket,
        t`Switched map size to ${nextSize}×${nextSize}.`,
        nextSize,
      );
      return;
    }

    const prevActive = latestRef.current.activeBoundary;
    if (prevActive && prevActive.polygons?.length) {
      const reprojectedActive = reprojectRegionEntry(
        { ...prevActive, mapSize: prevActive.mapSize || prevSize },
        nextSize,
      );
      const nextActive = applyActiveBoundary(
        reprojectedActive.name,
        reprojectedActive.polygons,
        Boolean(prevActive.isIsolated),
        prevActive.isolatedRegionIds || null,
        {
          isBasket: false,
          rawGeometry: reprojectedActive.rawGeometry || null,
          mapSize: nextSize,
        },
      );
      showNotice(t`Switched map size to ${nextSize}×${nextSize}.`, 'success');
      await generateTemplate({
        mapSize: nextSize,
        activeBoundary: nextActive,
        subRegions: nextSubRegions,
      });
    } else {
      showNotice(t`Target map size set to ${nextSize}×${nextSize}.`, 'info');
    }
  }, [applyRegionBasket, applyActiveBoundary, generateTemplate, showNotice]);

  const isolateSubRegionsList = useCallback((regionsToIsolate) => {
    const combined = buildCombinedRegionsBoundary(regionsToIsolate);
    if (!combined) {
      showNotice(
        t`Could not assemble a closed polygon for the selected region(s).`,
        'warn',
      );
      return;
    }

    setHighlightedSubRegionId(null);
    setSelectedSubRegionIds(combined.regionIds);
    const nextActive = applyActiveBoundary(
      combined.name,
      combined.polygons,
      true,
      combined.regionIds,
      { isBasket: false, mapSize: latestRef.current.mapSize },
    );
    const isolatedName = combined.name;
    const isolatedCount = combined.regionCount;
    showNotice(
      isolatedCount === 1
        ? t`Isolated "${isolatedName}" as a standalone template.`
        : t`Isolated ${isolatedCount} regions (${isolatedName}) as a combined template.`,
      'success',
    );
    generateTemplate({
      activeBoundary: nextActive,
      highlightedSubRegionId: null,
    });
  }, [applyActiveBoundary, showNotice, generateTemplate]);

  const handleBackToMainCountry = useCallback(() => {
    if (!mainBoundary.polygons.length) return;
    const nextActive = applyActiveBoundary(
      mainBoundary.name,
      mainBoundary.polygons,
      false,
      null,
      {
        isBasket: false,
        rawGeometry: mainBoundary.rawGeometry || null,
        mapSize: latestRef.current.mapSize,
      },
    );
    const mainName = mainBoundary.name;
    showNotice(t`Returned to main boundary: ${mainName}`, 'info');
    generateTemplate({ activeBoundary: nextActive });
  }, [mainBoundary, applyActiveBoundary, showNotice, generateTemplate]);

  const handleToggleSubRegionSelect = useCallback((regionId) => {
    setSelectedSubRegionIds((prev) => (
      prev.includes(regionId)
        ? prev.filter((id) => id !== regionId)
        : [...prev, regionId]
    ));
  }, []);

  const handleSelectManySubRegions = useCallback((ids) => {
    setSelectedSubRegionIds((prev) => {
      const next = new Set(prev);
      for (const id of ids || []) {
        next.add(id);
      }
      return Array.from(next);
    });
  }, []);

  const searchNominatim = useCallback(async (queryInput) => {
    const clean = String(queryInput || '').trim();
    if (!clean) {
      showNotice(t`Please enter a country or region name.`, 'warn');
      return;
    }

    setIsSearching(true);
    setStatusText(t`Searching OpenStreetMap for "${clean}"...`);

    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(clean)}&polygon_geojson=1&format=geojson&addressdetails=1&extratags=1&limit=5`;
      const resp = await fetch(url, {
        headers: { Accept: 'application/json' },
      });

      if (resp.status === 429) {
        throw new Error(
          t`OpenStreetMap rate limit exceeded. Please wait a few seconds and try again.`,
        );
      }
      if (!resp.ok) {
        const statusCode = resp.status;
        throw new Error(t`Nominatim server error (${statusCode}).`);
      }

      const data = await resp.json();
      const validFeatures = (data.features || []).filter(
        (f) => f.geometry
          && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'),
      );

      if (!validFeatures.length) {
        throw new Error(
          t`No polygon boundary found for "${clean}". Try a different spelling.`,
        );
      }

      if (!mountedRef.current) return;
      setSearchResults(validFeatures);
      await selectSearchResult(0, validFeatures);
    } catch (err) {
      if (mountedRef.current) {
        showNotice(err.message || t`Search failed.`, 'error');
        setStatusText(t`Search failed.`);
      }
    } finally {
      if (mountedRef.current) {
        setIsSearching(false);
      }
    }
  }, [selectSearchResult, showNotice]);

  const fetchInternalSubRegions = useCallback(async () => {
    const hasOsmRelation = selectedOsm.type === 'relation' && Number.isFinite(selectedOsm.id);
    const hasCountryIso = Boolean(selectedOsm.countryIso3);

    if (!hasOsmRelation && !hasCountryIso) {
      showNotice(
        t`Select a country/region from OpenStreetMap search first to load internal borders.`,
        'warn',
      );
      return;
    }

    setIsFetchingSubRegions(true);

    const applyLoadedSubRegions = async (parsedRegions) => {
      if (!mountedRef.current) return;
      if (!parsedRegions.length) {
        showNotice(
          t`No sub-regions found for level ${adminLevel}. Try another admin level (4, 5, or 6).`,
          'warn',
        );
        setStatusText(t`No level ${adminLevel} sub-regions found.`);
        return;
      }

      const sourceTag = selectedOsm.countryIso3 || mainBoundary.name || 'sub';
      const sourceLabel = mainBoundary.name || selectedOsm.countryIso3 || '';
      const taggedRegions = parsedRegions.map((reg) => ({
        ...reg,
        basketKey: makeNamespacedRegionId(sourceTag, reg.id),
        sourceLabel,
      }));
      setSubRegions(taggedRegions);
      setSelectedSubRegionIds([]);
      setHighlightedSubRegionId(null);
      const regionCount = taggedRegions.length;
      showNotice(
        t`Loaded ${regionCount} internal region borders!`,
        'success',
      );
      if (!latestRef.current.activeBoundary.isBasket) {
        await generateTemplate({
          subRegions: taggedRegions,
          highlightedSubRegionId: null,
        });
      }
    };

    try {
      const effectiveMapSize = normalizeMapSize(latestRef.current.mapSize);
      // 1. Primary fast path: geoBoundaries open CDN (CORS-enabled, ~0.6s, exact ADM1/ADM2)
      const admLevel = hasCountryIso
        ? resolveGeoBoundariesAdmLevel(adminLevel, selectedOsm)
        : null;

      if (admLevel) {
        const countryIso3 = selectedOsm.countryIso3;
        if (mountedRef.current) {
          setStatusText(
            t`Querying geoBoundaries (${countryIso3} ${admLevel})...`,
          );
        }
        const gbRegions = await fetchGeoBoundariesDataset(countryIso3, admLevel, effectiveMapSize);
        if (!mountedRef.current) return;

        if (gbRegions && gbRegions.length > 0) {
          const filtered = selectedOsm.isCountry
            ? gbRegions
            : filterSubRegionsInsideBoundary(
                gbRegions,
                mainBoundary.polygons,
                mainBoundary.bounds,
              );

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
      const overpassCacheKey = `${selectedOsm.id}:${adminLevel}:${effectiveMapSize}`;
      if (overpassSubRegionCache.has(overpassCacheKey)) {
        await applyLoadedSubRegions(overpassSubRegionCache.get(overpassCacheKey));
        return;
      }

      const query = buildOverpassSubRegionQuery(selectedOsm.id, adminLevel);

      const tryMirror = (idx, mirrorRetry = 0) => {
        const endpoint = OVERPASS_ENDPOINTS[idx];
        const host = getEndpointHost(endpoint);
        if (mountedRef.current) {
          setStatusText(
            t`Querying Overpass mirror (${host}) for level ${adminLevel}...`,
          );
        }

        const startedAt = Date.now();
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 28000);

        return fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          },
          body: `data=${encodeURIComponent(query)}`,
          signal: controller.signal,
        })
          .then((resp) => {
            if (!resp.ok) {
              const err = new Error(`HTTP ${resp.status}`);
              err.isRetryable = isRetryableOverpassStatus(resp.status);
              throw err;
            }
            return resp.text();
          })
          .then((text) => {
            clearTimeout(timeoutId);
            return parseOverpassResponseText(text);
          })
          .catch((err) => {
            clearTimeout(timeoutId);
            const elapsed = Date.now() - startedAt;
            const isTimeout = err && err.name === 'AbortError';
            const canRetry = (err && err.isRetryable) || isTimeout || err instanceof TypeError;

            // Load-balanced Overpass mirrors occasionally hit a transient bad backend node (< 3s)
            if (canRetry && !isTimeout && mirrorRetry < 1 && elapsed < 3000 && mountedRef.current) {
              return tryMirror(idx, mirrorRetry + 1);
            }
            if (canRetry && idx + 1 < OVERPASS_ENDPOINTS.length && mountedRef.current) {
              return tryMirror(idx + 1, 0);
            }
            throw err;
          });
      };

      const data = await tryMirror(0, 0);
      const parsedRegions = parseOverpassSubRegions(data.elements || [], effectiveMapSize);
      if (parsedRegions.length > 0) {
        overpassSubRegionCache.set(overpassCacheKey, parsedRegions);
      }
      await applyLoadedSubRegions(parsedRegions);
    } catch {
      if (mountedRef.current) {
        showNotice(
          t`All Overpass mirrors are currently busy or timed out. Wait a moment and retry, or load a local sub-regions GeoJSON.`,
          'error',
        );
        setStatusText(t`Could not fetch internal borders.`);
      }
    } finally {
      if (mountedRef.current) {
        setIsFetchingSubRegions(false);
      }
    }
  }, [selectedOsm, adminLevel, mainBoundary, showNotice, generateTemplate]);

  const handleSubRegionsGeoJSONFile = useCallback((file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        const effectiveMapSize = normalizeMapSize(latestRef.current.mapSize);
        const parsedRegions = extractGeoJsonSubRegions(data, effectiveMapSize);
        if (!parsedRegions.length) {
          throw new Error(t`No polygon features found in file.`);
        }
        const sourceTag = file.name.replace(/\.(geo)?json$/i, '') || 'geojson';
        const taggedRegions = parsedRegions.map((reg) => ({
          ...reg,
          basketKey: makeNamespacedRegionId(sourceTag, reg.id),
          sourceLabel: sourceTag,
        }));
        setSubRegions(taggedRegions);
        setSelectedSubRegionIds([]);
        setHighlightedSubRegionId(null);
        const regionCount = taggedRegions.length;
        showNotice(
          t`Loaded ${regionCount} internal region borders!`,
          'success',
        );
        if (latestRef.current.activeBoundary.bounds && !latestRef.current.activeBoundary.isBasket) {
          await generateTemplate({
            subRegions: taggedRegions,
            highlightedSubRegionId: null,
          });
        }
      } catch (err) {
        showNotice(
          `${t`Could not read GeoJSON:`} ${err.message || ''}`,
          'error',
        );
      }
    };
    reader.readAsText(file);
  }, [showNotice, generateTemplate]);

  const handleGeoJSONFile = useCallback((file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        const feat = extractGeoJsonFeature(data);
        const baseName = file.name.replace(/\.(geo)?json$/i, '');
        setRegionBasket([]);
        const { name, nextActive } = loadFeatureAsMain(feat, baseName);
        setSearchResults([]);
        setSelectedResultIdx(-1);
        showNotice(t`Loaded local GeoJSON: ${name}`, 'success');
        await generateTemplate({
          activeBoundary: nextActive,
          regionBasket: [],
          subRegions: [],
          highlightedSubRegionId: null,
        });
      } catch (err) {
        showNotice(
          `${t`Could not read GeoJSON:`} ${err.message || ''}`,
          'error',
        );
      }
    };
    reader.readAsText(file);
  }, [loadFeatureAsMain, showNotice, generateTemplate]);

  const handlePatternFile = useCallback((file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        if (!mountedRef.current) return;
        setPatternImage(img);
        setFillMode(FILL_MODES.PATTERN);
        const imgW = img.width;
        const imgH = img.height;
        showNotice(
          t`Pattern loaded (${imgW}×${imgH} px).`,
          'success',
        );
        if (latestRef.current.activeBoundary.bounds) {
          generateTemplate({
            fillMode: FILL_MODES.PATTERN,
            patternImage: img,
            skipFit: true,
          });
        }
      };
      img.onerror = () => showNotice(t`Could not load image.`, 'error');
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }, [showNotice, generateTemplate]);

  const handleFlagFile = useCallback((file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        if (!mountedRef.current) return;
        const dataUrl = ev.target.result;
        setFlagImage(img);
        setFlagImageName(file.name || t`Uploaded Flag`);
        setFlagImagePreviewUrl(dataUrl);
        setFillMode(FILL_MODES.FLAG_IMAGE);
        const imgW = img.width;
        const imgH = img.height;
        showNotice(
          t`Flag loaded (${imgW}×${imgH} px).`,
          'success',
        );
        if (latestRef.current.activeBoundary.bounds) {
          generateTemplate({
            fillMode: FILL_MODES.FLAG_IMAGE,
            flagImage: img,
            skipFit: true,
          });
        }
      };
      img.onerror = () => showNotice(t`Could not load image.`, 'error');
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }, [showNotice, generateTemplate]);

  const handleUploadCustomFont = useCallback(async (file) => {
    if (!file) return;
    try {
      if (typeof FontFace === 'undefined' || !document.fonts) {
        throw new Error(t`Your browser does not support custom font loading.`);
      }
      const buffer = await file.arrayBuffer();
      const existing = latestRef.current.customFonts.map((f) => f.familyName);
      const familyName = sanitizeFontFamilyName(file.name, existing);
      const face = new FontFace(familyName, buffer);
      await face.load();
      document.fonts.add(face);
      if (!mountedRef.current) return;

      const fontId = `custom-font-${Date.now()}`;
      const nextFonts = [
        ...latestRef.current.customFonts,
        {
          id: fontId,
          familyName,
          fileName: file.name,
          face,
        },
      ];
      setCustomFonts(nextFonts);
      setCityFontId(fontId);
      showNotice(t`Custom font loaded: ${familyName}`, 'success');
      if (
        latestRef.current.activeBoundary.bounds
        && latestRef.current.showInternalNames
        && latestRef.current.subRegions.length > 0
      ) {
        generateTemplate({
          customFonts: nextFonts,
          cityFontId: fontId,
          skipFit: true,
        });
      }
    } catch (err) {
      showNotice(
        `${t`Could not load font:`} ${err.message || ''}`,
        'error',
      );
    }
  }, [showNotice, generateTemplate]);

  const handleRemoveCustomFont = useCallback((fontId) => {
    const target = latestRef.current.customFonts.find((f) => f.id === fontId);
    if (target && target.face && document.fonts) {
      try {
        document.fonts.delete(target.face);
      } catch {
        // ignore removal error
      }
    }
    const nextFonts = latestRef.current.customFonts.filter((f) => f.id !== fontId);
    setCustomFonts(nextFonts);
    const nextCityFont = latestRef.current.cityFontId === fontId
      ? 'pixel5x7'
      : latestRef.current.cityFontId;
    const nextCustomTextFont = latestRef.current.customTextFontId === fontId
      ? 'pixel5x7'
      : latestRef.current.customTextFontId;
    setCityFontId(nextCityFont);
    setCustomTextFontId(nextCustomTextFont);
    if (latestRef.current.activeBoundary.bounds) {
      generateTemplate({
        customFonts: nextFonts,
        cityFontId: nextCityFont,
        customTextFontId: nextCustomTextFont,
        skipFit: true,
      });
    }
  }, [generateTemplate]);

  const handleUploadArtFiles = useCallback((fileList) => {
    const files = Array.from(fileList || []).filter(Boolean);
    if (!files.length) return;

    const loadSingle = (file, idx) => new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const baseBounds = latestRef.current.activeBoundary.bounds;
          const visibleBounds = latestRef.current.exportBounds || baseBounds;
          const cropOffX = baseBounds && visibleBounds
            ? visibleBounds.minX - baseBounds.minX
            : 0;
          const cropOffY = baseBounds && visibleBounds
            ? visibleBounds.minY - baseBounds.minY
            : 0;
          const viewW = visibleBounds ? visibleBounds.width : 400;
          const viewH = visibleBounds ? visibleBounds.height : 400;

          let initScale = 1.0;
          if (img.width > viewW * 0.6 || img.height > viewH * 0.6) {
            const fitRatio = Math.min((viewW * 0.45) / img.width, (viewH * 0.45) / img.height);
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
            visible: true,
          });
        };
        img.onerror = () => resolve(null);
        img.src = ev.target.result;
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });

    Promise.all(files.map(loadSingle)).then((loaded) => {
      const valid = loaded.filter(Boolean);
      if (!mountedRef.current) return;
      if (!valid.length) {
        showNotice(t`Could not load image.`, 'error');
        return;
      }
      const nextLayers = [...latestRef.current.artLayers, ...valid];
      setArtLayers(nextLayers);
      setSelectedArtId(valid[valid.length - 1].id);
      setShowArtFrames(true);
      const count = valid.length;
      showNotice(t`Added ${count} art layer(s). Drag on the preview to position.`, 'success');
      if (latestRef.current.activeBoundary.bounds) {
        generateTemplate({ artLayers: nextLayers, skipFit: true });
      }
    });
  }, [showNotice, generateTemplate]);

  const handleUpdateArtLayer = useCallback((layerId, patch, rerender = false) => {
    const nextLayers = latestRef.current.artLayers.map(
      (l) => (l.id === layerId ? { ...l, ...patch } : l),
    );
    setArtLayers(nextLayers);
    latestRef.current.artLayers = nextLayers;
    if (rerender && latestRef.current.activeBoundary.bounds) {
      generateTemplate({ artLayers: nextLayers, skipFit: true });
    }
  }, [generateTemplate]);

  const handleRemoveArtLayer = useCallback((layerId) => {
    const nextLayers = latestRef.current.artLayers.filter((l) => l.id !== layerId);
    setArtLayers(nextLayers);
    if (selectedArtId === layerId) {
      setSelectedArtId(nextLayers.length ? nextLayers[nextLayers.length - 1].id : null);
    }
    if (latestRef.current.activeBoundary.bounds) {
      generateTemplate({ artLayers: nextLayers, skipFit: true });
    }
  }, [selectedArtId, generateTemplate]);

  const handleMoveArtLayer = useCallback((index, dir) => {
    const list = latestRef.current.artLayers;
    const target = index + dir;
    if (target < 0 || target >= list.length) return;
    const nextLayers = list.slice();
    const tmp = nextLayers[index];
    nextLayers[index] = nextLayers[target];
    nextLayers[target] = tmp;
    setArtLayers(nextLayers);
    if (latestRef.current.activeBoundary.bounds) {
      generateTemplate({ artLayers: nextLayers, skipFit: true });
    }
  }, [generateTemplate]);

  const handleCenterArtLayer = useCallback((layerId) => {
    const baseBounds = latestRef.current.activeBoundary.bounds;
    const visibleBounds = latestRef.current.exportBounds || baseBounds;
    if (!baseBounds || !visibleBounds) return;
    const layer = latestRef.current.artLayers.find((l) => l.id === layerId);
    if (!layer) return;
    const rect = computeArtLayerDrawRect(layer);
    const cropOffX = visibleBounds.minX - baseBounds.minX;
    const cropOffY = visibleBounds.minY - baseBounds.minY;
    handleUpdateArtLayer(
      layerId,
      {
        x: cropOffX + Math.round((visibleBounds.width - rect.drawW) / 2),
        y: cropOffY + Math.round((visibleBounds.height - rect.drawH) / 2),
      },
      true,
    );
  }, [handleUpdateArtLayer]);

  const handleCopyCoords = useCallback(() => {
    const activeB = exportBounds || activeBoundary.bounds;
    if (!activeB) return;
    const text = `${activeB.minX}, ${activeB.minY}`;

    const onSuccess = () => {
      const anchorX = activeB.minX;
      const anchorY = activeB.minY;
      setCopiedCoords(true);
      showNotice(
        t`Copied coordinates: X=${anchorX}, Y=${anchorY}`,
        'success',
      );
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
        showNotice(t`Copy failed.`, 'error');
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

  const handleDownloadPng = useCallback(() => {
    const canvas = previewCanvasRef.current;
    const activeB = exportBounds || activeBoundary.bounds;
    if (!hasRendered || !activeB || !canvas) return;
    const filename = buildSafeTemplateFilename(
      activeBoundary.name,
      activeB.minX,
      activeB.minY,
      mapSize,
    );
    canvas.toBlob((blob) => {
      if (!blob) {
        showNotice(t`Could not generate PNG.`, 'error');
        return;
      }
      fileDownload(blob, filename);
      showNotice(t`Downloaded: ${filename}`, 'success');
    }, 'image/png');
  }, [hasRendered, exportBounds, activeBoundary, mapSize, showNotice]);

  // Global mousemove / mouseup listeners for viewport panning & interactive art dragging/resizing
  useEffect(() => {
    const onMouseMove = (e) => {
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
          handleUpdateArtLayer(drag.layerId, { x: nextX, y: nextY }, false);
        } else if (drag.mode === 'resize') {
          const origW = Math.max(1, drag.natWidth * drag.origScale);
          const nextScale = Math.max(
            0.1,
            Math.min(6.0, Math.round(((origW + dx) / Math.max(1, drag.natWidth)) * 20) / 20),
          );
          handleUpdateArtLayer(drag.layerId, { scale: nextScale }, false);
        }
        return;
      }

      if (!panStateRef.current.dragging) return;
      const nextPanX = e.clientX - panStateRef.current.startX;
      const nextPanY = e.clientY - panStateRef.current.startY;
      setViewTransform((prev) => ({
        ...prev,
        panX: nextPanX,
        panY: nextPanY,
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
            skipFit: true,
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

  const canFetchSubRegions = (
    (selectedOsm.type === 'relation' && Number.isFinite(selectedOsm.id))
    || Boolean(selectedOsm.countryIso3)
  ) && !isFetchingSubRegions;

  const bounds = exportBounds || activeBoundary.bounds;
  const cropOffsetX = bounds && activeBoundary.bounds
    ? bounds.minX - activeBoundary.bounds.minX
    : 0;
  const cropOffsetY = bounds && activeBoundary.bounds
    ? bounds.minY - activeBoundary.bounds.minY
    : 0;

  return (
    <div className="rtg-root">
      {/* Header + Coordinate Telemetry Bar */}
      <div className="rtg-header">
        <div className="rtg-title-group">
          <h3 className="rtg-title">{t`Country & Region Template Generator`}</h3>
          <p className="rtg-subtitle">
            {mapSize}×{mapSize} {t`Web Mercator • 1:1 Pixel • Coastline Mask • Overpass Borders`}
          </p>
          <div className="rtg-map-size-bar" role="group" aria-label={t`Target Map Size`}>
            <span className="rtg-map-size-label">{t`Map Size`}:</span>
            {SUPPORTED_MAP_SIZES.map((opt) => (
              <button
                key={opt.size}
                type="button"
                className={`rtg-map-size-btn${mapSize === opt.size ? ' active' : ''}`}
                title={opt.canvasHint}
                disabled={isProcessing}
                onClick={() => handleMapSizeChange(opt.size)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rtg-metrics-bar">
          <div className="rtg-metric">
            <span className="rtg-metric-label">{t`Anchor`}:</span>
            <strong className="rtg-metric-val rtg-accent-text">
              {bounds ? `X: ${bounds.minX}, Y: ${bounds.minY}` : '—'}
            </strong>
          </div>
          <div className="rtg-metric">
            <span className="rtg-metric-label">{t`Size`}:</span>
            <strong className="rtg-metric-val">
              {bounds ? `${bounds.width} × ${bounds.height} px` : '—'}
            </strong>
          </div>
          <div className="rtg-metric">
            <span className="rtg-metric-label">{t`Opaque Pixels`}:</span>
            <strong className="rtg-metric-val">
              {opaqueCount !== null ? opaqueCount.toLocaleString() : '—'}
            </strong>
          </div>
          <div className="rtg-metric">
            <span className="rtg-metric-label">{t`Sub-regions`}:</span>
            <strong className="rtg-metric-val">{subRegions.length}</strong>
          </div>
          <button
            type="button"
            className="rtg-btn rtg-btn-compact"
            disabled={!bounds}
            onClick={handleCopyCoords}
            title={t`Copy Anchor X, Y coordinates`}
          >
            {copiedCoords ? t`Copied!` : t`Copy Coordinates`}
          </button>
        </div>
      </div>

      {notice && (
        <div className={`rtg-notice rtg-notice-${notice.type}`} role="status">
          {notice.message}
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="rtg-layout">
        {/* Left Control Panel */}
        <div className="rtg-sidebar">
          {/* 1. Country / Region Search (open by default) */}
          <CollapsibleCard
            sectionId="search"
            step="1"
            title={t`Search Country / Region (OpenStreetMap)`}
            meta={
              bounds
                ? `${activeBoundary.polygons.length} ${t`poly`} • ${bounds.totalPoints.toLocaleString()} ${t`pts`}`
                : t`Not selected`
            }
            isOpen={openSections.search}
            onToggle={() => handleToggleSection('search')}
          >

            <div className="rtg-search-row">
              <input
                type="text"
                className="rtg-input"
                value={searchQuery}
                placeholder={t`e.g. Uzbekistan, Türkiye, Samarkand, Sakarya...`}
                onInput={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') searchNominatim(searchQuery);
                }}
              />
              <button
                type="button"
                className="rtg-btn rtg-btn-primary"
                disabled={isSearching}
                onClick={() => searchNominatim(searchQuery)}
              >
                {isSearching ? t`Searching...` : t`Search`}
              </button>
            </div>

            <div className="rtg-quick-chips">
              {QUICK_SEARCH_ITEMS.map((item) => (
                <button
                  key={item.query}
                  type="button"
                  className="rtg-chip-btn"
                  disabled={isSearching}
                  onClick={() => {
                    setSearchQuery(item.query);
                    searchNominatim(item.query);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {searchResults.length > 0 && (
              <div className="rtg-results-wrap">
                <div className="rtg-field-hint">
                  {regionBasket.length > 0
                    ? t`Your added regions stay selected. Press + Add to combine another region, or click to browse its sub-regions:`
                    : t`Matching Boundaries (click to select, or press + Add to pin and combine with other searches):`}
                </div>
                <div className="rtg-results-list">
                  {searchResults.map((feat, idx) => {
                    const p = feat.properties || {};
                    const displayName = p.display_name || p.name || `#${idx + 1}`;
                    const osmBadge = p.osm_type && p.osm_id
                      ? `${p.osm_type}/${p.osm_id}`
                      : 'geojson';
                    const featKey = p.osm_type && p.osm_id
                      ? `${p.osm_type}-${p.osm_id}`
                      : makeNamespacedRegionId('search', getFeatureDisplayName(feat, displayName));
                    const isSelected = idx === selectedResultIdx;
                    const isInBasket = regionBasket.some((r) => String(r.id) === String(featKey));
                    return (
                      <div key={`${osmBadge}-${idx}`} className="rtg-result-row">
                        <button
                          type="button"
                          className={`rtg-result-item${isSelected ? ' active' : ''}`}
                          onClick={() => selectSearchResult(idx)}
                        >
                          <span className="rtg-result-name">{displayName}</span>
                          <span className="rtg-result-badge">{osmBadge}</span>
                        </button>
                        <button
                          type="button"
                          className={`rtg-inline-add-btn${isInBasket ? ' added' : ''}`}
                          title={t`Add this region to the combined template and keep it across searches`}
                          onClick={() => addSearchResultToSelection(idx)}
                        >
                          {isInBasket ? t`✓ Added` : t`+ Add`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {regionBasket.length === 0 && activeBoundary.bounds && (() => {
              const activeRegionName = activeBoundary.name;
              return (
                <div className="rtg-basket-panel">
                  <div className="rtg-basket-head">
                    <span className="rtg-field-hint">
                      {t`Want to combine "${activeRegionName}" with another region?`}
                    </span>
                    <button
                      type="button"
                      className="rtg-inline-add-btn"
                      onClick={addActiveRegionToBasket}
                    >
                      {t`+ Add`}
                    </button>
                  </div>
                </div>
              );
            })()}

            {regionBasket.length > 0 && (
              <div className="rtg-basket-panel">
                <div className="rtg-basket-head">
                  <span className="rtg-basket-title">
                    {t`Combined Regions`} ({regionBasket.length})
                  </span>
                  <div className="rtg-basket-actions">
                    <button
                      type="button"
                      className="rtg-link-btn rtg-danger-link"
                      onClick={clearCombinedBasket}
                    >
                      {t`Clear`}
                    </button>
                  </div>
                </div>
                <div className="rtg-basket-chips">
                  {regionBasket.map((reg) => {
                    const regName = reg.name;
                    return (
                      <span key={reg.id} className="rtg-basket-chip">
                        <span>{regName}</span>
                        {reg.sourceLabel && reg.sourceLabel !== regName && (
                          <span className="rtg-basket-chip-source">({reg.sourceLabel})</span>
                        )}
                        <button
                          type="button"
                          className="rtg-basket-chip-remove"
                          aria-label={t`Remove ${regName}`}
                          onClick={() => removeRegionFromCombinedBasket(reg.id)}
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div
              className={`rtg-dropzone${geoDragActive ? ' drag-active' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setGeoDragActive(true);
              }}
              onDragLeave={() => setGeoDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setGeoDragActive(false);
                if (e.dataTransfer.files?.length) {
                  handleGeoJSONFile(e.dataTransfer.files[0]);
                }
              }}
            >
              <label className="rtg-field-label">
                {t`Backup: Drag & Drop or Choose Local GeoJSON`}
              </label>
              <input
                type="file"
                className="rtg-file-input"
                accept=".geojson,.json,application/geo+json,application/json"
                onChange={(e) => handleGeoJSONFile(e.target.files?.[0])}
              />
            </div>

            <div className="rtg-divider-block">
              <div className="rtg-slider-head">
                <span>{t`Sea / Maritime Borders (Territorial Waters)`}</span>
                {maritimeMode === MARITIME_MODES.SEA_COLOR && (
                  <span className="rtg-sea-badge">
                    <span
                      className="rtg-sea-dot"
                      style={{ backgroundColor: GAME_SEA_COLOR_HEX }}
                    />
                    {GAME_SEA_COLOR_HEX}
                  </span>
                )}
              </div>
              <select
                className="rtg-select"
                value={maritimeMode}
                onChange={(e) => {
                  const nextMode = e.target.value;
                  setMaritimeMode(nextMode);
                  if (activeBoundary.bounds) {
                    generateTemplate({ maritimeMode: nextMode });
                  }
                }}
              >
                <option value={MARITIME_MODES.SEA_COLOR}>
                  {t`Paint Sea with Game Ocean Color (#cae3ff)`}
                </option>
                <option value={MARITIME_MODES.CLIP}>
                  {t`Clip to Real Coastline (Transparent Sea)`}
                </option>
                <option value={MARITIME_MODES.RAW}>
                  {t`Raw OSM Boundary (Include Sea Waters)`}
                </option>
              </select>
              <div className="rtg-field-hint">
                {maritimeMode === MARITIME_MODES.SEA_COLOR && (
                  t`Preserves real coastlines by painting OSM territorial seas in PixelStates ocean blue (#cae3ff) and outlining only land.`
                )}
                {maritimeMode === MARITIME_MODES.CLIP && (
                  t`Removes OSM territorial seas completely, outlines the real coastline, and auto-crops Anchor X, Y to land.`
                )}
                {maritimeMode === MARITIME_MODES.RAW && (
                  t`Uses the unmodified OpenStreetMap polygon including maritime waters.`
                )}
              </div>
              {maritimeMode !== MARITIME_MODES.RAW && (
                <label className="rtg-check-label">
                  <input
                    type="checkbox"
                    checked={includeInlandLakes}
                    onChange={(e) => {
                      const nextLakes = e.target.checked;
                      setIncludeInlandLakes(nextLakes);
                      if (activeBoundary.bounds) {
                        generateTemplate({ includeInlandLakes: nextLakes });
                      }
                    }}
                  />
                  <span>{t`Also treat inland lakes as sea`}</span>
                </label>
              )}
            </div>
          </CollapsibleCard>

          {/* 2. Internal Region Borders (Overpass API) */}
          <CollapsibleCard
            sectionId="subregions"
            step="2"
            title={t`Internal Region Borders`}
            meta={subRegions.length > 0 ? `${subRegions.length}` : null}
            headerAction={
              activeBoundary.isIsolated ? (
                <button
                  type="button"
                  className="rtg-btn rtg-btn-warn rtg-btn-xs"
                  onClick={handleBackToMainCountry}
                >
                  {t`Back to Main Country`}
                </button>
              ) : null
            }
            isOpen={openSections.subregions}
            onToggle={() => handleToggleSection('subregions')}
          >

            <div className="rtg-two-col">
              <select
                className="rtg-select"
                value={adminLevel}
                onChange={(e) => setAdminLevel(e.target.value)}
              >
                <option value="4">{t`Level 4 (Province / State)`}</option>
                <option value="5">{t`Level 5 (Region / Sub-state)`}</option>
                <option value="6">{t`Level 6 (District / Sub-region)`}</option>
              </select>

              <button
                type="button"
                className="rtg-btn rtg-btn-secondary"
                disabled={!canFetchSubRegions}
                title={
                  selectedOsm.type === 'relation' && Number.isFinite(selectedOsm.id)
                    ? `OSM Relation ID: ${selectedOsm.id}`
                    : t`Select a relation from OpenStreetMap search for internal borders.`
                }
                onClick={fetchInternalSubRegions}
              >
                {isFetchingSubRegions
                  ? t`Waiting for Overpass...`
                  : t`Fetch Borders (Overpass)`}
              </button>
            </div>

            <div className="rtg-dropzone">
              <label className="rtg-field-label">
                {t`Backup: Load Sub-regions GeoJSON (FeatureCollection)`}
              </label>
              <input
                type="file"
                className="rtg-file-input"
                accept=".geojson,.json,application/geo+json,application/json"
                onChange={(e) => handleSubRegionsGeoJSONFile(e.target.files?.[0])}
              />
            </div>

            <div className="rtg-divider-block">
              <div className="rtg-check-row">
                <label className="rtg-check-label">
                  <input
                    type="checkbox"
                    checked={showInternalBorders}
                    onChange={(e) => setShowInternalBorders(e.target.checked)}
                  />
                  <span>{t`Show Internal Borders`}</span>
                </label>
                <label className="rtg-check-label">
                  <input
                    type="checkbox"
                    checked={showInternalNames}
                    onChange={(e) => setShowInternalNames(e.target.checked)}
                  />
                  <span>{t`Draw City / Region Names`}</span>
                </label>
              </div>

              <CityFontControls
                fontId={cityFontId}
                onChangeFontId={setCityFontId}
                fontSize={cityFontSize}
                onChangeFontSize={setCityFontSize}
                textColor={cityTextColor}
                onChangeTextColor={setCityTextColor}
                outlineEnabled={cityTextOutline}
                onChangeOutlineEnabled={setCityTextOutline}
                customFonts={customFonts}
                onUploadFontFile={handleUploadCustomFont}
                onRemoveCustomFont={handleRemoveCustomFont}
              />

              <div className="rtg-slider-group">
                <div className="rtg-slider-head">
                  <span>{t`Internal Border Width`}</span>
                  <span className="rtg-mono">{internalBorderWidth} px</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="6"
                  step="1"
                  value={internalBorderWidth}
                  onInput={(e) => setInternalBorderWidth(Number(e.target.value))}
                />
              </div>

              <div className="rtg-palette-block">
                <div className="rtg-slider-head">
                  <span>{t`Internal Border Color`}</span>
                  <span className="rtg-mono">{internalBorderColor}</span>
                </div>
                <PaletteSwatches
                  selectedHex={internalBorderColor}
                  onSelect={setInternalBorderColor}
                />
              </div>
            </div>

            {subRegions.length > 0 && (
              <SubRegionSelector
                subRegions={subRegions}
                selectedIds={selectedSubRegionIds}
                highlightedSubRegionId={highlightedSubRegionId}
                isIsolated={activeBoundary.isIsolated}
                isolatedRegionIds={activeBoundary.isolatedRegionIds}
                basketRegionIds={regionBasket.map((r) => r.id)}
                onToggleSelect={handleToggleSubRegionSelect}
                onSelectMany={handleSelectManySubRegions}
                onClearSelection={() => setSelectedSubRegionIds([])}
                onIsolateSelected={isolateSubRegionsList}
                onIsolateSingle={(reg) => isolateSubRegionsList([reg])}
                onAddSelectedToBasket={addSubRegionsToBasket}
                onAddSingleToBasket={(reg) => addSubRegionsToBasket([reg])}
                onToggleHighlight={(regId) => {
                  const nextHl = highlightedSubRegionId === regId ? null : regId;
                  setHighlightedSubRegionId(nextHl);
                  generateTemplate({ highlightedSubRegionId: nextHl });
                }}
                onClearHighlight={() => {
                  setHighlightedSubRegionId(null);
                  generateTemplate({ highlightedSubRegionId: null });
                }}
                onBackToMain={handleBackToMainCountry}
              />
            )}
          </CollapsibleCard>

          {/* 3. Fill, Flag Designer, Pattern & Border Settings */}
          <CollapsibleCard
            sectionId="fill"
            step="3"
            title={t`Flag, Pattern & Fill Settings`}
            meta={
              fillMode === FILL_MODES.FLAG_IMAGE
                ? t`Upload Flag`
                : fillMode === FILL_MODES.FLAG_STRIPES
                  ? t`Striped Flag`
                  : fillMode === FILL_MODES.PATTERN
                    ? t`Tiled Pattern`
                    : t`Solid Color`
            }
            isOpen={openSections.fill}
            onToggle={() => handleToggleSection('fill')}
          >

            {/* 4-Mode Segmented Selector */}
            <div className="rtg-fill-mode-tabs" role="tablist" aria-label={t`Fill Mode`}>
              <button
                type="button"
                role="tab"
                aria-selected={fillMode === FILL_MODES.SOLID}
                className={`rtg-mode-tab${fillMode === FILL_MODES.SOLID ? ' active' : ''}`}
                onClick={() => {
                  setFillMode(FILL_MODES.SOLID);
                  if (activeBoundary.bounds) {
                    generateTemplate({ fillMode: FILL_MODES.SOLID, skipFit: true });
                  }
                }}
              >
                {t`Solid Color`}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={fillMode === FILL_MODES.FLAG_IMAGE}
                className={`rtg-mode-tab${fillMode === FILL_MODES.FLAG_IMAGE ? ' active' : ''}`}
                onClick={() => {
                  setFillMode(FILL_MODES.FLAG_IMAGE);
                  if (activeBoundary.bounds && flagImage) {
                    generateTemplate({ fillMode: FILL_MODES.FLAG_IMAGE, skipFit: true });
                  }
                }}
              >
                {t`Upload Flag`}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={fillMode === FILL_MODES.FLAG_STRIPES}
                className={`rtg-mode-tab${fillMode === FILL_MODES.FLAG_STRIPES ? ' active' : ''}`}
                onClick={() => {
                  setFillMode(FILL_MODES.FLAG_STRIPES);
                  if (activeBoundary.bounds) {
                    generateTemplate({ fillMode: FILL_MODES.FLAG_STRIPES, skipFit: true });
                  }
                }}
              >
                {t`Striped Flag`}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={fillMode === FILL_MODES.PATTERN}
                className={`rtg-mode-tab${fillMode === FILL_MODES.PATTERN ? ' active' : ''}`}
                onClick={() => {
                  setFillMode(FILL_MODES.PATTERN);
                  if (activeBoundary.bounds && patternImage) {
                    generateTemplate({ fillMode: FILL_MODES.PATTERN, skipFit: true });
                  }
                }}
              >
                {t`Tiled Pattern`}
              </button>
            </div>

            {fillMode === FILL_MODES.SOLID && (
              <div className="rtg-palette-block">
                <div className="rtg-slider-head">
                  <span>{t`Solid Fill Color`}</span>
                  <span className="rtg-mono">{solidColor}</span>
                </div>
                <PaletteSwatches
                  selectedHex={solidColor}
                  onSelect={(hex) => {
                    setSolidColor(hex);
                    if (activeBoundary.bounds) {
                      generateTemplate({
                        fillMode: FILL_MODES.SOLID,
                        solidColor: hex,
                        skipFit: true,
                      });
                    }
                  }}
                />
              </div>
            )}

            {fillMode === FILL_MODES.FLAG_IMAGE && (
              <FlagImageControls
                flagImage={flagImage}
                flagImageName={flagImageName}
                flagImagePreviewUrl={flagImagePreviewUrl}
                fitMode={flagFitMode}
                onChangeFitMode={(nextFit) => {
                  setFlagFitMode(nextFit);
                  if (activeBoundary.bounds && flagImage) {
                    generateTemplate({
                      fillMode: FILL_MODES.FLAG_IMAGE,
                      flagFitMode: nextFit,
                      skipFit: true,
                    });
                  }
                }}
                zoom={flagZoom}
                onChangeZoom={setFlagZoom}
                offsetX={flagOffsetX}
                onChangeOffsetX={setFlagOffsetX}
                offsetY={flagOffsetY}
                onChangeOffsetY={setFlagOffsetY}
                clipToBoundary={flagClipToBoundary}
                onChangeClipToBoundary={(nextClip) => {
                  setFlagClipToBoundary(nextClip);
                  if (activeBoundary.bounds && flagImage) {
                    generateTemplate({
                      fillMode: FILL_MODES.FLAG_IMAGE,
                      flagClipToBoundary: nextClip,
                      skipFit: true,
                    });
                  }
                }}
                onUploadFlagFile={handleFlagFile}
                onRemoveFlagImage={() => {
                  setFlagImage(null);
                  setFlagImageName('');
                  setFlagImagePreviewUrl('');
                  showNotice(t`Flag image cleared.`, 'info');
                  if (activeBoundary.bounds) {
                    generateTemplate({
                      fillMode: FILL_MODES.SOLID,
                      flagImage: null,
                      skipFit: true,
                    });
                  }
                }}
                onApplyFlag={() => generateTemplate({
                  fillMode: FILL_MODES.FLAG_IMAGE,
                  skipFit: true,
                })}
                hasBounds={Boolean(bounds)}
              />
            )}

            {fillMode === FILL_MODES.FLAG_STRIPES && (
              <StripedFlagDesigner
                stripes={flagStripes}
                onChangeStripes={setFlagStripes}
                orientation={flagOrientation}
                onChangeOrientation={setFlagOrientation}
                clipToBoundary={flagClipToBoundary}
                onChangeClipToBoundary={(nextClip) => {
                  setFlagClipToBoundary(nextClip);
                  if (activeBoundary.bounds) {
                    generateTemplate({
                      fillMode: FILL_MODES.FLAG_STRIPES,
                      flagClipToBoundary: nextClip,
                      skipFit: true,
                    });
                  }
                }}
                onApplyFlag={() => generateTemplate({
                  fillMode: FILL_MODES.FLAG_STRIPES,
                  skipFit: true,
                })}
                hasBounds={Boolean(bounds)}
              />
            )}

            {fillMode === FILL_MODES.PATTERN && (
              <>
                <div className="rtg-slider-head">
                  <strong>{t`Tiled Pattern Image`}</strong>
                  {patternImage && (
                    <button
                      type="button"
                      className="rtg-link-btn rtg-danger-link"
                      onClick={() => {
                        setPatternImage(null);
                        if (patternInputRef.current) {
                          patternInputRef.current.value = '';
                        }
                        showNotice(
                          t`Pattern cleared; switched to solid fill color.`,
                          'info',
                        );
                        setFillMode(FILL_MODES.SOLID);
                        if (activeBoundary.bounds) {
                          generateTemplate({
                            fillMode: FILL_MODES.SOLID,
                            patternImage: null,
                            skipFit: true,
                          });
                        }
                      }}
                    >
                      {t`Remove Pattern`}
                    </button>
                  )}
                </div>

                <div
                  className={`rtg-dropzone${patternDragActive ? ' drag-active' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setPatternDragActive(true);
                  }}
                  onDragLeave={() => setPatternDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setPatternDragActive(false);
                    if (e.dataTransfer.files?.length) {
                      handlePatternFile(e.dataTransfer.files[0]);
                    }
                  }}
                >
                  <label className="rtg-field-label">
                    {t`Upload or Drag Custom Pattern Image (PNG/JPG/WebP)`}
                  </label>
                  <input
                    ref={patternInputRef}
                    type="file"
                    className="rtg-file-input"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => handlePatternFile(e.target.files?.[0])}
                  />
                </div>

                <div className="rtg-slider-group">
                  <div className="rtg-slider-head">
                    <span>{t`Pattern Scale (Nearest-Neighbor)`}</span>
                    <span className="rtg-mono">{patternScale.toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min="0.25"
                    max="4.0"
                    step="0.25"
                    value={patternScale}
                    onInput={(e) => setPatternScale(parseFloat(e.target.value))}
                  />
                </div>

                <label className="rtg-check-label">
                  <input
                    type="checkbox"
                    checked={mirrorTile}
                    onChange={(e) => setMirrorTile(e.target.checked)}
                  />
                  <span>{t`Seamless 2×2 Mirror Tiling`}</span>
                </label>
              </>
            )}

            <div className="rtg-divider-block">
              <BorderStyleBox
                bands={outerBorderBands}
                onChangeBands={setOuterBorderBands}
                borderStyle={outerBorderStyle}
                onChangeBorderStyle={setOuterBorderStyle}
              />
            </div>
          </CollapsibleCard>

          {/* 4. Custom Art Layers & Manual Placement */}
          <CustomArtManager
            artLayers={artLayers}
            selectedArtId={selectedArtId}
            onSelectArtId={setSelectedArtId}
            onUploadArtFiles={handleUploadArtFiles}
            onUpdateArtLayer={handleUpdateArtLayer}
            onRemoveArtLayer={handleRemoveArtLayer}
            onMoveArtLayer={handleMoveArtLayer}
            onCenterArtLayer={handleCenterArtLayer}
            showArtFrames={showArtFrames}
            onToggleArtFrames={setShowArtFrames}
            hasBounds={Boolean(bounds)}
            isOpen={openSections.art}
            onToggleOpen={() => handleToggleSection('art')}
          />

          {/* 5. 30-Color Game Palette & Dithering */}
          <CollapsibleCard
            sectionId="palette"
            step="5"
            title={t`30-Color Game Palette`}
            meta={t`100% Locked`}
            isOpen={openSections.palette}
            onToggle={() => handleToggleSection('palette')}
          >
            <PaletteSwatches readOnly />

            <label className="rtg-dither-box">
              <div>
                <div className="rtg-dither-title">{t`Floyd-Steinberg Dithering`}</div>
                <div className="rtg-field-hint">
                  {t`Smooths color transitions with dithered pixel texture`}
                </div>
              </div>
              <input
                type="checkbox"
                checked={useDither}
                onChange={(e) => setUseDither(e.target.checked)}
              />
            </label>
          </CollapsibleCard>

          {/* 6. Custom Text Overlay */}
          <CollapsibleCard
            sectionId="text"
            step="6"
            title={t`Custom Text Overlay`}
            meta={customText.trim() ? customText.trim().slice(0, 14) : null}
            isOpen={openSections.text}
            onToggle={() => handleToggleSection('text')}
          >

            <input
              type="text"
              className="rtg-input rtg-mono"
              value={customText}
              placeholder={t`Enter text (optional)`}
              onInput={(e) => setCustomText(e.target.value)}
            />

            <select
              className="rtg-select"
              aria-label={t`Overlay Text Font`}
              value={customTextFontId}
              onChange={(e) => setCustomTextFontId(e.target.value)}
            >
              <optgroup label={t`Built-in Fonts`}>
                {FONT_PRESETS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </optgroup>
              {customFonts.length > 0 && (
                <optgroup label={t`Uploaded Custom Fonts`}>
                  {customFonts.map((cf) => (
                    <option key={cf.id} value={cf.id}>
                      {cf.familyName}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            <div className="rtg-three-col">
              <div className="rtg-slider-group">
                <div className="rtg-slider-head">
                  <span>{t`Scale`}</span>
                  <span className="rtg-mono">{textScale}</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="14"
                  step="1"
                  value={textScale}
                  onInput={(e) => setTextScale(Number(e.target.value))}
                />
              </div>
              <div className="rtg-slider-group">
                <div className="rtg-slider-head">
                  <span>X (%)</span>
                  <span className="rtg-mono">{textX}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={textX}
                  onInput={(e) => setTextX(Number(e.target.value))}
                />
              </div>
              <div className="rtg-slider-group">
                <div className="rtg-slider-head">
                  <span>Y (%)</span>
                  <span className="rtg-mono">{textY}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  value={textY}
                  onInput={(e) => setTextY(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="rtg-palette-block">
              <div className="rtg-slider-head">
                <span>{t`Text Color`}</span>
                <span className="rtg-mono">{textColor}</span>
              </div>
              <PaletteSwatches
                selectedHex={textColor}
                onSelect={setTextColor}
              />
            </div>
          </CollapsibleCard>

          {/* Generate & Download Actions */}
          <div className="rtg-actions-footer">
            {progress.visible && (
              <div className="rtg-progress-wrap">
                <div className="rtg-slider-head">
                  <span className="rtg-accent-text">{progress.label}</span>
                  <span className="rtg-mono">{Math.round(progress.percent)}%</span>
                </div>
                <div className="rtg-progress-track">
                  <div
                    className="rtg-progress-fill"
                    style={{ width: `${Math.min(100, Math.max(0, progress.percent))}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              className="rtg-btn rtg-btn-primary rtg-btn-full"
              disabled={!bounds || isProcessing}
              onClick={() => generateTemplate()}
            >
              {isProcessing ? t`Generating...` : t`Generate / Update Template`}
            </button>

            <button
              type="button"
              className="rtg-btn rtg-btn-success rtg-btn-full"
              disabled={!hasRendered || isProcessing}
              onClick={handleDownloadPng}
            >
              {t`Download PNG (1:1 Transparent)`}
            </button>
          </div>
        </div>

        {/* Right Live Preview Pane */}
        <div className="rtg-preview-pane">
          <div className="rtg-preview-toolbar">
            <div className="rtg-status-line" title={statusText}>
              <span className={`rtg-status-dot${isProcessing ? ' busy' : ''}`} />
              <span className="rtg-status-text">{statusText}</span>
            </div>

            <div className="rtg-zoom-controls">
              <button
                type="button"
                className="rtg-btn rtg-btn-xs rtg-mono"
                title={t`Zoom Out`}
                onClick={() => setViewTransform((prev) => ({
                  ...prev,
                  zoom: Math.max(0.05, prev.zoom * 0.8),
                }))}
              >
                −
              </button>
              <span className="rtg-zoom-readout">
                {Math.round(viewTransform.zoom * 100)}%
              </span>
              <button
                type="button"
                className="rtg-btn rtg-btn-xs rtg-mono"
                title={t`Zoom In`}
                onClick={() => setViewTransform((prev) => ({
                  ...prev,
                  zoom: Math.min(16, prev.zoom * 1.25),
                }))}
              >
                +
              </button>
              <button
                type="button"
                className="rtg-btn rtg-btn-xs"
                onClick={() => fitCanvasToViewport()}
              >
                {t`Fit`}
              </button>
            </div>
          </div>

          <div
            ref={viewportRef}
            className={`rtg-viewport rtg-checkerboard${isPanning ? ' panning' : ''}`}
            onMouseDown={(e) => {
              if (!hasRendered) return;
              panStateRef.current = {
                dragging: true,
                startX: e.clientX - viewTransform.panX,
                startY: e.clientY - viewTransform.panY,
              };
              setIsPanning(true);
            }}
            onWheel={(e) => {
              if (!hasRendered) return;
              e.preventDefault();
              const factor = e.deltaY < 0 ? 1.15 : 0.87;
              setViewTransform((prev) => ({
                ...prev,
                zoom: Math.max(0.05, Math.min(16, prev.zoom * factor)),
              }));
            }}
          >
            {!hasRendered && (
              <div className="rtg-empty-state">
                <h4>{t`No Template Generated Yet`}</h4>
                <p>
                  {t`Search for any country or region on the left panel. You can load province/state borders with Overpass, isolate a single sub-region, or upload your own pattern image and download a 1:1 transparent PNG.`}
                </p>
              </div>
            )}

            <div
              className={`rtg-canvas-wrapper${hasRendered ? '' : ' hidden'}`}
              style={{
                '--rtg-zoom': viewTransform.zoom,
                transform: `translate(${viewTransform.panX}px, ${viewTransform.panY}px) scale(${viewTransform.zoom})`,
              }}
            >
              <canvas ref={previewCanvasRef} className="rtg-preview-canvas" />

              {hasRendered && showArtFrames && artLayers.length > 0 && (
                <div className="rtg-art-overlay-layer">
                  {artLayers.map((layer) => {
                    if (!layer.visible) return null;
                    const rect = computeArtLayerDrawRect(layer);
                    const isSelected = layer.id === selectedArtId;
                    const isBeingDragged = layer.id === draggingArtId;
                    const layerName = layer.name;
                    return (
                      <div
                        key={layer.id}
                        role="button"
                        tabIndex={0}
                        aria-label={t`Move art layer ${layerName}`}
                        data-testid={`rtg-art-frame-${layer.id}`}
                        className={
                          `rtg-art-frame${isSelected ? ' selected' : ''}`
                          + `${isBeingDragged ? ' dragging' : ''}`
                        }
                        style={{
                          left: `${rect.x - cropOffsetX}px`,
                          top: `${rect.y - cropOffsetY}px`,
                          width: `${rect.drawW}px`,
                          height: `${rect.drawH}px`,
                        }}
                        onKeyDown={(e) => {
                          const step = e.shiftKey ? 10 : 1;
                          if (e.key === 'ArrowLeft') {
                            e.preventDefault();
                            handleUpdateArtLayer(layer.id, { x: layer.x - step }, true);
                          } else if (e.key === 'ArrowRight') {
                            e.preventDefault();
                            handleUpdateArtLayer(layer.id, { x: layer.x + step }, true);
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            handleUpdateArtLayer(layer.id, { y: layer.y - step }, true);
                          } else if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            handleUpdateArtLayer(layer.id, { y: layer.y + step }, true);
                          }
                        }}
                        onMouseDown={(e) => {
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
                            moved: false,
                          };
                        }}
                      >
                        {isBeingDragged && (
                          <img
                            src={layer.previewUrl}
                            alt=""
                            className="rtg-art-ghost-img"
                            style={{ opacity: layer.opacity }}
                            draggable={false}
                          />
                        )}
                        {isSelected && (
                          <>
                            <span className="rtg-art-tag">
                              {layerName} ({rect.x}, {rect.y})
                            </span>
                            <button
                              type="button"
                              className="rtg-art-resize-handle"
                              aria-label={t`Resize art layer ${layerName}`}
                              title={t`Drag to resize`}
                              onMouseDown={(e) => {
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
                                  moved: false,
                                };
                              }}
                            />
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default RegionTemplateGenerator;
