/*
 * Interactive NAP Territory Protection & Canvas Map Selector.
 * Renders the REAL selected PixelStates canvas (via live WebP tiles) with
 * pan/zoom/coordinate jump, and overlays both NAP factions' active templates
 * at their real world (x, y) coordinates on top of the canvas.
 */
/* eslint-disable max-len */

import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import { t } from 'ttag';
import { useSelector } from '../../store/react-redux/index.js';
import { cdn } from '../../utils/utag.js';
import {
  getIntersectingTiles,
  selectTileZoomForSpan,
} from '../../utils/canvasSnapshotMath.js';
import {
  buildVersionedTileUrl,
  getTileCacheBucket,
} from '../../utils/tileCache.js';

const CANVAS_W = 560;
const CANVAS_H = 320;
const MIN_WORLD_SPAN = 64;

function simplifyWorldPoints(pts, minDist) {
  if (pts.length <= 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i += 1) {
    const prev = out[out.length - 1];
    if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) >= minDist) {
      out.push(pts[i]);
    }
  }
  return out;
}

function computeConvexHull(points) {
  if (points.length <= 3) return points;
  const sorted = points.slice().sort((a, b) => (a.x - b.x) || (a.y - b.y));
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (let i = 0; i < sorted.length; i += 1) {
    const p = sorted[i];
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

function resolveTemplateSrc(url) {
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

const TerritorySelector = ({
  value,
  onChange,
  activeTemplate = null,
  targetTemplate = null,
  factionTag = '',
  targetTag = '',
}) => {
  const reduxCanvases = useSelector((state) => state?.canvas?.canvases);
  const reduxCanvasId = useSelector((state) => state?.canvas?.canvasId);

  const canvasOptions = useMemo(() => {
    const raw = (reduxCanvases && Object.keys(reduxCanvases).length > 0)
      ? reduxCanvases
      : (typeof window !== 'undefined' && window.ssv?.canvases)
        || { 0: { title: 'Earth', ident: 'd', size: 65536 } };
    const options = Object.entries(raw)
      .filter(([, cfg]) => cfg && !cfg.v)
      .map(([id, cfg]) => ({
        id: Number(id),
        title: cfg.title || `Canvas #${id}`,
        ident: cfg.ident || '',
        size: Number(cfg.size) || (Number(id) === 1 ? 512 : Number(id) === 11 ? 8192 : 65536),
      }))
      .filter((entry) => Number.isFinite(entry.id))
      .sort((a, b) => a.id - b.id);
    return options.length ? options : [{ id: 0, title: 'Earth', ident: 'd', size: 65536 }];
  }, [reduxCanvases]);

  const initialCanvasId = useMemo(() => {
    if (value?.canvasId !== undefined && Number.isFinite(Number(value.canvasId))) {
      return Number(value.canvasId);
    }
    if (reduxCanvasId !== undefined && Number.isFinite(Number(reduxCanvasId))) {
      return Number(reduxCanvasId);
    }
    if (activeTemplate?.canvasId !== undefined && Number.isFinite(Number(activeTemplate.canvasId))) {
      return Number(activeTemplate.canvasId);
    }
    return canvasOptions[0]?.id ?? 0;
  }, [value?.canvasId, activeTemplate?.canvasId, reduxCanvasId, canvasOptions]);

  const canvasRef = useRef(null);
  const tileCacheRef = useRef(new Map());
  const ownTemplateImgRef = useRef(null);
  const targetTemplateImgRef = useRef(null);
  const customTemplateImgRef = useRef(null);
  const panStateRef = useRef(null);
  const activePointersRef = useRef(new Map());
  const pinchStateRef = useRef(null);

  const [tool, setTool] = useState('pan');
  const [activeZone, setActiveZone] = useState('proposerZone');
  const [ceaseParty, setCeaseParty] = useState(() => value?.ceaseActivityParty || 'both');
  const [canvasId, setCanvasId] = useState(initialCanvasId);
  const [renderTick, setRenderTick] = useState(0);
  const [showTemplates, setShowTemplates] = useState(true);
  const [showCoordsPanel, setShowCoordsPanel] = useState(false);

  const selectedCanvasMeta = useMemo(
    () => canvasOptions.find((entry) => entry.id === Number(canvasId))
      || { id: Number(canvasId) || 0, title: `Canvas #${canvasId}`, ident: '', size: 65536 },
    [canvasOptions, canvasId],
  );
  const canvasSize = selectedCanvasMeta.size;
  const halfWorld = canvasSize / 2;

  const [view, setView] = useState(() => ({
    centerX: 0,
    centerY: 0,
    spanW: canvasSize,
  }));
  const [jumpX, setJumpX] = useState(0);
  const [jumpY, setJumpY] = useState(0);
  const [customOriginX, setCustomOriginX] = useState(Number(activeTemplate?.x) || 0);
  const [customOriginY, setCustomOriginY] = useState(Number(activeTemplate?.y) || 0);
  const [cursorWorld, setCursorWorld] = useState(null);

  // In-progress shapes stored in WORLD coordinates so zoom/pan keeps them aligned
  const [polygonWorldPts, setPolygonWorldPts] = useState([]);
  const [freehandWorldPts, setFreehandWorldPts] = useState([]);
  const [dragWorldRect, setDragWorldRect] = useState(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [autoMaskInfo, setAutoMaskInfo] = useState(null);
  const [hasCustomImage, setHasCustomImage] = useState(false);
  const [ownTemplateReady, setOwnTemplateReady] = useState(false);
  const [statusNote, setStatusNote] = useState('');

  const ownOnCanvas = activeTemplate && Number(activeTemplate.canvasId) === Number(canvasId);
  const targetOnCanvas = targetTemplate && Number(targetTemplate.canvasId) === Number(canvasId);

  const ownTagLabel = factionTag || t`Your Faction`;
  const targetTagLabel = targetTemplate?.tag || targetTag || t`Counterparty`;

  const ZONE_META = useMemo(() => ({
    proposerZone: {
      key: 'proposerZone',
      label: t`Proposer's Territory`,
      shortLabel: `[${ownTagLabel}]`,
      fill: 'rgba(37, 99, 235, 0.30)',
      stroke: '#2563eb',
      badgeBg: '#1d4ed8',
    },
    targetZone: {
      key: 'targetZone',
      label: t`Counterparty's Territory`,
      shortLabel: `[${targetTagLabel}]`,
      fill: 'rgba(220, 38, 38, 0.28)',
      stroke: '#dc2626',
      badgeBg: '#b91c1c',
    },
    ceaseActivityZone: {
      key: 'ceaseActivityZone',
      label: t`Cease-Activity Zone`,
      shortLabel: t`Cease Activity`,
      fill: 'rgba(217, 119, 6, 0.28)',
      stroke: '#d97706',
      badgeBg: '#b45309',
    },
  }), [ownTagLabel, targetTagLabel]);

  const emitZoneUpdate = useCallback((zoneKey, zonePayload, nextCeaseParty = ceaseParty) => {
    const prev = (value && typeof value === 'object') ? value : {};
    const prevProposer = prev.proposerZone
      || (prev.x1 !== undefined && !prev.targetZone && !prev.ceaseActivityZone
        ? {
            mode: prev.mode || 'polygon',
            canvasId: prev.canvasId ?? canvasId,
            x1: prev.x1,
            y1: prev.y1,
            x2: prev.x2,
            y2: prev.y2,
            polygon: prev.polygon,
            pixelCount: prev.pixelCount,
          }
        : null);
    const nextZones = {
      proposerZone: prevProposer || null,
      targetZone: prev.targetZone || null,
      ceaseActivityZone: prev.ceaseActivityZone || null,
    };
    if (zoneKey) {
      nextZones[zoneKey] = zonePayload;
    }
    const primary = nextZones.proposerZone || nextZones.targetZone || nextZones.ceaseActivityZone;
    if (!primary) {
      onChange(null);
      return;
    }
    onChange({
      canvasId,
      mode: primary.mode || 'polygon',
      x1: primary.x1,
      y1: primary.y1,
      x2: primary.x2,
      y2: primary.y2,
      polygon: primary.polygon,
      pixelCount: primary.pixelCount,
      proposerZone: nextZones.proposerZone,
      targetZone: nextZones.targetZone,
      ceaseActivityZone: nextZones.ceaseActivityZone,
      ceaseActivityParty: nextCeaseParty,
    });
  }, [value, canvasId, ceaseParty, onChange]);

  const clampView = useCallback((nextCenterX, nextCenterY, nextSpanW) => {
    const spanW = Math.max(MIN_WORLD_SPAN, Math.min(canvasSize, nextSpanW));
    const cx = Math.max(-halfWorld, Math.min(halfWorld, nextCenterX));
    const cy = Math.max(-halfWorld, Math.min(halfWorld, nextCenterY));
    return { centerX: cx, centerY: cy, spanW };
  }, [canvasSize, halfWorld]);

  const focusTemplate = useCallback((tpl, img) => {
    if (!tpl) return;
    const tx = Number(tpl.x) || 0;
    const ty = Number(tpl.y) || 0;
    const tw = img?.naturalWidth || 400;
    const th = img?.naturalHeight || 300;
    const desiredSpan = Math.max(tw * 2.2, th * 2.2 * (CANVAS_W / CANVAS_H), 256);
    setView(clampView(tx + tw / 2, ty + th / 2, desiredSpan));
    setJumpX(Math.round(tx + tw / 2));
    setJumpY(Math.round(ty + th / 2));
  }, [clampView]);

  // Load proposing faction template image when available
  useEffect(() => {
    ownTemplateImgRef.current = null;
    setOwnTemplateReady(false);
    if (!activeTemplate?.templateUrl) {
      setRenderTick((n) => n + 1);
      return undefined;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      ownTemplateImgRef.current = img;
      setOwnTemplateReady(true);
      setRenderTick((n) => n + 1);
    };
    img.src = resolveTemplateSrc(activeTemplate.templateUrl);
    return () => { cancelled = true; };
  }, [activeTemplate?.templateUrl, activeTemplate?.id]);

  // Load target faction template image when available
  useEffect(() => {
    targetTemplateImgRef.current = null;
    if (!targetTemplate?.templateUrl) {
      setRenderTick((n) => n + 1);
      return undefined;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      targetTemplateImgRef.current = img;
      setRenderTick((n) => n + 1);
    };
    img.src = resolveTemplateSrc(targetTemplate.templateUrl);
    return () => { cancelled = true; };
  }, [targetTemplate?.templateUrl]);

  // Reset map viewport cleanly whenever the user switches canvas
  useEffect(() => {
    const nextMeta = canvasOptions.find((entry) => entry.id === Number(canvasId));
    const nextSize = nextMeta?.size || 65536;
    if (activeTemplate && Number(activeTemplate.canvasId) === Number(canvasId)) {
      const tx = Number(activeTemplate.x) || 0;
      const ty = Number(activeTemplate.y) || 0;
      const tw = ownTemplateImgRef.current?.naturalWidth || 512;
      const th = ownTemplateImgRef.current?.naturalHeight || 384;
      const desiredSpan = Math.min(nextSize, Math.max(tw * 2.5, th * 2.5 * (CANVAS_W / CANVAS_H), 512));
      setView({ centerX: tx + tw / 2, centerY: ty + th / 2, spanW: desiredSpan });
      setJumpX(Math.round(tx + tw / 2));
      setJumpY(Math.round(ty + th / 2));
    } else if (targetTemplate && Number(targetTemplate.canvasId) === Number(canvasId)) {
      const tx = Number(targetTemplate.x) || 0;
      const ty = Number(targetTemplate.y) || 0;
      const tw = targetTemplateImgRef.current?.naturalWidth || 512;
      const th = targetTemplateImgRef.current?.naturalHeight || 384;
      const desiredSpan = Math.min(nextSize, Math.max(tw * 2.5, th * 2.5 * (CANVAS_W / CANVAS_H), 512));
      setView({ centerX: tx + tw / 2, centerY: ty + th / 2, spanW: desiredSpan });
      setJumpX(Math.round(tx + tw / 2));
      setJumpY(Math.round(ty + th / 2));
    } else {
      setView({ centerX: 0, centerY: 0, spanW: nextSize });
      setJumpX(0);
      setJumpY(0);
    }
    setPolygonWorldPts([]);
    setFreehandWorldPts([]);
    setDragWorldRect(null);
  }, [canvasId, canvasOptions, activeTemplate?.canvasId, activeTemplate?.x, activeTemplate?.y, targetTemplate?.canvasId, targetTemplate?.x, targetTemplate?.y]);

  const handleCanvasSelectChange = useCallback((nextIdRaw) => {
    const nextId = Number(nextIdRaw);
    if (!Number.isFinite(nextId)) return;
    setCanvasId(nextId);
    if (value) {
      onChange({
        ...value,
        canvasId: nextId,
      });
    }
  }, [value, onChange]);

  const spanH = view.spanW * (CANVAS_H / CANVAS_W);
  const viewMinX = view.centerX - view.spanW / 2;
  const viewMinY = view.centerY - spanH / 2;
  const viewMaxX = view.centerX + view.spanW / 2;
  const viewMaxY = view.centerY + spanH / 2;

  const worldToScreenPt = useCallback((worldPt) => ({
    x: ((worldPt[0] - viewMinX) / view.spanW) * CANVAS_W,
    y: ((worldPt[1] - viewMinY) / spanH) * CANVAS_H,
  }), [viewMinX, viewMinY, view.spanW, spanH]);

  const screenToWorldPt = useCallback((pt) => [
    Math.round(viewMinX + (pt.x / CANVAS_W) * view.spanW),
    Math.round(viewMinY + (pt.y / CANVAS_H) * spanH),
  ], [viewMinX, viewMinY, view.spanW, spanH]);

  const getOrLoadTile = useCallback((cid, zoom, tx, ty) => {
    const maxTiledZoom = Math.max(1, Math.round(Math.log2(Math.max(256, canvasSize) / 256)));
    const bucket = getTileCacheBucket(zoom, maxTiledZoom);
    const key = `${cid}:${zoom}:${tx}:${ty}:${bucket}`;
    const cache = tileCacheRef.current;
    const cached = cache.get(key);
    if (cached) {
      return cached.loaded ? cached.img : null;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const record = { img, loaded: false, failed: false };
    cache.set(key, record);
    // Bound tile cache size cleanly
    if (cache.size > 220) {
      const firstKey = cache.keys().next().value;
      if (firstKey) cache.delete(firstKey);
    }
    img.onload = () => {
      record.loaded = true;
      setRenderTick((n) => n + 1);
    };
    img.onerror = () => {
      record.failed = true;
    };
    img.src = buildVersionedTileUrl(
      cdn`/tiles/${cid}/${zoom}/${tx}/${ty}.webp`,
      zoom,
      maxTiledZoom,
    );
    return null;
  }, [canvasSize]);

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.fillStyle = '#c4c4c4';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    ctx.imageSmoothingEnabled = false;

    // 1. Render real PixelStates canvas tiles for the selected canvas
    const tileZoom = selectTileZoomForSpan(view.spanW, canvasSize, CANVAS_W);
    const tiles = getIntersectingTiles(viewMinX, viewMinY, viewMaxX, viewMaxY, canvasSize, tileZoom);

    // Draw zoom-0 base overview first as instant background while sharper tiles stream in
    if (tileZoom > 0) {
      const rootTile = getOrLoadTile(canvasId, 0, 0, 0);
      if (rootTile) {
        const dx = ((-halfWorld - viewMinX) / view.spanW) * CANVAS_W;
        const dy = ((-halfWorld - viewMinY) / spanH) * CANVAS_H;
        const dw = (canvasSize / view.spanW) * CANVAS_W;
        const dh = (canvasSize / spanH) * CANVAS_H;
        ctx.drawImage(rootTile, dx, dy, dw, dh);
      }
    }

    tiles.forEach((tile) => {
      const tileImg = getOrLoadTile(canvasId, tileZoom, tile.tx, tile.ty);
      if (!tileImg) return;
      const dx = ((tile.worldX - viewMinX) / view.spanW) * CANVAS_W;
      const dy = ((tile.worldY - viewMinY) / spanH) * CANVAS_H;
      const dw = (tile.tileWorldSize / view.spanW) * CANVAS_W;
      const dh = (tile.tileWorldSize / spanH) * CANVAS_H;
      ctx.drawImage(tileImg, dx, dy, dw, dh);
    });

    // Subtle canvas world boundary outline
    const b1 = worldToScreenPt([-halfWorld, -halfWorld]);
    const b2 = worldToScreenPt([halfWorld, halfWorld]);
    ctx.save();
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(b1.x, b1.y, b2.x - b1.x, b2.y - b1.y);
    ctx.restore();

    // 2. Overlay NAP faction templates at their exact world (x, y) coordinates on this canvas
    const drawTemplateOverlay = (tpl, img, color, badgeText) => {
      if (!tpl || !img || Number(tpl.canvasId) !== Number(canvasId)) return;
      const tx = Number(tpl.x) || 0;
      const ty = Number(tpl.y) || 0;
      const tw = img.naturalWidth || 0;
      const th = img.naturalHeight || 0;
      if (!tw || !th) return;
      const p1 = worldToScreenPt([tx, ty]);
      const p2 = worldToScreenPt([tx + tw, ty + th]);
      const sw = p2.x - p1.x;
      const sh = p2.y - p1.y;
      ctx.save();
      ctx.globalAlpha = 0.88;
      ctx.drawImage(img, p1.x, p1.y, sw, sh);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(p1.x, p1.y, Math.max(4, sw), Math.max(4, sh));
      ctx.setLineDash([]);

      // Draw crisp label tag if template is inside viewport
      if (p2.x >= 0 && p1.x <= CANVAS_W && p2.y >= 0 && p1.y <= CANVAS_H) {
        ctx.font = 'bold 11px sans-serif';
        const labelW = ctx.measureText(badgeText).width + 10;
        const lx = Math.max(4, Math.min(CANVAS_W - labelW - 4, p1.x));
        const ly = Math.max(18, Math.min(CANVAS_H - 6, p1.y - 4));
        ctx.fillStyle = color;
        ctx.fillRect(lx, ly - 14, labelW, 16);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(badgeText, lx + 5, ly - 2);
      }
      ctx.restore();
    };

    if (showTemplates) {
      const ownLabel = factionTag ? `[${factionTag}] Template` : 'Your Template';
      const targetLabel = (targetTemplate?.tag || targetTag)
        ? `[${targetTemplate?.tag || targetTag}] Template`
        : 'Target Template';
      drawTemplateOverlay(activeTemplate, ownTemplateImgRef.current, '#2563eb', ownLabel);
      drawTemplateOverlay(targetTemplate, targetTemplateImgRef.current, '#dc2626', targetLabel);
      if (customTemplateImgRef.current) {
        drawTemplateOverlay(
          { canvasId, x: customOriginX, y: customOriginY },
          customTemplateImgRef.current,
          '#059669',
          'Uploaded Template',
        );
      }
    }

    // 3. Draw committed NAP territory zones (Proposer, Counterparty, Cease-Activity) on this canvas
    const drawCommittedZone = (zone, meta) => {
      if (!zone) return;
      if (zone.canvasId !== undefined && Number(zone.canvasId) !== Number(canvasId)) return;
      let labelAnchor = null;
      ctx.save();
      ctx.fillStyle = meta.fill;
      ctx.strokeStyle = meta.stroke;
      ctx.lineWidth = 2.5;
      if (meta.key === 'ceaseActivityZone') {
        ctx.setLineDash([7, 4]);
      }
      if (zone.polygon && zone.polygon.length >= 3) {
        ctx.beginPath();
        zone.polygon.forEach((wp, idx) => {
          const cp = worldToScreenPt(wp);
          if (idx === 0) {
            ctx.moveTo(cp.x, cp.y);
            labelAnchor = cp;
          } else {
            ctx.lineTo(cp.x, cp.y);
          }
        });
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (Number.isFinite(zone.x1) && Number.isFinite(zone.x2)) {
        const p1 = worldToScreenPt([zone.x1, zone.y1]);
        const p2 = worldToScreenPt([zone.x2, zone.y2]);
        ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
        ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
        labelAnchor = p1;
      }
      ctx.setLineDash([]);
      if (labelAnchor) {
        ctx.font = 'bold 10px sans-serif';
        const txt = meta.shortLabel;
        const tw = ctx.measureText(txt).width + 8;
        const lx = Math.max(4, Math.min(CANVAS_W - tw - 4, labelAnchor.x));
        const ly = Math.max(16, Math.min(CANVAS_H - 4, labelAnchor.y - 3));
        ctx.fillStyle = meta.badgeBg;
        ctx.fillRect(lx, ly - 13, tw, 15);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(txt, lx + 4, ly - 2);
      }
      ctx.restore();
    };

    if (value && (value.canvasId === undefined || Number(value.canvasId) === Number(canvasId))) {
      const hasMulti = Boolean(value.proposerZone || value.targetZone || value.ceaseActivityZone);
      if (hasMulti) {
        drawCommittedZone(value.proposerZone, ZONE_META.proposerZone);
        drawCommittedZone(value.targetZone, ZONE_META.targetZone);
        drawCommittedZone(value.ceaseActivityZone, ZONE_META.ceaseActivityZone);
      } else {
        drawCommittedZone(value, ZONE_META.proposerZone);
      }
    }

    // 4. In-progress polygon points
    if (polygonWorldPts.length > 0) {
      ctx.save();
      ctx.beginPath();
      const screenPts = polygonWorldPts.map((wp) => worldToScreenPt(wp));
      screenPts.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      screenPts.forEach((pt, idx) => {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, idx === 0 ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fillStyle = idx === 0 ? '#22c55e' : '#facc15';
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      });
      ctx.restore();
    }

    // 5. In-progress freehand lasso
    if (freehandWorldPts.length > 1) {
      ctx.save();
      ctx.beginPath();
      freehandWorldPts.forEach((wp, idx) => {
        const pt = worldToScreenPt(wp);
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    // 6. In-progress drag rectangle
    if (dragWorldRect) {
      const p1 = worldToScreenPt([dragWorldRect.x1, dragWorldRect.y1]);
      const p2 = worldToScreenPt([dragWorldRect.x2, dragWorldRect.y2]);
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 2;
      ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
      ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
      ctx.restore();
    }
  }, [
    canvasId,
    canvasSize,
    halfWorld,
    view.spanW,
    spanH,
    viewMinX,
    viewMinY,
    viewMaxX,
    viewMaxY,
    getOrLoadTile,
    worldToScreenPt,
    showTemplates,
    activeTemplate,
    targetTemplate,
    factionTag,
    targetTag,
    customOriginX,
    customOriginY,
    value,
    ZONE_META,
    polygonWorldPts,
    freehandWorldPts,
    dragWorldRect,
    renderTick,
  ]);

  useEffect(() => {
    drawCanvas();
  }, [drawCanvas]);

  const extractAutoTemplateMask = useCallback((img, cId, ox, oy) => {
    const off = document.createElement('canvas');
    off.width = img.naturalWidth;
    off.height = img.naturalHeight;
    const octx = off.getContext('2d');
    octx.drawImage(img, 0, 0);
    const { data, width, height } = octx.getImageData(
      0, 0, Math.max(1, off.width), Math.max(1, off.height),
    );

    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    let opaqueCount = 0;
    const boundarySamples = [];

    for (let y = 0; y < height; y += 1) {
      let rowFirst = -1;
      let rowLast = -1;
      for (let x = 0; x < width; x += 1) {
        const alpha = data[(y * width + x) * 4 + 3];
        if (alpha > 20) {
          opaqueCount += 1;
          if (rowFirst === -1) rowFirst = x;
          rowLast = x;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
      if (rowFirst !== -1) {
        boundarySamples.push({ x: rowFirst, y });
        if (rowLast !== rowFirst) boundarySamples.push({ x: rowLast, y });
      }
    }

    if (opaqueCount === 0) {
      setStatusNote(t`Template has no opaque pixels to protect.`);
      return;
    }

    const hull = computeConvexHull(boundarySamples);
    const worldPolygon = hull.map((p) => [ox + p.x, oy + p.y]);
    const selection = {
      mode: 'template_mask',
      canvasId: cId,
      x1: ox + minX,
      y1: oy + minY,
      x2: ox + maxX,
      y2: oy + maxY,
      pixelCount: opaqueCount,
      polygon: worldPolygon,
      templateWidth: width,
      templateHeight: height,
    };
    setAutoMaskInfo({ opaqueCount, width, height });
    const opaqueCountLabel = opaqueCount.toLocaleString();
    const zoneLabel = ZONE_META[activeZone]?.label || t`Territory`;
    setStatusNote(
      t`Auto-protected ${opaqueCountLabel} opaque pixels for ${zoneLabel} at Canvas #${cId} (${ox}, ${oy}).`,
    );
    emitZoneUpdate(activeZone, selection);
  }, [emitZoneUpdate, activeZone, ZONE_META]);

  const handleFileChange = (e) => {
    const file = e.currentTarget.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        customTemplateImgRef.current = img;
        setHasCustomImage(true);
        setRenderTick((n) => n + 1);
        extractAutoTemplateMask(img, canvasId, customOriginX, customOriginY);
        focusTemplate({ x: customOriginX, y: customOriginY }, img);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const getCanvasPt = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(CANVAS_W, ((e.clientX - rect.left) * CANVAS_W) / rect.width)),
      y: Math.max(0, Math.min(CANVAS_H, ((e.clientY - rect.top) * CANVAS_H) / rect.height)),
    };
  };

  const commitWorldPolygon = (worldPolygon, modeName) => {
    if (worldPolygon.length < 3) return;
    const xs = worldPolygon.map((p) => p[0]);
    const ys = worldPolygon.map((p) => p[1]);
    emitZoneUpdate(activeZone, {
      mode: modeName,
      canvasId,
      x1: Math.min(...xs),
      y1: Math.min(...ys),
      x2: Math.max(...xs),
      y2: Math.max(...ys),
      polygon: worldPolygon,
    });
    const ptCount = worldPolygon.length;
    const zoneLabel = ZONE_META[activeZone]?.label || t`Zone`;
    setStatusNote(
      modeName === 'polygon'
        ? t`${zoneLabel}: polygon set (${ptCount} vertices).`
        : t`${zoneLabel}: freehand territory set (${ptCount} points).`,
    );
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const pt = getCanvasPt(e);
    const beforeWorld = screenToWorldPt(pt);
    const zoomFactor = e.deltaY > 0 ? 1.25 : 0.8;
    const nextSpanW = Math.max(MIN_WORLD_SPAN, Math.min(canvasSize, view.spanW * zoomFactor));
    const nextSpanH = nextSpanW * (CANVAS_H / CANVAS_W);
    const relX = pt.x / CANVAS_W - 0.5;
    const relY = pt.y / CANVAS_H - 0.5;
    const nextCenterX = beforeWorld[0] - relX * nextSpanW;
    const nextCenterY = beforeWorld[1] - relY * nextSpanH;
    setView(clampView(nextCenterX, nextCenterY, nextSpanW));
  };

  const handlePointerDown = (e) => {
    const pt = getCanvasPt(e);
    activePointersRef.current.set(e.pointerId, pt);
    e.currentTarget.setPointerCapture?.(e.pointerId);

    // Two-finger mobile pinch-to-zoom & pan
    if (activePointersRef.current.size === 2) {
      const [pA, pB] = [...activePointersRef.current.values()];
      const dist = Math.max(10, Math.hypot(pA.x - pB.x, pA.y - pB.y));
      const mid = { x: (pA.x + pB.x) / 2, y: (pA.y + pB.y) / 2 };
      pinchStateRef.current = {
        startDist: dist,
        startMid: mid,
        startView: { ...view },
      };
      panStateRef.current = null;
      setIsDrawing(false);
      setIsPanning(true);
      setDragWorldRect(null);
      setFreehandWorldPts([]);
      return;
    }

    // Pan with middle/right mouse button or Pan tool
    if (e.button === 1 || e.button === 2 || tool === 'pan') {
      e.preventDefault();
      panStateRef.current = {
        pointerId: e.pointerId,
        startPt: pt,
        startView: { ...view },
      };
      setIsPanning(true);
      return;
    }
    if ((e.pointerType === 'mouse' && e.button !== 0) || tool === 'template') return;

    const worldPt = screenToWorldPt(pt);
    if (tool === 'polygon') {
      if (polygonWorldPts.length >= 3) {
        const firstScreen = worldToScreenPt(polygonWorldPts[0]);
        if (Math.hypot(pt.x - firstScreen.x, pt.y - firstScreen.y) < 22) {
          commitWorldPolygon(polygonWorldPts, 'polygon');
          setPolygonWorldPts([]);
          return;
        }
      }
      setPolygonWorldPts((prev) => [...prev, worldPt]);
      return;
    }

    setIsDrawing(true);
    if (tool === 'rect') {
      setDragWorldRect({ x1: worldPt[0], y1: worldPt[1], x2: worldPt[0], y2: worldPt[1] });
    } else if (tool === 'freehand') {
      setFreehandWorldPts([worldPt]);
    }
  };

  const handlePointerMove = (e) => {
    const pt = getCanvasPt(e);
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, pt);
    }

    // Active two-finger pinch zoom & pan on mobile/touchscreens
    if (activePointersRef.current.size >= 2 && pinchStateRef.current) {
      e.preventDefault();
      const [pA, pB] = [...activePointersRef.current.values()];
      const curDist = Math.max(10, Math.hypot(pA.x - pB.x, pA.y - pB.y));
      const curMid = { x: (pA.x + pB.x) / 2, y: (pA.y + pB.y) / 2 };
      const { startDist, startMid, startView } = pinchStateRef.current;
      const scaleRatio = startDist / curDist;
      const nextSpanW = Math.max(MIN_WORLD_SPAN, Math.min(canvasSize, startView.spanW * scaleRatio));
      const startSpanH = startView.spanW * (CANVAS_H / CANVAS_W);
      const nextSpanH = nextSpanW * (CANVAS_H / CANVAS_W);
      const anchorWorldX = startView.centerX + (startMid.x / CANVAS_W - 0.5) * startView.spanW;
      const anchorWorldY = startView.centerY + (startMid.y / CANVAS_H - 0.5) * startSpanH;
      const nextCenterX = anchorWorldX - (curMid.x / CANVAS_W - 0.5) * nextSpanW;
      const nextCenterY = anchorWorldY - (curMid.y / CANVAS_H - 0.5) * nextSpanH;
      setView(clampView(nextCenterX, nextCenterY, nextSpanW));
      return;
    }

    const worldPt = screenToWorldPt(pt);
    setCursorWorld(worldPt);

    if (panStateRef.current?.pointerId === e.pointerId) {
      const { startPt, startView } = panStateRef.current;
      const startSpanH = startView.spanW * (CANVAS_H / CANVAS_W);
      const dxWorld = ((pt.x - startPt.x) / CANVAS_W) * startView.spanW;
      const dyWorld = ((pt.y - startPt.y) / CANVAS_H) * startSpanH;
      setView(clampView(
        startView.centerX - dxWorld,
        startView.centerY - dyWorld,
        startView.spanW,
      ));
      return;
    }

    if (!isDrawing) return;
    if (tool === 'rect' && dragWorldRect) {
      setDragWorldRect((prev) => ({ ...prev, x2: worldPt[0], y2: worldPt[1] }));
    } else if (tool === 'freehand') {
      setFreehandWorldPts((prev) => [...prev, worldPt]);
    }
  };

  const handlePointerUp = (e) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2 && pinchStateRef.current) {
      pinchStateRef.current = null;
      setIsPanning(false);
      return;
    }
    if (panStateRef.current?.pointerId === e.pointerId) {
      panStateRef.current = null;
      setIsPanning(false);
      return;
    }
    if (!isDrawing) return;
    setIsDrawing(false);

    if (tool === 'rect' && dragWorldRect) {
      const x1 = Math.min(dragWorldRect.x1, dragWorldRect.x2);
      const x2 = Math.max(dragWorldRect.x1, dragWorldRect.x2);
      const y1 = Math.min(dragWorldRect.y1, dragWorldRect.y2);
      const y2 = Math.max(dragWorldRect.y1, dragWorldRect.y2);
      if (Math.abs(x2 - x1) >= 2 && Math.abs(y2 - y1) >= 2) {
        emitZoneUpdate(activeZone, {
          mode: 'rect',
          canvasId,
          x1,
          y1,
          x2,
          y2,
          polygon: [
            [x1, y1],
            [x2, y1],
            [x2, y2],
            [x1, y2],
          ],
        });
        const zoneLabel = ZONE_META[activeZone]?.label || t`Zone`;
        setStatusNote(t`${zoneLabel}: rectangular territory set.`);
      }
      setDragWorldRect(null);
    } else if (tool === 'freehand' && freehandWorldPts.length >= 3) {
      const minWorldStep = Math.max(2, (view.spanW / CANVAS_W) * 6);
      const simplified = simplifyWorldPoints(freehandWorldPts, minWorldStep);
      if (simplified.length >= 3) {
        commitWorldPolygon(simplified, 'freehand');
      }
      setFreehandWorldPts([]);
    }
  };

  const selectedCanvasLabel = `#${selectedCanvasMeta.id} ${selectedCanvasMeta.title}`;
  const ptsCount = polygonWorldPts.length;
  const proposerZoneVal = value?.proposerZone
    || (value && !value.targetZone && !value.ceaseActivityZone && Number.isFinite(value.x1) ? value : null);
  const targetZoneVal = value?.targetZone || null;
  const ceaseZoneVal = value?.ceaseActivityZone || null;

  const toolHintText = tool === 'pan'
    ? t`Drag to move map · Scroll or pinch to zoom`
    : tool === 'rect'
      ? t`Drag on the map to draw a rectangular zone`
      : tool === 'polygon'
        ? (ptsCount === 0
            ? t`Tap corners on the map to outline the zone`
            : ptsCount < 3
              ? t`Add ${3 - ptsCount} more point(s) to close the shape`
              : t`Tap green start dot or Finish Shape below`)
        : tool === 'freehand'
          ? t`Draw a loop around the zone`
          : t`Auto-protect a template image below`;

  return (
    <div className="faction-system-section territory-selector">
      <div className="territory-step-head">
        <span className="territory-step-badge">1</span>
        <strong>{t`Choose which zone to edit`}</strong>
      </div>
      <div className="territory-zone-picker" role="radiogroup" aria-label={t`Zone purpose`}>
        <button
          type="button"
          className={`territory-zone-btn zone-proposer${activeZone === 'proposerZone' ? ' active' : ''}`}
          onClick={() => setActiveZone('proposerZone')}
        >
          <span className="territory-zone-dot dot-blue" />
          <span>{t`Proposer's Territory`}</span>
          {proposerZoneVal && <span className="territory-zone-check" aria-hidden="true">✓</span>}
        </button>
        <button
          type="button"
          className={`territory-zone-btn zone-target${activeZone === 'targetZone' ? ' active' : ''}`}
          onClick={() => setActiveZone('targetZone')}
        >
          <span className="territory-zone-dot dot-red" />
          <span>{t`Counterparty's Territory`}</span>
          {targetZoneVal && <span className="territory-zone-check" aria-hidden="true">✓</span>}
        </button>
        <button
          type="button"
          className={`territory-zone-btn zone-cease${activeZone === 'ceaseActivityZone' ? ' active' : ''}`}
          onClick={() => setActiveZone('ceaseActivityZone')}
        >
          <span className="territory-zone-dot dot-amber" />
          <span>{t`Cease-Activity Zone`}</span>
          {ceaseZoneVal && <span className="territory-zone-check" aria-hidden="true">✓</span>}
        </button>
      </div>

      {activeZone === 'ceaseActivityZone' && (
        <div className="territory-cease-party-row">
          <label>
            <span>{t`Applies to`}:</span>
            <select
              value={ceaseParty}
              onChange={(e) => {
                const nextParty = e.currentTarget.value;
                setCeaseParty(nextParty);
                if (ceaseZoneVal) {
                  emitZoneUpdate('ceaseActivityZone', ceaseZoneVal, nextParty);
                }
              }}
            >
              <option value="both">{t`Both factions (mutual demilitarized zone)`}</option>
              <option value="proposer">{t`Proposer ceases activity here`}</option>
              <option value="target">{t`Counterparty ceases activity here`}</option>
            </select>
          </label>
        </div>
      )}

      <div className="territory-step-head">
        <span className="territory-step-badge">2</span>
        <strong>{t`Pick a tool & mark on map`}</strong>
        <button
          type="button"
          className={`territory-coords-toggle${showCoordsPanel ? ' active' : ''}`}
          onClick={() => setShowCoordsPanel((prev) => !prev)}
          aria-expanded={showCoordsPanel}
        >
          {showCoordsPanel ? t`Hide Coords` : `${t`Canvas`} #${canvasId} · ${t`Jump`}`}
        </button>
      </div>

      <div className="territory-tool-bar" role="toolbar" aria-label={t`Territory selection tools`}>
        <button
          type="button"
          className={tool === 'pan' ? 'selected active' : ''}
          onClick={() => setTool('pan')}
        >
          <span aria-hidden="true">✥</span>
          <span>{t`Pan Map`}</span>
        </button>
        <button
          type="button"
          className={tool === 'rect' ? 'selected active' : ''}
          onClick={() => setTool('rect')}
        >
          <span aria-hidden="true">▭</span>
          <span>{t`Rectangle`}</span>
        </button>
        <button
          type="button"
          className={tool === 'polygon' ? 'selected active' : ''}
          onClick={() => setTool('polygon')}
        >
          <span aria-hidden="true">⬠</span>
          <span>{t`Polygon Click`}</span>
        </button>
        <button
          type="button"
          className={tool === 'freehand' ? 'selected active' : ''}
          onClick={() => setTool('freehand')}
        >
          <span aria-hidden="true">✎</span>
          <span>{t`Freehand Lasso`}</span>
        </button>
        <button
          type="button"
          className={tool === 'template' ? 'selected active' : ''}
          onClick={() => setTool('template')}
        >
          <span aria-hidden="true">⊞</span>
          <span>{t`Template`}</span>
        </button>
      </div>

      {showCoordsPanel && (
        <div className="territory-coords-bar">
          <label>
            <span>{t`Canvas`}</span>
            <select
              aria-label={t`Canvas`}
              value={String(canvasId)}
              onChange={(e) => handleCanvasSelectChange(e.currentTarget.value)}
            >
              {canvasOptions.map((entry) => (
                <option key={entry.id} value={String(entry.id)}>
                  #{entry.id} — {entry.title}{entry.ident ? ` (${entry.ident})` : ''}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{t`Go to X`}</span>
            <input
              type="number"
              value={jumpX}
              onInput={(e) => setJumpX(Number(e.currentTarget.value) || 0)}
            />
          </label>
          <label>
            <span>{t`Go to Y`}</span>
            <input
              type="number"
              value={jumpY}
              onInput={(e) => setJumpY(Number(e.currentTarget.value) || 0)}
            />
          </label>
          <button
            type="button"
            className="territory-jump-btn"
            onClick={() => setView((prev) => clampView(jumpX, jumpY, Math.min(prev.spanW, 2048)))}
          >
            {t`Go`}
          </button>
        </div>
      )}

      <div className="territory-map-controls">
        <div className="territory-map-zoom-group">
          <button
            type="button"
            title={t`Zoom in`}
            aria-label={t`Zoom in`}
            onClick={() => setView((prev) => clampView(prev.centerX, prev.centerY, prev.spanW * 0.6))}
          >
            +
          </button>
          <button
            type="button"
            title={t`Zoom out`}
            aria-label={t`Zoom out`}
            onClick={() => setView((prev) => clampView(prev.centerX, prev.centerY, prev.spanW * 1.6))}
          >
            −
          </button>
          <button
            type="button"
            onClick={() => setView({ centerX: 0, centerY: 0, spanW: canvasSize })}
          >
            {t`Full Canvas`}
          </button>
          {ownOnCanvas && (
            <button
              type="button"
              onClick={() => focusTemplate(activeTemplate, ownTemplateImgRef.current)}
            >
              {t`Focus ${ownTagLabel}`}
            </button>
          )}
          {targetOnCanvas && (
            <button
              type="button"
              onClick={() => focusTemplate(targetTemplate, targetTemplateImgRef.current)}
            >
              {t`Focus ${targetTagLabel}`}
            </button>
          )}
          {ownOnCanvas && ownTemplateReady && (
            <button
              type="button"
              className="territory-autoprotect-chip"
              onClick={() => {
                setActiveZone('proposerZone');
                extractAutoTemplateMask(
                  ownTemplateImgRef.current,
                  canvasId,
                  Number(activeTemplate.x) || 0,
                  Number(activeTemplate.y) || 0,
                );
                focusTemplate(activeTemplate, ownTemplateImgRef.current);
              }}
            >
              {t`Auto-Protect ${ownTagLabel}`}
            </button>
          )}
        </div>
        <label className="territory-template-toggle">
          <input
            type="checkbox"
            checked={showTemplates}
            onChange={(e) => setShowTemplates(e.currentTarget.checked)}
          />
          <span>{t`Templates`}</span>
        </label>
      </div>

      {tool === 'template' && (
        <div className="territory-template-upload">
          {ownOnCanvas && ownTemplateReady && (
            <button
              type="button"
              className="faction-btn primary sm"
              onClick={() => {
                extractAutoTemplateMask(
                  ownTemplateImgRef.current,
                  canvasId,
                  Number(activeTemplate.x) || 0,
                  Number(activeTemplate.y) || 0,
                );
              }}
            >
              {t`Auto-Protect Faction Active Template`}
            </button>
          )}
          <div className="territory-custom-origin-row">
            <label>
              <span>{t`Custom X`}</span>
              <input
                type="number"
                value={customOriginX}
                onInput={(e) => setCustomOriginX(Number(e.currentTarget.value) || 0)}
              />
            </label>
            <label>
              <span>{t`Custom Y`}</span>
              <input
                type="number"
                value={customOriginY}
                onInput={(e) => setCustomOriginY(Number(e.currentTarget.value) || 0)}
              />
            </label>
          </div>
          <label>
            <span>{t`Or upload template image (.png / .webp) to auto-protect only its non-transparent pixels:`}</span>
            <input
              type="file"
              accept="image/png,image/webp,image/jpeg"
              onChange={handleFileChange}
            />
          </label>
          {hasCustomImage && (
            <button
              type="button"
              onClick={() => {
                if (customTemplateImgRef.current) {
                  extractAutoTemplateMask(customTemplateImgRef.current, canvasId, customOriginX, customOriginY);
                }
              }}
            >
              {t`Re-scan Uploaded Template`}
            </button>
          )}
          {autoMaskInfo && (() => {
            const detectedCount = autoMaskInfo.opaqueCount.toLocaleString();
            const detectedW = autoMaskInfo.width;
            const detectedH = autoMaskInfo.height;
            return (
              <small className="territory-mask-summary">
                {t`Detected ${detectedCount} exact template pixels (${detectedW}×${detectedH}).`}
              </small>
            );
          })()}
        </div>
      )}

      <div className="territory-canvas-wrap">
        <div className="territory-canvas-stage">
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            style={{ touchAction: 'none' }}
            className={`territory-canvas${tool === 'pan' ? (isPanning ? ' grabbing' : ' grab') : ''}`}
            onWheel={handleWheel}
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={() => setCursorWorld(null)}
          />
          <div className="territory-mode-chip" aria-live="polite">
            {toolHintText}
          </div>
          {tool === 'polygon' && ptsCount > 0 && (
            <div className="territory-floating-poly-bar">
              <button
                type="button"
                className="territory-poly-finish"
                disabled={ptsCount < 3}
                onClick={() => {
                  commitWorldPolygon(polygonWorldPts, 'polygon');
                  setPolygonWorldPts([]);
                }}
              >
                {t`Finish Shape (${ptsCount})`}
              </button>
              <button
                type="button"
                className="territory-poly-undo"
                onClick={() => setPolygonWorldPts((prev) => prev.slice(0, -1))}
              >
                {t`Undo`}
              </button>
            </div>
          )}
        </div>
        <div className="territory-map-statusbar">
          <span>
            {selectedCanvasLabel}
            {cursorWorld ? ` · (${cursorWorld[0]}, ${cursorWorld[1]})` : ''}
          </span>
          <span>
            {t`Zoom`}: {Math.round((canvasSize / Math.max(1, view.spanW)) * 100)}%
          </span>
        </div>
      </div>

      <div className="territory-actions-row">
        <button
          type="button"
          className="territory-clear-btn"
          onClick={() => {
            setPolygonWorldPts([]);
            setFreehandWorldPts([]);
            setDragWorldRect(null);
            emitZoneUpdate(activeZone, null);
            const zoneLabel = ZONE_META[activeZone]?.label || t`Zone`;
            setStatusNote(t`Cleared ${zoneLabel}.`);
          }}
        >
          {t`Clear Active Zone`}
        </button>
        <button
          type="button"
          className="territory-clear-btn"
          onClick={() => {
            setPolygonWorldPts([]);
            setFreehandWorldPts([]);
            setDragWorldRect(null);
            setAutoMaskInfo(null);
            setStatusNote('');
            onChange(null);
          }}
        >
          {t`Clear All Zones`}
        </button>
      </div>

      {statusNote && <p className="territory-status-note">{statusNote}</p>}
      {(proposerZoneVal || targetZoneVal || ceaseZoneVal) && (
        <div className="territory-selected-readout">
          <strong>{t`Selected NAP Zones`} (Canvas {selectedCanvasLabel}):</strong>
          <ul className="territory-zone-readout-list">
            {proposerZoneVal && (
              <li>
                <span className="territory-zone-dot dot-blue" />{' '}
                <strong>{t`Proposer's Territory`}:</strong>{' '}
                [{proposerZoneVal.x1}, {proposerZoneVal.y1}]–[{proposerZoneVal.x2}, {proposerZoneVal.y2}]
              </li>
            )}
            {targetZoneVal && (
              <li>
                <span className="territory-zone-dot dot-red" />{' '}
                <strong>{t`Counterparty's Territory`}:</strong>{' '}
                [{targetZoneVal.x1}, {targetZoneVal.y1}]–[{targetZoneVal.x2}, {targetZoneVal.y2}]
              </li>
            )}
            {ceaseZoneVal && (
              <li>
                <span className="territory-zone-dot dot-amber" />{' '}
                <strong>{t`Cease-Activity Zone`} ({ceaseParty === 'proposer' ? t`Proposer` : ceaseParty === 'target' ? t`Counterparty` : t`Both`}):</strong>{' '}
                [{ceaseZoneVal.x1}, {ceaseZoneVal.y1}]–[{ceaseZoneVal.x2}, {ceaseZoneVal.y2}]
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
};

export default TerritorySelector;
