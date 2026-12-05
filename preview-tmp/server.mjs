import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { VIP_SHOP_ITEMS, DEFAULT_FACTION_TAX_PERCENT, evaluateVipShopPurchase } from '../src/utils/economyRules.js';
import {
  ITEM_CATALOG,
  CHEST_DEFINITIONS,
  rollChestDrop,
  isRareProfitableDrop,
  isBoostActive,
  evaluateCdBoostActivation,
  evaluateBrush13Activation,
  validateMarketplaceListing,
  validateMarketplacePurchase,
} from '../src/utils/inventoryAndChests.js';

const rootDir = path.resolve(import.meta.dirname, '..');
const PORT = 3000;

const state = {
  userId: 101,
  userName: 'MustafaTR',
  userCoins: 2450,
  todayEarnedCoins: 34.5,
  totalPixels: 184200,
  vipTier: 1,
  vipExpiresAt: new Date(Date.now() + 22 * 60_000).toISOString(),
  cdBoostExpires: null,
  brush13Expires: null,
  factionTreasury: 48250,
  factionTaxRate: DEFAULT_FACTION_TAX_PERCENT,
  unionTreasury: 92400,
  hasFaction: true,
  inventory: {
    chest_broken: 4,
    chest_old_bundle: 3,
    chest_treasure: 2,
    vip_prince_1h: 2,
    vip_king_1h: 1,
    vip_emperor_1h: 1,
    boost_cd_10_1h: 2,
    boost_brush_13_1h: 1,
  },
  nextListingId: 205,
  listings: [
    {
      id: 201,
      sellerId: 102,
      sellerName: 'KaanPasha',
      itemId: 'boost_cd_10_1h',
      quantity: 1,
      totalPrice: 270,
      createdAt: new Date(Date.now() - 180_000).toISOString(),
    },
    {
      id: 202,
      sellerId: 103,
      sellerName: 'ZeynepArt',
      itemId: 'boost_brush_13_1h',
      quantity: 1,
      totalPrice: 290,
      createdAt: new Date(Date.now() - 360_000).toISOString(),
    },
    {
      id: 203,
      sellerId: 102,
      sellerName: 'KaanPasha',
      itemId: 'vip_emperor_1h',
      quantity: 2,
      totalPrice: 250,
      createdAt: new Date(Date.now() - 600_000).toISOString(),
    },
    {
      id: 204,
      sellerId: 103,
      sellerName: 'ZeynepArt',
      itemId: 'chest_treasure',
      quantity: 1,
      totalPrice: 215,
      createdAt: new Date(Date.now() - 900_000).toISOString(),
    },
  ],
  nextAnnouncementId: 1,
  rareAnnouncements: [],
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

const MY_FACTION = {
  id: 10,
  name: 'Anadolu İmparatorluğu',
  title: 'Anadolu İmparatorluğu',
  tag: 'AND',
  role: 'owner',
  myRole: 'owner',
  ownerId: 101,
  description: 'Büyük Anadolu ittifakının kurucu klanı. Ekonomi, diplomasi ve harita hakimiyeti.',
  memberCount: 64,
  treasuryBalance: 48250,
  taxRate: 3,
  totalPixels: 2940500,
  todayPixels: 42800,
  createdAt: '2025-08-14T12:00:00.000Z',
  permissions: {
    manageFaction: true,
    manageFactionAppearance: true,
    manageApplications: true,
    manageInvites: true,
    manageMembers: true,
    manageRanks: true,
    manageTemplates: true,
    manageConfigs: true,
    manageNaps: true,
    manageCoordination: true,
    drawCoordination: true,
  },
};

const ALLIANCES = [
  {
    id: 501,
    name: 'Avrasya Birliği',
    tag: 'AVR',
    allianceType: 'union',
    founderFactionId: 10,
    terms: [
      'Ortak savunma paktı ve ekonomik dayanışma.',
      'Hazine bağışları ortak projelerde kullanılır.',
    ],
    treasuryBalance: state.unionTreasury,
    memberCount: 4,
    totalPixels: 6840000,
    todayPixels: 112400,
    memberFactionIds: [10, 11, 12, 13],
    members: [
      { factionId: 10, id: 10, name: 'Anadolu İmparatorluğu', tag: 'AND', role: 'leader' },
      { factionId: 11, id: 11, name: 'Akdeniz Konfederasyonu', tag: 'AKD', role: 'member' },
      { factionId: 12, id: 12, name: 'Karadeniz Donanması', tag: 'KRD', role: 'member' },
      { factionId: 13, id: 13, name: 'Ege Yıldızları', tag: 'EGE', role: 'member' },
    ],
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
    founderFactionId: 14,
    terms: ['Kuzey haritası savunma ve pixel destek birliği.'],
    treasuryBalance: 64150,
    memberCount: 3,
    totalPixels: 4120000,
    todayPixels: 68900,
    memberFactionIds: [14, 15, 16],
    members: [
      { factionId: 14, id: 14, name: 'Bozkır Kurtları', tag: 'BZK', role: 'leader' },
      { factionId: 15, id: 15, name: 'Trakya Muhafızları', tag: 'TRK', role: 'member' },
      { factionId: 16, id: 16, name: 'Tuna Birliği', tag: 'TUN', role: 'member' },
    ],
    factions: [
      { id: 14, name: 'Bozkır Kurtları', tag: 'BZK', role: 'leader' },
      { id: 15, name: 'Trakya Muhafızları', tag: 'TRK', role: 'member' },
      { id: 16, name: 'Tuna Birliği', tag: 'TUN', role: 'member' },
    ],
  },
  {
    id: 503,
    name: 'Akdeniz Savunma Koalisyonu',
    tag: 'ASK',
    allianceType: 'coalition',
    founderFactionId: 11,
    targetFactionId: 14,
    terms: ['Kuzey saldırılarına karşı ortak savunma koalisyonu.'],
    treasuryBalance: 0,
    memberCount: 2,
    totalPixels: 3150000,
    todayPixels: 51200,
    memberFactionIds: [11, 13],
    members: [
      { factionId: 11, id: 11, name: 'Akdeniz Konfederasyonu', tag: 'AKD', role: 'leader' },
      { factionId: 13, id: 13, name: 'Ege Yıldızları', tag: 'EGE', role: 'member' },
    ],
    factions: [
      { id: 11, name: 'Akdeniz Konfederasyonu', tag: 'AKD', role: 'leader' },
      { id: 13, name: 'Ege Yıldızları', tag: 'EGE', role: 'member' },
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

function formatListing(l) {
  return {
    id: l.id,
    sellerId: l.sellerId,
    sellerName: l.sellerName,
    itemId: l.itemId,
    item: ITEM_CATALOG[l.itemId] || null,
    quantity: l.quantity,
    totalPrice: l.totalPrice,
    unitPrice: Number((l.totalPrice / Math.max(1, l.quantity)).toFixed(2)),
    isMine: l.sellerId === state.userId,
    createdAt: l.createdAt,
  };
}

function getInventoryPayload() {
  const now = Date.now();
  const cdActive = isBoostActive(state.cdBoostExpires, now);
  const brushActive = isBoostActive(state.brush13Expires, now);
  return {
    balance: state.userCoins,
    items: Object.entries(state.inventory)
      .filter(([, qty]) => qty > 0)
      .map(([itemId, quantity]) => ({
        itemId,
        quantity,
        item: ITEM_CATALOG[itemId],
      }))
      .filter((e) => Boolean(e.item)),
    activeBoosts: {
      cdBoostActive: cdActive,
      cdBoostExpires: cdActive ? state.cdBoostExpires : null,
      brush13Active: brushActive,
      brush13Expires: brushActive ? state.brush13Expires : null,
    },
    vip: {
      tier: state.vipTier,
      expiresAt: state.vipExpiresAt,
      isPermanent: false,
    },
  };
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
  <title>PixelStates — Canlı Test Modu</title>
  <link rel="stylesheet" href="/styles/default.css" />
  <link id="preview-theme-css" rel="stylesheet" href="/styles/theme-dark-round.css" />
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #141a26; color: #e2e8f0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; min-height: 100vh; }
    .preview-shell { min-height: 100vh; display: flex; flex-direction: column; }
    .preview-toolbar {
      position: sticky; top: 0; z-index: 40;
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px;
      padding: 8px 14px; background: #0f172a; border-bottom: 1px solid #334155;
    }
    .preview-brand { font-weight: 800; font-size: 13.5px; color: #f8fafc; letter-spacing: 0.02em; display: inline-flex; align-items: center; gap: 8px; }
    .preview-tabs { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .preview-tabs button {
      border: 1px solid #334155; background: #1e293b; color: #cbd5e1;
      border-radius: 6px; padding: 5px 10px; font-size: 12px; font-weight: 700; cursor: pointer;
    }
    .preview-tabs button.active { background: #d97706; border-color: #f59e0b; color: #ffffff; }
    .preview-tabs button.helper-btn { background: #172554; border-color: #3b82f6; color: #bfdbfe; }
    .preview-tabs button.helper-btn:hover { background: #1d4ed8; color: #ffffff; }
    .preview-stage { flex: 1; padding: 16px; position: relative; }
    .preview-content-stage {
      padding: 0;
      min-height: calc(100vh - 48px);
      background:
        radial-gradient(circle at 22% 38%, rgba(185, 28, 28, 0.72) 0%, rgba(127, 29, 29, 0.8) 32%, transparent 33%),
        radial-gradient(circle at 78% 30%, rgba(29, 78, 216, 0.72) 0%, rgba(30, 58, 138, 0.78) 29%, transparent 30%),
        radial-gradient(circle at 52% 68%, rgba(234, 179, 8, 0.32) 0%, rgba(20, 83, 45, 0.52) 26%, transparent 27%),
        repeating-linear-gradient(0deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 18px),
        repeating-linear-gradient(90deg, rgba(255,255,255,0.035) 0 1px, transparent 1px 18px),
        #182234;
    }
    .preview-hud-mock { position: relative; }
    .preview-hud-mock #menubutton {
      position: fixed; top: 62px; left: 16px; width: 36px; height: 36px;
      display: flex; align-items: center; justify-content: center; font-size: 18px;
      z-index: 20;
    }
    .preview-hud-mock .currency-hud-anchor { top: 62px !important; z-index: 30; }
    .preview-hud-mock .quickaccess-buttons { top: 112px !important; z-index: 20; }
    .preview-hud-mock #brushbutton {
      position: fixed; bottom: 18px; left: 16px; z-index: 20;
    }
    .preview-hud-mock .rare-drop-banner-wrap { top: 56px; }
    .preview-test-status {
      position: fixed; right: 16px; bottom: 16px; z-index: 25;
      display: flex; flex-direction: column; gap: 6px;
      max-width: min(340px, calc(100vw - 88px));
      padding: 10px 12px; border-radius: 10px;
      background: rgba(15, 23, 42, 0.9); border: 1px solid rgba(148, 163, 184, 0.3);
      font-size: 12px; color: #cbd5e1; line-height: 1.45;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
    }
    .preview-test-status strong { color: #fbbf24; }
    .preview-inv-window {
      position: fixed;
      top: 144px; left: 0; right: 0; margin: 0 auto;
      width: min(760px, calc(100vw - 84px));
      height: min(600px, calc(100vh - 164px));
      z-index: 35;
      display: flex; flex-direction: column;
      background: #e5e7eb; color: #111827;
      border: 1px solid #334155; border-radius: 12px;
      box-shadow: 0 20px 54px rgba(0, 0, 0, 0.52);
      overflow: hidden;
    }
    .preview-inv-topbar {
      display: flex; align-items: center; justify-content: space-between;
      padding: 8px 12px; background: #1e293b; color: #f8fafc;
      font-weight: 700; font-size: 13.5px;
    }
    .preview-inv-close {
      background: transparent; border: none; color: #cbd5e1;
      font-size: 16px; cursor: pointer; padding: 2px 6px; border-radius: 6px;
    }
    .preview-inv-close:hover { background: rgba(239, 68, 68, 0.25); color: #ffffff; }
    .preview-inv-body {
      flex: 1 1 auto; overflow-y: auto; background: #f8fafc;
    }
    @media (max-width: 604px) {
      .preview-hud-mock #menubutton { top: 96px; left: 10px; }
      .preview-hud-mock .currency-hud-anchor { top: 96px !important; }
      .preview-hud-mock .quickaccess-buttons { top: 146px !important; left: 10px !important; }
      .preview-hud-mock .rare-drop-banner-wrap { top: 92px; }
      .preview-inv-window {
        top: 102px; width: calc(100vw - 16px); height: calc(100vh - 118px);
      }
      .preview-test-status { display: none; }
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
    .preview-userarea-window {
      max-width: 1240px; margin: 0 auto; border-radius: 14px; overflow: hidden;
      border: 1px solid var(--pixelstates-border, var(--border-seperator-color, #cbd5e1));
      background: var(--pixelstates-surface, var(--control-bg, #ffffff));
      color: var(--pixelstates-text, var(--control-txt-color, #111827));
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.35);
    }
    .preview-userarea-body { padding: 16px; }
    .preview-theme-select {
      border: 1px solid #334155; background: #1e293b; color: #e2e8f0;
      border-radius: 6px; padding: 5px 8px; font-size: 12px; font-weight: 600; cursor: pointer;
    }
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
  const { pathname, searchParams } = urlObj;

  if (pathname === '/' || pathname === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(INDEX_HTML);
    return;
  }

  if (pathname.startsWith('/preview/') && pathname.endsWith('.js')) {
    const safeFile = path.basename(pathname);
    const file = path.join(rootDir, 'preview-tmp', safeFile);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      fs.createReadStream(file).pipe(res);
      return;
    }
  }

  if (pathname.startsWith('/styles/') && pathname.endsWith('.css')) {
    const safeFile = path.basename(pathname);
    const file = path.join(rootDir, 'src', 'styles', safeFile);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
      fs.createReadStream(file).pipe(res);
      return;
    }
  }

  if (pathname === '/api/notifications') {
    sendJson(res, 200, []);
    return;
  }

  // Test-mode helper: add gold
  if (pathname === '/api/preview/add-coins' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const amount = Math.max(1, Math.min(10000, Math.floor(Number(body.amount) || 500)));
    state.userCoins = Number((state.userCoins + amount).toFixed(2));
    sendJson(res, 200, { ok: true, balance: state.userCoins });
    return;
  }

  // Economy APIs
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

  // Inventory, Chests, Boosters & Marketplace APIs (using real shared domain logic)
  if (pathname === '/api/factions/inventory/me') {
    sendJson(res, 200, getInventoryPayload());
    return;
  }

  if (pathname === '/api/factions/shop/buy-item' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const item = ITEM_CATALOG[String(body.itemId || '')];
    const quantity = Math.floor(Number(body.quantity ?? 1));
    if (!item || !item.purchasableInShop || !Number.isFinite(item.shopPrice)) {
      sendJson(res, 400, { error: 'Bu eşya mağazada satılmıyor.' });
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      sendJson(res, 400, { error: 'Geçersiz adet.' });
      return;
    }
    const cost = item.shopPrice * quantity;
    if (state.userCoins < cost) {
      sendJson(res, 400, { error: 'Yetersiz bakiye.' });
      return;
    }
    state.userCoins = Number((state.userCoins - cost).toFixed(2));
    state.inventory[item.id] = (state.inventory[item.id] || 0) + quantity;
    sendJson(res, 200, {
      ok: true,
      itemId: item.id,
      quantity,
      ownedQuantity: state.inventory[item.id],
      balance: state.userCoins,
    });
    return;
  }

  if (pathname === '/api/factions/inventory/open-chest' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const chest = CHEST_DEFINITIONS[String(body.chestId || '')];
    if (!chest) {
      sendJson(res, 400, { error: 'Geçersiz sandık.' });
      return;
    }
    if ((state.inventory[chest.id] || 0) < 1) {
      sendJson(res, 400, { error: 'Envanterinde bu sandıktan kalmadı.' });
      return;
    }
    state.inventory[chest.id] -= 1;
    const rollBps = crypto.randomInt(0, 10000);
    const drop = rollChestDrop(chest, rollBps);

    if (drop.rewardType === 'coins' && drop.coins > 0) {
      state.userCoins = Number((state.userCoins + drop.coins).toFixed(2));
    } else if (drop.rewardType === 'item' && drop.itemId && drop.quantity > 0) {
      state.inventory[drop.itemId] = (state.inventory[drop.itemId] || 0) + drop.quantity;
    }

    let rareAnnouncement = null;
    if (isRareProfitableDrop(chest, drop)) {
      rareAnnouncement = {
        id: state.nextAnnouncementId++,
        playerName: state.userName,
        chestId: chest.id,
        chestName: chest.name,
        chestNameTr: chest.nameTr,
        itemName: drop.label,
        itemNameTr: drop.labelTr,
        chance: drop.chance,
        announcedAt: Date.now(),
      };
      state.rareAnnouncements.push(rareAnnouncement);
      if (state.rareAnnouncements.length > 25) state.rareAnnouncements.shift();
    }

    sendJson(res, 200, {
      ok: true,
      chestId: chest.id,
      drop,
      balance: state.userCoins,
      remainingChests: state.inventory[chest.id] || 0,
      rareAnnouncement,
    });
    return;
  }

  if (pathname === '/api/factions/inventory/use-item' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const item = ITEM_CATALOG[String(body.itemId || '')];
    if (!item || !item.usable) {
      sendJson(res, 400, { error: 'Bu eşya kullanılamaz.' });
      return;
    }
    if ((state.inventory[item.id] || 0) < 1) {
      sendJson(res, 400, { error: 'Envanterinde bu eşyadan yok.' });
      return;
    }
    const now = Date.now();
    if (item.id === 'boost_cd_10_1h') {
      const check = evaluateCdBoostActivation({
        currentExpiresAt: state.cdBoostExpires,
        nowMs: now,
      });
      if (!check.ok) {
        sendJson(res, 400, { error: 'Zaten aktif bir %10 CD düşürücün bulunuyor.' });
        return;
      }
      state.inventory[item.id] -= 1;
      state.cdBoostExpires = check.newExpiresAt.toISOString();
      sendJson(res, 200, { ok: true, cdBoostExpires: state.cdBoostExpires });
      return;
    }
    if (item.id === 'boost_brush_13_1h') {
      const check = evaluateBrush13Activation({
        currentExpiresAt: state.brush13Expires,
        nowMs: now,
      });
      state.inventory[item.id] -= 1;
      state.brush13Expires = check.newExpiresAt.toISOString();
      sendJson(res, 200, { ok: true, brush13Expires: state.brush13Expires });
      return;
    }
    if (item.vipShopId) {
      const vipRes = evaluateVipShopPurchase({
        itemId: item.vipShopId,
        userBalance: 999999,
        currentVipTier: state.vipTier,
        currentVipExpires: state.vipExpiresAt,
        nowMs: now,
      });
      if (!vipRes.ok) {
        sendJson(res, 400, { error: vipRes.error });
        return;
      }
      state.inventory[item.id] -= 1;
      state.vipTier = vipRes.newVipTier;
      state.vipExpiresAt = vipRes.newExpiresAt.toISOString();
      sendJson(res, 200, { ok: true, vipTier: state.vipTier, vipExpiresAt: state.vipExpiresAt });
      return;
    }
    sendJson(res, 400, { error: 'Desteklenmeyen eşya.' });
    return;
  }

  if (pathname === '/api/factions/marketplace/listings') {
    const filterItemId = searchParams.get('itemId') || '';
    const sort = searchParams.get('sort') || 'newest';
    let marketRows = state.listings.filter((l) => l.sellerId !== state.userId);
    if (filterItemId && ITEM_CATALOG[filterItemId]) {
      marketRows = marketRows.filter((l) => l.itemId === filterItemId);
    }
    const formatted = marketRows.map(formatListing);
    if (sort === 'price_asc') formatted.sort((a, b) => a.totalPrice - b.totalPrice);
    else if (sort === 'price_desc') formatted.sort((a, b) => b.totalPrice - a.totalPrice);
    else if (sort === 'unit_asc') formatted.sort((a, b) => a.unitPrice - b.unitPrice);
    else formatted.sort((a, b) => b.id - a.id);

    const myListings = state.listings
      .filter((l) => l.sellerId === state.userId)
      .sort((a, b) => b.id - a.id)
      .map(formatListing);

    sendJson(res, 200, { listings: formatted, myListings });
    return;
  }

  if (pathname === '/api/factions/marketplace/list' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const itemId = String(body.itemId || '');
    const quantity = Math.floor(Number(body.quantity || 0));
    const totalPrice = Math.floor(Number(body.totalPrice || 0));
    const check = validateMarketplaceListing({
      itemId,
      quantity,
      totalPrice,
      ownedQuantity: state.inventory[itemId] || 0,
    });
    if (!check.ok) {
      sendJson(res, 400, { error: check.error });
      return;
    }
    state.inventory[itemId] -= quantity;
    const created = {
      id: state.nextListingId++,
      sellerId: state.userId,
      sellerName: state.userName,
      itemId,
      quantity,
      totalPrice,
      createdAt: new Date().toISOString(),
    };
    state.listings.unshift(created);
    sendJson(res, 200, { ok: true, listing: formatListing(created) });
    return;
  }

  if (pathname === '/api/factions/marketplace/buy' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const listingId = Number(body.listingId);
    const idx = state.listings.findIndex((l) => l.id === listingId);
    const listing = idx >= 0 ? state.listings[idx] : null;
    const check = validateMarketplacePurchase({
      listing: listing ? { ...listing, status: 'active' } : null,
      buyerId: state.userId,
      buyerBalance: state.userCoins,
    });
    if (!check.ok) {
      sendJson(res, 400, { error: check.error });
      return;
    }
    state.userCoins = Number((state.userCoins - listing.totalPrice).toFixed(2));
    state.inventory[listing.itemId] = (state.inventory[listing.itemId] || 0) + listing.quantity;
    state.listings.splice(idx, 1);
    sendJson(res, 200, { ok: true, balance: state.userCoins });
    return;
  }

  if (pathname === '/api/factions/marketplace/cancel' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const listingId = Number(body.listingId);
    const idx = state.listings.findIndex((l) => l.id === listingId && l.sellerId === state.userId);
    if (idx < 0) {
      sendJson(res, 404, { error: 'İlan bulunamadı.' });
      return;
    }
    const [removed] = state.listings.splice(idx, 1);
    state.inventory[removed.itemId] = (state.inventory[removed.itemId] || 0) + removed.quantity;
    sendJson(res, 200, { ok: true });
    return;
  }

  if (pathname === '/api/factions/announcements/rare-drops') {
    const sinceId = Number(searchParams.get('sinceId') || 0);
    const list = sinceId > 0
      ? state.rareAnnouncements.filter((a) => a.id > sinceId)
      : state.rareAnnouncements.slice(-1);
    sendJson(res, 200, { announcements: list });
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

  if (pathname === '/api/preview/set-faction-mode' && req.method === 'POST') {
    const body = await readJsonBody(req);
    state.hasFaction = Boolean(body.hasFaction);
    sendJson(res, 200, { ok: true, hasFaction: state.hasFaction });
    return;
  }

  if (pathname === '/api/factions/mine') {
    sendJson(res, 200, { factions: state.hasFaction ? [MY_FACTION] : [] });
    return;
  }

  if (pathname === '/api/factions/my') {
    sendJson(res, 200, { faction: state.hasFaction ? MY_FACTION : null });
    return;
  }

  if (pathname === '/api/factions/naps/status') {
    sendJson(res, 200, { enabled: true });
    return;
  }

  if (pathname === '/api/factions/wars/status') {
    sendJson(res, 200, { enabled: true });
    return;
  }

  if (pathname === '/api/factions/diplomatic-news') {
    sendJson(res, 200, {
      news: [
        {
          id: 'news-1',
          kind: 'union',
          headline: 'Avrasya Birliği yeni savunma paktını onayladı',
          summary: 'Anadolu İmparatorluğu ve Akdeniz Konfederasyonu ortak piksel koruma anlaşması imzaladı.',
          createdAt: new Date(Date.now() - 1800_000).toISOString(),
        },
        {
          id: 'news-2',
          kind: 'war',
          headline: 'Kuzey sınırında çatışma başladı',
          summary: 'Bozkır Kurtları ile Akdeniz Savunma Koalisyonu arasında aktif savaş ilan edildi.',
          createdAt: new Date(Date.now() - 5400_000).toISOString(),
        },
      ],
    });
    return;
  }

  if (pathname === '/api/factions/diplomacy/active-wars') {
    sendJson(res, 200, {
      wars: [
        {
          id: 901,
          factionA: 10,
          tagA: 'AND',
          nameA: 'Anadolu İmparatorluğu',
          factionB: 14,
          tagB: 'BZK',
          nameB: 'Bozkır Kurtları',
          startedAt: new Date(Date.now() - 3600_000).toISOString(),
        },
      ],
    });
    return;
  }

  if (pathname === '/api/factions/diplomacy/war-calls') {
    sendJson(res, 200, { calls: [] });
    return;
  }

  if (pathname === '/api/factions/diplomacy/coalition-peace') {
    sendJson(res, 200, { proposals: [] });
    return;
  }

  if (pathname === '/api/factions/configs/active') {
    sendJson(res, 200, { config: null });
    return;
  }

  if (pathname === '/api/factions/my/member-stats' || pathname === '/api/factions/members') {
    sendJson(res, 200, {
      members: state.hasFaction ? [
        { id: 101, name: 'MustafaTR', role: 'owner', today: 3420, total: 184200, taxExempt: false },
        { id: 102, name: 'KaanPasha', role: 'leader', today: 2890, total: 162400, taxExempt: false },
        { id: 103, name: 'ZeynepArt', role: 'officer', today: 1940, total: 98500, taxExempt: true },
      ] : [],
    });
    return;
  }

  if (pathname === '/api/factions/applications') {
    sendJson(res, 200, { applications: [] });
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
    sendJson(res, 200, {
      factions: state.hasFaction ? [{ id: MY_FACTION.id, name: MY_FACTION.name, tag: MY_FACTION.tag, role: 'owner' }] : [],
    });
    return;
  }

  if (pathname === '/api/factions/alliances/requests/mine' || pathname === '/api/factions/alliances/requests') {
    sendJson(res, 200, { requests: [] });
    return;
  }

  if (pathname === '/api/factions/alliances/invites/mine') {
    sendJson(res, 200, { invites: [] });
    return;
  }

  if (/^\/api\/factions\/alliances\/\d+\/stats$/.test(pathname)) {
    sendJson(res, 200, { totalPixels: 6840000, todayPixels: 112400, members: 4 });
    return;
  }

  if (/^\/api\/factions\/\d+\/naps\/mine$/.test(pathname)) {
    sendJson(res, 200, { naps: [] });
    return;
  }

  if (/^\/api\/factions\/\d+\/diplomacy$/.test(pathname)) {
    sendJson(res, 200, {
      wars: state.hasFaction ? [
        {
          id: 901,
          factionA: 10,
          tagA: 'AND',
          nameA: 'Anadolu İmparatorluğu',
          factionB: 14,
          tagB: 'BZK',
          nameB: 'Bozkır Kurtları',
        },
      ] : [],
      treaties: [],
      alliances: state.hasFaction ? [ALLIANCES[0]] : [],
    });
    return;
  }

  if (/^\/api\/factions\/\d+\/templates$/.test(pathname)) {
    sendJson(res, 200, { templates: [] });
    return;
  }

  if (pathname === '/api/factions/list' || pathname === '/api/factions') {
    sendJson(res, 200, {
      factions: [
        { id: 10, name: 'Anadolu İmparatorluğu', tag: 'AND', memberCount: 64, totalPixels: 2940500, todayPixels: 42800 },
        { id: 11, name: 'Akdeniz Konfederasyonu', tag: 'AKD', memberCount: 41, totalPixels: 1820400, todayPixels: 28100 },
        { id: 14, name: 'Bozkır Kurtları', tag: 'BZK', memberCount: 28, totalPixels: 1210300, todayPixels: 19400 },
      ],
    });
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
    const now = Date.now();
    sendJson(res, 200, {
      id: state.userId,
      name: state.userName,
      coinBalance: state.userCoins,
      vipTier: state.vipTier,
      vipExpires: state.vipExpiresAt,
      cdBoostExpires: isBoostActive(state.cdBoostExpires, now) ? state.cdBoostExpires : null,
      brush13Expires: isBoostActive(state.brush13Expires, now) ? state.brush13Expires : null,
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
