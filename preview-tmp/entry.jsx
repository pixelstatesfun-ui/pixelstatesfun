import { render } from 'preact';
import { useState, useEffect, useRef, useCallback } from 'preact/hooks';
import { createStore } from 'redux';
import { Provider, useSelector } from '../src/store/react-redux/index.js';
import WindowContext from '../src/components/context/window.js';
import CurrencyMenu from '../src/components/CurrencyMenu.jsx';
import FactionProfileView from '../src/components/windows/FactionProfileView.jsx';
import FactionSystemTab from '../src/components/windows/FactionSystemTab.jsx';
import User from '../src/components/windows/User.jsx';
import Templates from '../src/components/windows/Templates.jsx';
import TemplatePlacementBar from '../src/components/TemplatePlacementBar.jsx';
import { setWarTerritoryState, renderWarTerritoryOverlay } from '../src/ui/WarTerritoryOverlay.js';
import {
  getTemplatePlacementState,
  isTemplatePlacementActive,
  subscribeTemplatePlacement,
  updatePlacementFromCursor,
  setPlacementOrigin,
  placeAtWorldPoint,
  confirmTemplatePlacement,
  renderTemplatePlacementOverlay,
} from '../src/ui/TemplatePlacementOverlay.js';
import { hitTestPlacementBox } from '../src/utils/templatePlacement.js';
import { screenToWorld } from '../src/core/utils.js';
import { createKeyDownHandler } from '../src/controls/keypress.js';
import templateLoader, {
  bindPreviewTemplateStore,
  getLoadedTemplateImage,
  makeSampleTemplateFile,
} from './mock-templateLoader.js';

const initialState = {
  user: {
    id: 101,
    name: 'MustafaTR',
    coinBalance: 1450,
    totalPixels: 184200,
    dailyTotalPixels: 3420,
    ranking: 4,
    dailyRanking: 2,
    vipTier: 1,
    userlvl: 0,
    flag: 'tr',
  },
  windows: {
    windows: [],
    args: {},
  },
  alert: {
    open: false,
  },
  chat: {
    blocked: [],
  },
  gui: {
    showPixelNotify: false,
    keyBindings: {},
  },
  canvas: {
    canvasId: '0',
    canvasIdent: 'd',
    canvasSize: 65536,
    view: [110, -40],
    hover: [110, -40],
    canvases: {
      0: { ident: 'd', title: 'Earth', size: 65536 },
      1: { ident: 'm', title: 'Moon', size: 1024 },
    },
  },
  templates: {
    ovEnabled: true,
    ovOpacity: 75,
    smallPxls: false,
    list: [],
  },
};

function reducer(state = initialState, action) {
  switch (action.type) {
    case 'PREVIEW_OPEN_WINDOW':
      return {
        ...state,
        windows: {
          ...state.windows,
          lastOpened: action.payload,
        },
      };
    case 'PREVIEW_SET_COINS':
      return {
        ...state,
        user: {
          ...state.user,
          coinBalance: action.coinBalance,
        },
      };
    case 'SELECT_CANVAS': {
      const cid = String(action.canvasId ?? '0');
      const sz = state.canvas.canvases[cid]?.size || 65536;
      return {
        ...state,
        canvas: {
          ...state.canvas,
          canvasId: cid,
          canvasSize: sz,
        },
      };
    }
    case 'SET_VIEW_COORDINATES': {
      if (!Array.isArray(action.view)) return state;
      return {
        ...state,
        canvas: {
          ...state.canvas,
          view: [Number(action.view[0]) || 0, Number(action.view[1]) || 0],
        },
      };
    }
    case 's/LIST_TEMPLATE': {
      const exists = state.templates.list.some((t) => t.title === action.title);
      if (exists) return state;
      return {
        ...state,
        templates: {
          ...state.templates,
          list: [
            ...state.templates.list,
            {
              imageId: action.imageId,
              title: action.title,
              canvasId: String(action.canvasId),
              x: action.x,
              y: action.y,
              width: action.width,
              height: action.height,
              enabled: true,
            },
          ],
        },
      };
    }
    case 's/CHG_TEMPLATE':
      return {
        ...state,
        templates: {
          ...state.templates,
          list: state.templates.list.map((t) => (
            t.title === action.title ? { ...t, ...action.props } : t
          )),
        },
      };
    case 's/REM_TEMPLATE':
      return {
        ...state,
        templates: {
          ...state.templates,
          list: state.templates.list.filter((t) => t.title !== action.title),
        },
      };
    case 's/UPD_TEMPLATE_IMG':
      return {
        ...state,
        templates: {
          ...state.templates,
          list: state.templates.list.map((t) => (
            t.imageId === action.imageId
              ? { ...t, width: action.width, height: action.height }
              : t
          )),
        },
      };
    case 's/TGL_OVENABLED':
      return {
        ...state,
        templates: {
          ...state.templates,
          ovEnabled: !state.templates.ovEnabled,
        },
      };
    case 's/TGL_SMALLPXLS':
      return {
        ...state,
        templates: {
          ...state.templates,
          smallPxls: !state.templates.smallPxls,
        },
      };
    case 's/SET_O_OPACITY':
      return {
        ...state,
        templates: {
          ...state.templates,
          ovOpacity: action.opacity,
        },
      };
    default:
      return state;
  }
}

const store = createStore(reducer);
bindPreviewTemplateStore(store);

// Minimal thunk support so CurrencyMenu's dispatch(fetchMe()) works cleanly
const origDispatch = store.dispatch;
store.dispatch = (action) => {
  if (typeof action === 'function') {
    return action(store.dispatch, store.getState);
  }
  if (action && action.type === 'OPEN_WINDOW') {
    window.dispatchEvent(new CustomEvent('preview:navigate', { detail: action }));
  }
  return origDispatch(action);
};

window.addEventListener('keydown', createKeyDownHandler(store));

const SAMPLE_FACTION_PROFILES = {
  10: {
    id: 10,
    title: 'Anadolu İmparatorluğu',
    name: 'Anadolu İmparatorluğu',
    tag: 'AND',
    rankTitle: 'Empire',
    description: 'Büyük Anadolu ittifakının kurucu klanı. Ekonomi, diplomasi ve harita hakimiyeti.',
    memberCount: 64,
    treasuryBalance: 48250,
    taxRate: 3,
    totalPixels: 2940500,
    todayPixels: 42800,
    isPrivate: false,
    joinPolicy: 'application',
    members: [
      { id: 101, name: 'MustafaTR', role: 'owner', todayPixels: 3420, totalPixels: 184200 },
      { id: 102, name: 'KaanPasha', role: 'leader', todayPixels: 2890, totalPixels: 162400 },
      { id: 103, name: 'ZeynepArt', role: 'officer', todayPixels: 1940, totalPixels: 98500 },
      { id: 104, name: 'EfePixel', role: 'member', todayPixels: 1210, totalPixels: 54200 },
    ],
  },
  11: {
    id: 11,
    title: 'Akdeniz Konfederasyonu',
    name: 'Akdeniz Konfederasyonu',
    tag: 'AKD',
    rankTitle: 'Kingdom',
    description: 'Akdeniz kıyılarını koruyan organize pikseller birliği.',
    memberCount: 41,
    treasuryBalance: 31900,
    taxRate: 5,
    totalPixels: 1820400,
    todayPixels: 28100,
    isPrivate: false,
    joinPolicy: 'open',
    members: [
      { id: 105, name: 'DenizBey', role: 'owner', todayPixels: 2450, totalPixels: 141000 },
      { id: 106, name: 'MertTR', role: 'leader', todayPixels: 1640, totalPixels: 89200 },
    ],
  },
};

function TemplatePlacementPlayground() {
  const canvasRef = useRef(null);
  const [placementActive, setPlacementActive] = useState(false);
  const [windowOpen, setWindowOpen] = useState(true);
  const [scale, setScale] = useState(4);
  const [hoverWorld, setHoverWorld] = useState([110, -40]);
  const [paintedPixels, setPaintedPixels] = useState(() => [
    { x: 148, y: -32, color: '#38bdf8' },
    { x: 149, y: -32, color: '#38bdf8' },
    { x: 148, y: -31, color: '#38bdf8' },
  ]);
  const [statusNote, setStatusNote] = useState(null);

  const view = useSelector((s) => s.canvas.view);
  const canvasId = useSelector((s) => s.canvas.canvasId);
  const canvasSize = useSelector((s) => s.canvas.canvasSize);
  const templates = useSelector((s) => s.templates.list);
  const ovEnabled = useSelector((s) => s.templates.ovEnabled);
  const ovOpacity = useSelector((s) => s.templates.ovOpacity);

  const viewRef = useRef(view);
  viewRef.current = view;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const dragRef = useRef({ mode: null, grabOffset: [0, 0], startPt: [0, 0], startView: [110, -40] });

  const winBodyRef = useRef(null);

  useEffect(() => {
    templateLoader.seedDefaults().then(() => {
      window.setTimeout(() => {
        if (winBodyRef.current) {
          winBodyRef.current.scrollTop = winBodyRef.current.scrollHeight;
        }
      }, 80);
    });
  }, []);

  useEffect(() => subscribeTemplatePlacement((snap) => {
    setPlacementActive(Boolean(snap.active));
  }), []);

  const setView = useCallback((nextView) => {
    store.dispatch({ type: 'SET_VIEW_COORDINATES', view: nextView });
  }, []);

  const toWorld = useCallback((clientX, clientY) => {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const rect = canvas.getBoundingClientRect();
    return screenToWorld(
      viewRef.current,
      scaleRef.current,
      canvas,
      [clientX - rect.left, clientY - rect.top],
    );
  }, []);

  // Main 2D Canvas render loop (world grid + landmarks + saved templates + placement ghost)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let raf = 0;

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width || window.innerWidth));
      const h = Math.max(1, Math.round(rect.height || (window.innerHeight - 52)));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d');
      const curView = viewRef.current;
      const curScale = scaleRef.current;

      // Ocean background
      ctx.fillStyle = '#182436';
      ctx.fillRect(0, 0, w, h);

      const toScreenX = (wx) => (wx - curView[0]) * curScale + w / 2;
      const toScreenY = (wy) => (wy - curView[1]) * curScale + h / 2;

      // Stylized pixel-map landmasses for realistic visual anchoring
      const lands = [
        { x: 20, y: -90, w: 190, h: 95, color: '#27384d' },
        { x: 50, y: -105, w: 110, h: 20, color: '#27384d' },
        { x: -75, y: -70, w: 85, h: 65, color: '#243447' },
        { x: 165, y: -15, w: 70, h: 60, color: '#223143' },
      ];
      lands.forEach((l) => {
        ctx.fillStyle = l.color;
        ctx.fillRect(
          Math.floor(toScreenX(l.x)),
          Math.floor(toScreenY(l.y)),
          Math.ceil(l.w * curScale),
          Math.ceil(l.h * curScale),
        );
      });

      // Subtle coordinate grid (16px blocks; 1px pixel grid when zoomed in >= 6x)
      const majorStep = 16 * curScale;
      if (majorStep >= 10) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
        ctx.lineWidth = 1;
        const offX = ((w / 2 - curView[0] * curScale) % majorStep + majorStep) % majorStep;
        const offY = ((h / 2 - curView[1] * curScale) % majorStep + majorStep) % majorStep;
        for (let sx = offX; sx < w; sx += majorStep) {
          ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke();
        }
        for (let sy = offY; sy < h; sy += majorStep) {
          ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke();
        }
      }
      if (curScale >= 6) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
        ctx.lineWidth = 1;
        const offX = ((w / 2 - curView[0] * curScale) % curScale + curScale) % curScale;
        const offY = ((h / 2 - curView[1] * curScale) % curScale + curScale) % curScale;
        for (let sx = offX; sx < w; sx += curScale) {
          ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke();
        }
        for (let sy = offY; sy < h; sy += curScale) {
          ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke();
        }
      }

      // User-painted test pixels (to verify placement mode never paints accidentally)
      paintedPixels.forEach((px) => {
        ctx.fillStyle = px.color;
        ctx.fillRect(
          Math.floor(toScreenX(px.x)),
          Math.floor(toScreenY(px.y)),
          Math.max(1, Math.ceil(curScale)),
          Math.max(1, Math.ceil(curScale)),
        );
      });

      // Render enabled saved templates on the map
      if (ovEnabled) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = Math.max(0.15, Math.min(1, (ovOpacity || 75) / 100));
        templates.forEach((tpl) => {
          if (!tpl.enabled || String(tpl.canvasId) !== String(canvasId)) return;
          const img = getLoadedTemplateImage(tpl.imageId);
          if (!img) return;
          ctx.drawImage(
            img,
            toScreenX(tpl.x),
            toScreenY(tpl.y),
            tpl.width * curScale,
            tpl.height * curScale,
          );
        });
        ctx.restore();
      }

      // Render live interactive placement overlay when active
      if (isTemplatePlacementActive()) {
        renderTemplatePlacementOverlay(ctx, canvasId, canvas, curView, curScale);
      }

      raf = window.requestAnimationFrame(draw);
    };

    raf = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(raf);
  }, [canvasId, templates, ovEnabled, ovOpacity, paintedPixels]);

  const handleQuickSample = async (kind) => {
    const sampleFile = await makeSampleTemplateFile(kind);
    const title = kind === 'castle' ? 'Kale Şablonu' : 'Anadolu Bayrağı';
    // Try opening TemplateItemEdit if possible, or inject sample directly into file input if open
    const fileInput = document.querySelector('#wm input[type="file"]');
    if (fileInput) {
      const dt = new DataTransfer();
      dt.items.add(sampleFile);
      fileInput.files = dt.files;
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      setStatusNote(`"${sampleFile.name}" yüklendi — şimdi "Haritada Yerleştir" butonuna tıkla!`);
      setTimeout(() => setStatusNote(null), 4000);
      return;
    }
    // Otherwise add it as a ready template on the map
    const uniqueTitle = templates.some((t) => t.title === title)
      ? `${title} ${templates.length + 1}`
      : title;
    await templateLoader.addFile(
      sampleFile,
      uniqueTitle,
      canvasId,
      Math.round(viewRef.current[0] - 20),
      Math.round(viewRef.current[1] - 16),
    );
    setStatusNote(`"${uniqueTitle}" eklendi — yanındaki "Taşı" butonuyla imleçle taşıyabilirsin!`);
    setTimeout(() => setStatusNote(null), 4000);
  };

  return (
    <div className="tpl-preview-viewport">
      <canvas
        ref={canvasRef}
        className="tpl-preview-canvas"
        style={{ cursor: placementActive ? 'crosshair' : 'grab' }}
        onContextMenu={(e) => {
          if (isTemplatePlacementActive()) e.preventDefault();
        }}
        onMouseDown={(e) => {
          const [wx, wy] = toWorld(e.clientX, e.clientY);
          if (isTemplatePlacementActive()) {
            const p = getTemplatePlacementState();
            const isLeft = e.button === 0;
            const inside = isLeft && p.pinned && hitTestPlacementBox({
              worldX: wx,
              worldY: wy,
              x: p.x,
              y: p.y,
              width: p.width,
              height: p.height,
              marginWorld: 10 / scaleRef.current,
            });
            dragRef.current = {
              mode: inside ? 'drag-tpl' : 'pan',
              button: e.button,
              grabOffset: [wx - p.x, wy - p.y],
              startPt: [e.clientX, e.clientY],
              startView: [...viewRef.current],
            };
            return;
          }
          dragRef.current = {
            mode: 'pan',
            button: e.button,
            grabOffset: [0, 0],
            startPt: [e.clientX, e.clientY],
            startView: [...viewRef.current],
          };
        }}
        onMouseMove={(e) => {
          const [wx, wy] = toWorld(e.clientX, e.clientY);
          setHoverWorld([Math.floor(wx), Math.floor(wy)]);
          const d = dragRef.current;
          if (isTemplatePlacementActive()) {
            if (d.mode === 'drag-tpl') {
              setPlacementOrigin(
                Math.round(wx - d.grabOffset[0]),
                Math.round(wy - d.grabOffset[1]),
                canvasSize,
              );
              return;
            }
            if (d.mode === 'pan') {
              const dx = e.clientX - d.startPt[0];
              const dy = e.clientY - d.startPt[1];
              if (Math.abs(dx) >= 4 || Math.abs(dy) >= 4) {
                setView([
                  d.startView[0] - dx / scaleRef.current,
                  d.startView[1] - dy / scaleRef.current,
                ]);
              }
              return;
            }
            updatePlacementFromCursor(wx, wy, canvasSize);
            return;
          }
          if (d.mode === 'pan') {
            const dx = e.clientX - d.startPt[0];
            const dy = e.clientY - d.startPt[1];
            if (Math.abs(dx) >= 4 || Math.abs(dy) >= 4) {
              setView([
                d.startView[0] - dx / scaleRef.current,
                d.startView[1] - dy / scaleRef.current,
              ]);
            }
          }
        }}
        onMouseUp={(e) => {
          const d = dragRef.current;
          const moved = Math.abs(e.clientX - d.startPt[0]) >= 6
            || Math.abs(e.clientY - d.startPt[1]) >= 6;
          if (isTemplatePlacementActive()) {
            if (d.mode === 'pan' && d.button === 0 && !moved) {
              const [wx, wy] = toWorld(e.clientX, e.clientY);
              placeAtWorldPoint(wx, wy, canvasSize, true);
            }
            dragRef.current.mode = null;
            return;
          }
          // Normal mode click places a test pixel (to prove placement mode protects canvas!)
          if (d.mode === 'pan' && d.button === 0 && !moved) {
            const [wx, wy] = toWorld(e.clientX, e.clientY);
            setPaintedPixels((prev) => [
              ...prev.slice(-150),
              { x: Math.floor(wx), y: Math.floor(wy), color: '#fbbf24' },
            ]);
          }
          dragRef.current.mode = null;
        }}
        onDoubleClick={() => {
          if (isTemplatePlacementActive()) {
            confirmTemplatePlacement();
          }
        }}
        onWheel={(e) => {
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
          setScale((s) => Math.max(1, Math.min(24, Number((s * factor).toFixed(2)))));
        }}
      />

      {/* Production TemplatePlacementBar */}
      <TemplatePlacementBar />

      {/* Bottom-left coordinate HUD & window reopen toggle */}
      <div className="tpl-preview-hud-bottom">
        <div className="tpl-coord-pill">
          ({hoverWorld[0]}, {hoverWorld[1]}) · {scale.toFixed(1)}x
        </div>
        {!placementActive && (
          <button
            type="button"
            className="tpl-open-win-btn"
            onClick={() => setWindowOpen((o) => !o)}
          >
            {windowOpen ? 'Şablon Penceresini Gizle' : 'Şablonlar Penceresini Aç'}
          </button>
        )}
      </div>

      {/* Floating Templates Window (#wm automatically hides during placement mode!) */}
      <div
        id="wm"
        className="tpl-preview-wm"
        style={{
          display: placementActive || !windowOpen ? 'none' : 'flex',
        }}
      >
        <div className="tpl-preview-win-header">
          <span>Şablonlar (Canlı Test)</span>
          <div className="tpl-preview-quick-btns">
            <button
              type="button"
              onClick={() => handleQuickSample('castle')}
              title="Hızlı test için örnek piksel-art görseli yükle"
            >
              + Örnek Kale Ekle
            </button>
            <button
              type="button"
              onClick={() => setWindowOpen(false)}
              aria-label="Kapat"
            >
              ✕
            </button>
          </div>
        </div>
        {statusNote && <div className="tpl-preview-note">{statusNote}</div>}
        <div className="tpl-preview-win-body" ref={winBodyRef}>
          <Templates />
        </div>
      </div>
    </div>
  );
}

function WarHaloDemoCanvas() {
  useEffect(() => {
    const canvas = document.getElementById('war-halo-demo-canvas');
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    setWarTerritoryState(0, {
      isAtWar: true,
      ownTemplates: [],
      enemyTemplates: [],
      combatZones: [
        { minX: -140, minY: -80, maxX: 140, maxY: 80 },
      ],
    });
    let rafId = 0;
    const draw = () => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 20) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += 20) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
      }
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(180, 120, 140, 160);
      ctx.fillStyle = '#991b1b';
      ctx.fillRect(320, 120, 140, 160);
      renderWarTerritoryOverlay(ctx, 0, { width: canvas.width, height: canvas.height }, [0, 0], 1);
      rafId = window.requestAnimationFrame(draw);
    };
    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      id="war-halo-demo-canvas"
      width="640"
      height="400"
      style={{ width: '100%', maxWidth: '640px', height: 'auto', display: 'block', margin: '0 auto', borderRadius: '8px' }}
    />
  );
}

function PreviewApp() {
  const [activeView, setActiveView] = useState('templates');
  const [selectedFactionId, setSelectedFactionId] = useState(10);
  const [selectedUser, setSelectedUser] = useState('MustafaTR');

  useEffect(() => {
    const onNav = (event) => {
      const { windowType, args } = event.detail || {};
      if (windowType === 'FACTION' && args?.factionId) {
        setSelectedFactionId(Number(args.factionId) in SAMPLE_FACTION_PROFILES ? Number(args.factionId) : 10);
        setActiveView('faction');
      } else if (windowType === 'USER' && args?.username) {
        setSelectedUser(args.username);
        setActiveView('user');
      }
    };
    window.addEventListener('preview:navigate', onNav);
    return () => window.removeEventListener('preview:navigate', onNav);
  }, []);

  const currentFactionProfile = SAMPLE_FACTION_PROFILES[selectedFactionId] || SAMPLE_FACTION_PROFILES[10];

  return (
    <Provider store={store}>
      <div className="preview-shell">
        <header className="preview-toolbar" role="navigation" aria-label="Önizleme Görünümleri">
          <div className="preview-brand">PixelStates Canlı Önizleme</div>
          <div className="preview-tabs">
            <button
              type="button"
              className={activeView === 'templates' ? 'active' : ''}
              onClick={() => setActiveView('templates')}
            >
              Şablon Yerleştirme
            </button>
            <button
              type="button"
              className={activeView === 'economy' ? 'active' : ''}
              onClick={() => setActiveView('economy')}
            >
              Cüzdan & Ekonomi
            </button>
            <button
              type="button"
              className={activeView === 'faction' ? 'active' : ''}
              onClick={() => setActiveView('faction')}
            >
              Klan Profili
            </button>
            <button
              type="button"
              className={activeView === 'user' ? 'active' : ''}
              onClick={() => setActiveView('user')}
            >
              Oyuncu Profili
            </button>
            <button
              type="button"
              className={activeView === 'union' ? 'active' : ''}
              onClick={() => setActiveView('union')}
            >
              Union Profili
            </button>
            <button
              type="button"
              className={activeView === 'halo' ? 'active' : ''}
              onClick={() => setActiveView('halo')}
            >
              Çatışma Halosu
            </button>
          </div>
        </header>

        {activeView === 'templates' && (
          <main className="preview-stage preview-templates-stage">
            <TemplatePlacementPlayground />
          </main>
        )}

        {activeView === 'economy' && (
          <main className="preview-stage preview-canvas-stage">
            <div className="preview-hud-mock">
              <div id="menubutton" className="actionbuttons" title="Menü">
                ☰
              </div>
              <CurrencyMenu />
            </div>
            <div className="preview-hint">
              Sol üstteki coin butonuna tıklayarak <strong>Cüzdan</strong>, <strong>VIP Mağazası (1 saat)</strong> ve <strong>Servet Sıralaması</strong> menülerini test edebilirsin.
            </div>
          </main>
        )}

        {activeView === 'faction' && (
          <main className="preview-stage">
            <div className="preview-window-card">
              <div className="preview-window-header">
                <span>Klan Profili (Faction List)</span>
                <div className="preview-mini-switch">
                  <button
                    type="button"
                    className={selectedFactionId === 10 ? 'active' : ''}
                    onClick={() => setSelectedFactionId(10)}
                  >
                    [AND] %3 Varsayılan
                  </button>
                  <button
                    type="button"
                    className={selectedFactionId === 11 ? 'active' : ''}
                    onClick={() => setSelectedFactionId(11)}
                  >
                    [AKD] %5 Vergi
                  </button>
                </div>
              </div>
              <div className="preview-window-body">
                <FactionProfileView
                  profile={currentFactionProfile}
                  userId={101}
                  myFaction={{ id: 99, role: 'member' }}
                />
              </div>
            </div>
          </main>
        )}

        {activeView === 'user' && (
          <main className="preview-stage">
            <div className="preview-window-card">
              <div className="preview-window-header">
                <span>Oyuncu Profili</span>
                <div className="preview-mini-switch">
                  <button
                    type="button"
                    className={selectedUser === 'MustafaTR' ? 'active' : ''}
                    onClick={() => setSelectedUser('MustafaTR')}
                  >
                    MustafaTR
                  </button>
                  <button
                    type="button"
                    className={selectedUser === 'KaanPasha' ? 'active' : ''}
                    onClick={() => setSelectedUser('KaanPasha')}
                  >
                    KaanPasha
                  </button>
                </div>
              </div>
              <div className="preview-window-body">
                <WindowContext.Provider
                  key={selectedUser}
                  value={{
                    args: { username: selectedUser },
                    changeTitle: () => {},
                    setTitle: () => {},
                    close: () => {},
                  }}
                >
                  <User />
                </WindowContext.Provider>
              </div>
            </div>
          </main>
        )}

        {activeView === 'union' && (
          <main className="preview-stage">
            <div className="preview-window-card">
              <div className="preview-window-header">
                <span>Unionlar & Union Profili</span>
              </div>
              <div className="preview-window-body">
                <FactionSystemTab tab="alliances" profile />
              </div>
            </div>
          </main>
        )}

        {activeView === 'halo' && (
          <main className="preview-stage">
            <div className="preview-window-card">
              <div className="preview-window-header">
                <span>Aktif Çatışma Bölgesi Halosu (Sarı · %45 Görünürlük)</span>
              </div>
              <div className="preview-window-body">
                <WarHaloDemoCanvas />
              </div>
            </div>
          </main>
        )}
      </div>
    </Provider>
  );
}

render(<PreviewApp />, document.getElementById('app'));
