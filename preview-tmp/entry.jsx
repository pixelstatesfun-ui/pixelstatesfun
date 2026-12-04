import { render } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import { createStore } from 'redux';
import { Provider } from '../src/store/react-redux/index.js';
import WindowContext from '../src/components/context/window.js';
import CurrencyMenu from '../src/components/CurrencyMenu.jsx';
import FactionProfileView from '../src/components/windows/FactionProfileView.jsx';
import FactionSystemTab from '../src/components/windows/FactionSystemTab.jsx';
import User from '../src/components/windows/User.jsx';
import { setWarTerritoryState, renderWarTerritoryOverlay } from '../src/ui/WarTerritoryOverlay.js';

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
  },
  canvas: {
    canvasId: 0,
    canvasIdent: 'd',
    canvases: {
      0: { ident: 'd', title: 'Earth' },
    },
  },
};

function reducer(state = initialState, action) {
  if (action.type === 'PREVIEW_OPEN_WINDOW') {
    return {
      ...state,
      windows: {
        ...state.windows,
        lastOpened: action.payload,
      },
    };
  }
  if (action.type === 'PREVIEW_SET_COINS') {
    return {
      ...state,
      user: {
        ...state.user,
        coinBalance: action.coinBalance,
      },
    };
  }
  return state;
}

const store = createStore(reducer);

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
      // subtle pixel grid
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let x = 0; x < canvas.width; x += 20) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += 20) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
      }
      // simulated interior pixels inside combat zone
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
  const [activeView, setActiveView] = useState('economy');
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
