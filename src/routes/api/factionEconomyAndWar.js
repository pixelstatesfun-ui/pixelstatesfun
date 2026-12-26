/*
 * Economy, Treasury, Active Wars Progress, War Territories Glow,
 * Call Allies, Union War Escalation, and Coalition-Wide Peace routes.
 * Mounted inside /api/factions router.
 */

import express from 'express';
import pool from '../../data/sql/mariadb.js';
import redis from '../../data/redis/client.js';
import canvases from '../../core/canvases.js';
import socketEvents from '../../socket/socketEvents.js';
import { FACTION_NAPS_ENABLED } from '../../core/config.js';
import { encodePeaceAgreementEvent } from '../../utils/peaceAgreement.js';
import {
  reconcileUserVipCooldownAllCanvases,
} from '../../core/CooldownManager.js';
import {
  ensureEconomyAndWarSchema,
  getUtcDateString,
  settleDailyEconomyDues,
  debitUserCoins,
  creditUserCoins,
  creditFactionCoins,
  debitUnionCoins,
  creditUnionCoins,
  getSystemTreasuryForUpdate,
  debitSystemTreasury,
  getSystemTreasurySnapshot,
  recordLedgerEntry,
  invalidateWarGraphCache,
  settleInactiveWars,
  getActiveCombatZonesForFaction,
  getUserVipStatusSnapshot,
  grantTemporaryVipInTransaction,
} from '../../core/economy.js';
import { evaluateWarInactivity } from '../../utils/warInactivityRules.js';
import {
  isSystemTreasuryAdmin,
  validateSystemTreasuryWithdrawal,
} from '../../utils/systemTreasury.js';
import {
  USER_FACTION_FLAGS,
} from '../../core/constants.js';
import {
  COST_UNION_WAR_APPROVAL,
  DEFAULT_FACTION_TAX_PERCENT,
  FACTION_LEADER_DAILY_SEIZE_PERCENT,
  MAX_FACTION_WEALTH_TAX_PERCENT,
  PIXELS_PER_COIN,
  VIP_SHOP_ITEMS,
  clampFactionTaxRate,
  clampFactionWealthTaxRate,
  clampTributeAmount,
  calculateFactionLeaderSeizure,
  calculateUnionLeaderSeizure,
  calculateWarProgress,
  getMaxFactionTaxRateForRank,
  getVipShopItem,
  normalizeUtcDateKey,
  resolveEffectiveFactionTaxRate,
  resolveEffectiveFactionWealthTaxRate,
} from '../../utils/economyRules.js';
import {
  getEffectiveDiplomaticCost,
  getEffectiveFactionMaxTaxRate,
  getEffectiveFactionMaxWealthTaxRate,
  getLocalizedFactionRankTitle,
} from '../../utils/factionGovernance.js';
import {
  evaluateCoalitionPeaceVotes,
  normalizeTreatyTerms,
} from '../../utils/diplomacyRules.js';
import { parseMusicUrl } from '../../utils/musicRules.js';
import { classifyWarSideFactions } from '../../utils/warTerritoryMask.js';
import { computeControlledTerritoryMask } from '../../core/warTerritoryMaskServer.js';
import { createTtlSingleFlightCache } from '../../utils/serverPerf.js';
import inventoryAndMarketRouter from './inventoryAndMarket.js';
import blackjackRouter from './blackjack.js';
import rouletteRouter from './roulette.js';
import announcementsRouter from './announcements.js';
import profileShowcaseRouter from './profileShowcase.js';
import patreonRouter from './patreon.js';

const router = express.Router();
const publicEconomyLeaderboardCache = createTtlSingleFlightCache({ ttlMs: 20_000, maxEntries: 4 });
const publicActiveWarsCache = createTtlSingleFlightCache({ ttlMs: 5_000, maxEntries: 4 });
const warTopologyCache = createTtlSingleFlightCache({ ttlMs: 5_000, maxEntries: 4 });
router.use('/', inventoryAndMarketRouter);
router.use('/', blackjackRouter);
router.use('/', rouletteRouter);
router.use('/', announcementsRouter);
router.use('/', profileShowcaseRouter);
router.use('/', patreonRouter);

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function failIf(cond, status, message) {
  if (cond) throw httpError(status, message);
}

function parseId(val, field = 'id') {
  const id = Number(val);
  failIf(!Number.isSafeInteger(id) || id <= 0, 400, `Invalid identifier: ${field}.`);
  return id;
}

function ensureAuth(req, res, next) {
  if (!req.user) {
    next(httpError(401, 'You must be logged in to perform this action.'));
    return;
  }
  next();
}

async function runTx(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function getMemberRole(conn, userId, factionId) {
  const rows = await conn.query(
    'SELECT f.ownerId, uf.`role`, uf.permissions '
    + 'FROM Factions f LEFT JOIN UserFactions uf ON uf.fid = f.id AND uf.uid = ? '
    + 'WHERE f.id = ? LIMIT 1',
    [userId, factionId],
  );
  if (!rows.length) return null;
  const row = rows[0];
  if (Number(row.ownerId) === Number(userId)) {
    return { role: 'owner', isLeader: true, permissions: row.permissions };
  }
  if (!row.role) return null;
  const role = String(row.role);
  return {
    role,
    isLeader: role === 'owner' || role === 'leader',
    permissions: row.permissions,
  };
}

function parsePerms(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function notifyFactionLeaders(conn, factionId, senderUser, message) {
  const leaders = await conn.query(
    'SELECT DISTINCT u.id FROM Users u '
    + 'INNER JOIN Factions f ON f.id = ? '
    + 'LEFT JOIN UserFactions uf ON uf.fid = f.id AND uf.uid = u.id '
    + 'WHERE u.id = f.ownerId OR uf.`role` IN (\'owner\', \'leader\')',
    [factionId],
  );
  const recipientIds = leaders
    .map((r) => Number(r.id))
    .filter((id) => id > 0 && id !== Number(senderUser?.id || 0));
  if (!recipientIds.length) return;
  const values = recipientIds.flatMap((uid) => [
    uid,
    senderUser?.id || 0,
    senderUser?.name || 'Diplomacy',
    senderUser?.userlvl || 0,
    String(message).slice(0, 500),
  ]);
  const placeholders = recipientIds.map(() => '(?, ?, ?, ?, ?)').join(', ');
  await conn.query(
    'INSERT INTO UserNotifications (uid, senderUid, senderName, senderUserlvl, message) VALUES '
    + placeholders,
    values,
  ).catch(() => {});
}

// ---------------------------------------------------------------------------
// 1. ECONOMY ENDPOINTS
// ---------------------------------------------------------------------------

router.get('/economy/me', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  await settleDailyEconomyDues();
  const uid = Number(req.user.id);
  const today = getUtcDateString();

  const isTreasuryAdmin = isSystemTreasuryAdmin(uid);
  const [uRows, vipStatus, myFactionRows, ledgerRows, systemTreasury] = await Promise.all([
    pool.query(
      'SELECT balance, dailyEarned, pixelProgress, '
      + 'DATE_FORMAT(lastEarnedDate, \'%Y-%m-%d\') AS lastEarnedDate '
      + 'FROM UserEconomy WHERE userId = ?',
      [uid],
    ),
    getUserVipStatusSnapshot(uid),
    pool.query(
      'SELECT f.id, f.tag, f.title AS name, f.ownerId, f.rankCode, f.memberCount, '
      + 'f.culture, f.ideology, f.subIdeology, f.governmentType, '
      + 'rt.title AS rankTitle, uf.`role` '
      + 'FROM UserFactions uf INNER JOIN Factions f ON f.id = uf.fid '
      + 'LEFT JOIN FactionRankThresholds rt ON rt.rankCode = f.rankCode '
      + 'WHERE uf.uid = ? LIMIT 1',
      [uid],
    ),
    pool.query(
      'SELECT id, entityType, entityId, amount, kind, note, createdAt '
      + 'FROM EconomyLedger WHERE entityType = \'user\' AND entityId = ? '
      + 'ORDER BY id DESC LIMIT 15',
      [uid],
    ),
    isTreasuryAdmin ? getSystemTreasurySnapshot() : Promise.resolve(null),
  ]);

  const userBal = Number(uRows[0]?.balance || 0);
  const pixelProgress = Math.max(0, Number(uRows[0]?.pixelProgress || 0));
  const lastDate = normalizeUtcDateKey(uRows[0]?.lastEarnedDate);
  const dailyEarned = lastDate === today ? Number(uRows[0]?.dailyEarned || 0) : 0;

  let factionEconomy = null;
  let unionEconomy = null;

  if (myFactionRows.length) {
    const mf = myFactionRows[0];
    const fid = Number(mf.id);
    const isFactionLeader = Number(mf.ownerId) === uid || mf.role === 'owner' || mf.role === 'leader';
    const baseMaxTax = getMaxFactionTaxRateForRank(mf.rankCode, mf.memberCount);
    const maxTaxRate = getEffectiveFactionMaxTaxRate({
      baseMaxTaxRate: baseMaxTax,
      ideology: mf.ideology,
      governmentType: mf.governmentType,
    });
    const maxWealthTaxRate = getEffectiveFactionMaxWealthTaxRate({
      baseMaxWealthTaxRate: MAX_FACTION_WEALTH_TAX_PERCENT,
      ideology: mf.ideology,
      governmentType: mf.governmentType,
    });

    const [feRows, meRows, unionRows, tributesOut, tributesIn] = await Promise.all([
      pool.query(
        'SELECT balance, taxRate, wealthTaxRate, '
        + 'DATE_FORMAT(lastLeaderSeizeDate, \'%Y-%m-%d\') AS lastLeaderSeizeDate '
        + 'FROM FactionEconomy WHERE factionId = ?',
        [fid],
      ),
      pool.query(
        'SELECT taxExempt, dailyTaxPaid, DATE_FORMAT(lastTaxDate, \'%Y-%m-%d\') AS lastTaxDate, '
        + 'dailyWealthTaxPaid, DATE_FORMAT(lastWealthTaxDate, \'%Y-%m-%d\') AS lastWealthTaxDate '
        + 'FROM FactionMemberEconomy WHERE factionId = ? AND userId = ?',
        [fid, uid],
      ),
      pool.query(
        'SELECT a.id, a.name, a.tag, a.founderFactionId '
        + 'FROM FactionAllianceMembers am INNER JOIN FactionAlliances a ON a.id = am.allianceId '
        + 'WHERE am.factionId = ? AND a.status = \'active\' AND a.allianceType = \'union\' LIMIT 1',
        [fid],
      ),
      pool.query(
        'SELECT t.id, t.dailyAmount, f.tag, f.title AS name '
        + 'FROM FactionTributes t INNER JOIN Factions f ON f.id = t.receiverFactionId '
        + 'WHERE t.payerFactionId = ? AND t.active = 1',
        [fid],
      ),
      pool.query(
        'SELECT t.id, t.dailyAmount, f.tag, f.title AS name '
        + 'FROM FactionTributes t INNER JOIN Factions f ON f.id = t.payerFactionId '
        + 'WHERE t.receiverFactionId = ? AND t.active = 1',
        [fid],
      ),
    ]);

    const fBal = Number(feRows[0]?.balance || 0);
    const fTax = resolveEffectiveFactionTaxRate(feRows[0]?.taxRate, maxTaxRate);
    const fWealthTax = resolveEffectiveFactionWealthTaxRate(feRows[0]?.wealthTaxRate, maxWealthTaxRate);
    const fLastSeize = normalizeUtcDateKey(feRows[0]?.lastLeaderSeizeDate);
    const seizeEval = calculateFactionLeaderSeizure({
      treasuryBalance: fBal,
      lastSeizeDate: fLastSeize,
      todayDate: today,
    });

    factionEconomy = {
      factionId: fid,
      tag: mf.tag,
      name: mf.name,
      culture: mf.culture || 'european',
      ideology: mf.ideology || 'monarchism',
      subIdeology: mf.subIdeology || 'feudal_monarchy',
      governmentType: mf.governmentType || 'monarchy',
      rankCode: mf.rankCode || 'chiefdom',
      rankTitle: getLocalizedFactionRankTitle(mf.culture, mf.rankCode, mf.rankTitle || 'Chiefdom'),
      balance: fBal,
      taxRate: fTax,
      maxTaxRate,
      wealthTaxRate: fWealthTax,
      maxWealthTaxRate,
      seizePercent: FACTION_LEADER_DAILY_SEIZE_PERCENT,
      isLeader: isFactionLeader,
      myTaxExempt: Boolean(Number(meRows[0]?.taxExempt)),
      myDailyTaxPaid: (normalizeUtcDateKey(meRows[0]?.lastTaxDate) === today)
        ? Number(meRows[0]?.dailyTaxPaid || 0)
        : 0,
      myDailyWealthTaxPaid: (normalizeUtcDateKey(meRows[0]?.lastWealthTaxDate) === today)
        ? Number(meRows[0]?.dailyWealthTaxPaid || 0)
        : 0,
      canSeizeToday: isFactionLeader && seizeEval.allowed,
      seizeAmount: seizeEval.amount,
      seizeReason: seizeEval.reason,
      tributesPaying: tributesOut.map((r) => ({
        id: Number(r.id),
        dailyAmount: Number(r.dailyAmount),
        tag: r.tag,
        name: r.name,
      })),
      tributesReceiving: tributesIn.map((r) => ({
        id: Number(r.id),
        dailyAmount: Number(r.dailyAmount),
        tag: r.tag,
        name: r.name,
      })),
    };

    if (unionRows.length) {
      const un = unionRows[0];
      const uId = Number(un.id);
      const isUnionLeader = Number(un.founderFactionId) === fid && isFactionLeader;
      const ueRows = await pool.query(
        'SELECT balance, dailyTaxPool, DATE_FORMAT(lastDuesDate, \'%Y-%m-%d\') AS lastDuesDate, '
        + 'DATE_FORMAT(lastLeaderSeizeDate, \'%Y-%m-%d\') AS lastLeaderSeizeDate '
        + 'FROM UnionEconomy WHERE allianceId = ?',
        [uId],
      );
      const uBal = Number(ueRows[0]?.balance || 0);
      const lastDuesDate = normalizeUtcDateKey(ueRows[0]?.lastDuesDate);
      const dailyDuesToday = lastDuesDate === today ? Number(ueRows[0]?.dailyTaxPool || 0) : 0;
      const uLastSeize = normalizeUtcDateKey(ueRows[0]?.lastLeaderSeizeDate);
      const uSeize = calculateUnionLeaderSeizure({
        dailyDuesCollectedToday: dailyDuesToday,
        unionBalance: uBal,
        lastDuesDate,
        lastSeizeDate: uLastSeize,
        todayDate: today,
      });

      unionEconomy = {
        allianceId: uId,
        name: un.name,
        tag: un.tag || null,
        balance: uBal,
        dailyDuesToday,
        isUnionLeader,
        canSeizeToday: isUnionLeader && uSeize.allowed,
        seizeAmount: uSeize.amount,
        seizeReason: uSeize.reason,
      };
    }
  }

  res.json({
    balance: userBal,
    dailyEarned,
    pixelProgress,
    pixelsPerCoin: PIXELS_PER_COIN,
    vip: vipStatus,
    shopItems: VIP_SHOP_ITEMS,
    faction: factionEconomy,
    union: unionEconomy,
    isSystemTreasuryAdmin: isTreasuryAdmin,
    systemTreasury: isTreasuryAdmin ? systemTreasury : null,
    ledger: ledgerRows.map((r) => ({
      id: Number(r.id),
      amount: Number(r.amount),
      kind: r.kind,
      note: r.note,
      createdAt: r.createdAt,
    })),
  });
});

// Admin-only (#108) System Treasury vault inspection (balance, totals & recent ledger)
router.get('/economy/system-treasury', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  failIf(
    !isSystemTreasuryAdmin(uid),
    403,
    'Only the System Treasury administrator can access this vault.',
  );
  const [systemTreasury, ledgerRows] = await Promise.all([
    getSystemTreasurySnapshot(),
    pool.query(
      'SELECT id, actorUserId, amount, kind, note, createdAt '
      + 'FROM EconomyLedger WHERE entityType = \'system\' AND entityId = 1 '
      + 'ORDER BY id DESC LIMIT 20',
    ),
  ]);
  res.json({
    systemTreasury,
    ledger: ledgerRows.map((r) => ({
      id: Number(r.id),
      actorUserId: r.actorUserId ? Number(r.actorUserId) : null,
      amount: Number(r.amount),
      kind: r.kind,
      note: r.note,
      createdAt: r.createdAt,
    })),
  });
});

// Admin-only (#108) withdrawal from System Treasury to personal wallet
router.post('/economy/system-treasury/withdraw', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  failIf(
    !isSystemTreasuryAdmin(uid),
    403,
    'Only the System Treasury administrator can withdraw from the vault.',
  );
  const rawAmount = Number(req.body?.amount);
  failIf(
    !Number.isSafeInteger(rawAmount) || rawAmount < 1,
    400,
    'Enter a valid positive whole coin amount to withdraw.',
  );

  const out = await runTx(async (conn) => {
    // Canonical lock order: UserEconomy -> SystemTreasury
    await conn.query(
      'INSERT IGNORE INTO UserEconomy (userId, balance, dailyEarned) VALUES (?, 0, 0)',
      [uid],
    );
    await conn.query(
      'SELECT balance FROM UserEconomy WHERE userId = ? FOR UPDATE',
      [uid],
    );

    const treasury = await getSystemTreasuryForUpdate(conn);
    const check = validateSystemTreasuryWithdrawal({
      actorUserId: uid,
      amount: rawAmount,
      treasuryBalance: treasury.balance,
    });
    failIf(!check.ok, check.status, check.error);

    const debited = await debitSystemTreasury(
      conn,
      check.amount,
      'treasury_admin_withdraw',
      `Admin #${uid} (${req.user.name || 'Admin'}) withdrew ${check.amount} coins`,
      uid,
    );
    failIf(!debited, 409, 'Insufficient coins in System Treasury.');

    await creditUserCoins(
      conn,
      uid,
      check.amount,
      'treasury_admin_withdraw',
      `Withdrew ${check.amount} coins from System Treasury`,
      uid,
    );

    const [uRow] = await conn.query(
      'SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1',
      [uid],
    );
    const updatedTreasury = await getSystemTreasurySnapshot(conn);
    return {
      withdrawn: check.amount,
      balance: Number(uRow?.balance || 0),
      systemTreasury: updatedTreasury,
    };
  });

  res.json({ success: true, ...out });
});

// Public player coin balance lookup for player profile views (no PII)
router.get('/economy/player/:uid', async (req, res) => {
  await ensureEconomyAndWarSchema();
  const targetUid = parseId(req.params.uid, 'uid');
  const rows = await pool.query(
    'SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1',
    [targetUid],
  );
  res.json({
    uid: targetUid,
    coinBalance: Number(rows[0]?.balance || 0),
  });
});

// Wealth Rankings leaderboard (richest Factions, Unions, and Players)
router.get('/economy/leaderboard', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  await settleDailyEconomyDues();
  const payload = await publicEconomyLeaderboardCache.getOrLoad('leaderboard', async () => {
    const hiddenFlag = 0x01 << USER_FACTION_FLAGS.HIDDEN;

    const [factionRows, unionRows, playerRows] = await Promise.all([
      pool.query(
        'SELECT f.id, f.name AS slug, f.tag, f.title AS name, f.memberCount, f.rankCode, '
        + 'f.culture, f.ideology, f.governmentType, '
        + 'COALESCE(fe.balance, 0) AS balance, fe.taxRate AS taxRate, fe.wealthTaxRate AS wealthTaxRate '
        + 'FROM Factions f '
        + 'LEFT JOIN FactionEconomy fe ON fe.factionId = f.id '
        + 'ORDER BY COALESCE(fe.balance, 0) DESC, f.memberCount DESC, f.id ASC '
        + 'LIMIT 25',
      ),
      pool.query(
        'SELECT a.id, a.name, a.tag, COALESCE(ue.balance, 0) AS balance, '
        + '(SELECT COUNT(*) FROM FactionAllianceMembers am WHERE am.allianceId = a.id) AS memberCount '
        + 'FROM FactionAlliances a '
        + 'LEFT JOIN UnionEconomy ue ON ue.allianceId = a.id '
        + 'WHERE a.status = \'active\' AND a.allianceType = \'union\' '
        + 'ORDER BY COALESCE(ue.balance, 0) DESC, a.id ASC '
        + 'LIMIT 25',
      ),
      pool.query(
        'SELECT u.id, u.name, COALESCE(ue.balance, 0) AS balance, '
        + '(SELECT f.tag FROM UserFactions uf '
        + '  INNER JOIN Factions f ON f.id = uf.fid '
        + '  WHERE uf.uid = u.id AND (uf.flags & ?) = 0 '
        + '  ORDER BY uf.joined DESC LIMIT 1) AS factionTag '
        + 'FROM UserEconomy ue '
        + 'INNER JOIN Users u ON u.id = ue.userId '
        + 'ORDER BY COALESCE(ue.balance, 0) DESC, u.id ASC '
        + 'LIMIT 25',
        [hiddenFlag],
      ),
    ]);

    return {
      factions: factionRows.map((row) => {
        const baseMaxTax = getMaxFactionTaxRateForRank(row.rankCode, row.memberCount);
        const maxTaxRate = getEffectiveFactionMaxTaxRate({
          baseMaxTaxRate: baseMaxTax,
          ideology: row.ideology,
          governmentType: row.governmentType,
        });
        const maxWealthTaxRate = getEffectiveFactionMaxWealthTaxRate({
          baseMaxWealthTaxRate: MAX_FACTION_WEALTH_TAX_PERCENT,
          ideology: row.ideology,
          governmentType: row.governmentType,
        });
        return {
          id: Number(row.id),
          slug: row.slug || String(row.tag || '').toLowerCase(),
          tag: row.tag || '',
          name: row.name || row.tag || '',
          memberCount: Number(row.memberCount || 0),
          balance: Number(row.balance || 0),
          taxRate: resolveEffectiveFactionTaxRate(row.taxRate, maxTaxRate),
          wealthTaxRate: resolveEffectiveFactionWealthTaxRate(row.wealthTaxRate, maxWealthTaxRate),
          maxTaxRate,
        };
      }),
      unions: unionRows.map((row) => ({
        id: Number(row.id),
        name: row.name || '',
        tag: row.tag || null,
        memberCount: Number(row.memberCount || 0),
        balance: Number(row.balance || 0),
      })),
      players: playerRows.map((row) => ({
        id: Number(row.id),
        name: row.name || '',
        factionTag: row.factionTag || null,
        balance: Number(row.balance || 0),
      })),
    };
  });

  res.json(payload);
});

// Personal in-game VIP shop (1h PrinceVIP / KingVIP / EmperorVIP - no Discord required)
router.post('/economy/shop/buy-vip', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const itemId = String(req.body?.itemId || '').trim();
  const uid = Number(req.user.id);

  const item = getVipShopItem(itemId);
  failIf(!item, 400, 'Invalid shop item selected.');

  const out = await runTx(async (conn) => {
    const [uRow] = await conn.query(
      'SELECT id, vipTier, vipExpires FROM Users WHERE id = ? FOR UPDATE',
      [uid],
    );
    failIf(!uRow, 404, 'User account not found.');

    await conn.query(
      'INSERT IGNORE INTO UserEconomy (userId, balance, dailyEarned) VALUES (?, 0, 0)',
      [uid],
    );
    const [balRow] = await conn.query(
      'SELECT balance FROM UserEconomy WHERE userId = ? FOR UPDATE',
      [uid],
    );
    const currentBalance = Number(balRow?.balance || 0);
    failIf(
      currentBalance < item.cost,
      400,
      `Insufficient coins. You need ${item.cost} coins for ${item.name}.`,
    );

    // Grant temporary VIP while preserving any active underlying paid/monthly/permanent VIP
    const grantResult = await grantTemporaryVipInTransaction(conn, {
      userId: uid,
      currentVipTier: Number(uRow.vipTier || 0),
      currentVipExpires: uRow.vipExpires || null,
      grantTier: item.tier,
      durationMinutes: item.durationMinutes,
      nowMs: Date.now(),
    });
    failIf(!grantResult.ok, 400, grantResult.error);

    const debited = await debitUserCoins(
      conn,
      uid,
      item.cost,
      'vip_shop_purchase',
      `Purchased ${item.durationMinutes}m ${item.name}`,
      { toSystemTreasury: true },
    );
    failIf(!debited, 400, 'Insufficient coin balance.');

    const [updatedBal] = await conn.query(
      'SELECT balance FROM UserEconomy WHERE userId = ?',
      [uid],
    );
    return {
      balance: Number(updatedBal?.balance || 0),
      vipTier: grantResult.newVipTier,
      vipExpires: grantResult.newExpiresAt ? grantResult.newExpiresAt.toISOString() : null,
      extended: grantResult.extended,
      item,
    };
  });

  // Restore any parked background VIP stack debt before reloading the live session
  try {
    await reconcileUserVipCooldownAllCanvases(
      uid,
      out.vipTier,
      req.ip || null,
    );
  } catch {
    // Non-fatal cooldown reconciliation failure
  }

  // Immediately refresh live WebSocket session so cooldowns, brush size & badges update right away
  try {
    socketEvents.reloadUser(uid);
  } catch {
    // Non-fatal socket reload failure
  }

  res.json({ success: true, ...out });
});

router.post('/economy/donate', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const targetType = String(req.body?.targetType || '').toLowerCase();
  failIf(!['faction', 'union'].includes(targetType), 400, 'Choose faction or union to donate to.');
  const targetId = parseId(req.body?.targetId, 'targetId');
  const amount = Math.floor(Number(req.body?.amount) || 0);
  failIf(!Number.isSafeInteger(amount) || amount < 1 || amount > 1_000_000, 400, 'Enter a valid donation amount.');

  const uid = Number(req.user.id);
  const result = await runTx(async (conn) => {
    if (targetType === 'faction') {
      const mem = await getMemberRole(conn, uid, targetId);
      failIf(!mem, 403, 'You can only donate to your own faction.');
      const debited = await debitUserCoins(
        conn,
        uid,
        amount,
        'donation_out',
        `Donated to faction #${targetId}`,
        { toSystemTreasury: false },
      );
      failIf(!debited, 400, 'Insufficient coin balance.');
      await creditFactionCoins(conn, targetId, amount, 'donation_in', `Donation from ${req.user.name}`, uid);
    } else {
      const memberCheck = await conn.query(
        'SELECT a.id FROM FactionAlliances a '
        + 'INNER JOIN FactionAllianceMembers am ON am.allianceId = a.id '
        + 'INNER JOIN UserFactions uf ON uf.fid = am.factionId AND uf.uid = ? '
        + 'WHERE a.id = ? AND a.status = \'active\' AND a.allianceType = \'union\' LIMIT 1',
        [uid, targetId],
      );
      failIf(!memberCheck.length, 403, 'You can only donate to your own Union.');
      const debited = await debitUserCoins(
        conn,
        uid,
        amount,
        'donation_out',
        `Donated to Union #${targetId}`,
        { toSystemTreasury: false },
      );
      failIf(!debited, 400, 'Insufficient coin balance.');
      // isDailyDues = false -> donations can NEVER be seized or withdrawn!
      await creditUnionCoins(conn, targetId, amount, 'donation_in', `Donation from ${req.user.name}`, uid, false);
    }
    const [uRow] = await conn.query('SELECT balance FROM UserEconomy WHERE userId = ?', [uid]);
    return { balance: Number(uRow?.balance || 0) };
  });

  res.json({ success: true, balance: result.balance });
});

router.post('/economy/faction/:id/tax-config', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const factionId = parseId(req.params.id, 'factionId');
  const hasTaxRate = req.body?.taxRate !== undefined && req.body?.taxRate !== null && req.body?.taxRate !== '';
  const hasWealthTaxRate = req.body?.wealthTaxRate !== undefined
    && req.body?.wealthTaxRate !== null
    && req.body?.wealthTaxRate !== '';
  failIf(!hasTaxRate && !hasWealthTaxRate, 400, 'Provide an income tax rate or wealth tax rate to update.');

  const out = await runTx(async (conn) => {
    const mem = await getMemberRole(conn, req.user.id, factionId);
    failIf(!mem, 403, 'You do not belong to this faction.');
    const perms = parsePerms(mem.permissions);
    failIf(!mem.isLeader && !perms.manageConfigs, 403, 'Only leaders or config managers can set faction tax.');

    const [factionRow] = await conn.query(
      'SELECT f.rankCode, f.memberCount, f.culture, f.ideology, f.governmentType, rt.title AS rankTitle '
      + 'FROM Factions f '
      + 'LEFT JOIN FactionRankThresholds rt ON rt.rankCode = f.rankCode '
      + 'WHERE f.id = ? LIMIT 1',
      [factionId],
    );
    failIf(!factionRow, 404, 'Faction not found.');

    const isCommune = String(factionRow.governmentType || '').toLowerCase() === 'commune';
    const baseMaxTax = getMaxFactionTaxRateForRank(factionRow.rankCode, factionRow.memberCount);
    const maxTaxRate = getEffectiveFactionMaxTaxRate({
      baseMaxTaxRate: baseMaxTax,
      ideology: factionRow.ideology,
      governmentType: factionRow.governmentType,
    });
    const maxWealthTaxRate = getEffectiveFactionMaxWealthTaxRate({
      baseMaxWealthTaxRate: MAX_FACTION_WEALTH_TAX_PERCENT,
      ideology: factionRow.ideology,
      governmentType: factionRow.governmentType,
    });
    const rankTitle = getLocalizedFactionRankTitle(
      factionRow.culture,
      factionRow.rankCode,
      factionRow.rankTitle || 'Chiefdom',
    );

    if (isCommune) {
      const requestedIncome = hasTaxRate ? Number(req.body.taxRate) : 0;
      const requestedWealth = hasWealthTaxRate ? Number(req.body.wealthTaxRate) : 0;
      failIf(
        requestedIncome > 0 || requestedWealth > 0,
        403,
        'Commune governments cannot collect taxes (0% tax enforced).',
      );
    }

    await conn.query(
      'INSERT IGNORE INTO FactionEconomy (factionId, balance, taxRate, wealthTaxRate) VALUES (?, 0, ?, 0)',
      [factionId, Math.min(DEFAULT_FACTION_TAX_PERCENT, maxTaxRate)],
    );
    const [existing] = await conn.query(
      'SELECT taxRate, wealthTaxRate FROM FactionEconomy WHERE factionId = ? FOR UPDATE',
      [factionId],
    );

    let nextTaxRate = resolveEffectiveFactionTaxRate(existing?.taxRate, maxTaxRate);
    if (hasTaxRate) {
      const rawRate = Number(req.body.taxRate);
      failIf(
        !Number.isFinite(rawRate) || rawRate < 0 || rawRate > maxTaxRate,
        400,
        `Income tax rate for ${rankTitle} must be between 0% and ${maxTaxRate}%.`,
      );
      nextTaxRate = clampFactionTaxRate(rawRate, maxTaxRate);
    }

    let nextWealthTaxRate = resolveEffectiveFactionWealthTaxRate(existing?.wealthTaxRate, maxWealthTaxRate);
    if (hasWealthTaxRate) {
      const rawWealthRate = Number(req.body.wealthTaxRate);
      failIf(
        !Number.isFinite(rawWealthRate)
        || rawWealthRate < 0
        || rawWealthRate > maxWealthTaxRate,
        400,
        `Wealth tax rate must be between 0% and ${maxWealthTaxRate}%.`,
      );
      nextWealthTaxRate = clampFactionWealthTaxRate(rawWealthRate, maxWealthTaxRate);
    }

    await conn.query(
      'UPDATE FactionEconomy SET taxRate = ?, wealthTaxRate = ? WHERE factionId = ?',
      [nextTaxRate, nextWealthTaxRate, factionId],
    );

    return {
      taxRate: nextTaxRate,
      wealthTaxRate: nextWealthTaxRate,
      maxTaxRate,
      maxWealthTaxRate,
    };
  });
  res.json({ success: true, ...out });
});

router.post('/economy/faction/:id/member-tax-exempt', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const factionId = parseId(req.params.id, 'factionId');
  const memberUserId = parseId(req.body?.userId, 'userId');
  const taxExempt = Boolean(req.body?.taxExempt);

  await runTx(async (conn) => {
    const mem = await getMemberRole(conn, req.user.id, factionId);
    failIf(!mem, 403, 'You do not belong to this faction.');
    const perms = parsePerms(mem.permissions);
    failIf(!mem.isLeader && !perms.manageMembers, 403, 'Only leaders or member managers can set tax exemptions.');
    const targetMem = await conn.query(
      'SELECT uid FROM UserFactions WHERE fid = ? AND uid = ? LIMIT 1',
      [factionId, memberUserId],
    );
    failIf(!targetMem.length, 404, 'Member not found in this faction.');
    await conn.query(
      'INSERT INTO FactionMemberEconomy (factionId, userId, taxExempt) VALUES (?, ?, ?) '
      + 'ON DUPLICATE KEY UPDATE taxExempt = VALUES(taxExempt)',
      [factionId, memberUserId, taxExempt ? 1 : 0],
    );
  });
  res.json({ success: true, userId: memberUserId, taxExempt });
});

router.post('/economy/faction/:id/seize', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const factionId = parseId(req.params.id, 'factionId');
  const uid = Number(req.user.id);
  const today = getUtcDateString();
  const requestedAmount = req.body?.amount ?? null;

  const out = await runTx(async (conn) => {
    const mem = await getMemberRole(conn, uid, factionId);
    failIf(!mem || !mem.isLeader, 403, 'Only the Faction Leader can withdraw daily treasury funds.');
    await conn.query(
      'INSERT IGNORE INTO FactionEconomy (factionId, balance, taxRate) VALUES (?, 0, ?)',
      [factionId, DEFAULT_FACTION_TAX_PERCENT],
    );
    const [row] = await conn.query(
      'SELECT balance, DATE_FORMAT(lastLeaderSeizeDate, \'%Y-%m-%d\') AS lastLeaderSeizeDate '
      + 'FROM FactionEconomy WHERE factionId = ? FOR UPDATE',
      [factionId],
    );
    const evalRes = calculateFactionLeaderSeizure({
      treasuryBalance: Number(row?.balance || 0),
      lastSeizeDate: normalizeUtcDateKey(row?.lastLeaderSeizeDate),
      todayDate: today,
      requestedAmount,
    });
    failIf(!evalRes.allowed, 409, evalRes.reason);
    await conn.query(
      'UPDATE FactionEconomy SET balance = balance - ?, lastLeaderSeizeDate = ? WHERE factionId = ?',
      [evalRes.amount, today, factionId],
    );
    await recordLedgerEntry(conn, {
      entityType: 'faction',
      entityId: factionId,
      actorUserId: uid,
      amount: -evalRes.amount,
      kind: 'leader_seize',
      note: `Daily ${FACTION_LEADER_DAILY_SEIZE_PERCENT}% withdrawal by ${req.user.name}`,
    });
    await creditUserCoins(
      conn,
      uid,
      evalRes.amount,
      'faction_seize',
      `Daily ${FACTION_LEADER_DAILY_SEIZE_PERCENT}% withdrawal from faction #${factionId}`,
      uid,
    );
    return { seized: evalRes.amount };
  });

  res.json({ success: true, seized: out.seized });
});

router.post('/economy/union/:id/seize', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  await settleDailyEconomyDues();
  const allianceId = parseId(req.params.id, 'allianceId');
  const uid = Number(req.user.id);
  const today = getUtcDateString();

  const out = await runTx(async (conn) => {
    const [alliance] = await conn.query(
      'SELECT id, name, founderFactionId, allianceType FROM FactionAlliances '
      + 'WHERE id = ? AND status = \'active\' AND allianceType = \'union\' FOR UPDATE',
      [allianceId],
    );
    failIf(!alliance, 404, 'Active Union not found.');
    const mem = await getMemberRole(conn, uid, Number(alliance.founderFactionId));
    failIf(!mem || !mem.isLeader, 403, 'Only the Union Leader can seize today\'s Union dues revenue.');
    await conn.query(
      'INSERT IGNORE INTO UnionEconomy (allianceId, balance, dailyTaxPool) VALUES (?, 0, 0)',
      [allianceId],
    );
    const [uRow] = await conn.query(
      'SELECT balance, dailyTaxPool, DATE_FORMAT(lastDuesDate, \'%Y-%m-%d\') AS lastDuesDate, '
      + 'DATE_FORMAT(lastLeaderSeizeDate, \'%Y-%m-%d\') AS lastLeaderSeizeDate '
      + 'FROM UnionEconomy WHERE allianceId = ? FOR UPDATE',
      [allianceId],
    );
    const evalRes = calculateUnionLeaderSeizure({
      dailyDuesCollectedToday: Number(uRow?.dailyTaxPool || 0),
      unionBalance: Number(uRow?.balance || 0),
      lastDuesDate: normalizeUtcDateKey(uRow?.lastDuesDate),
      lastSeizeDate: normalizeUtcDateKey(uRow?.lastLeaderSeizeDate),
      todayDate: today,
    });
    failIf(!evalRes.allowed, 409, evalRes.reason);
    await conn.query(
      'UPDATE UnionEconomy SET balance = balance - ?, dailyTaxPool = GREATEST(0, dailyTaxPool - ?), '
      + 'lastLeaderSeizeDate = ? WHERE allianceId = ?',
      [evalRes.amount, evalRes.amount, today, allianceId],
    );
    await recordLedgerEntry(conn, {
      entityType: 'union',
      entityId: allianceId,
      actorUserId: uid,
      amount: -evalRes.amount,
      kind: 'union_leader_seize',
      note: `Daily dues revenue seized by ${req.user.name}`,
    });
    await creditUserCoins(
      conn,
      uid,
      evalRes.amount,
      'union_seize',
      `Daily Union dues revenue from ${alliance.name}`,
      uid,
    );
    return { seized: evalRes.amount };
  });

  res.json({ success: true, seized: out.seized });
});

// ---------------------------------------------------------------------------
// 2. ACTIVE WARS + WAR PROGRESS BAR (UNION & COALITION AWARE)
// ---------------------------------------------------------------------------

router.get('/diplomacy/active-wars', async (req, res) => {
  await ensureEconomyAndWarSchema();
  await settleInactiveWars().catch(() => {});

  const payload = await publicActiveWarsCache.getOrLoad('active-wars', async () => {
    const [warRows, progressRows, unionEscRows, coalitionRows, allianceMemberRows] = await Promise.all([
      pool.query(
        'SELECT l.id, l.factionA, l.factionB, l.createdAt, '
        + 'UNIX_TIMESTAMP(l.createdAt) AS createdUnix, '
        + 'UNIX_TIMESTAMP(NOW()) AS nowUnix, '
        + 'a.tag AS tagA, a.title AS nameA, a.flagUrl AS flagUrlA, CONCAT(ma.shortId, \':\', ma.extension) AS avatarIdA, '
        + 'b.tag AS tagB, b.title AS nameB, b.flagUrl AS flagUrlB, CONCAT(mb.shortId, \':\', mb.extension) AS avatarIdB '
        + 'FROM FactionDiplomacyLogs l '
        + 'INNER JOIN Factions a ON a.id = l.factionA '
        + 'INNER JOIN Factions b ON b.id = l.factionB '
        + 'LEFT JOIN Media ma ON ma.id = a.avatar '
        + 'LEFT JOIN Media mb ON mb.id = b.avatar '
        + 'WHERE l.eventType = \'war_declared\' '
        + 'AND NOT EXISTS (SELECT newer.id FROM FactionDiplomacyLogs newer '
        + 'WHERE newer.eventType IN (\'war_declared\', \'peace_treaty\') '
        + 'AND ((newer.factionA = l.factionA AND newer.factionB = l.factionB) '
        + 'OR (newer.factionA = l.factionB AND newer.factionB = l.factionA)) '
        + 'AND newer.id > l.id) '
        + 'ORDER BY l.createdAt DESC, l.id DESC',
      ),
      pool.query('SELECT warLogId, side, pixels, UNIX_TIMESTAMP(updatedAt) AS updatedUnix FROM WarZoneProgress'),
      pool.query(
        'SELECT uwe.warLogId, uwe.allianceId, uwe.side, a.name, a.tag, a.avatarFileName '
        + 'FROM UnionWarEscalations uwe '
        + 'INNER JOIN FactionAlliances a ON a.id = uwe.allianceId',
      ),
      pool.query(
        'SELECT id, name, tag, targetFactionId, founderFactionId, avatarFileName '
        + 'FROM FactionAlliances WHERE status = \'active\' AND allianceType = \'coalition\'',
      ),
      pool.query(
        'SELECT am.allianceId, am.factionId, a.allianceType, a.name, a.tag, a.avatarFileName '
        + 'FROM FactionAllianceMembers am INNER JOIN FactionAlliances a ON a.id = am.allianceId '
        + 'WHERE a.status = \'active\'',
      ),
    ]);

    const progressByWar = new Map();
    for (const p of progressRows) {
      const wid = Number(p.warLogId);
      if (!progressByWar.has(wid)) {
        progressByWar.set(wid, { attacker: 0, defender: 0, lastActivityMs: null });
      }
      const entry = progressByWar.get(wid);
      if (p.side === 'attacker') entry.attacker += Number(p.pixels || 0);
      else if (p.side === 'defender') entry.defender += Number(p.pixels || 0);
      if (p.updatedUnix !== null && p.updatedUnix !== undefined) {
        const uMs = Number(p.updatedUnix) * 1000;
        if (Number.isFinite(uMs) && (entry.lastActivityMs === null || uMs > entry.lastActivityMs)) {
          entry.lastActivityMs = uMs;
        }
      }
    }

    const unionEscByWar = new Map();
    for (const u of unionEscRows) {
      unionEscByWar.set(Number(u.warLogId), u);
    }

    // Map faction -> active coalitions it belongs to (against a specific target)
    const coalitionMembersMap = new Map();
    for (const row of allianceMemberRows) {
      if (row.allianceType === 'coalition') {
        const aid = Number(row.allianceId);
        if (!coalitionMembersMap.has(aid)) coalitionMembersMap.set(aid, new Set());
        coalitionMembersMap.get(aid).add(Number(row.factionId));
      }
    }

    const factionUnionsMap = new Map();
    for (const row of allianceMemberRows) {
      if (row.allianceType === 'union') {
        factionUnionsMap.set(Number(row.factionId), {
          id: Number(row.allianceId),
          name: row.name,
          tag: row.tag || null,
          flagUrl: row.avatarFileName ? `/api/factions/alliances/${row.allianceId}/image/avatar` : null,
        });
      }
    }

    // Group Coalition wars & Union-escalated wars so one Active War card represents the conflict cleanly
    const grouped = new Map();

    for (const w of warRows) {
      const warId = Number(w.id);
      const fidA = Number(w.factionA);
      const fidB = Number(w.factionB);
      const prog = progressByWar.get(warId) || { attacker: 0, defender: 0 };

      // Check if this war is a Coalition war against coalition target
      const matchedCoalition = coalitionRows.find((c) => {
        const targetId = Number(c.targetFactionId);
        const members = coalitionMembersMap.get(Number(c.id));
        if (!members) return false;
        return (targetId === fidB && members.has(fidA)) || (targetId === fidA && members.has(fidB));
      });

      // Check if this war (or an allied union escalation against the same opponent) is a Union war
      const directUnionEsc = unionEscByWar.get(warId);
      const unionA = factionUnionsMap.get(fidA);
      const unionB = factionUnionsMap.get(fidB);
      let escalatedUnionLeft = null;
      let escalatedUnionRight = null;

      if (directUnionEsc) {
        const uInfo = {
          id: Number(directUnionEsc.allianceId),
          type: 'union',
          name: directUnionEsc.name,
          tag: directUnionEsc.tag || 'UNION',
          flagUrl: directUnionEsc.avatarFileName
            ? `/api/factions/alliances/${directUnionEsc.allianceId}/image/avatar`
            : null,
          avatarId: null,
        };
        if (directUnionEsc.side === 'defender') escalatedUnionRight = uInfo;
        else escalatedUnionLeft = uInfo;
      } else {
        // Also check if another war log in this union was escalated against the same enemy
        for (const esc of unionEscRows) {
          if (unionA && Number(esc.allianceId) === unionA.id) {
            escalatedUnionLeft = {
              id: unionA.id,
              type: 'union',
              name: unionA.name,
              tag: unionA.tag || 'UNION',
              flagUrl: unionA.flagUrl,
              avatarId: null,
            };
          }
          if (unionB && Number(esc.allianceId) === unionB.id) {
            escalatedUnionRight = {
              id: unionB.id,
              type: 'union',
              name: unionB.name,
              tag: unionB.tag || 'UNION',
              flagUrl: unionB.flagUrl,
              avatarId: null,
            };
          }
        }
      }

      let leftSide = {
        id: fidA,
        type: 'faction',
        tag: w.tagA || '',
        name: w.nameA || `Faction #${fidA}`,
        flagUrl: w.flagUrlA || null,
        avatarId: w.avatarIdA || null,
      };
      let rightSide = {
        id: fidB,
        type: 'faction',
        tag: w.tagB || '',
        name: w.nameB || `Faction #${fidB}`,
        flagUrl: w.flagUrlB || null,
        avatarId: w.avatarIdB || null,
      };

      let groupKey = `war:${warId}`;
      let leftPixels = prog.attacker;
      let rightPixels = prog.defender;

      if (matchedCoalition) {
        const cId = Number(matchedCoalition.id);
        const targetId = Number(matchedCoalition.targetFactionId);
        const coalitionSide = {
          id: cId,
          type: 'coalition',
          tag: matchedCoalition.tag || 'COAL',
          name: matchedCoalition.name,
          flagUrl: matchedCoalition.avatarFileName
            ? `/api/factions/alliances/${cId}/image/avatar`
            : null,
          avatarId: null,
        };
        groupKey = `coalition:${cId}:target:${targetId}`;
        if (targetId === fidB) {
          leftSide = coalitionSide;
        } else {
          // Flip so coalition is always left, target is right
          leftSide = coalitionSide;
          rightSide = {
            id: fidA,
            type: 'faction',
            tag: w.tagA || '',
            name: w.nameA || `Faction #${fidA}`,
            flagUrl: w.flagUrlA || null,
            avatarId: w.avatarIdA || null,
          };
          const tmp = leftPixels;
          leftPixels = rightPixels;
          rightPixels = tmp;
        }
      } else if (escalatedUnionLeft || escalatedUnionRight) {
        if (escalatedUnionLeft) leftSide = escalatedUnionLeft;
        if (escalatedUnionRight) rightSide = escalatedUnionRight;
        groupKey = `union:${leftSide.type}-${leftSide.id}:vs:${rightSide.type}-${rightSide.id}`;
      }

      const warCreatedMs = w.createdUnix !== null && w.createdUnix !== undefined
        ? Number(w.createdUnix) * 1000
        : (w.createdAt ? Date.parse(w.createdAt) : Date.now());
      const warNowMs = w.nowUnix !== null && w.nowUnix !== undefined
        ? Number(w.nowUnix) * 1000
        : Date.now();
      const warLastActivityMs = prog.lastActivityMs !== null && prog.lastActivityMs !== undefined
        ? Math.max(warCreatedMs, prog.lastActivityMs)
        : warCreatedMs;

      if (!grouped.has(groupKey)) {
        grouped.set(groupKey, {
          id: groupKey,
          warLogId: warId,
          createdAt: w.createdAt,
          createdMs: warCreatedMs,
          lastActivityMs: warLastActivityMs,
          nowMs: warNowMs,
          left: leftSide,
          right: rightSide,
          leftPixels,
          rightPixels,
          belligerentCount: 1,
        });
      } else {
        const existing = grouped.get(groupKey);
        existing.leftPixels += leftPixels;
        existing.rightPixels += rightPixels;
        existing.belligerentCount += 1;
        if (warLastActivityMs > existing.lastActivityMs) {
          existing.lastActivityMs = warLastActivityMs;
        }
        if (warNowMs > existing.nowMs) {
          existing.nowMs = warNowMs;
        }
      }
    }

    const activeWars = [...grouped.values()].map((item) => {
      const inactivity = evaluateWarInactivity({
        warCreatedAt: item.createdMs,
        lastActivityAt: item.lastActivityMs,
        now: item.nowMs,
        attackerPixels: item.leftPixels,
        defenderPixels: item.rightPixels,
      });
      return {
        id: item.id,
        warLogId: item.warLogId,
        createdAt: item.createdAt,
        lastActivityAt: Number.isFinite(item.lastActivityMs)
          ? new Date(item.lastActivityMs).toISOString()
          : null,
        inactivityRemainingMs: inactivity.remainingMs,
        left: item.left,
        right: item.right,
        belligerentCount: item.belligerentCount,
        progress: calculateWarProgress(item.leftPixels, item.rightPixels),
      };
    });

    return { wars: activeWars };
  });

  res.json(payload);
});

// ---------------------------------------------------------------------------
// 3. WAR TERRITORY GLOW + SOUNDTRACK COMBAT STATE
// ---------------------------------------------------------------------------

router.get('/diplomacy/war-territories', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  await settleInactiveWars().catch(() => {});
  const canvasId = Number.isFinite(Number(req.query.canvasId)) ? Number(req.query.canvasId) : 0;
  const uid = Number(req.user.id);

  const myRows = await pool.query(
    'SELECT fid FROM UserFactions WHERE uid = ? LIMIT 1',
    [uid],
  );
  if (!myRows.length) {
    res.json({ isAtWar: false, combatZones: [], ownTemplates: [], enemyTemplates: [] });
    return;
  }
  const myFactionId = Number(myRows[0].fid);

  const { activeWars, activeAllianceRows } = await warTopologyCache.getOrLoad('topology', async () => {
    const [wars, allianceRows] = await Promise.all([
      pool.query(
        'SELECT l.factionA, l.factionB FROM FactionDiplomacyLogs l '
        + 'WHERE l.eventType = \'war_declared\' '
        + 'AND NOT EXISTS (SELECT newer.id FROM FactionDiplomacyLogs newer '
        + 'WHERE newer.eventType IN (\'war_declared\', \'peace_treaty\') '
        + 'AND ((newer.factionA = l.factionA AND newer.factionB = l.factionB) '
        + 'OR (newer.factionA = l.factionB AND newer.factionB = l.factionA)) '
        + 'AND newer.id > l.id)',
      ),
      pool.query(
        'SELECT am.allianceId, a.allianceType, am.factionId '
        + 'FROM FactionAllianceMembers am '
        + 'INNER JOIN FactionAlliances a ON a.id = am.allianceId '
        + 'WHERE a.status = \'active\'',
      ),
    ]);
    return { activeWars: wars, activeAllianceRows: allianceRows };
  });

  const sides = classifyWarSideFactions({
    myFactionId,
    activeWars,
    activeAllianceRows,
  });

  const canvasSize = canvases[canvasId]?.size || 65536;
  const combatInfo = await getActiveCombatZonesForFaction(canvasId, myFactionId, canvasSize);

  if (!sides.isAtWar) {
    res.json({
      isAtWar: false,
      combatZones: [],
      ownTemplates: [],
      enemyTemplates: [],
    });
    return;
  }

  const friendlySet = new Set(sides.friendlyFactionIds);
  const allIds = [...new Set([...sides.friendlyFactionIds, ...sides.enemyFactionIds])];
  if (!allIds.length) {
    res.json({
      isAtWar: true,
      combatZones: combatInfo.combatZones,
      ownTemplates: [],
      enemyTemplates: [],
    });
    return;
  }

  const tplRows = await pool.query(
    'SELECT ft.id, ft.factionId, ft.fileName, ft.canvasId, ft.x, ft.y, '
    + 'f.tag, f.title AS name '
    + 'FROM FactionTemplates ft INNER JOIN Factions f ON f.id = ft.factionId '
    + 'WHERE ft.factionId IN (?) AND ft.canvasId = ? AND ft.isActive = 1 '
    + 'AND ft.fileName IS NOT NULL',
    [allIds, canvasId],
  );

  const computedMasks = await Promise.all(
    tplRows.map((row) => computeControlledTerritoryMask(row, canvasId, {
      combatZones: combatInfo.combatZones,
    })),
  );

  const ownTemplates = [];
  const enemyTemplates = [];
  for (let i = 0; i < computedMasks.length; i += 1) {
    const maskEntry = computedMasks[i];
    if (!maskEntry) continue;
    if (friendlySet.has(maskEntry.factionId)) {
      ownTemplates.push(maskEntry);
    } else {
      enemyTemplates.push(maskEntry);
    }
  }

  res.json({
    isAtWar: true,
    combatZones: combatInfo.combatZones,
    ownTemplates,
    enemyTemplates,
  });
});

// ---------------------------------------------------------------------------
// 4. CALL ALLIES & UNION WAR ESCALATION
// ---------------------------------------------------------------------------

router.get('/diplomacy/war-calls', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const factionId = parseId(req.query.factionId, 'factionId');
  const mem = await getMemberRole(pool, req.user.id, factionId);
  failIf(!mem, 403, 'You do not belong to this faction.');

  const rows = await pool.query(
    'SELECT wc.id, wc.warLogId, wc.warType, wc.callerFactionId, wc.targetAllyFactionId, '
    + 'wc.enemyFactionId, wc.allianceId, wc.side, wc.status, wc.createdAt, '
    + 'cf.tag AS callerTag, cf.title AS callerName, '
    + 'ef.tag AS enemyTag, ef.title AS enemyName, '
    + 'a.name AS allianceName, a.allianceType '
    + 'FROM WarCalls wc '
    + 'INNER JOIN Factions cf ON cf.id = wc.callerFactionId '
    + 'INNER JOIN Factions ef ON ef.id = wc.enemyFactionId '
    + 'LEFT JOIN FactionAlliances a ON a.id = wc.allianceId '
    + 'WHERE wc.targetAllyFactionId = ? AND wc.status = \'pending\' '
    + 'ORDER BY wc.createdAt DESC LIMIT 50',
    [factionId],
  );
  res.json({ calls: rows });
});

async function hasActiveNapBetweenFactions(conn, factionIdA, factionIdB) {
  if (!FACTION_NAPS_ENABLED || !factionIdA || !factionIdB) return false;
  const rows = await conn.query(
    'SELECT 1 FROM FactionNaps WHERE status = \'active\' '
    + 'AND (startDate IS NULL OR startDate <= NOW()) '
    + 'AND (endDate IS NULL OR endDate >= NOW()) '
    + 'AND ((factionA = ? AND factionB = ?) OR (factionA = ? AND factionB = ?)) '
    + 'LIMIT 1',
    [factionIdA, factionIdB, factionIdB, factionIdA],
  );
  return rows.length > 0;
}

router.post('/diplomacy/call-allies', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const factionId = parseId(req.body?.factionId, 'factionId');
  const enemyFactionId = parseId(req.body?.enemyFactionId, 'enemyFactionId');
  const filterAllianceId = req.body?.allianceId ? parseId(req.body.allianceId, 'allianceId') : null;

  const sentCount = await runTx(async (conn) => {
    const mem = await getMemberRole(conn, req.user.id, factionId);
    failIf(!mem || !mem.isLeader, 403, 'Only faction leaders can call allies to war.');

    const activeWar = await conn.query(
      'SELECT id, factionA, factionB, eventType FROM FactionDiplomacyLogs '
      + 'WHERE eventType IN (\'war_declared\', \'peace_treaty\') '
      + 'AND ((factionA = ? AND factionB = ?) OR (factionA = ? AND factionB = ?)) '
      + 'ORDER BY id DESC LIMIT 1',
      [factionId, enemyFactionId, enemyFactionId, factionId],
    );
    failIf(activeWar[0]?.eventType !== 'war_declared', 409, 'Your faction is not currently at war with this target.');
    const warLogId = Number(activeWar[0].id);
    const side = Number(activeWar[0].factionA) === factionId ? 'attacker' : 'defender';

    const [callerInfo] = await conn.query('SELECT tag, title FROM Factions WHERE id = ?', [factionId]);
    const [enemyInfo] = await conn.query('SELECT tag, title FROM Factions WHERE id = ?', [enemyFactionId]);

    let allyQuery = 'SELECT DISTINCT am2.factionId, a.id AS allianceId, a.allianceType, a.founderFactionId, a.name AS allianceName '
      + 'FROM FactionAllianceMembers am1 '
      + 'INNER JOIN FactionAlliances a ON a.id = am1.allianceId AND a.status = \'active\' '
      + 'INNER JOIN FactionAllianceMembers am2 ON am2.allianceId = a.id '
      + 'WHERE am1.factionId = ? AND am2.factionId != ? AND am2.factionId != ?';
    const params = [factionId, factionId, enemyFactionId];
    if (filterAllianceId) {
      allyQuery += ' AND a.id = ?';
      params.push(filterAllianceId);
    }
    const allies = await conn.query(allyQuery, params);
    failIf(!allies.length, 404, 'No eligible allies found to summon.');

    let sent = 0;
    for (const ally of allies) {
      const allyFid = Number(ally.factionId);
      // Skip if ally is already at war with enemy
      // eslint-disable-next-line no-await-in-loop
      const alreadyWar = await conn.query(
        'SELECT eventType FROM FactionDiplomacyLogs '
        + 'WHERE eventType IN (\'war_declared\', \'peace_treaty\') '
        + 'AND ((factionA = ? AND factionB = ?) OR (factionA = ? AND factionB = ?)) '
        + 'ORDER BY id DESC LIMIT 1',
        [allyFid, enemyFactionId, enemyFactionId, allyFid],
      );
      if (alreadyWar[0]?.eventType === 'war_declared') continue;

      // Skip if ally has an active NAP with the enemy faction
      // eslint-disable-next-line no-await-in-loop
      if (await hasActiveNapBetweenFactions(conn, allyFid, enemyFactionId)) continue;

      // Skip duplicate pending call
      // eslint-disable-next-line no-await-in-loop
      const existingCall = await conn.query(
        'SELECT id FROM WarCalls WHERE warLogId = ? AND targetAllyFactionId = ? AND status = \'pending\' LIMIT 1',
        [warLogId, allyFid],
      );
      if (existingCall.length) continue;

      const isUnionLeaderCall = ally.allianceType === 'union'
        && Number(ally.founderFactionId) === allyFid;
      const warType = isUnionLeaderCall ? 'union_leader' : 'ally';

      // eslint-disable-next-line no-await-in-loop
      await conn.query(
        'INSERT INTO WarCalls (warLogId, warType, callerFactionId, targetAllyFactionId, enemyFactionId, allianceId, side, status) '
        + 'VALUES (?, ?, ?, ?, ?, ?, ?, \'pending\')',
        [warLogId, warType, factionId, allyFid, enemyFactionId, Number(ally.allianceId), side],
      );
      const msg = isUnionLeaderCall
        ? `[${callerInfo?.tag}] ${callerInfo?.title} called your Union "${ally.allianceName}" into war against [${enemyInfo?.tag}] ${enemyInfo?.title}. Approve (${COST_UNION_WAR_APPROVAL} coins) or reject (expels declarer) in Diplomacy → Alliances.`
        : `[${callerInfo?.tag}] ${callerInfo?.title} called your faction as an ally into their war against [${enemyInfo?.tag}] ${enemyInfo?.title}. Respond in Diplomacy → Alliances.`;
      // eslint-disable-next-line no-await-in-loop
      await notifyFactionLeaders(conn, allyFid, req.user, msg);
      sent += 1;
    }
    return sent;
  });

  res.status(201).json({ success: true, calledCount: sentCount });
});

router.post('/diplomacy/war-calls/:id/respond', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const callId = parseId(req.params.id, 'callId');
  const decision = String(req.body?.decision || '').toLowerCase();
  failIf(!['accept', 'reject', 'leave_union'].includes(decision), 400, 'Choose accept, reject, or leave_union.');

  const result = await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT wc.*, a.name AS allianceName, a.founderFactionId, a.allianceType, '
      + 'ef.tag AS enemyTag, ef.title AS enemyName, cf.tag AS callerTag, cf.title AS callerName '
      + 'FROM WarCalls wc '
      + 'LEFT JOIN FactionAlliances a ON a.id = wc.allianceId '
      + 'INNER JOIN Factions ef ON ef.id = wc.enemyFactionId '
      + 'INNER JOIN Factions cf ON cf.id = wc.callerFactionId '
      + 'WHERE wc.id = ? FOR UPDATE',
      [callId],
    );
    failIf(!rows.length || rows[0].status !== 'pending', 404, 'Pending war call not found.');
    const call = rows[0];
    const targetFid = Number(call.targetAllyFactionId);
    const enemyFid = Number(call.enemyFactionId);
    const callerFid = Number(call.callerFactionId);
    const allianceId = call.allianceId ? Number(call.allianceId) : null;

    const mem = await getMemberRole(conn, req.user.id, targetFid);
    failIf(!mem || !mem.isLeader, 403, 'Only faction leaders can respond to a Call to Arms.');

    if (decision === 'accept') {
      failIf(
        await hasActiveNapBetweenFactions(conn, targetFid, enemyFid),
        409,
        'Cannot join a war against a faction you have an active Non-Aggression Pact with.',
      );
    }

    // Case A: Union Leader deciding whether Union enters war
    if (call.warType === 'union_leader' && allianceId) {
      if (decision === 'reject' || decision === 'leave_union') {
        // Expel the declaring faction from the Union!
        await conn.query(
          'DELETE FROM FactionAllianceMembers WHERE allianceId = ? AND factionId = ?',
          [allianceId, callerFid],
        );
        await conn.query(
          'INSERT INTO FactionDiplomacyLogs (factionA, factionB, allianceId, actorId, eventType, terms) '
          + 'VALUES (?, ?, ?, ?, \'alliance_left\', ?)',
          [targetFid, callerFid, allianceId, req.user.id, JSON.stringify(['Expelled from Union after Union Leader rejected war call'])],
        );
        await conn.query(
          'UPDATE WarCalls SET status = \'rejected\', decidedAt = NOW() WHERE id = ?',
          [callId],
        );
        await notifyFactionLeaders(
          conn,
          callerFid,
          req.user,
          `The Union Leader rejected your call to war against [${call.enemyTag}] ${call.enemyName}. Your faction has been expelled from "${call.allianceName}".`,
        );
        return { outcome: 'union_rejected_expelled' };
      }

      // Accept -> deduct Union war approval cost (Socialism 50% discount applies to founder)
      const [founderRow] = await conn.query(
        'SELECT f.ideology FROM FactionAlliances a INNER JOIN Factions f ON f.id = a.founderFactionId WHERE a.id = ? LIMIT 1',
        [allianceId],
      );
      const effectiveUnionWarCost = getEffectiveDiplomaticCost(
        COST_UNION_WAR_APPROVAL,
        founderRow?.ideology,
      );
      const paid = await debitUnionCoins(
        conn,
        allianceId,
        effectiveUnionWarCost,
        'union_war_approval',
        `Union war approval against [${call.enemyTag}] ${call.enemyName}`,
        req.user.id,
        { toSystemTreasury: true },
      );
      failIf(!paid, 400, `Union treasury needs ${effectiveUnionWarCost} coins to approve entering war.`);

      // Mark war as Union-escalated (so Active Wars shows Union flag & name)
      await conn.query(
        'INSERT INTO UnionWarEscalations (warLogId, allianceId, side, approvedBy) VALUES (?, ?, ?, ?) '
        + 'ON DUPLICATE KEY UPDATE allianceId = VALUES(allianceId)',
        [call.warLogId, allianceId, call.side || 'attacker', req.user.id],
      );

      // Union Leader faction joins the war if not already at war with enemy
      const leaderWar = await conn.query(
        'SELECT eventType FROM FactionDiplomacyLogs '
        + 'WHERE eventType IN (\'war_declared\', \'peace_treaty\') '
        + 'AND ((factionA = ? AND factionB = ?) OR (factionA = ? AND factionB = ?)) '
        + 'ORDER BY id DESC LIMIT 1 FOR UPDATE',
        [targetFid, enemyFid, enemyFid, targetFid],
      );
      if (leaderWar[0]?.eventType !== 'war_declared') {
        const [fA, fB] = call.side === 'defender' ? [enemyFid, targetFid] : [targetFid, enemyFid];
        await conn.query(
          'INSERT INTO FactionDiplomacyLogs (factionA, factionB, allianceId, actorId, eventType) '
          + 'VALUES (?, ?, ?, ?, \'war_declared\')',
          [fA, fB, allianceId, req.user.id],
        );
      }

      // Send Union Member war calls to all remaining Union member factions
      const remainingMembers = await conn.query(
        'SELECT factionId FROM FactionAllianceMembers '
        + 'WHERE allianceId = ? AND factionId NOT IN (?, ?, ?)',
        [allianceId, targetFid, callerFid, enemyFid],
      );
      for (const m of remainingMembers) {
        const mFid = Number(m.factionId);
        // eslint-disable-next-line no-await-in-loop
        await conn.query(
          'INSERT INTO WarCalls (warLogId, warType, callerFactionId, targetAllyFactionId, enemyFactionId, allianceId, side, status) '
          + 'VALUES (?, \'union_member\', ?, ?, ?, ?, ?, \'pending\')',
          [call.warLogId, targetFid, mFid, enemyFid, allianceId, call.side || 'attacker'],
        );
        // eslint-disable-next-line no-await-in-loop
        await notifyFactionLeaders(
          conn,
          mFid,
          req.user,
          `Your Union "${call.allianceName}" approved war against [${call.enemyTag}] ${call.enemyName}. Accept to join the war or leave the Union (you cannot rejoin until this war ends).`,
        );
      }

      await conn.query(
        'UPDATE WarCalls SET status = \'accepted\', decidedAt = NOW() WHERE id = ?',
        [callId],
      );
      return { outcome: 'union_war_approved', membersNotified: remainingMembers.length };
    }

    // Case B: Union Member deciding to Accept war or Leave Union
    if (call.warType === 'union_member' && allianceId) {
      if (decision === 'reject' || decision === 'leave_union') {
        await conn.query(
          'DELETE FROM FactionAllianceMembers WHERE allianceId = ? AND factionId = ?',
          [allianceId, targetFid],
        );
        await conn.query(
          'INSERT IGNORE INTO UnionWarBans (allianceId, factionId, warLogId, enemyFactionId) VALUES (?, ?, ?, ?)',
          [allianceId, targetFid, call.warLogId, enemyFid],
        );
        await conn.query(
          'INSERT INTO FactionDiplomacyLogs (factionA, factionB, allianceId, actorId, eventType, terms) '
          + 'VALUES (?, ?, ?, ?, \'alliance_left\', ?)',
          [callerFid, targetFid, allianceId, req.user.id, JSON.stringify(['Left Union by declining war call'])],
        );
        await conn.query(
          'UPDATE WarCalls SET status = \'left_union\', decidedAt = NOW() WHERE id = ?',
          [callId],
        );
        return { outcome: 'left_union_banned_until_war_end' };
      }
      // Accept -> join the war
      const memWar = await conn.query(
        'SELECT eventType FROM FactionDiplomacyLogs '
        + 'WHERE eventType IN (\'war_declared\', \'peace_treaty\') '
        + 'AND ((factionA = ? AND factionB = ?) OR (factionA = ? AND factionB = ?)) '
        + 'ORDER BY id DESC LIMIT 1 FOR UPDATE',
        [targetFid, enemyFid, enemyFid, targetFid],
      );
      if (memWar[0]?.eventType !== 'war_declared') {
        const [fA, fB] = call.side === 'defender' ? [enemyFid, targetFid] : [targetFid, enemyFid];
        await conn.query(
          'INSERT INTO FactionDiplomacyLogs (factionA, factionB, allianceId, actorId, eventType) '
          + 'VALUES (?, ?, ?, ?, \'war_declared\')',
          [fA, fB, allianceId, req.user.id],
        );
      }
      await conn.query(
        'UPDATE WarCalls SET status = \'accepted\', decidedAt = NOW() WHERE id = ?',
        [callId],
      );
      return { outcome: 'joined_union_war' };
    }

    // Case C: Standard Bilateral / General Ally Call to Arms
    if (decision === 'accept') {
      const allyWar = await conn.query(
        'SELECT eventType FROM FactionDiplomacyLogs '
        + 'WHERE eventType IN (\'war_declared\', \'peace_treaty\') '
        + 'AND ((factionA = ? AND factionB = ?) OR (factionA = ? AND factionB = ?)) '
        + 'ORDER BY id DESC LIMIT 1 FOR UPDATE',
        [targetFid, enemyFid, enemyFid, targetFid],
      );
      if (allyWar[0]?.eventType !== 'war_declared') {
        const [fA, fB] = call.side === 'defender' ? [enemyFid, targetFid] : [targetFid, enemyFid];
        await conn.query(
          'INSERT INTO FactionDiplomacyLogs (factionA, factionB, allianceId, actorId, eventType) '
          + 'VALUES (?, ?, ?, ?, \'war_declared\')',
          [fA, fB, allianceId, req.user.id],
        );
      }
      await conn.query(
        'UPDATE WarCalls SET status = \'accepted\', decidedAt = NOW() WHERE id = ?',
        [callId],
      );
      return { outcome: 'joined_war' };
    }

    await conn.query(
      'UPDATE WarCalls SET status = \'rejected\', decidedAt = NOW() WHERE id = ?',
      [callId],
    );
    return { outcome: 'rejected' };
  });

  invalidateWarGraphCache();
  await redis.del('faction:war:recent:feed:v1').catch(() => {});
  res.json({ success: true, ...result });
});

// ---------------------------------------------------------------------------
// 5. COALITION-WIDE PEACE PROPOSALS & UNANIMOUS VOTING
// ---------------------------------------------------------------------------

router.get('/diplomacy/coalition-peace', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const factionId = parseId(req.query.factionId, 'factionId');
  const mem = await getMemberRole(pool, req.user.id, factionId);
  failIf(!mem, 403, 'You do not belong to this faction.');

  const proposals = await pool.query(
    'SELECT p.*, a.name AS coalitionName, a.founderFactionId, '
    + 'tf.tag AS targetTag, tf.title AS targetName '
    + 'FROM CoalitionPeaceProposals p '
    + 'INNER JOIN FactionAlliances a ON a.id = p.allianceId '
    + 'INNER JOIN Factions tf ON tf.id = p.targetFactionId '
    + 'WHERE a.status = \'active\' AND p.status = \'pending\' '
    + 'AND p.allianceId IN (SELECT allianceId FROM FactionAllianceMembers WHERE factionId = ?) '
    + 'ORDER BY p.createdAt DESC',
    [factionId],
  );

  const enriched = await Promise.all(proposals.map(async (p) => {
    const [members, votes] = await Promise.all([
      pool.query(
        'SELECT am.factionId, f.tag, f.title AS name '
        + 'FROM FactionAllianceMembers am INNER JOIN Factions f ON f.id = am.factionId '
        + 'WHERE am.allianceId = ?',
        [p.allianceId],
      ),
      pool.query(
        'SELECT factionId, vote, updatedAt FROM CoalitionPeaceVotes WHERE proposalId = ?',
        [p.id],
      ),
    ]);
    const voteMap = {};
    votes.forEach((v) => { voteMap[Number(v.factionId)] = v.vote; });
    const evalStatus = evaluateCoalitionPeaceVotes(
      members.map((m) => Number(m.factionId)),
      voteMap,
    );
    let parsedTerms = [];
    try {
      parsedTerms = p.terms ? JSON.parse(p.terms) : [];
    } catch {
      parsedTerms = [];
    }
    return {
      id: Number(p.id),
      allianceId: Number(p.allianceId),
      coalitionName: p.coalitionName,
      founderFactionId: Number(p.founderFactionId),
      targetFactionId: Number(p.targetFactionId),
      targetTag: p.targetTag,
      targetName: p.targetName,
      terms: parsedTerms,
      notes: p.notes || '',
      createdAt: p.createdAt,
      myVote: voteMap[factionId] || null,
      voteStatus: evalStatus,
      members: members.map((m) => ({
        factionId: Number(m.factionId),
        tag: m.tag,
        name: m.name,
        vote: voteMap[Number(m.factionId)] || 'pending',
      })),
    };
  }));

  res.json({ proposals: enriched });
});

async function enactCoalitionPeace(conn, proposal, memberIds, actorUserId) {
  let terms = [];
  try {
    terms = proposal.terms ? JSON.parse(proposal.terms) : [];
  } catch {
    terms = [];
  }
  const notes = proposal.notes || '';
  const serializedPeace = JSON.stringify({ terms, notes, coalitionPeace: true });
  const targetId = Number(proposal.targetFactionId);
  const leaderId = Number(proposal.proposerFactionId);

  let peaceLogId = null;
  for (const mFid of memberIds) {
    // eslint-disable-next-line no-await-in-loop
    const latest = await conn.query(
      'SELECT eventType FROM FactionDiplomacyLogs '
      + 'WHERE eventType IN (\'war_declared\', \'peace_treaty\') '
      + 'AND ((factionA = ? AND factionB = ?) OR (factionA = ? AND factionB = ?)) '
      + 'ORDER BY id DESC LIMIT 1 FOR UPDATE',
      [mFid, targetId, targetId, mFid],
    );
    if (latest[0]?.eventType === 'war_declared') {
      // eslint-disable-next-line no-await-in-loop
      const ins = await conn.query(
        'INSERT INTO FactionDiplomacyLogs (factionA, factionB, allianceId, actorId, eventType, terms) '
        + 'VALUES (?, ?, ?, ?, \'peace_treaty\', ?)',
        [mFid, targetId, proposal.allianceId, actorUserId, serializedPeace],
      );
      if (mFid === leaderId || peaceLogId === null) peaceLogId = Number(ins.insertId);
      // eslint-disable-next-line no-await-in-loop
      await conn.query(
        'UPDATE WarCalls SET status = \'cancelled\', decidedAt = NOW() '
        + 'WHERE status = \'pending\' AND ('
        + '(callerFactionId = ? AND enemyFactionId = ?) OR (callerFactionId = ? AND enemyFactionId = ?)'
        + ')',
        [mFid, targetId, targetId, mFid],
      ).catch(() => {});
    }
  }

  // Apply tribute clause if included in Coalition Peace
  for (const clause of terms) {
    if (clause.type === 'tribute') {
      const amt = clampTributeAmount(clause.dailyAmount);
      if (amt > 0) {
        // eslint-disable-next-line no-await-in-loop
        await conn.query(
          'INSERT INTO FactionTributes (payerFactionId, receiverFactionId, dailyAmount, active, treatyLogId) '
          + 'VALUES (?, ?, ?, 1, ?)',
          [targetId, leaderId, amt, peaceLogId],
        );
      }
    }
  }

  await conn.query(
    'UPDATE CoalitionPeaceProposals SET status = \'approved\', decidedAt = NOW() WHERE id = ?',
    [proposal.id],
  );
  await conn.query(
    'UPDATE FactionAlliances SET status = \'disbanded\' WHERE id = ?',
    [proposal.allianceId],
  );
  await conn.query(
    'DELETE FROM FactionAllianceMembers WHERE allianceId = ?',
    [proposal.allianceId],
  );
  await conn.query(
    'DELETE FROM FactionAllianceRequests WHERE allianceId = ?',
    [proposal.allianceId],
  );
  return { peaceLogId, senderFactionId: leaderId, targetFactionId: targetId, terms, notes };
}

async function broadcastCoalitionPeacePopup(peaceMeta) {
  if (!peaceMeta?.senderFactionId || !peaceMeta?.targetFactionId) return;
  try {
    const infoRows = await pool.query(
      'SELECT f.id, f.tag, f.title, f.flagUrl, '
      + 'CONCAT(m.shortId, \':\', m.extension) AS avatarId, '
      + 'rt.title AS rankTitle '
      + 'FROM Factions f '
      + 'LEFT JOIN Media m ON m.id = f.avatar '
      + 'LEFT JOIN FactionRankThresholds rt ON rt.rankCode = f.rankCode '
      + 'WHERE f.id IN (?, ?)',
      [peaceMeta.senderFactionId, peaceMeta.targetFactionId],
    );
    const byId = new Map(infoRows.map((row) => [Number(row.id), row]));
    const mapRow = (id) => {
      const row = byId.get(Number(id)) || {};
      return {
        id: Number(id),
        tag: row.tag || '',
        name: row.title || `Faction #${id}`,
        rank: row.rankTitle || 'Chiefdom',
        flagUrl: row.flagUrl || null,
        avatarId: row.avatarId || null,
      };
    };
    const payload = {
      id: peaceMeta.peaceLogId
        ? `peace-${peaceMeta.peaceLogId}`
        : `peace-coal-${peaceMeta.senderFactionId}-${peaceMeta.targetFactionId}-${Date.now()}`,
      endedAt: Date.now(),
      source: 'coalition',
      casusBelli: 'Coalition',
      notes: peaceMeta.notes || '',
      terms: Array.isArray(peaceMeta.terms) ? peaceMeta.terms : [],
      focusCoords: null,
      sender: mapRow(peaceMeta.senderFactionId),
      target: mapRow(peaceMeta.targetFactionId),
    };
    await redis.del('faction:peace:recent:feed:v1').catch(() => {});
    const encoded = encodePeaceAgreementEvent(payload);
    if (typeof socketEvents.broadcastAnnouncement === 'function') {
      socketEvents.broadcastAnnouncement(encoded);
    } else if (typeof socketEvents.emit === 'function') {
      socketEvents.emit('announcement', encoded);
    }
  } catch (err) {
    console.error('Could not broadcast coalition peace agreement:', err);
  }
}

router.post('/diplomacy/coalition-peace/propose', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const factionId = parseId(req.body?.factionId, 'factionId');
  const allianceId = parseId(req.body?.allianceId, 'allianceId');
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 1000) : '';
  const terms = normalizeTreatyTerms(req.body?.terms, notes);
  failIf(!terms.length && !notes, 400, 'Add at least one peace treaty condition or note.');

  const out = await runTx(async (conn) => {
    const mem = await getMemberRole(conn, req.user.id, factionId);
    failIf(!mem || !mem.isLeader, 403, 'Only faction leaders can propose Coalition-Wide Peace.');

    const [coalition] = await conn.query(
      'SELECT id, name, founderFactionId, targetFactionId, allianceType '
      + 'FROM FactionAlliances WHERE id = ? AND status = \'active\' AND allianceType = \'coalition\' FOR UPDATE',
      [allianceId],
    );
    failIf(!coalition, 404, 'Active Coalition not found.');
    failIf(
      Number(coalition.founderFactionId) !== factionId,
      403,
      'Only the Coalition Leader can propose peace on behalf of the entire Coalition.',
    );

    const targetId = Number(coalition.targetFactionId);
    const members = await conn.query(
      'SELECT factionId FROM FactionAllianceMembers WHERE allianceId = ? FOR UPDATE',
      [allianceId],
    );
    const memberIds = members.map((m) => Number(m.factionId));
    failIf(!memberIds.length, 400, 'Coalition has no active members.');

    // Cancel any older pending proposals for this coalition so Leader can re-propose cleanly after kicking a dissenter
    await conn.query(
      'UPDATE CoalitionPeaceProposals SET status = \'superseded\', decidedAt = NOW() '
      + 'WHERE allianceId = ? AND status = \'pending\'',
      [allianceId],
    );

    const ins = await conn.query(
      'INSERT INTO CoalitionPeaceProposals (allianceId, targetFactionId, proposerFactionId, proposerUserId, terms, notes, status) '
      + 'VALUES (?, ?, ?, ?, ?, ?, \'pending\')',
      [allianceId, targetId, factionId, req.user.id, JSON.stringify(terms), notes],
    );
    const proposalId = Number(ins.insertId);

    // Auto-accept for Coalition Leader
    await conn.query(
      'INSERT INTO CoalitionPeaceVotes (proposalId, factionId, vote, voterUserId) VALUES (?, ?, \'accept\', ?)',
      [proposalId, factionId, req.user.id],
    );

    if (memberIds.length === 1) {
      const peaceMeta = await enactCoalitionPeace(
        conn,
        { id: proposalId, allianceId, targetFactionId: targetId, proposerFactionId: factionId, terms: JSON.stringify(terms), notes },
        memberIds,
        req.user.id,
      );
      return { proposalId, enacted: true, peaceMeta };
    }

    const [targetRow] = await conn.query('SELECT tag, title FROM Factions WHERE id = ?', [targetId]);
    for (const mFid of memberIds) {
      if (mFid === factionId) continue;
      // eslint-disable-next-line no-await-in-loop
      await notifyFactionLeaders(
        conn,
        mFid,
        req.user,
        `Coalition Leader proposed Coalition-Wide Peace for "${coalition.name}" with [${targetRow?.tag}] ${targetRow?.title}. Accept or Reject in Diplomacy → Alliances.`,
      );
    }
    return { proposalId, enacted: false };
  });

  if (out.enacted) {
    invalidateWarGraphCache();
    await broadcastCoalitionPeacePopup(out.peaceMeta);
  }
  res.status(201).json({ success: true, proposalId: out.proposalId, enacted: out.enacted });
});

router.post('/diplomacy/coalition-peace/:id/vote', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const proposalId = parseId(req.params.id, 'proposalId');
  const factionId = parseId(req.body?.factionId, 'factionId');
  const vote = String(req.body?.vote || '').toLowerCase();
  failIf(!['accept', 'reject'].includes(vote), 400, 'Vote must be accept or reject.');

  const out = await runTx(async (conn) => {
    const mem = await getMemberRole(conn, req.user.id, factionId);
    failIf(!mem || !mem.isLeader, 403, 'Only faction leaders can vote on Coalition Peace.');

    const [proposal] = await conn.query(
      'SELECT p.*, a.name AS coalitionName, a.founderFactionId '
      + 'FROM CoalitionPeaceProposals p INNER JOIN FactionAlliances a ON a.id = p.allianceId '
      + 'WHERE p.id = ? AND p.status = \'pending\' AND a.status = \'active\' FOR UPDATE',
      [proposalId],
    );
    failIf(!proposal, 404, 'Pending Coalition Peace proposal not found.');

    const members = await conn.query(
      'SELECT factionId FROM FactionAllianceMembers WHERE allianceId = ? FOR UPDATE',
      [proposal.allianceId],
    );
    const memberIds = members.map((m) => Number(m.factionId));
    failIf(!memberIds.includes(factionId), 403, 'Your faction is not a member of this Coalition.');

    await conn.query(
      'INSERT INTO CoalitionPeaceVotes (proposalId, factionId, vote, voterUserId) VALUES (?, ?, ?, ?) '
      + 'ON DUPLICATE KEY UPDATE vote = VALUES(vote), voterUserId = VALUES(voterUserId)',
      [proposalId, factionId, vote, req.user.id],
    );

    const voteRows = await conn.query(
      'SELECT factionId, vote FROM CoalitionPeaceVotes WHERE proposalId = ?',
      [proposalId],
    );
    const voteMap = {};
    voteRows.forEach((r) => { voteMap[Number(r.factionId)] = r.vote; });
    const evaluation = evaluateCoalitionPeaceVotes(memberIds, voteMap);

    if (evaluation.allAccepted) {
      const peaceMeta = await enactCoalitionPeace(conn, proposal, memberIds, req.user.id);
      return { enacted: true, voteStatus: evaluation, peaceMeta };
    }

    if (vote === 'reject') {
      const [voterFaction] = await conn.query('SELECT tag, title FROM Factions WHERE id = ?', [factionId]);
      await notifyFactionLeaders(
        conn,
        Number(proposal.founderFactionId),
        req.user,
        `[${voterFaction?.tag}] ${voterFaction?.title} rejected your Coalition-Wide Peace proposal for "${proposal.coalitionName}". You may kick them from the Coalition and re-propose peace.`,
      );
    }

    return { enacted: false, voteStatus: evaluation };
  });

  if (out.enacted) {
    invalidateWarGraphCache();
    await broadcastCoalitionPeacePopup(out.peaceMeta);
  }
  res.json({ success: true, enacted: out.enacted, voteStatus: out.voteStatus });
});

// ---------------------------------------------------------------------------
// 6. FACTION & UNION LEADER MUSIC BROADCASTS (UNION OVERRIDES FACTION)
// ---------------------------------------------------------------------------

router.get('/music/active', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);

  const [mf] = await pool.query(
    'SELECT f.id, f.tag, f.title AS name, f.ownerId, uf.`role` '
    + 'FROM UserFactions uf INNER JOIN Factions f ON f.id = uf.fid '
    + 'WHERE uf.uid = ? LIMIT 1',
    [uid],
  );

  if (!mf) {
    res.json({
      factionId: null,
      unionId: null,
      isFactionLeader: false,
      isUnionLeader: false,
      factionBroadcast: null,
      unionBroadcast: null,
    });
    return;
  }

  const fid = Number(mf.id);
  const isFactionLeader = Number(mf.ownerId) === uid || mf.role === 'owner' || mf.role === 'leader';

  const [fBcRows, unionRows] = await Promise.all([
    pool.query(
      'SELECT url, title, isPlaying, startedBy, startedByName, updatedAt '
      + 'FROM MusicBroadcasts WHERE scopeType = \'faction\' AND scopeId = ? LIMIT 1',
      [fid],
    ),
    pool.query(
      'SELECT a.id, a.name, a.tag, a.founderFactionId '
      + 'FROM FactionAllianceMembers am INNER JOIN FactionAlliances a ON a.id = am.allianceId '
      + 'WHERE am.factionId = ? AND a.status = \'active\' AND a.allianceType = \'union\' LIMIT 1',
      [fid],
    ),
  ]);

  let unionId = null;
  let isUnionLeader = false;
  let unionBroadcast = null;

  if (unionRows.length) {
    const un = unionRows[0];
    unionId = Number(un.id);
    isUnionLeader = Number(un.founderFactionId) === fid && isFactionLeader;
    const uBcRows = await pool.query(
      'SELECT url, title, isPlaying, startedBy, startedByName, updatedAt '
      + 'FROM MusicBroadcasts WHERE scopeType = \'union\' AND scopeId = ? LIMIT 1',
      [unionId],
    );
    if (uBcRows.length) {
      const r = uBcRows[0];
      unionBroadcast = {
        allianceId: unionId,
        allianceName: un.name,
        allianceTag: un.tag || null,
        url: r.url || '',
        title: r.title || '',
        isPlaying: Boolean(Number(r.isPlaying)),
        startedBy: r.startedBy ? Number(r.startedBy) : null,
        startedByName: r.startedByName || '',
        updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : null,
      };
    }
  }

  let factionBroadcast = null;
  if (fBcRows.length) {
    const r = fBcRows[0];
    factionBroadcast = {
      factionId: fid,
      factionTag: mf.tag,
      factionName: mf.name,
      url: r.url || '',
      title: r.title || '',
      isPlaying: Boolean(Number(r.isPlaying)),
      startedBy: r.startedBy ? Number(r.startedBy) : null,
      startedByName: r.startedByName || '',
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : null,
    };
  }

  res.json({
    factionId: fid,
    unionId,
    isFactionLeader,
    isUnionLeader,
    factionBroadcast,
    unionBroadcast,
  });
});

router.post('/music/faction/:id', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const factionId = parseId(req.params.id, 'factionId');
  const isPlaying = req.body?.isPlaying !== false;
  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';

  let canonicalUrl = '';
  if (isPlaying) {
    const parsed = parseMusicUrl(rawUrl);
    failIf(!parsed, 400, 'Please enter a valid YouTube or Spotify track or playlist link.');
    canonicalUrl = parsed.canonicalUrl;
  }

  const out = await runTx(async (conn) => {
    const mem = await getMemberRole(conn, req.user.id, factionId);
    failIf(!mem || !mem.isLeader, 403, 'Only the Faction Leader can broadcast music to the faction.');

    if (isPlaying) {
      // Check if an active Union broadcast is currently overriding member faction audio
      const activeUnionBc = await conn.query(
        'SELECT mb.isPlaying, a.name FROM FactionAllianceMembers am '
        + 'INNER JOIN FactionAlliances a ON a.id = am.allianceId AND a.status = \'active\' AND a.allianceType = \'union\' '
        + 'INNER JOIN MusicBroadcasts mb ON mb.scopeType = \'union\' AND mb.scopeId = a.id AND mb.isPlaying = 1 '
        + 'WHERE am.factionId = ? LIMIT 1',
        [factionId],
      );
      failIf(
        activeUnionBc.length > 0,
        409,
        `Your Union "${activeUnionBc[0]?.name || 'Union'}" is currently broadcasting music. Wait until the Union Leader stops it.`,
      );

      await conn.query(
        'INSERT INTO MusicBroadcasts (scopeType, scopeId, url, title, isPlaying, startedBy, startedByName) '
        + 'VALUES (\'faction\', ?, ?, ?, 1, ?, ?) '
        + 'ON DUPLICATE KEY UPDATE url = VALUES(url), title = VALUES(title), isPlaying = 1, '
        + 'startedBy = VALUES(startedBy), startedByName = VALUES(startedByName), updatedAt = NOW()',
        [factionId, canonicalUrl, title || null, req.user.id, String(req.user.name || '').slice(0, 64)],
      );
      return { isPlaying: true, url: canonicalUrl, title };
    }

    await conn.query(
      'INSERT INTO MusicBroadcasts (scopeType, scopeId, url, title, isPlaying, startedBy, startedByName) '
      + 'VALUES (\'faction\', ?, \'\', NULL, 0, ?, ?) '
      + 'ON DUPLICATE KEY UPDATE isPlaying = 0, updatedAt = NOW()',
      [factionId, req.user.id, String(req.user.name || '').slice(0, 64)],
    );
    return { isPlaying: false, url: '', title: '' };
  });

  res.json({ success: true, ...out });
});

router.post('/music/union/:id', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const allianceId = parseId(req.params.id, 'allianceId');
  const isPlaying = req.body?.isPlaying !== false;
  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 100) : '';

  let canonicalUrl = '';
  if (isPlaying) {
    const parsed = parseMusicUrl(rawUrl);
    failIf(!parsed, 400, 'Please enter a valid YouTube or Spotify track or playlist link.');
    canonicalUrl = parsed.canonicalUrl;
  }

  const out = await runTx(async (conn) => {
    const [alliance] = await conn.query(
      'SELECT id, name, founderFactionId FROM FactionAlliances '
      + 'WHERE id = ? AND status = \'active\' AND allianceType = \'union\' FOR UPDATE',
      [allianceId],
    );
    failIf(!alliance, 404, 'Active Union not found.');
    const mem = await getMemberRole(conn, req.user.id, Number(alliance.founderFactionId));
    failIf(!mem || !mem.isLeader, 403, 'Only the Union Leader can broadcast music to the Union.');

    if (isPlaying) {
      await conn.query(
        'INSERT INTO MusicBroadcasts (scopeType, scopeId, url, title, isPlaying, startedBy, startedByName) '
        + 'VALUES (\'union\', ?, ?, ?, 1, ?, ?) '
        + 'ON DUPLICATE KEY UPDATE url = VALUES(url), title = VALUES(title), isPlaying = 1, '
        + 'startedBy = VALUES(startedBy), startedByName = VALUES(startedByName), updatedAt = NOW()',
        [allianceId, canonicalUrl, title || null, req.user.id, String(req.user.name || '').slice(0, 64)],
      );
      // Automatically silence any active Faction Leader broadcasts inside this Union so music never mixes!
      await conn.query(
        'UPDATE MusicBroadcasts SET isPlaying = 0, updatedAt = NOW() '
        + 'WHERE scopeType = \'faction\' '
        + 'AND scopeId IN (SELECT factionId FROM FactionAllianceMembers WHERE allianceId = ?)',
        [allianceId],
      );
      return { isPlaying: true, url: canonicalUrl, title };
    }

    await conn.query(
      'INSERT INTO MusicBroadcasts (scopeType, scopeId, url, title, isPlaying, startedBy, startedByName) '
      + 'VALUES (\'union\', ?, \'\', NULL, 0, ?, ?) '
      + 'ON DUPLICATE KEY UPDATE isPlaying = 0, updatedAt = NOW()',
      [allianceId, req.user.id, String(req.user.name || '').slice(0, 64)],
    );
    return { isPlaying: false, url: '', title: '' };
  });

  res.json({ success: true, ...out });
});

export default router;
