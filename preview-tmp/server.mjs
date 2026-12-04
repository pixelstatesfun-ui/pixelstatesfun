import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { VIP_SHOP_ITEMS, DEFAULT_FACTION_TAX_PERCENT, evaluateVipShopPurchase } from '../src/utils/economyRules.js';

const rootDir = path.resolve(import.meta.dirname, '..');
const PORT = 3000;

const state = {
  userCoins: 1450,
  todayEarnedCoins: 34.5,
  totalPixels: 184200,
  vipTier: 1,
  vipExpiresAt: new Date(Date.now() + 22 * 60_000).toISOString(),
  factionTreasury: 48250,
  factionTaxRate: DEFAULT_FACTION_TAX_PERCENT,
  unionTreasury: 92400,
};

const USERS = {
  MustafaTR: {
    uid: 101,
    name: 'MustafaTR',
    age: 312,
    avatarId: null,
    vipTier: 1,
    flag: 'tr',
    flagLegit: true,
    isPrivate: false,
    activeFactionTitle: 'Anadolu İmparatorluğu',
    activeFactionRoleName: 'Owner',
    totalPixels: 184200,
    dailyTotalPixels: 3420,
    ranking: 4,
    dailyRanking: 2,
    factions: [{ title: 'Anadolu İmparatorluğu', name: 'Anadolu İmparatorluğu' }],
    badges: [],
    get coinBalance() {
      return state.userCoins;
    },
  },
  KaanPasha: {
    uid: 102,
    name: 'KaanPasha',
    age: 204,
    avatarId: null,
    vipTier: 2,
    flag: 'tr',
    flagLegit: true,
    isPrivate: false,
    activeFactionTitle: 'Anadolu İmparatorluğu',
    activeFactionRoleName: 'Leader',
    totalPixels: 162400,
    dailyTotalPixels: 2890,
    ranking: 7,
    dailyRanking: 5,
    factions: [{ title: 'Anadolu İmparatorluğu', name: 'Anadolu İmparatorluğu' }],
    badges: [],
    coinBalance: 2890,
  },
  ZeynepArt: {
    uid: 103,
    name: 'ZeynepArt',
    age: 145,
    avatarId: null,
    vipTier: 3,
    flag: 'tr',
    flagLegit: true,
    isPrivate: false,
    activeFactionTitle: 'Anadolu İmparatorluğu',
    activeFactionRoleName: 'Officer',
    totalPixels: 98500,
    dailyTotalPixels: 1940,
    ranking: 12,
    dailyRanking: 8,
    factions: [{ title: 'Anadolu İmparatorluğu', name: 'Anadolu İmparatorluğu' }],
    badges: [],
    coinBalance: 5120,
  },
};

const ALLIANCES = [
  {
    id: 501,
    name: 'Avrasya Birliği',
    tag: 'AVR',
    allianceType: 'union',
    terms: 'Ortak savunma paktı ve ekonomik dayanışma.\nHazine bağışları ortak projelerde kullanılır.',
    treasuryBalance: state.unionTreasury,
    memberCount: 4,
    totalPixels: 6840000,
    todayPixels: 112400,
    factions: [
      { id: 10, name: 'Anadolu İmparatorluğu', tag: 'AND', role: 'leader' },
      { id: 11, name: 'Akdeniz Konfederasyonu', tag: 'AKD', role: 'member' },
      { id: 12, name: 'Karadeniz Donanması', tag: 'KRD', role: 'member' },
      { id: 13, name: 'Ege Yıldızları', tag: 'EGE', role: 'member' },
    ],
  },
  {
    id: 502,
    name: 'Kuzey İttifakı',
    tag: 'KUZ',
    allianceType: 'union',
    terms: 'Kuzey haritası savunma ve pixel destek birliği.',
    treasuryBalance: 64150,
    memberCount: 3,
    totalPixels: 4120000,
    todayPixels: 68900,
    factions: [
      { id: 14, name: 'Bozkır Kurtları', tag: 'BZK', role: 'leader' },
      { id: 15, name: 'Trakya Muhafızları', tag: 'TRK', role: 'member' },
      { id: 16, name: 'Tuna Birliği', tag: 'TUN', role: 'member' },
    ],
  },
];

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function getEconomyPayload() {
  return {
    balance: state.userCoins,
    dailyEarned: state.todayEarnedCoins,
    pixelProgress: 420,
    pixelsPerCoin: 1000,
    faction: {
      factionId: 10,
      name: 'Anadolu İmparatorluğu',
      tag: 'AND',
      balance: state.factionTreasury,
      taxRate: state.factionTaxRate,
      isLeader: true,
      canSeizeToday: true,
      seizeAmount: 482,
    },
    union: {
      allianceId: 501,
      name: 'Avrasya Birliği',
      tag: 'AVR',
      balance: state.unionTreasury,
      dailyDuesToday: 924,
      isUnionLeader: true,
      canSeizeToday: true,
      seizeAmount: 924,
    },
    vip: {
      tier: state.vipTier,
      expiresAt: state.vipExpiresAt,
      isPermanent: false,
    },
    shopItems: VIP_SHOP_ITEMS,
  };
}

function getLeaderboardPayload() {
  return {
    factions: [
      { id: 10, slug: 'and', name: 'Anadolu İmparatorluğu', tag: 'AND', balance: state.factionTreasury, taxRate: state.factionTaxRate, memberCount: 64 },
      { id: 11, slug: 'akd', name: 'Akdeniz Konfederasyonu', tag: 'AKD', balance: 31900, taxRate: 5, memberCount: 41 },
      { id: 12, slug: 'krd', name: 'Karadeniz Donanması', tag: 'KRD', balance: 24750, taxRate: 3, memberCount: 33 },
      { id: 14, slug: 'bzk', name: 'Bozkır Kurtları', tag: 'BZK', balance: 19400, taxRate: 2.5, memberCount: 28 },
      { id: 15, slug: 'trk', name: 'Trakya Muhafızları', tag: 'TRK', balance: 12800, taxRate: 3, memberCount: 19 },
    ],
    unions: [
      { id: 501, name: 'Avrasya Birliği', tag: 'AVR', balance: state.unionTreasury, memberCount: 4 },
      { id: 502, name: 'Kuzey İttifakı', tag: 'KUZ', balance: 64150, memberCount: 3 },
      { id: 503, name: 'Doğu Paktı', tag: 'DGU', balance: 41820, memberCount: 5 },
    ],
    players: [
      { id: 103, name: 'ZeynepArt', factionTag: 'AND', balance: 5120 },
      { id: 102, name: 'KaanPasha', factionTag: 'AND', balance: 2890 },
      { id: 101, name: 'MustafaTR', factionTag: 'AND', balance: state.userCoins },
      { id: 105, name: 'DenizBey', factionTag: 'AKD', balance: 1180 },
      { id: 104, name: 'EfePixel', factionTag: 'AND', balance: 790 },
    ].sort((a, b) => b.balance - a.balance),
  };
}

const INDEX_HTML = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PixelStates — Canlı Güncelleme Önizlemesi</title>
  <link rel="stylesheet" href="/styles/default.css" />
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #141a26; color: #e2e8f0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; min-height: 100vh; }
    .preview-shell { min-height: 100vh; display: flex; flex-direction: column; }
    .preview-toolbar {
      position: sticky; top: 0; z-index: 40;
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;
      padding: 10px 14px; background: #0f172a; border-bottom: 1px solid #334155;
    }
    .preview-brand { font-weight: 800; font-size: 14px; color: #f8fafc; letter-spacing: 0.02em; }
    .preview-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
    .preview-tabs button {
      border: 1px solid #334155; background: #1e293b; color: #cbd5e1;
      border-radius: 6px; padding: 6px 10px; font-size: 12px; font-weight: 700; cursor: pointer;
    }
    .preview-tabs button.active { background: #2563eb; border-color: #3b82f6; color: #ffffff; }
    .preview-stage { flex: 1; padding: 16px; position: relative; }
    .preview-canvas-stage {
      background:
        radial-gradient(circle at 20% 20%, rgba(56, 189, 248, 0.14), transparent 45%),
        repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 24px),
        repeating-linear-gradient(90deg, rgba(255,255,255,0.03) 0 1px, transparent 1px 24px),
        #182234;
      min-height: calc(100vh - 54px);
    }
    .preview-hud-mock { position: relative; min-height: 52px; }
    .preview-hud-mock #menubutton {
      position: fixed; top: 68px; left: 16px; width: 36px; height: 36px;
      display: flex; align-items: center; justify-content: center; font-size: 18px;
    }
    .preview-hud-mock .currency-hud-anchor { top: 68px !important; }
    @media (max-width: 604px) {
      .preview-hud-mock #menubutton { top: 108px; left: 16px; }
      .preview-hud-mock .currency-hud-anchor { top: 108px !important; }
      .preview-hud-mock .currency-popover { top: 152px !important; }
    }
    .preview-hint {
      max-width: 440px; margin: 110px auto 0; padding: 14px 16px; border-radius: 10px;
      background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(148, 163, 184, 0.25);
      font-size: 13px; line-height: 1.5; color: #cbd5e1; text-align: center;
    }
    .preview-window-card {
      max-width: 780px; margin: 0 auto; background: #e8edf3; color: #1f2937;
      border-radius: 10px; overflow: hidden; box-shadow: 0 14px 36px rgba(0, 0, 0, 0.35);
      border: 1px solid rgba(15, 23, 42, 0.25);
    }
    .preview-window-header {
      background: #1e293b; color: #f8fafc; padding: 10px 14px; font-weight: 700; font-size: 14px;
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;
    }
    .preview-mini-switch { display: flex; gap: 6px; }
    .preview-mini-switch button {
      border: 1px solid #475569; background: #0f172a; color: #cbd5e1;
      border-radius: 5px; padding: 4px 8px; font-size: 11px; font-weight: 600; cursor: pointer;
    }
    .preview-mini-switch button.active { background: #0ea5e9; border-color: #38bdf8; color: #082f49; }
    .preview-window-body { padding: 14px; background: #f3f6fa; }
    .preview-templates-stage { padding: 0; position: relative; flex: 1 1 auto; display: flex; flex-direction: column; overflow: hidden; }
    .tpl-preview-viewport { position: relative; flex: 1 1 auto; width: 100%; min-height: calc(100vh - 50px); overflow: hidden; }
    .tpl-preview-canvas { position: absolute; inset: 0; display: block; width: 100%; height: 100%; touch-action: none; }
    .tpl-preview-viewport .template-placement-bar { top: 64px; }
    .tpl-preview-hud-bottom {
      position: fixed; left: 14px; bottom: 14px; z-index: 25;
      display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
    }
    .tpl-coord-pill {
      padding: 6px 11px; border-radius: 8px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px; font-weight: 700; color: #f8fafc;
      background: rgba(15, 23, 42, 0.88); border: 1px solid rgba(148, 163, 184, 0.35);
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
    }
    .tpl-open-win-btn {
      padding: 6px 12px; border-radius: 8px; font-size: 12px; font-weight: 700;
      color: #f8fafc; background: #2563eb; border: 1px solid #3b82f6; cursor: pointer;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
    }
    .tpl-open-win-btn:hover { background: #1d4ed8; }
    .tpl-preview-wm {
      position: fixed; top: 68px; right: 16px; z-index: 30;
      width: min(92vw, 520px); max-height: calc(100vh - 120px);
      display: flex; flex-direction: column;
      background: #eef2f7; color: #1f2937; border-radius: 12px;
      border: 1px solid rgba(15, 23, 42, 0.35);
      box-shadow: 0 18px 46px rgba(0, 0, 0, 0.45); overflow: hidden;
    }
    .tpl-preview-win-header {
      background: #1e293b; color: #f8fafc; padding: 10px 14px;
      font-weight: 700; font-size: 13.5px;
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
    }
    .tpl-preview-quick-btns { display: flex; align-items: center; gap: 6px; }
    .tpl-preview-quick-btns button {
      border: 1px solid #475569; background: #0f172a; color: #e2e8f0;
      border-radius: 6px; padding: 4px 9px; font-size: 11.5px; font-weight: 700; cursor: pointer;
    }
    .tpl-preview-quick-btns button:hover { background: #2563eb; border-color: #3b82f6; color: #fff; }
    .tpl-preview-note {
      background: #dbeafe; color: #1e3a8a; border-bottom: 1px solid #93c5fd;
      padding: 7px 12px; font-size: 12px; font-weight: 600;
    }
    .tpl-preview-win-body {
      padding: 12px; overflow-y: auto; flex: 1; background: #f8fafc;
    }
    @media (max-width: 604px) {
      .tpl-preview-viewport .template-placement-bar { top: 96px; }
      .tpl-preview-wm { left: 8px; right: 8px; width: auto; top: 100px; max-height: calc(100vh - 156px); }
    }
  </style>
</head>
<body>
  <div id="app"></div>
  <script>window.ssv = { basename: '', apiUrl: '', cdnUrl: '', cdnTestUrl: '' };</script>
  <script src="/preview/bundle.js"></script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://localhost:${PORT}`);
  const { pathname } = urlObj;

  if (pathname === '/' || pathname === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(INDEX_HTML);
    return;
  }

  if (pathname === '/preview/bundle.js') {
    const file = path.join(rootDir, 'preview-tmp', 'bundle.js');
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
    fs.createReadStream(file).pipe(res);
    return;
  }

  if (pathname === '/styles/default.css') {
    const file = path.join(rootDir, 'src', 'styles', 'default.css');
    res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
    fs.createReadStream(file).pipe(res);
    return;
  }

  // Mock Economy & Profile APIs matching production routes
  if (pathname === '/api/factions/economy/me') {
    sendJson(res, 200, getEconomyPayload());
    return;
  }

  if (pathname === '/api/factions/economy/leaderboard') {
    sendJson(res, 200, getLeaderboardPayload());
    return;
  }

  if (pathname === '/api/factions/economy/shop/buy-vip' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const result = evaluateVipShopPurchase({
      itemId: body.itemId,
      userBalance: state.userCoins,
      currentVipTier: state.vipTier,
      currentVipExpires: state.vipExpiresAt,
      nowMs: Date.now(),
    });
    if (!result.ok) {
      sendJson(res, 400, { error: result.error });
      return;
    }
    state.userCoins = Math.max(0, Number((state.userCoins - result.cost).toFixed(2)));
    state.vipTier = result.newVipTier;
    state.vipExpiresAt = result.newExpiresAt.toISOString();
    sendJson(res, 200, {
      ok: true,
      item: result.item,
      extended: result.extended,
      newBalance: state.userCoins,
      vipTier: result.newVipTier,
      vipExpiresAt: state.vipExpiresAt,
      economy: getEconomyPayload(),
    });
    return;
  }

  if (pathname === '/api/factions/economy/donate' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > state.userCoins) {
      sendJson(res, 400, { error: 'Yetersiz bakiye veya geçersiz tutar.' });
      return;
    }
    state.userCoins = Number((state.userCoins - amount).toFixed(2));
    if (body.targetType === 'union') {
      state.unionTreasury = Number((state.unionTreasury + amount).toFixed(2));
      ALLIANCES[0].treasuryBalance = state.unionTreasury;
    } else {
      state.factionTreasury = Number((state.factionTreasury + amount).toFixed(2));
    }
    sendJson(res, 200, { ok: true, economy: getEconomyPayload() });
    return;
  }

  if (pathname.startsWith('/api/factions/economy/player/')) {
    const uid = Number(pathname.split('/').pop());
    const found = Object.values(USERS).find((u) => u.uid === uid);
    sendJson(res, 200, { uid, coinBalance: found ? found.coinBalance : 0 });
    return;
  }

  if (pathname === '/api/factions/alliances') {
    sendJson(res, 200, {
      alliances: ALLIANCES.map((a) => ({
        ...a,
        treasuryBalance: a.id === 501 ? state.unionTreasury : a.treasuryBalance,
      })),
    });
    return;
  }

  if (pathname === '/api/factions/alliances/eligible-factions') {
    sendJson(res, 200, { factions: [] });
    return;
  }

  if (pathname === '/api/userinfo' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const key = body.name || body.uid || 'MustafaTR';
    const user = USERS[key] || Object.values(USERS).find((u) => String(u.uid) === String(key)) || USERS.MustafaTR;
    sendJson(res, 200, { ...user });
    return;
  }

  if (pathname === '/api/me') {
    sendJson(res, 200, {
      id: 101,
      name: 'MustafaTR',
      coinBalance: state.userCoins,
      vipTier: state.vipTier,
    });
    return;
  }

  // Static fallback from /public (flags, icons, etc.)
  const publicPath = path.join(rootDir, 'public', pathname.replace(/^\/+/, ''));
  if (publicPath.startsWith(path.join(rootDir, 'public')) && fs.existsSync(publicPath) && fs.statSync(publicPath).isFile()) {
    const ext = path.extname(publicPath).toLowerCase();
    const types = {
      '.png': 'image/png',
      '.svg': 'image/svg+xml',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.css': 'text/css',
      '.js': 'application/javascript',
      '.ico': 'image/x-icon',
    };
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream' });
    fs.createReadStream(publicPath).pipe(res);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`PixelStates live preview running on http://localhost:${PORT}`);
});
