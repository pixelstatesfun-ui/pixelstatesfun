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
  REGION_GAME_PALETTE_HEX,
  PIXEL_FONT_5X7,
  normalizePixelText,
  computePolygonBounds,
  extractPolygonsFromGeometry,
  extractGeoJsonFeature,
  getFeatureDisplayName,
  buildOverpassSubRegionQuery,
  parseOverpassSubRegions,
  quantizeAndDitherRow,
  buildSafeTemplateFilename,
} from '../../utils/regionTemplateEngine.js';

const QUICK_SEARCH_ITEMS = [
  { query: 'Uzbekistan', label: 'Özbekistan' },
  { query: 'Türkiye', label: 'Türkiye' },
  { query: 'Samarkand', label: 'Semerkant' },
  { query: 'Sakarya', label: 'Sakarya' },
  { query: 'Azerbaijan', label: 'Azerbaycan' },
];

function drawPixelTextOnCtx(ctx, text, centerX, centerY, scale, fgHex) {
  const normalized = normalizePixelText(text);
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

function PaletteSwatches({ selectedHex, onSelect, readOnly = false }) {
  return (
    <div className="rtg-swatch-grid">
      {REGION_GAME_PALETTE_HEX.map((hex) => {
        const isSelected = !readOnly
          && hex.toLowerCase() === String(selectedHex || '').toLowerCase();
        if (readOnly) {
          return (
            <span
              key={hex}
              className="rtg-swatch rtg-swatch-readonly"
              style={{ backgroundColor: hex }}
              title={hex}
            />
          );
        }
        return (
          <button
            key={hex}
            type="button"
            className={`rtg-swatch${isSelected ? ' selected' : ''}`}
            style={{ backgroundColor: hex }}
            title={hex}
            aria-label={hex}
            aria-pressed={isSelected}
            onClick={() => onSelect(hex)}
          />
        );
      })}
    </div>
  );
}

function RegionTemplateGenerator() {
  // Search & GeoJSON state
  const [searchQuery, setSearchQuery] = useState('Uzbekistan');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState([]);
  const [selectedResultIdx, setSelectedResultIdx] = useState(-1);
  const [geoDragActive, setGeoDragActive] = useState(false);

  // Main country & active boundary state
  const [selectedOsm, setSelectedOsm] = useState({ type: null, id: null });
  const [mainBoundary, setMainBoundary] = useState({
    name: '',
    polygons: [],
    bounds: null,
  });
  const [activeBoundary, setActiveBoundary] = useState({
    name: '',
    polygons: [],
    bounds: null,
    isIsolated: false,
  });

  // Overpass internal sub-regions
  const [adminLevel, setAdminLevel] = useState('4');
  const [isFetchingSubRegions, setIsFetchingSubRegions] = useState(false);
  const [subRegions, setSubRegions] = useState([]);
  const [highlightedSubRegionId, setHighlightedSubRegionId] = useState(null);
  const [showInternalBorders, setShowInternalBorders] = useState(true);
  const [showInternalNames, setShowInternalNames] = useState(false);
  const [internalBorderWidth, setInternalBorderWidth] = useState(2);
  const [internalBorderColor, setInternalBorderColor] = useState('#ffffff');

  // Pattern & fill
  const [patternImage, setPatternImage] = useState(null);
  const [patternDragActive, setPatternDragActive] = useState(false);
  const [patternScale, setPatternScale] = useState(1.0);
  const [mirrorTile, setMirrorTile] = useState(false);
  const [solidColor, setSolidColor] = useState('#0083c7');
  const [outerBorderWidth, setOuterBorderWidth] = useState(3);
  const [outerBorderColor, setOuterBorderColor] = useState('#000000');

  // Quantization & dithering
  const [useDither, setUseDither] = useState(true);

  // 5x7 Pixel text overlay
  const [customText, setCustomText] = useState('discord.gg/pixelstates');
  const [textScale, setTextScale] = useState(5);
  const [textX, setTextX] = useState(50);
  const [textY, setTextY] = useState(50);
  const [textColor, setTextColor] = useState('#fff889');

  // Rendering, progress & UI feedback
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState({ visible: false, percent: 0, label: '' });
  const [hasRendered, setHasRendered] = useState(false);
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

  // Keep latest config accessible for async triggers without stale closures
  const latestRef = useRef({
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
    textColor,
  });

  useEffect(() => {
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
    const bounds = boundsOverride || latestRef.current.activeBoundary.bounds;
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
      textColor: tCol,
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
      if (!mountedRef.current || token !== renderTokenRef.current) return;

      // 1. Polygon mask canvas
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = width;
      maskCanvas.height = height;
      const mCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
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
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.clearRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = false;

      ctx.save();
      tracePolygonsPath(ctx, active.polygons, minX, minY);
      ctx.clip('evenodd');

      // Pattern or solid fill
      if (patImg) {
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

      // Highlighted sub-region fill overlay
      if (!active.isIsolated && hlId !== null) {
        const hlReg = subs.find((r) => r.id === hlId);
        if (hlReg && hlReg.rings.length > 0) {
          ctx.save();
          const hlPolys = hlReg.rings.map((r) => ({ outer: r, holes: [] }));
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
          const hlReg = subs.find((r) => r.id === hlId);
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
        const tx = Math.round(((parseInt(tX, 10) || 0) / 100) * width);
        const ty = Math.round(((parseInt(tY, 10) || 0) / 100) * height);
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
          if (!mountedRef.current || token !== renderTokenRef.current) {
            resolve(false);
            return;
          }

          const endY = Math.min(height, currentY + CHUNK_ROWS);
          for (let y = currentY; y < endY; y += 1) {
            totalOpaque += quantizeAndDitherRow({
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
            percent: 20 + (currentY / height) * 78,
            label: t`Locking to 30-color game palette...`,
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
      setProgress({ visible: true, percent: 100, label: t`Done!` });
      setOpaqueCount(totalOpaque);
      setHasRendered(true);
      setStatusText(
        `${active.name} • ${width}×${height} px • Anchor: X=${minX}, Y=${minY}`,
      );
      fitCanvasToViewport(active.bounds);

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

  const applyActiveBoundary = useCallback((name, polygons, isIsolated = false) => {
    const bounds = computePolygonBounds(polygons);
    if (bounds.width <= 0 || bounds.height <= 0 || !Number.isFinite(bounds.width)) {
      throw new Error(t`Could not compute boundary coordinates.`);
    }
    const nextActive = {
      name,
      polygons,
      bounds,
      isIsolated,
    };
    setActiveBoundary(nextActive);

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

  const loadFeatureAsMain = useCallback((feature, fallbackName = 'region') => {
    const polygons = extractPolygonsFromGeometry(feature.geometry);
    const props = feature.properties || {};
    const name = getFeatureDisplayName(feature, fallbackName);
    const bounds = computePolygonBounds(polygons);

    setMainBoundary({ name, polygons, bounds });
    setSelectedOsm({
      type: props.osm_type || null,
      id: props.osm_id ? Number(props.osm_id) : null,
    });
    setSubRegions([]);
    setHighlightedSubRegionId(null);

    const nextActive = applyActiveBoundary(name, polygons, false);
    return {
      name,
      nextActive,
    };
  }, [applyActiveBoundary]);

  const selectSearchResult = useCallback(async (idx, resultsList = null) => {
    const list = resultsList || searchResults;
    const feat = list[idx];
    if (!feat) return;
    setSelectedResultIdx(idx);

    try {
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

  const searchNominatim = useCallback(async (queryInput) => {
    const clean = String(queryInput || '').trim();
    if (!clean) {
      showNotice(t`Please enter a country or region name.`, 'warn');
      return;
    }

    setIsSearching(true);
    setStatusText(t`Searching OpenStreetMap for "${clean}"...`);

    try {
      const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(clean)}&polygon_geojson=1&format=geojson&limit=5`;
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
    if (selectedOsm.type !== 'relation' || !Number.isFinite(selectedOsm.id)) {
      showNotice(
        t`Select a country/region from OpenStreetMap search first to load internal borders.`,
        'warn',
      );
      return;
    }

    const query = buildOverpassSubRegionQuery(selectedOsm.id, adminLevel);
    setIsFetchingSubRegions(true);
    setStatusText(
      t`Fetching admin level ${adminLevel} internal borders from Overpass API...`,
    );

    try {
      const resp = await fetch('https://overpass-api.de/api/interpreter', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        },
        body: `data=${encodeURIComponent(query)}`,
      });

      if (resp.status === 429) {
        throw new Error(
          t`Overpass API is busy (429). Wait 10–15 seconds and try again.`,
        );
      }
      if (resp.status === 504) {
        throw new Error(
          t`Overpass API timed out (504). Try a different level or retry.`,
        );
      }
      if (!resp.ok) {
        const statusCode = resp.status;
        throw new Error(t`Overpass API error (${statusCode}).`);
      }

      const data = await resp.json();
      const parsedRegions = parseOverpassSubRegions(data.elements || []);
      if (!mountedRef.current) return;

      if (!parsedRegions.length) {
        showNotice(
          t`No sub-regions found for level ${adminLevel}. Try another admin level (4, 5, or 6).`,
          'warn',
        );
        setStatusText(t`No level ${adminLevel} sub-regions found.`);
        return;
      }

      setSubRegions(parsedRegions);
      setHighlightedSubRegionId(null);
      const regionCount = parsedRegions.length;
      showNotice(
        t`Loaded ${regionCount} internal region borders!`,
        'success',
      );
      await generateTemplate({
        subRegions: parsedRegions,
        highlightedSubRegionId: null,
      });
    } catch (err) {
      if (mountedRef.current) {
        showNotice(err.message || t`Overpass request failed.`, 'error');
        setStatusText(t`Could not fetch internal borders.`);
      }
    } finally {
      if (mountedRef.current) {
        setIsFetchingSubRegions(false);
      }
    }
  }, [selectedOsm, adminLevel, showNotice, generateTemplate]);

  const handleGeoJSONFile = useCallback((file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        const feat = extractGeoJsonFeature(data);
        const baseName = file.name.replace(/\.(geo)?json$/i, '');
        const { name, nextActive } = loadFeatureAsMain(feat, baseName);
        setSearchResults([]);
        setSelectedResultIdx(-1);
        showNotice(t`Loaded local GeoJSON: ${name}`, 'success');
        await generateTemplate({
          activeBoundary: nextActive,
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
        const imgW = img.width;
        const imgH = img.height;
        showNotice(
          t`Pattern loaded (${imgW}×${imgH} px).`,
          'success',
        );
        if (latestRef.current.activeBoundary.bounds) {
          generateTemplate({ patternImage: img });
        }
      };
      img.onerror = () => showNotice(t`Could not load image.`, 'error');
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }, [showNotice, generateTemplate]);

  const handleCopyCoords = useCallback(() => {
    const { bounds } = activeBoundary;
    if (!bounds) return;
    const text = `${bounds.minX}, ${bounds.minY}`;

    const onSuccess = () => {
      const anchorX = bounds.minX;
      const anchorY = bounds.minY;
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
  }, [activeBoundary, showNotice]);

  const handleDownloadPng = useCallback(() => {
    const canvas = previewCanvasRef.current;
    if (!hasRendered || !activeBoundary.bounds || !canvas) return;
    const filename = buildSafeTemplateFilename(
      activeBoundary.name,
      activeBoundary.bounds.minX,
      activeBoundary.bounds.minY,
    );
    canvas.toBlob((blob) => {
      if (!blob) {
        showNotice(t`Could not generate PNG.`, 'error');
        return;
      }
      fileDownload(blob, filename);
      showNotice(t`Downloaded: ${filename}`, 'success');
    }, 'image/png');
  }, [hasRendered, activeBoundary, showNotice]);

  // Global mousemove / mouseup listeners for smooth panning
  useEffect(() => {
    const onMouseMove = (e) => {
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

  const canFetchSubRegions = selectedOsm.type === 'relation'
    && Number.isFinite(selectedOsm.id)
    && !isFetchingSubRegions;

  const { bounds } = activeBoundary;

  return (
    <div className="rtg-root">
      {/* Header + Coordinate Telemetry Bar */}
      <div className="rtg-header">
        <div className="rtg-title-group">
          <h3 className="rtg-title">{t`Country & Region Template Generator`}</h3>
          <p className="rtg-subtitle">
            {t`65536×65536 Web Mercator • 1:1 Pixel • Overpass Borders • 30-Color Palette`}
          </p>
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
          {/* 1. Country / Region Search */}
          <section className="rtg-card">
            <div className="rtg-card-head">
              <h4>
                <span className="rtg-step-badge">1</span>
                {t`Search Country / Region (OpenStreetMap)`}
              </h4>
              <span className="rtg-meta-tag">
                {bounds
                  ? `${activeBoundary.polygons.length} ${t`poly`} • ${bounds.totalPoints.toLocaleString()} ${t`pts`}`
                  : t`Not selected`}
              </span>
            </div>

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
                  {t`Matching Boundaries (click to select):`}
                </div>
                <div className="rtg-results-list">
                  {searchResults.map((feat, idx) => {
                    const p = feat.properties || {};
                    const displayName = p.display_name || p.name || `#${idx + 1}`;
                    const osmBadge = p.osm_type && p.osm_id
                      ? `${p.osm_type}/${p.osm_id}`
                      : 'geojson';
                    const isSelected = idx === selectedResultIdx;
                    return (
                      <button
                        key={`${osmBadge}-${idx}`}
                        type="button"
                        className={`rtg-result-item${isSelected ? ' active' : ''}`}
                        onClick={() => selectSearchResult(idx)}
                      >
                        <span className="rtg-result-name">{displayName}</span>
                        <span className="rtg-result-badge">{osmBadge}</span>
                      </button>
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
          </section>

          {/* 2. Internal Region Borders (Overpass API) */}
          <section className="rtg-card">
            <div className="rtg-card-head">
              <h4>
                <span className="rtg-step-badge">2</span>
                {t`Internal Region Borders`}
              </h4>
              {activeBoundary.isIsolated && (
                <button
                  type="button"
                  className="rtg-btn rtg-btn-warn rtg-btn-xs"
                  onClick={() => {
                    if (!mainBoundary.polygons.length) return;
                    const nextActive = applyActiveBoundary(
                      mainBoundary.name,
                      mainBoundary.polygons,
                      false,
                    );
                    const mainName = mainBoundary.name;
                    showNotice(
                      t`Returned to main boundary: ${mainName}`,
                      'info',
                    );
                    generateTemplate({ activeBoundary: nextActive });
                  }}
                >
                  {t`Back to Main Country`}
                </button>
              )}
            </div>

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
                  <span>{t`Draw Region Names (5×7)`}</span>
                </label>
              </div>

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
              <div className="rtg-divider-block">
                <div className="rtg-slider-head">
                  <strong>
                    {t`Sub-regions`} ({subRegions.length})
                  </strong>
                  {highlightedSubRegionId !== null && (
                    <button
                      type="button"
                      className="rtg-link-btn"
                      onClick={() => {
                        setHighlightedSubRegionId(null);
                        generateTemplate({ highlightedSubRegionId: null });
                      }}
                    >
                      {t`Clear Highlight`}
                    </button>
                  )}
                </div>

                <div className="rtg-subregion-list">
                  {subRegions.map((reg) => {
                    const isHighlighted = highlightedSubRegionId === reg.id;
                    return (
                      <div
                        key={reg.id}
                        className={`rtg-subregion-row${isHighlighted ? ' highlighted' : ''}`}
                      >
                        <span className="rtg-subregion-name" title={reg.name}>
                          {reg.name}
                        </span>
                        <div className="rtg-subregion-actions">
                          <button
                            type="button"
                            className={`rtg-btn rtg-btn-xs${isHighlighted ? ' rtg-btn-primary' : ''}`}
                            onClick={() => {
                              const nextHl = isHighlighted ? null : reg.id;
                              setHighlightedSubRegionId(nextHl);
                              generateTemplate({ highlightedSubRegionId: nextHl });
                            }}
                          >
                            {isHighlighted ? t`Highlighted` : t`Highlight`}
                          </button>
                          <button
                            type="button"
                            className="rtg-btn rtg-btn-xs rtg-btn-secondary"
                            onClick={() => {
                              const polys = reg.rings.map((r) => ({
                                outer: r,
                                holes: [],
                              }));
                              if (!polys.length) {
                                showNotice(
                                  t`Could not assemble a closed polygon for this region.`,
                                  'warn',
                                );
                                return;
                              }
                              setHighlightedSubRegionId(null);
                              const nextActive = applyActiveBoundary(
                                reg.name,
                                polys,
                                true,
                              );
                              const regName = reg.name;
                              showNotice(
                                t`Isolated "${regName}" as a standalone template.`,
                                'info',
                              );
                              generateTemplate({
                                activeBoundary: nextActive,
                                highlightedSubRegionId: null,
                              });
                            }}
                          >
                            {t`Isolate`}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* 3. Pattern & Fill Settings */}
          <section className="rtg-card">
            <div className="rtg-card-head">
              <h4>
                <span className="rtg-step-badge">3</span>
                {t`Pattern & Fill Settings`}
              </h4>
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
                    if (activeBoundary.bounds) {
                      generateTemplate({ patternImage: null });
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

            <div className="rtg-divider-block">
              <div className="rtg-slider-head">
                <span>{t`Solid Fill Color (if no pattern)`}</span>
                <span className="rtg-mono">{solidColor}</span>
              </div>
              <PaletteSwatches
                selectedHex={solidColor}
                onSelect={setSolidColor}
              />
            </div>

            <div className="rtg-divider-block">
              <div className="rtg-slider-group">
                <div className="rtg-slider-head">
                  <span>{t`Outer Border Width`}</span>
                  <span className="rtg-mono">{outerBorderWidth} px</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="8"
                  step="1"
                  value={outerBorderWidth}
                  onInput={(e) => setOuterBorderWidth(Number(e.target.value))}
                />
              </div>

              <div className="rtg-palette-block">
                <div className="rtg-slider-head">
                  <span>{t`Outer Border Color`}</span>
                  <span className="rtg-mono">{outerBorderColor}</span>
                </div>
                <PaletteSwatches
                  selectedHex={outerBorderColor}
                  onSelect={setOuterBorderColor}
                />
              </div>
            </div>
          </section>

          {/* 4. 30-Color Game Palette & Dithering */}
          <section className="rtg-card">
            <div className="rtg-card-head">
              <h4>
                <span className="rtg-step-badge">4</span>
                {t`30-Color Game Palette`}
              </h4>
              <span className="rtg-locked-badge">{t`100% Locked`}</span>
            </div>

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
          </section>

          {/* 5. 5x7 Pixel Text Overlay */}
          <section className="rtg-card">
            <div className="rtg-card-head">
              <h4>
                <span className="rtg-step-badge">5</span>
                {t`5×7 Pixel Text Overlay`}
              </h4>
            </div>

            <input
              type="text"
              className="rtg-input rtg-mono"
              value={customText}
              placeholder={t`Enter text (optional)`}
              onInput={(e) => setCustomText(e.target.value)}
            />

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
          </section>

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
                transform: `translate(${viewTransform.panX}px, ${viewTransform.panY}px) scale(${viewTransform.zoom})`,
              }}
            >
              <canvas ref={previewCanvasRef} className="rtg-preview-canvas" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default RegionTemplateGenerator;
