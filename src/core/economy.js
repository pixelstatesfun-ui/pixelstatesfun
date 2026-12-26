/*
 * Core in-game currency, faction/union treasury, daily dues/tribute settlement,
 * war-zone progress tracking, and combat-zone detection.
 */

import pool from '../data/sql/mariadb.js';
import redis from '../data/redis/client.js';
import { TILE_SIZE } from './constants.js';
import { ACTIVITY_CELL_SIZE, getActivePixelZones } from '../data/redis/activePixelZones.js';
import {
  DEFAULT_FACTION_TAX_PERCENT,
  MAX_FACTION_WEALTH_TAX_PERCENT,
  PIXELS_PER_COIN,
  UNION_DAILY_DUES_PERCENT,
  calculateDailyMemberWealthTax,
  calculatePixelCoinAccrual,
  calculateIncrementalMemberTax,
  calculateUnionDailyDues,
  clampTributeAmount,
  getMaxFactionTaxRateForRank,
  normalizeUtcDateKey,
  resolveEffectiveFactionTaxRate,
  resolveEffectiveFactionWealthTaxRate,
} from '../utils/economyRules.js';
import {
  LIBERAL_DEMOCRACY_MAX_NAP_TRIBUTE,
  getEffectiveFactionMaxTaxRate,
  getEffectiveFactionMaxWealthTaxRate,
  getEffectiveUnionDuesPercent,
} from '../utils/factionGovernance.js';
import { getEnemyTerritoryHitMasks } from './warTerritoryMaskServer.js';
import {
  COMBAT_REGION_MULTIPLIER,
  buildWarSideSets,
  countQualifiedWarPixelsForBatch,
} from '../utils/warCombatRules.js';
import {
  applyExplicitVipGrant,
  applyPatreonVipSync,
  applyTemporaryVipGrant,
  isLiveVipCacheValid,
  resolvePostExpiryVip,
} from '../utils/vipLayeredExpiry.js';
import {
  createCoalescedCounterFlusher,
  createSingleFlight,
} from '../utils/pixelDrawReliability.js';
import {
  SYSTEM_TREASURY_ID,
  shouldRouteDebitToSystemTreasury,
} from '../utils/systemTreasury.js';
import {
  buildAutoWarEndPayload,
  evaluateWarInactivity,
} from '../utils/warInactivityRules.js';
import {
  buildIndexedWarGraph,
  createTtlSingleFlightCache,
} from '../utils/serverPerf.js';

let economySchemaPromise = null;
let warInactivityTimerStarted = false;
const WAR_INACTIVITY_SWEEP_INTERVAL_MS = 5 * 60 * 1000;
const WAR_INACTIVITY_CHECK_THROTTLE_MS = 30_000;
let lastWarInactivityCheckMs = 0;
const warInactivityFlight = createSingleFlight();

export function ensureEconomyAndWarSchema() {
  if (economySchemaPromise) return economySchemaPromise;
  economySchemaPromise = (async () => {
    const safeExec = async (sql) => {
      try {
        await pool.query(sql);
      } catch {
        // Ignore benign idempotent schema migration errors
      }
    };

    await safeExec(
      'CREATE TABLE IF NOT EXISTS UserEconomy ('
      + 'userId int unsigned NOT NULL,'
      + 'balance bigint NOT NULL DEFAULT 0,'
      + 'dailyEarned int NOT NULL DEFAULT 0,'
      + 'pixelProgress int NOT NULL DEFAULT 0,'
      + 'lastEarnedDate date DEFAULT NULL,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (userId)'
      + ')',
    );
    await safeExec(
      'ALTER TABLE UserEconomy ADD COLUMN IF NOT EXISTS pixelProgress int NOT NULL DEFAULT 0',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS FactionEconomy ('
      + 'factionId bigint unsigned NOT NULL,'
      + 'balance bigint NOT NULL DEFAULT 0,'
      + 'taxRate decimal(4,2) NOT NULL DEFAULT 3.00,'
      + 'wealthTaxRate decimal(4,2) NOT NULL DEFAULT 0.00,'
      + 'lastWealthTaxDate date DEFAULT NULL,'
      + 'lastLeaderSeizeDate date DEFAULT NULL,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (factionId)'
      + ')',
    );
    await safeExec(
      'ALTER TABLE FactionEconomy ALTER COLUMN taxRate SET DEFAULT 3.00',
    );
    await safeExec(
      'ALTER TABLE FactionEconomy ADD COLUMN IF NOT EXISTS wealthTaxRate decimal(4,2) NOT NULL DEFAULT 0.00',
    );
    await safeExec(
      'ALTER TABLE FactionEconomy ADD COLUMN IF NOT EXISTS lastWealthTaxDate date DEFAULT NULL',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS FactionMemberEconomy ('
      + 'factionId bigint unsigned NOT NULL,'
      + 'userId int unsigned NOT NULL,'
      + 'taxExempt tinyint(1) NOT NULL DEFAULT 0,'
      + 'dailyTaxPaid int NOT NULL DEFAULT 0,'
      + 'lastTaxDate date DEFAULT NULL,'
      + 'dailyWealthTaxPaid int NOT NULL DEFAULT 0,'
      + 'lastWealthTaxDate date DEFAULT NULL,'
      + 'PRIMARY KEY (factionId, userId)'
      + ')',
    );
    await safeExec(
      'ALTER TABLE FactionMemberEconomy ADD COLUMN IF NOT EXISTS dailyWealthTaxPaid int NOT NULL DEFAULT 0',
    );
    await safeExec(
      'ALTER TABLE FactionMemberEconomy ADD COLUMN IF NOT EXISTS lastWealthTaxDate date DEFAULT NULL',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS UnionEconomy ('
      + 'allianceId bigint unsigned NOT NULL,'
      + 'balance bigint NOT NULL DEFAULT 0,'
      + 'dailyTaxPool bigint NOT NULL DEFAULT 0,'
      + 'lastDuesDate date DEFAULT NULL,'
      + 'lastLeaderSeizeDate date DEFAULT NULL,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (allianceId)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS SystemTreasury ('
      + 'id tinyint unsigned NOT NULL DEFAULT 1,'
      + 'balance bigint NOT NULL DEFAULT 0,'
      + 'totalCollected bigint NOT NULL DEFAULT 0,'
      + 'totalPaidOut bigint NOT NULL DEFAULT 0,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (id)'
      + ')',
    );
    await safeExec(
      'INSERT IGNORE INTO SystemTreasury (id, balance, totalCollected, totalPaidOut) VALUES (1, 0, 0, 0)',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS EconomyLedger ('
      + 'id bigint unsigned NOT NULL AUTO_INCREMENT,'
      + 'entityType varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,'
      + 'entityId bigint unsigned NOT NULL,'
      + 'actorUserId int unsigned DEFAULT NULL,'
      + 'amount bigint NOT NULL,'
      + 'kind varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,'
      + 'note varchar(255) DEFAULT NULL,'
      + 'createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (id),'
      + 'KEY EconomyLedger_entity (entityType, entityId, id)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS FactionTributes ('
      + 'id bigint unsigned NOT NULL AUTO_INCREMENT,'
      + 'payerFactionId bigint unsigned NOT NULL,'
      + 'receiverFactionId bigint unsigned NOT NULL,'
      + 'dailyAmount tinyint unsigned NOT NULL,'
      + 'active tinyint(1) NOT NULL DEFAULT 1,'
      + 'lastCollectedDate date DEFAULT NULL,'
      + 'treatyLogId bigint unsigned DEFAULT NULL,'
      + 'createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (id),'
      + 'KEY FactionTributes_active (active, payerFactionId)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS WarCalls ('
      + 'id bigint unsigned NOT NULL AUTO_INCREMENT,'
      + 'warLogId bigint unsigned NOT NULL,'
      + 'warType varchar(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'ally\','
      + 'callerFactionId bigint unsigned NOT NULL,'
      + 'targetAllyFactionId bigint unsigned NOT NULL,'
      + 'enemyFactionId bigint unsigned NOT NULL,'
      + 'allianceId bigint unsigned DEFAULT NULL,'
      + 'side varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'attacker\','
      + 'status varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'pending\','
      + 'createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'decidedAt datetime DEFAULT NULL,'
      + 'PRIMARY KEY (id),'
      + 'KEY WarCalls_target (targetAllyFactionId, status),'
      + 'KEY WarCalls_war (warLogId)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS UnionWarBans ('
      + 'id bigint unsigned NOT NULL AUTO_INCREMENT,'
      + 'allianceId bigint unsigned NOT NULL,'
      + 'factionId bigint unsigned NOT NULL,'
      + 'warLogId bigint unsigned NOT NULL,'
      + 'enemyFactionId bigint unsigned NOT NULL,'
      + 'createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (id),'
      + 'UNIQUE KEY UnionWarBans_uniq (allianceId, factionId, warLogId)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS UnionWarEscalations ('
      + 'warLogId bigint unsigned NOT NULL,'
      + 'allianceId bigint unsigned NOT NULL,'
      + 'side varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'attacker\','
      + 'approvedBy int unsigned NOT NULL,'
      + 'createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (warLogId)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS CoalitionPeaceProposals ('
      + 'id bigint unsigned NOT NULL AUTO_INCREMENT,'
      + 'allianceId bigint unsigned NOT NULL,'
      + 'targetFactionId bigint unsigned NOT NULL,'
      + 'proposerFactionId bigint unsigned NOT NULL,'
      + 'proposerUserId int unsigned NOT NULL,'
      + 'terms longtext DEFAULT NULL,'
      + 'notes text DEFAULT NULL,'
      + 'status varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'pending\','
      + 'createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'decidedAt datetime DEFAULT NULL,'
      + 'PRIMARY KEY (id),'
      + 'KEY CoalitionPeaceProposals_coalition (allianceId, status)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS CoalitionPeaceVotes ('
      + 'proposalId bigint unsigned NOT NULL,'
      + 'factionId bigint unsigned NOT NULL,'
      + 'vote varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,'
      + 'voterUserId int unsigned NOT NULL,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (proposalId, factionId)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS WarZoneProgress ('
      + 'warLogId bigint unsigned NOT NULL,'
      + 'side varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,'
      + 'pixels bigint NOT NULL DEFAULT 0,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (warLogId, side)'
      + ')',
    );
    await safeExec(
      'ALTER TABLE WarZoneProgress ADD COLUMN IF NOT EXISTS updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
    );
    await safeExec(
      'ALTER TABLE Factions ADD COLUMN IF NOT EXISTS culture varchar(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'european\'',
    );
    await safeExec(
      'ALTER TABLE Factions ADD COLUMN IF NOT EXISTS ideology varchar(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'monarchism\'',
    );
    await safeExec(
      'ALTER TABLE Factions ADD COLUMN IF NOT EXISTS subIdeology varchar(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'feudal_monarchy\'',
    );
    await safeExec(
      'ALTER TABLE Factions ADD COLUMN IF NOT EXISTS governmentType varchar(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'monarchy\'',
    );
    await safeExec(
      'ALTER TABLE Factions ADD COLUMN IF NOT EXISTS electionTermDays tinyint unsigned NOT NULL DEFAULT 30',
    );
    await safeExec(
      'ALTER TABLE Factions ADD COLUMN IF NOT EXISTS termStartedAt datetime DEFAULT NULL',
    );
    await safeExec(
      'ALTER TABLE Factions ADD COLUMN IF NOT EXISTS termEndsAt datetime DEFAULT NULL',
    );
    await safeExec(
      'ALTER TABLE Factions ADD COLUMN IF NOT EXISTS governanceInitialized tinyint(1) NOT NULL DEFAULT 0',
    );
    await safeExec(
      'ALTER TABLE Factions ADD COLUMN IF NOT EXISTS ideologyChangeCount int unsigned NOT NULL DEFAULT 0',
    );
    await safeExec(
      'ALTER TABLE Factions ADD COLUMN IF NOT EXISTS ideologyChangedAt datetime DEFAULT NULL',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS FactionElectionVotes ('
      + 'factionId bigint unsigned NOT NULL,'
      + 'voterUserId int unsigned NOT NULL,'
      + 'candidateUserId int unsigned NOT NULL,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (factionId, voterUserId),'
      + 'KEY FactionElectionVotes_candidate (factionId, candidateUserId)'
      + ')',
    );
    if (!warInactivityTimerStarted) {
      warInactivityTimerStarted = true;
      const timer = setInterval(() => {
        settleInactiveWars().catch(() => {});
      }, WAR_INACTIVITY_SWEEP_INTERVAL_MS);
      if (typeof timer.unref === 'function') {
        timer.unref();
      }
    }
    await safeExec(
      'CREATE TABLE IF NOT EXISTS MusicBroadcasts ('
      + 'scopeType varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,'
      + 'scopeId bigint unsigned NOT NULL,'
      + 'url varchar(500) NOT NULL DEFAULT \'\','
      + 'title varchar(120) DEFAULT NULL,'
      + 'isPlaying tinyint(1) NOT NULL DEFAULT 0,'
      + 'startedBy int unsigned DEFAULT NULL,'
      + 'startedByName varchar(64) DEFAULT NULL,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (scopeType, scopeId)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS UserInventory ('
      + 'userId int unsigned NOT NULL,'
      + 'itemId varchar(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,'
      + 'quantity int unsigned NOT NULL DEFAULT 0,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (userId, itemId)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS UserActiveBoosts ('
      + 'userId int unsigned NOT NULL,'
      + 'cdBoostExpires datetime DEFAULT NULL,'
      + 'brush13Expires datetime DEFAULT NULL,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (userId)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS MarketplaceListings ('
      + 'id bigint unsigned NOT NULL AUTO_INCREMENT,'
      + 'sellerId int unsigned NOT NULL,'
      + 'itemId varchar(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,'
      + 'quantity int unsigned NOT NULL,'
      + 'totalPrice bigint unsigned NOT NULL,'
      + 'status varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'active\','
      + 'buyerId int unsigned DEFAULT NULL,'
      + 'createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (id),'
      + 'KEY MarketplaceListings_status (status, createdAt),'
      + 'KEY MarketplaceListings_seller (sellerId, status)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS RareDropAnnouncements ('
      + 'id bigint unsigned NOT NULL AUTO_INCREMENT,'
      + 'userId int unsigned NOT NULL,'
      + 'playerName varchar(64) NOT NULL,'
      + 'chestId varchar(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,'
      + 'itemName varchar(120) NOT NULL,'
      + 'itemNameTr varchar(120) NOT NULL,'
      + 'chance decimal(6,2) NOT NULL,'
      + 'createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (id),'
      + 'KEY RareDropAnnouncements_created (createdAt)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS UserVipEntitlements ('
      + 'userId int unsigned NOT NULL,'
      + 'tier tinyint unsigned NOT NULL,'
      + 'expiresAt datetime DEFAULT NULL,'
      + 'isPermanent tinyint(1) NOT NULL DEFAULT 0,'
      + 'source varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'admin\','
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (userId, tier),'
      + 'KEY UserVipEntitlements_expires (isPermanent, expiresAt)'
      + ')',
    );
    await safeExec(
      'ALTER TABLE UserVipEntitlements ADD COLUMN IF NOT EXISTS '
      + 'source varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'admin\'',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS BlackjackRooms ('
      + 'id bigint unsigned NOT NULL AUTO_INCREMENT,'
      + 'hostUserId int unsigned NOT NULL,'
      + 'betAmount bigint unsigned NOT NULL,'
      + 'maxPlayers tinyint unsigned NOT NULL DEFAULT 4,'
      + 'status varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'waiting\','
      + 'roundNumber int unsigned NOT NULL DEFAULT 0,'
      + 'stateJson longtext DEFAULT NULL,'
      + 'createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (id),'
      + 'KEY BlackjackRooms_status (status, updatedAt)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS BlackjackRoomPlayers ('
      + 'roomId bigint unsigned NOT NULL,'
      + 'userId int unsigned NOT NULL,'
      + 'seatIndex tinyint unsigned NOT NULL,'
      + 'ready tinyint(1) NOT NULL DEFAULT 0,'
      + 'joinedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (roomId, userId),'
      + 'UNIQUE KEY BlackjackRoomPlayers_seat (roomId, seatIndex),'
      + 'KEY BlackjackRoomPlayers_user (userId)'
      + ')',
    );
    await safeExec(
      'ALTER TABLE BlackjackRoomPlayers ALTER COLUMN ready SET DEFAULT 0',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS BlackjackDailyUsage ('
      + 'userId int unsigned NOT NULL,'
      + 'usageDate date NOT NULL,'
      + 'gamesPlayed int unsigned NOT NULL DEFAULT 0,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (userId, usageDate)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS RouletteRooms ('
      + 'id bigint unsigned NOT NULL AUTO_INCREMENT,'
      + 'hostUserId int unsigned NOT NULL,'
      + 'betAmount bigint unsigned NOT NULL,'
      + 'maxPlayers tinyint unsigned NOT NULL DEFAULT 6,'
      + 'status varchar(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'waiting\','
      + 'roundNumber int unsigned NOT NULL DEFAULT 0,'
      + 'stateJson longtext DEFAULT NULL,'
      + 'historyJson text DEFAULT NULL,'
      + 'createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (id),'
      + 'KEY RouletteRooms_status (status, updatedAt)'
      + ')',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS RouletteRoomPlayers ('
      + 'roomId bigint unsigned NOT NULL,'
      + 'userId int unsigned NOT NULL,'
      + 'seatIndex tinyint unsigned NOT NULL,'
      + 'ready tinyint(1) NOT NULL DEFAULT 0,'
      + 'joinedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (roomId, userId),'
      + 'UNIQUE KEY RouletteRoomPlayers_seat (roomId, seatIndex),'
      + 'KEY RouletteRoomPlayers_user (userId)'
      + ')',
    );
    await safeExec(
      'ALTER TABLE RouletteRoomPlayers ADD COLUMN IF NOT EXISTS ready tinyint(1) NOT NULL DEFAULT 0',
    );
    await safeExec(
      'CREATE TABLE IF NOT EXISTS RouletteDailyUsage ('
      + 'userId int unsigned NOT NULL,'
      + 'usageDate date NOT NULL,'
      + 'gamesPlayed int unsigned NOT NULL DEFAULT 0,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (userId, usageDate)'
      + ')',
    );
  })().catch((err) => {
    economySchemaPromise = null;
    throw err;
  });
  return economySchemaPromise;
}

async function persistUserVipEntitlements(conn, userId, entitlements = [], clearAll = false) {
  const uid = Number(userId) || 0;
  if (uid <= 0) return;
  if (clearAll || !entitlements.length) {
    await conn.query('DELETE FROM UserVipEntitlements WHERE userId = ?', [uid]);
    return;
  }
  const activeTiers = entitlements.map((entry) => Number(entry.tier));
  const placeholders = activeTiers.map(() => '?').join(',');
  await conn.query(
    `DELETE FROM UserVipEntitlements WHERE userId = ? AND tier NOT IN (${placeholders})`,
    [uid, ...activeTiers],
  );
  for (let i = 0; i < entitlements.length; i += 1) {
    const entry = entitlements[i];
    let source = 'admin';
    if (entry.source === 'patreon') {
      source = 'patreon';
    } else if (!entry.isPermanent && entry.source === 'shop') {
      source = 'shop';
    }
    // eslint-disable-next-line no-await-in-loop
    await conn.query(
      'INSERT INTO UserVipEntitlements (userId, tier, expiresAt, isPermanent, source) '
      + 'VALUES (?, ?, ?, ?, ?) '
      + 'ON DUPLICATE KEY UPDATE expiresAt = VALUES(expiresAt), '
      + 'isPermanent = VALUES(isPermanent), source = VALUES(source)',
      [
        uid,
        Number(entry.tier),
        entry.isPermanent ? null : entry.expiresAt,
        entry.isPermanent ? 1 : 0,
        source,
      ],
    );
  }
}

/**
 * Grants a temporary VIP pass inside an existing DB transaction while preserving
 * any active underlying paid/monthly/permanent VIP memberships.
 */
export async function grantTemporaryVipInTransaction(
  conn,
  {
    userId,
    currentVipTier = 0,
    currentVipExpires = null,
    grantTier = 0,
    durationMinutes = 60,
    nowMs = Date.now(),
  },
) {
  const uid = Number(userId) || 0;
  const existingRows = await conn.query(
    'SELECT tier, expiresAt, isPermanent, source FROM UserVipEntitlements WHERE userId = ? FOR UPDATE',
    [uid],
  );
  const result = applyTemporaryVipGrant({
    existingEntitlements: existingRows,
    currentVipTier,
    currentVipExpires,
    grantTier,
    durationMinutes,
    nowMs,
  });
  if (!result.ok) {
    return result;
  }
  await persistUserVipEntitlements(conn, uid, result.entitlementsToSave, false);
  await conn.query(
    'UPDATE Users SET vipTier = ?, vipExpires = ? WHERE id = ?',
    [result.newVipTier, result.isPermanent ? null : result.newExpiresAt, uid],
  );
  invalidateUserVipCache(uid);
  return result;
}

/**
 * Records an explicit/paid VIP grant (or clears all entitlements when vipTier === 0)
 * inside an existing DB transaction and updates Users to the highest active tier.
 */
export async function setExplicitUserVipInTransaction(
  conn,
  {
    userId,
    vipTier = 0,
    expires = null,
    nowMs = Date.now(),
  },
) {
  const uid = Number(userId) || 0;
  const [uRow] = await conn.query(
    'SELECT id, vipTier, vipExpires FROM Users WHERE id = ? FOR UPDATE',
    [uid],
  );
  if (!uRow) {
    return { found: false, activeVipTier: 0, activeVipExpires: null, isPermanent: false };
  }
  const existingRows = await conn.query(
    'SELECT tier, expiresAt, isPermanent, source FROM UserVipEntitlements WHERE userId = ? FOR UPDATE',
    [uid],
  );
  const resolved = applyExplicitVipGrant({
    existingEntitlements: existingRows,
    currentVipTier: Number(uRow.vipTier || 0),
    currentVipExpires: uRow.vipExpires || null,
    grantTier: vipTier,
    grantExpires: expires,
    nowMs,
  });
  await persistUserVipEntitlements(conn, uid, resolved.entitlementsToSave, resolved.clearAll);
  await conn.query(
    'UPDATE Users SET vipTier = ?, vipExpires = ? WHERE id = ?',
    [resolved.activeVipTier, resolved.isPermanent ? null : resolved.activeVipExpires, uid],
  );
  invalidateUserVipCache(uid);
  return { found: true, ...resolved };
}

/**
 * Synchronizes a user's Patreon-linked VIP tier inside an existing transaction
 * without overwriting independent Admin or Shop VIP entitlements.
 */
export async function syncPatreonUserVipInTransaction(
  conn,
  {
    userId,
    patreonTier = 0,
    patreonExpiresAt = null,
    nowMs = Date.now(),
  },
) {
  const uid = Number(userId) || 0;
  const [uRow] = await conn.query(
    'SELECT id, vipTier, vipExpires FROM Users WHERE id = ? FOR UPDATE',
    [uid],
  );
  if (!uRow) {
    return {
      found: false,
      activeVipTier: 0,
      activeVipExpires: null,
      isPermanent: false,
      vipSource: null,
      hasAdminVip: false,
      hasPatreonVip: false,
      fallbackVip: null,
    };
  }
  const existingRows = await conn.query(
    'SELECT tier, expiresAt, isPermanent, source FROM UserVipEntitlements WHERE userId = ? FOR UPDATE',
    [uid],
  );
  const resolved = applyPatreonVipSync({
    existingEntitlements: existingRows,
    currentVipTier: Number(uRow.vipTier || 0),
    currentVipExpires: uRow.vipExpires || null,
    patreonTier,
    patreonExpiresAt,
    nowMs,
  });
  await persistUserVipEntitlements(
    conn,
    uid,
    resolved.entitlementsToSave,
    resolved.entitlementsToSave.length === 0,
  );
  await conn.query(
    'UPDATE Users SET vipTier = ?, vipExpires = ? WHERE id = ?',
    [resolved.activeVipTier, resolved.isPermanent ? null : resolved.activeVipExpires, uid],
  );
  invalidateUserVipCache(uid);
  return { found: true, ...resolved };
}

/**
 * Standalone transactional wrapper for Patreon VIP sync (OAuth callback,
 * manual refresh, webhook, or periodic sweeper).
 */
export async function syncPatreonUserVip(userId, patreonTier = 0, patreonExpiresAt = null) {
  const uid = Number(userId) || 0;
  if (uid <= 0) {
    return { found: false, activeVipTier: 0, activeVipExpires: null };
  }
  await ensureEconomyAndWarSchema();
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const res = await syncPatreonUserVipInTransaction(conn, {
      userId: uid,
      patreonTier,
      patreonExpiresAt,
      nowMs: Date.now(),
    });
    await conn.commit();
    return res;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Reconciles a single user's VIP inside an existing transaction: removes expired
 * temporary VIPs and restores any preserved underlying monthly/permanent VIP.
 */
export async function reconcileExpiredUserVipInTransaction(conn, userId, nowMs = Date.now()) {
  const uid = Number(userId) || 0;
  const [uRow] = await conn.query(
    'SELECT id, vipTier, vipExpires FROM Users WHERE id = ? FOR UPDATE',
    [uid],
  );
  if (!uRow) {
    return {
      vipTier: 0,
      vipExpires: null,
      isPermanent: false,
      fallbackVip: null,
      needsUpdate: false,
      wasExpired: false,
      restoredUnderlyingVip: false,
    };
  }
  const existingRows = await conn.query(
    'SELECT tier, expiresAt, isPermanent, source FROM UserVipEntitlements WHERE userId = ? FOR UPDATE',
    [uid],
  );
  const resolved = resolvePostExpiryVip({
    existingEntitlements: existingRows,
    currentVipTier: Number(uRow.vipTier || 0),
    currentVipExpires: uRow.vipExpires || null,
    nowMs,
  });
  if (resolved.needsUpdate || existingRows.length !== resolved.activeEntitlements.length) {
    await persistUserVipEntitlements(
      conn,
      uid,
      resolved.activeEntitlements,
      resolved.activeEntitlements.length === 0,
    );
  }
  if (resolved.needsUpdate) {
    await conn.query(
      'UPDATE Users SET vipTier = ?, vipExpires = ? WHERE id = ?',
      [resolved.vipTier, resolved.isPermanent ? null : resolved.vipExpires, uid],
    );
    invalidateUserVipCache(uid);
  }
  return resolved;
}

/**
 * Fast, lazy reconciliation check for a single user. Avoids opening a write
 * transaction in the common case when the user's current VIP has not expired.
 */
export async function reconcileUserVipIfExpired(userId) {
  const uid = Number(userId) || 0;
  if (uid <= 0) {
    return {
      vipTier: 0,
      vipExpires: null,
      isPermanent: false,
      fallbackVip: null,
      updated: false,
      restored: false,
    };
  }
  try {
    await ensureEconomyAndWarSchema();
    const nowMs = Date.now();
    const nowDate = new Date(nowMs);
    const rows = await pool.query(
      'SELECT u.vipTier, u.vipExpires, '
      + '(SELECT COUNT(*) FROM UserVipEntitlements e '
      + ' WHERE e.userId = u.id AND (e.isPermanent = 1 OR e.expiresAt > ?)) AS activeEntCount '
      + 'FROM Users u WHERE u.id = ? LIMIT 1',
      [nowDate, uid],
    );
    if (!rows.length) {
      return {
        vipTier: 0,
        vipExpires: null,
        isPermanent: false,
        fallbackVip: null,
        updated: false,
        restored: false,
      };
    }
    const rawTier = Number(rows[0].vipTier || 0);
    const rawExp = rows[0].vipExpires ? new Date(rows[0].vipExpires) : null;
    const rawExpMs = rawExp && Number.isFinite(rawExp.getTime()) ? rawExp.getTime() : null;
    const activeEntCount = Number(rows[0].activeEntCount || 0);

    const rawExpired = rawTier > 0 && rawExpMs !== null && rawExpMs <= nowMs;
    const needsHeal = rawTier === 0 && activeEntCount > 0;

    if (!rawExpired && !needsHeal) {
      const isActive = rawTier > 0 && (rawExpMs === null || rawExpMs > nowMs);
      return {
        vipTier: isActive ? rawTier : 0,
        vipExpires: isActive && rawExpMs !== null ? rawExp : null,
        isPermanent: isActive && rawExpMs === null,
        fallbackVip: null,
        updated: false,
        restored: false,
      };
    }

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const resolved = await reconcileExpiredUserVipInTransaction(conn, uid, Date.now());
      await conn.commit();
      return {
        vipTier: resolved.vipTier,
        vipExpires: resolved.vipExpires,
        isPermanent: resolved.isPermanent,
        fallbackVip: resolved.fallbackVip,
        updated: resolved.needsUpdate,
        restored: resolved.restoredUnderlyingVip || (needsHeal && resolved.vipTier > 0),
      };
    } catch {
      await conn.rollback();
      return {
        vipTier: 0,
        vipExpires: null,
        isPermanent: false,
        fallbackVip: null,
        updated: false,
        restored: false,
      };
    } finally {
      conn.release();
    }
  } catch {
    return {
      vipTier: 0,
      vipExpires: null,
      isPermanent: false,
      fallbackVip: null,
      updated: false,
      restored: false,
    };
  }
}

/**
 * Returns the user's current active VIP status (reconciling any expired temporary
 * VIP first) plus any preserved lower-tier fallback VIP waiting underneath.
 */
export async function getUserVipStatusSnapshot(userId) {
  const uid = Number(userId) || 0;
  if (uid <= 0) {
    return {
      tier: 0,
      expiresAt: null,
      isPermanent: false,
      hasAdminVip: false,
      hasPatreonVip: false,
      hasMonthlyVip: false,
      vipSource: null,
      fallbackVip: null,
    };
  }
  const current = await reconcileUserVipIfExpired(uid);
  let fallbackVip = current.fallbackVip;
  let hasAdminVip = Boolean(current.isPermanent);
  let hasPatreonVip = false;
  let vipSource = current.vipTier > 0 ? 'admin' : null;

  if (current.vipTier > 0) {
    try {
      const entRows = await pool.query(
        'SELECT tier, expiresAt, isPermanent, source FROM UserVipEntitlements '
        + 'WHERE userId = ? AND (isPermanent = 1 OR expiresAt > ?) '
        + 'ORDER BY tier DESC',
        [uid, new Date()],
      );
      if (entRows.length) {
        const resolveRowSource = (row) => {
          if (row.source === 'patreon') return 'patreon';
          if (!Number(row.isPermanent) && row.source === 'shop') return 'shop';
          return 'admin';
        };
        hasAdminVip = entRows.some((r) => resolveRowSource(r) === 'admin');
        hasPatreonVip = entRows.some((r) => resolveRowSource(r) === 'patreon');
        const topEnt = entRows[0];
        vipSource = resolveRowSource(topEnt);
        if (!fallbackVip) {
          const fb = entRows.find((r) => Number(r.tier) < current.vipTier);
          if (fb) {
            fallbackVip = {
              tier: Number(fb.tier),
              expiresAt: Number(fb.isPermanent)
                ? null
                : (fb.expiresAt ? new Date(fb.expiresAt).toISOString() : null),
              isPermanent: Boolean(Number(fb.isPermanent)),
              source: resolveRowSource(fb),
            };
          }
        }
      } else {
        // Legacy Users.vipTier without entitlement rows was granted via Admin panel
        hasAdminVip = true;
        vipSource = 'admin';
      }
    } catch {
      // Optional metadata fallback
      hasAdminVip = Boolean(current.isPermanent);
    }
  }

  if (fallbackVip && fallbackVip.expiresAt instanceof Date) {
    fallbackVip = {
      ...fallbackVip,
      expiresAt: fallbackVip.expiresAt.toISOString(),
    };
  }
  const activeAdminVip = current.vipTier > 0 ? hasAdminVip : false;
  const activePatreonVip = current.vipTier > 0 ? hasPatreonVip : false;
  return {
    tier: current.vipTier,
    expiresAt: current.vipExpires ? current.vipExpires.toISOString() : null,
    isPermanent: Boolean(current.isPermanent),
    hasAdminVip: activeAdminVip,
    hasPatreonVip: activePatreonVip,
    hasMonthlyVip: Boolean(activeAdminVip || activePatreonVip),
    vipSource: current.vipTier > 0 ? vipSource : null,
    fallbackVip: fallbackVip || null,
  };
}

const userVipCache = new Map();
const USER_VIP_CACHE_TTL_MS = 30_000;
const userVipFlight = createSingleFlight();

export function invalidateUserVipCache(userId) {
  const uid = Number(userId) || 0;
  if (uid > 0) {
    userVipCache.delete(uid);
  }
}

/**
 * Fast cached live VIP lookup for hot paths (pixel drawing, chat) that
 * immediately detects and reconciles timed/market VIP expiry on the exact
 * millisecond `vipExpires` elapses—even while the user paints non-stop.
 */
export async function getUserLiveVipState(userId, fallbackVipTier = 0) {
  const uid = Number(userId) || 0;
  const fallbackTier = Number(fallbackVipTier) || 0;
  if (uid <= 0) {
    return {
      vipTier: 0,
      vipExpires: null,
      isPermanent: false,
      reconciled: false,
      changed: false,
    };
  }
  const now = Date.now();
  const cached = userVipCache.get(uid);
  if (isLiveVipCacheValid(cached, now)) {
    return {
      vipTier: cached.vipTier,
      vipExpires: cached.vipExpires,
      isPermanent: cached.isPermanent,
      reconciled: false,
      changed: cached.vipTier !== fallbackTier,
    };
  }
  try {
    const resolved = await userVipFlight.run(uid, async () => {
      const freshNow = Date.now();
      const rechecked = userVipCache.get(uid);
      if (isLiveVipCacheValid(rechecked, freshNow)) {
        return {
          vipTier: rechecked.vipTier,
          vipExpires: rechecked.vipExpires,
          isPermanent: rechecked.isPermanent,
          updated: false,
          restored: false,
        };
      }
      const next = await reconcileUserVipIfExpired(uid);
      const entry = {
        vipTier: next.vipTier,
        vipExpires: next.vipExpires || null,
        isPermanent: Boolean(next.isPermanent),
        cachedUntil: Date.now() + USER_VIP_CACHE_TTL_MS,
      };
      userVipCache.set(uid, entry);
      if (userVipCache.size > 5000) {
        userVipCache.delete(userVipCache.keys().next().value);
      }
      return next;
    });
    return {
      vipTier: resolved.vipTier,
      vipExpires: resolved.vipExpires || null,
      isPermanent: Boolean(resolved.isPermanent),
      reconciled: Boolean(resolved.updated || resolved.restored),
      changed: Boolean(resolved.updated || resolved.restored)
        || resolved.vipTier !== fallbackTier,
    };
  } catch {
    return {
      vipTier: fallbackTier,
      vipExpires: null,
      isPermanent: false,
      reconciled: false,
      changed: false,
    };
  }
}

const userBoostCache = new Map();
const USER_BOOST_CACHE_TTL_MS = 30_000;
const userBoostFlight = createSingleFlight();

export function invalidateUserBoostCache(userId) {
  const uid = Number(userId) || 0;
  if (uid > 0) {
    userBoostCache.delete(uid);
  }
}

export async function getUserActiveBoosts(userId) {
  const uid = Number(userId) || 0;
  if (uid <= 0) {
    return {
      cdBoostExpires: null,
      brush13Expires: null,
      cdBoostActive: false,
      brush13Active: false,
    };
  }
  const now = Date.now();
  const cached = userBoostCache.get(uid);
  if (cached && cached.expiresAt > now) {
    const cdExp = cached.cdBoostExpires;
    const brExp = cached.brush13Expires;
    return {
      cdBoostExpires: cdExp,
      brush13Expires: brExp,
      cdBoostActive: Boolean(cdExp && cdExp.getTime() > now),
      brush13Active: Boolean(brExp && brExp.getTime() > now),
    };
  }
  try {
    const entry = await userBoostFlight.run(uid, async () => {
      const freshNow = Date.now();
      const rechecked = userBoostCache.get(uid);
      if (rechecked && rechecked.expiresAt > freshNow) {
        return rechecked;
      }
      await ensureEconomyAndWarSchema();
      const rows = await pool.query(
        'SELECT cdBoostExpires, brush13Expires FROM UserActiveBoosts WHERE userId = ? LIMIT 1',
        [uid],
      );
      const cdBoostExpires = rows[0]?.cdBoostExpires ? new Date(rows[0].cdBoostExpires) : null;
      const brush13Expires = rows[0]?.brush13Expires ? new Date(rows[0].brush13Expires) : null;
      const validCd = cdBoostExpires && Number.isFinite(cdBoostExpires.getTime()) && cdBoostExpires.getTime() > freshNow
        ? cdBoostExpires : null;
      const validBrush = brush13Expires && Number.isFinite(brush13Expires.getTime()) && brush13Expires.getTime() > freshNow
        ? brush13Expires : null;
      const next = {
        cdBoostExpires: validCd,
        brush13Expires: validBrush,
        expiresAt: freshNow + USER_BOOST_CACHE_TTL_MS,
      };
      userBoostCache.set(uid, next);
      if (userBoostCache.size > 5000) {
        userBoostCache.delete(userBoostCache.keys().next().value);
      }
      return next;
    });
    const checkNow = Date.now();
    const cdExp = entry.cdBoostExpires;
    const brExp = entry.brush13Expires;
    return {
      cdBoostExpires: cdExp,
      brush13Expires: brExp,
      cdBoostActive: Boolean(cdExp && cdExp.getTime() > checkNow),
      brush13Active: Boolean(brExp && brExp.getTime() > checkNow),
    };
  } catch {
    return {
      cdBoostExpires: null,
      brush13Expires: null,
      cdBoostActive: false,
      brush13Active: false,
    };
  }
}

export async function addUserInventoryItem(connection, userId, itemId, quantity = 1) {
  const uid = Number(userId) || 0;
  const qty = Math.floor(Number(quantity) || 0);
  if (uid <= 0 || qty <= 0) return;
  await connection.query(
    'INSERT INTO UserInventory (userId, itemId, quantity) VALUES (?, ?, ?) '
    + 'ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity)',
    [uid, String(itemId), qty],
  );
}

export async function consumeUserInventoryItem(connection, userId, itemId, quantity = 1) {
  const uid = Number(userId) || 0;
  const qty = Math.floor(Number(quantity) || 0);
  if (uid <= 0 || qty <= 0) return false;
  const rows = await connection.query(
    'SELECT quantity FROM UserInventory WHERE userId = ? AND itemId = ? FOR UPDATE',
    [uid, String(itemId)],
  );
  const owned = Number(rows[0]?.quantity || 0);
  if (owned < qty) {
    return false;
  }
  const remaining = owned - qty;
  if (remaining <= 0) {
    await connection.query(
      'DELETE FROM UserInventory WHERE userId = ? AND itemId = ?',
      [uid, String(itemId)],
    );
  } else {
    await connection.query(
      'UPDATE UserInventory SET quantity = ? WHERE userId = ? AND itemId = ?',
      [remaining, uid, String(itemId)],
    );
  }
  return true;
}

export function getUtcDateString(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

export async function recordLedgerEntry(
  connection,
  { entityType, entityId, actorUserId = null, amount, kind, note = null },
) {
  await connection.query(
    'INSERT INTO EconomyLedger (entityType, entityId, actorUserId, amount, kind, note) '
    + 'VALUES (?, ?, ?, ?, ?, ?)',
    [entityType, entityId, actorUserId, amount, kind, note ? String(note).slice(0, 255) : null],
  );
}

export async function creditSystemTreasury(
  connection,
  amount,
  kind,
  note = null,
  actorUserId = null,
) {
  const credit = Math.max(0, Math.floor(Number(amount) || 0));
  if (credit <= 0) return;
  await connection.query(
    'INSERT INTO SystemTreasury (id, balance, totalCollected, totalPaidOut) VALUES (?, ?, ?, 0) '
    + 'ON DUPLICATE KEY UPDATE balance = balance + VALUES(balance), '
    + 'totalCollected = totalCollected + VALUES(totalCollected)',
    [SYSTEM_TREASURY_ID, credit, credit],
  );
  await recordLedgerEntry(connection, {
    entityType: 'system',
    entityId: SYSTEM_TREASURY_ID,
    actorUserId,
    amount: credit,
    kind,
    note,
  });
}

export async function getSystemTreasuryForUpdate(connection) {
  await connection.query(
    'INSERT IGNORE INTO SystemTreasury (id, balance, totalCollected, totalPaidOut) VALUES (?, 0, 0, 0)',
    [SYSTEM_TREASURY_ID],
  );
  const rows = await connection.query(
    'SELECT balance, totalCollected, totalPaidOut FROM SystemTreasury WHERE id = ? FOR UPDATE',
    [SYSTEM_TREASURY_ID],
  );
  return {
    balance: Number(rows[0]?.balance || 0),
    totalCollected: Number(rows[0]?.totalCollected || 0),
    totalPaidOut: Number(rows[0]?.totalPaidOut || 0),
  };
}

export async function debitSystemTreasury(
  connection,
  amount,
  kind,
  note = null,
  actorUserId = null,
) {
  const cost = Math.max(0, Math.floor(Number(amount) || 0));
  if (cost <= 0) return true;
  await connection.query(
    'INSERT IGNORE INTO SystemTreasury (id, balance, totalCollected, totalPaidOut) VALUES (?, 0, 0, 0)',
    [SYSTEM_TREASURY_ID],
  );
  const res = await connection.query(
    'UPDATE SystemTreasury SET balance = balance - ?, totalPaidOut = totalPaidOut + ? '
    + 'WHERE id = ? AND balance >= ?',
    [cost, cost, SYSTEM_TREASURY_ID, cost],
  );
  if (Number(res?.affectedRows || 0) !== 1) {
    return false;
  }
  await recordLedgerEntry(connection, {
    entityType: 'system',
    entityId: SYSTEM_TREASURY_ID,
    actorUserId,
    amount: -cost,
    kind,
    note,
  });
  return true;
}

export async function getSystemTreasurySnapshot(connection = pool) {
  await ensureEconomyAndWarSchema();
  const rows = await connection.query(
    'SELECT balance, totalCollected, totalPaidOut, updatedAt FROM SystemTreasury WHERE id = ? LIMIT 1',
    [SYSTEM_TREASURY_ID],
  );
  const row = rows[0];
  return {
    balance: Number(row?.balance || 0),
    totalCollected: Number(row?.totalCollected || 0),
    totalPaidOut: Number(row?.totalPaidOut || 0),
    updatedAt: row?.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  };
}

export async function debitUserCoins(
  connection,
  userId,
  amount,
  kind,
  note = null,
  options = {},
) {
  const cost = Math.max(0, Math.floor(Number(amount) || 0));
  if (cost <= 0) return true;
  await connection.query(
    'INSERT IGNORE INTO UserEconomy (userId, balance, dailyEarned) VALUES (?, 0, 0)',
    [userId],
  );
  const rows = await connection.query(
    'SELECT balance FROM UserEconomy WHERE userId = ? FOR UPDATE',
    [userId],
  );
  const balance = Number(rows[0]?.balance || 0);
  if (balance < cost) {
    return false;
  }
  await connection.query(
    'UPDATE UserEconomy SET balance = balance - ? WHERE userId = ?',
    [cost, userId],
  );
  await recordLedgerEntry(connection, {
    entityType: 'user',
    entityId: userId,
    actorUserId: userId,
    amount: -cost,
    kind,
    note,
  });
  if (shouldRouteDebitToSystemTreasury(kind, options)) {
    await creditSystemTreasury(
      connection,
      cost,
      kind,
      note || `User #${userId} spent ${cost} coins (${kind})`,
      userId,
    );
  }
  return true;
}

export async function creditUserCoins(connection, userId, amount, kind, note = null, actorUserId = null) {
  const credit = Math.max(0, Math.floor(Number(amount) || 0));
  if (credit <= 0) return;
  await connection.query(
    'INSERT INTO UserEconomy (userId, balance, dailyEarned) VALUES (?, ?, 0) '
    + 'ON DUPLICATE KEY UPDATE balance = balance + VALUES(balance)',
    [userId, credit],
  );
  await recordLedgerEntry(connection, {
    entityType: 'user',
    entityId: userId,
    actorUserId: actorUserId || userId,
    amount: credit,
    kind,
    note,
  });
}

export async function debitFactionCoins(
  connection,
  factionId,
  amount,
  kind,
  note = null,
  actorUserId = null,
  options = {},
) {
  const cost = Math.max(0, Math.floor(Number(amount) || 0));
  if (cost <= 0) return true;
  await connection.query(
    'INSERT IGNORE INTO FactionEconomy (factionId, balance, taxRate) VALUES (?, 0, ?)',
    [factionId, DEFAULT_FACTION_TAX_PERCENT],
  );
  const rows = await connection.query(
    'SELECT balance FROM FactionEconomy WHERE factionId = ? FOR UPDATE',
    [factionId],
  );
  const balance = Number(rows[0]?.balance || 0);
  if (balance < cost) {
    return false;
  }
  await connection.query(
    'UPDATE FactionEconomy SET balance = balance - ? WHERE factionId = ?',
    [cost, factionId],
  );
  await recordLedgerEntry(connection, {
    entityType: 'faction',
    entityId: factionId,
    actorUserId,
    amount: -cost,
    kind,
    note,
  });
  if (shouldRouteDebitToSystemTreasury(kind, options)) {
    await creditSystemTreasury(
      connection,
      cost,
      kind,
      note || `Faction #${factionId} spent ${cost} coins (${kind})`,
      actorUserId,
    );
  }
  return true;
}

export async function creditFactionCoins(connection, factionId, amount, kind, note = null, actorUserId = null) {
  const credit = Math.max(0, Math.floor(Number(amount) || 0));
  if (credit <= 0) return;
  await connection.query(
    'INSERT INTO FactionEconomy (factionId, balance, taxRate) VALUES (?, ?, ?) '
    + 'ON DUPLICATE KEY UPDATE balance = balance + VALUES(balance)',
    [factionId, credit, DEFAULT_FACTION_TAX_PERCENT],
  );
  await recordLedgerEntry(connection, {
    entityType: 'faction',
    entityId: factionId,
    actorUserId,
    amount: credit,
    kind,
    note,
  });
}

export async function debitUnionCoins(
  connection,
  allianceId,
  amount,
  kind,
  note = null,
  actorUserId = null,
  options = {},
) {
  const cost = Math.max(0, Math.floor(Number(amount) || 0));
  if (cost <= 0) return true;
  await connection.query(
    'INSERT IGNORE INTO UnionEconomy (allianceId, balance, dailyTaxPool) VALUES (?, 0, 0)',
    [allianceId],
  );
  const rows = await connection.query(
    'SELECT balance FROM UnionEconomy WHERE allianceId = ? FOR UPDATE',
    [allianceId],
  );
  const balance = Number(rows[0]?.balance || 0);
  if (balance < cost) {
    return false;
  }
  await connection.query(
    'UPDATE UnionEconomy SET balance = balance - ? WHERE allianceId = ?',
    [cost, allianceId],
  );
  await recordLedgerEntry(connection, {
    entityType: 'union',
    entityId: allianceId,
    actorUserId,
    amount: -cost,
    kind,
    note,
  });
  if (shouldRouteDebitToSystemTreasury(kind, options)) {
    await creditSystemTreasury(
      connection,
      cost,
      kind,
      note || `Union #${allianceId} spent ${cost} coins (${kind})`,
      actorUserId,
    );
  }
  return true;
}

export async function creditUnionCoins(
  connection,
  allianceId,
  amount,
  kind,
  note = null,
  actorUserId = null,
  isDailyDues = false,
) {
  const credit = Math.max(0, Math.floor(Number(amount) || 0));
  if (credit <= 0) return;
  const today = getUtcDateString();
  if (isDailyDues) {
    await connection.query(
      'INSERT INTO UnionEconomy (allianceId, balance, dailyTaxPool, lastDuesDate) VALUES (?, ?, ?, ?) '
      + 'ON DUPLICATE KEY UPDATE balance = balance + VALUES(balance), '
      + 'dailyTaxPool = IF(lastDuesDate = ?, dailyTaxPool + VALUES(dailyTaxPool), VALUES(dailyTaxPool)), '
      + 'lastDuesDate = ?',
      [allianceId, credit, credit, today, today, today],
    );
  } else {
    // Donations NEVER enter dailyTaxPool so Union Leaders can NEVER seize/withdraw donations!
    await connection.query(
      'INSERT INTO UnionEconomy (allianceId, balance, dailyTaxPool) VALUES (?, ?, 0) '
      + 'ON DUPLICATE KEY UPDATE balance = balance + VALUES(balance)',
      [allianceId, credit],
    );
  }
  await recordLedgerEntry(connection, {
    entityType: 'union',
    entityId: allianceId,
    actorUserId,
    amount: credit,
    kind,
    note,
  });
}

let lastSettlementCheckMs = 0;

/**
 * Idempotently settles daily Peace Treaty tributes (max 25/day) and
 * daily Union 1% dues from member faction treasuries once per UTC day.
 */
async function settleSingleTribute(tributeId, today) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const rows = await connection.query(
      'SELECT id, payerFactionId, receiverFactionId, dailyAmount, '
      + 'DATE_FORMAT(lastCollectedDate, \'%Y-%m-%d\') AS lastCollectedDate '
      + 'FROM FactionTributes WHERE id = ? AND active = 1 FOR UPDATE',
      [tributeId],
    );
    const lastCollected = normalizeUtcDateKey(rows[0]?.lastCollectedDate);
    if (!rows.length || (lastCollected && lastCollected >= today)) {
      await connection.commit();
      return;
    }
    const payerId = Number(rows[0].payerFactionId);
    const receiverId = Number(rows[0].receiverFactionId);
    const wanted = clampTributeAmount(rows[0].dailyAmount, LIBERAL_DEMOCRACY_MAX_NAP_TRIBUTE);
    await connection.query(
      'INSERT IGNORE INTO FactionEconomy (factionId, balance, taxRate) VALUES (?, 0, ?), (?, 0, ?)',
      [payerId, DEFAULT_FACTION_TAX_PERCENT, receiverId, DEFAULT_FACTION_TAX_PERCENT],
    );
    const payerRows = await connection.query(
      'SELECT balance FROM FactionEconomy WHERE factionId = ? FOR UPDATE',
      [payerId],
    );
    const payerBal = Math.max(0, Number(payerRows[0]?.balance || 0));
    const actual = Math.min(payerBal, wanted);
    if (actual > 0) {
      await connection.query(
        'UPDATE FactionEconomy SET balance = balance - ? WHERE factionId = ?',
        [actual, payerId],
      );
      await recordLedgerEntry(connection, {
        entityType: 'faction',
        entityId: payerId,
        amount: -actual,
        kind: 'tribute_paid',
        note: `Daily peace tribute to faction #${receiverId}`,
      });
      await creditFactionCoins(
        connection,
        receiverId,
        actual,
        'tribute_received',
        `Daily peace tribute from faction #${payerId}`,
      );
    }
    await connection.query(
      'UPDATE FactionTributes SET lastCollectedDate = ? WHERE id = ?',
      [today, tributeId],
    );
    await connection.commit();
  } catch {
    await connection.rollback();
  } finally {
    connection.release();
  }
}

async function collectSingleMemberUnionDues(connection, unionId, fid, duesPercent = UNION_DAILY_DUES_PERCENT) {
  await connection.query(
    'INSERT IGNORE INTO FactionEconomy (factionId, balance, taxRate) VALUES (?, 0, ?)',
    [fid, DEFAULT_FACTION_TAX_PERCENT],
  );
  const fRows = await connection.query(
    'SELECT balance FROM FactionEconomy WHERE factionId = ? FOR UPDATE',
    [fid],
  );
  const dues = calculateUnionDailyDues(Number(fRows[0]?.balance || 0), duesPercent);
  if (dues > 0) {
    await connection.query(
      'UPDATE FactionEconomy SET balance = balance - ? WHERE factionId = ?',
      [dues, fid],
    );
    await recordLedgerEntry(connection, {
      entityType: 'faction',
      entityId: fid,
      amount: -dues,
      kind: 'union_dues',
      note: `Daily ${duesPercent}% Union dues to Union #${unionId}`,
    });
  }
  return dues;
}

async function settleSingleUnionDues(unionId, today) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query(
      'INSERT IGNORE INTO UnionEconomy (allianceId, balance, dailyTaxPool) VALUES (?, 0, 0)',
      [unionId],
    );
    const uRows = await connection.query(
      'SELECT ue.allianceId, DATE_FORMAT(ue.lastDuesDate, \'%Y-%m-%d\') AS lastDuesDate, '
      + 'f.ideology AS founderIdeology '
      + 'FROM UnionEconomy ue '
      + 'LEFT JOIN FactionAlliances a ON a.id = ue.allianceId '
      + 'LEFT JOIN Factions f ON f.id = a.founderFactionId '
      + 'WHERE ue.allianceId = ? FOR UPDATE',
      [unionId],
    );
    const lastDues = normalizeUtcDateKey(uRows[0]?.lastDuesDate);
    if (lastDues && lastDues >= today) {
      await connection.commit();
      return;
    }
    const duesPercent = getEffectiveUnionDuesPercent({
      basePercent: UNION_DAILY_DUES_PERCENT,
      founderIdeology: uRows[0]?.founderIdeology,
    });
    const members = await connection.query(
      'SELECT factionId FROM FactionAllianceMembers WHERE allianceId = ? ORDER BY factionId ASC',
      [unionId],
    );
    const collectedTotal = await members.reduce(
      (chain, m) => chain.then(async (sum) => {
        const dues = await collectSingleMemberUnionDues(connection, unionId, Number(m.factionId), duesPercent);
        return sum + dues;
      }),
      Promise.resolve(0),
    );
    if (collectedTotal > 0) {
      await creditUnionCoins(
        connection,
        unionId,
        collectedTotal,
        'union_dues',
        `Daily ${duesPercent}% dues collected from ${members.length} member factions`,
        null,
        true,
      );
    } else {
      await connection.query(
        'UPDATE UnionEconomy SET dailyTaxPool = 0, lastDuesDate = ? WHERE allianceId = ?',
        [today, unionId],
      );
    }
    await connection.commit();
  } catch {
    await connection.rollback();
  } finally {
    connection.release();
  }
}

async function collectSingleMemberWealthTax(
  factionId,
  userId,
  wealthTaxRate,
  today,
  maxWealthTaxRate = MAX_FACTION_WEALTH_TAX_PERCENT,
) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // Canonical lock order: UserEconomy -> FactionEconomy -> FactionMemberEconomy
    const uRows = await connection.query(
      'SELECT balance FROM UserEconomy WHERE userId = ? FOR UPDATE',
      [userId],
    );
    const memberBalance = Math.max(0, Number(uRows[0]?.balance || 0));
    if (memberBalance <= 0) {
      await connection.commit();
      return 0;
    }

    await connection.query(
      'INSERT IGNORE INTO FactionEconomy (factionId, balance, taxRate) VALUES (?, 0, ?)',
      [factionId, DEFAULT_FACTION_TAX_PERCENT],
    );
    await connection.query(
      'SELECT balance FROM FactionEconomy WHERE factionId = ? FOR UPDATE',
      [factionId],
    );
    await connection.query(
      'INSERT IGNORE INTO FactionMemberEconomy (factionId, userId, taxExempt, dailyTaxPaid, dailyWealthTaxPaid) '
      + 'VALUES (?, ?, 0, 0, 0)',
      [factionId, userId],
    );
    const mRows = await connection.query(
      'SELECT taxExempt, DATE_FORMAT(lastWealthTaxDate, \'%Y-%m-%d\') AS lastWealthTaxDate '
      + 'FROM FactionMemberEconomy WHERE factionId = ? AND userId = ? FOR UPDATE',
      [factionId, userId],
    );
    const lastPaid = normalizeUtcDateKey(mRows[0]?.lastWealthTaxDate);
    if (lastPaid && lastPaid >= today) {
      await connection.commit();
      return 0;
    }
    const taxExempt = Boolean(Number(mRows[0]?.taxExempt));
    const taxDue = calculateDailyMemberWealthTax({
      memberBalance,
      wealthTaxRatePercent: wealthTaxRate,
      maxWealthTaxRate,
      taxExempt,
    });

    if (taxDue > 0) {
      await connection.query(
        'UPDATE UserEconomy SET balance = balance - ? WHERE userId = ?',
        [taxDue, userId],
      );
      await recordLedgerEntry(connection, {
        entityType: 'user',
        entityId: userId,
        amount: -taxDue,
        kind: 'wealth_tax',
        note: `Daily ${wealthTaxRate}% faction wealth tax (Faction #${factionId})`,
      });
      await connection.query(
        'UPDATE FactionEconomy SET balance = balance + ? WHERE factionId = ?',
        [taxDue, factionId],
      );
      await recordLedgerEntry(connection, {
        entityType: 'faction',
        entityId: factionId,
        actorUserId: userId,
        amount: taxDue,
        kind: 'wealth_tax_in',
        note: `Daily ${wealthTaxRate}% wealth tax from member #${userId}`,
      });
    }

    await connection.query(
      'UPDATE FactionMemberEconomy SET dailyWealthTaxPaid = ?, lastWealthTaxDate = ? '
      + 'WHERE factionId = ? AND userId = ?',
      [taxDue, today, factionId, userId],
    );
    await connection.commit();
    return taxDue;
  } catch {
    await connection.rollback();
    return 0;
  } finally {
    connection.release();
  }
}

async function settleSingleFactionWealthTax(
  factionId,
  rawWealthTaxRate,
  today,
  ideology,
  governmentType,
) {
  const maxWealthTaxRate = getEffectiveFactionMaxWealthTaxRate({
    baseMaxWealthTaxRate: MAX_FACTION_WEALTH_TAX_PERCENT,
    ideology,
    governmentType,
  });
  const wealthTaxRate = resolveEffectiveFactionWealthTaxRate(rawWealthTaxRate, maxWealthTaxRate);
  if (wealthTaxRate <= 0) return;

  const members = await pool.query(
    'SELECT uf.uid FROM UserFactions uf '
    + 'INNER JOIN UserEconomy ue ON ue.userId = uf.uid AND ue.balance > 0 '
    + 'LEFT JOIN FactionMemberEconomy fme ON fme.factionId = uf.fid AND fme.userId = uf.uid '
    + 'WHERE uf.fid = ? AND COALESCE(fme.taxExempt, 0) = 0 '
    + 'AND (fme.lastWealthTaxDate IS NULL OR fme.lastWealthTaxDate < ?) '
    + 'ORDER BY uf.uid ASC',
    [factionId, today],
  );

  await members.reduce(
    (chain, m) => chain.then(() => collectSingleMemberWealthTax(
      Number(factionId),
      Number(m.uid),
      wealthTaxRate,
      today,
      maxWealthTaxRate,
    )),
    Promise.resolve(),
  );

  await pool.query(
    'UPDATE FactionEconomy SET lastWealthTaxDate = ? WHERE factionId = ?',
    [today, factionId],
  );
}

export async function settleDailyEconomyDues(force = false) {
  const now = Date.now();
  if (!force && now - lastSettlementCheckMs < 60_000) {
    return;
  }
  lastSettlementCheckMs = now;
  await ensureEconomyAndWarSchema();
  const today = getUtcDateString();

  // 1. Settle pending daily tributes sequentially
  try {
    const dueTributes = await pool.query(
      'SELECT id FROM FactionTributes '
      + 'WHERE active = 1 AND (lastCollectedDate IS NULL OR lastCollectedDate < ?) '
      + 'LIMIT 200',
      [today],
    );
    await dueTributes.reduce(
      (chain, tribute) => chain.then(() => settleSingleTribute(tribute.id, today)),
      Promise.resolve(),
    );
  } catch {
    // Non-fatal settlement error
  }

  // 2. Settle Union daily dues from member factions sequentially
  try {
    const activeUnions = await pool.query(
      'SELECT a.id FROM FactionAlliances a '
      + 'LEFT JOIN UnionEconomy ue ON ue.allianceId = a.id '
      + 'WHERE a.status = \'active\' AND a.allianceType = \'union\' '
      + 'AND (ue.lastDuesDate IS NULL OR ue.lastDuesDate < ?) LIMIT 100',
      [today],
    );
    await activeUnions.reduce(
      (chain, union) => chain.then(() => settleSingleUnionDues(union.id, today)),
      Promise.resolve(),
    );
  } catch {
    // Non-fatal union dues settlement error
  }

  // 3. Settle Faction daily wealth taxes from members sequentially (Commune skips automatically)
  try {
    const wealthTaxFactions = await pool.query(
      'SELECT fe.factionId, fe.wealthTaxRate, f.ideology, f.governmentType '
      + 'FROM FactionEconomy fe '
      + 'INNER JOIN Factions f ON f.id = fe.factionId '
      + 'WHERE fe.wealthTaxRate > 0 AND COALESCE(f.governmentType, \'monarchy\') <> \'commune\' '
      + 'AND (fe.lastWealthTaxDate IS NULL OR fe.lastWealthTaxDate < ?) '
      + 'LIMIT 100',
      [today],
    );
    await wealthTaxFactions.reduce(
      (chain, row) => chain.then(() => settleSingleFactionWealthTax(
        row.factionId,
        row.wealthTaxRate,
        today,
        row.ideology,
        row.governmentType,
      )),
      Promise.resolve(),
    );
  } catch {
    // Non-fatal wealth tax settlement error
  }

  // 4. Auto-end any active wars that have had 3 consecutive days of inactivity (no NAP created)
  try {
    await settleInactiveWars(force);
  } catch {
    // Non-fatal war inactivity settlement error
  }
}

async function notifyFactionLeadersSystem(connection, factionId, message) {
  const leaders = await connection.query(
    'SELECT DISTINCT u.id FROM Users u '
    + 'INNER JOIN Factions f ON f.id = ? '
    + 'LEFT JOIN UserFactions uf ON uf.fid = f.id AND uf.uid = u.id '
    + 'WHERE u.id = f.ownerId OR uf.`role` IN (\'owner\', \'leader\')',
    [factionId],
  );
  const recipientIds = leaders
    .map((r) => Number(r.id))
    .filter((id) => Number.isSafeInteger(id) && id > 0);
  if (!recipientIds.length) return;
  const safeMsg = String(message).slice(0, 500);
  const values = recipientIds.flatMap((uid) => [uid, 0, 'Diplomacy', 0, safeMsg]);
  const placeholders = recipientIds.map(() => '(?, ?, ?, ?, ?)').join(', ');
  await connection.query(
    'INSERT INTO UserNotifications (uid, senderUid, senderName, senderUserlvl, message) VALUES '
    + placeholders,
    values,
  ).catch(() => {});
}

async function cleanupInactiveCoalitionsForPair(connection, factionA, factionB) {
  const coalitions = await connection.query(
    'SELECT DISTINCT a.id, a.targetFactionId '
    + 'FROM FactionAlliances a '
    + 'INNER JOIN FactionAllianceMembers am ON am.allianceId = a.id '
    + 'WHERE a.status = \'active\' AND a.allianceType = \'coalition\' '
    + 'AND ((a.targetFactionId = ? AND am.factionId = ?) '
    + 'OR (a.targetFactionId = ? AND am.factionId = ?)) '
    + 'FOR UPDATE',
    [factionB, factionA, factionA, factionB],
  );
  for (const coal of coalitions) {
    const coalId = Number(coal.id);
    const targetId = Number(coal.targetFactionId);
    // eslint-disable-next-line no-await-in-loop
    const members = await connection.query(
      'SELECT factionId FROM FactionAllianceMembers WHERE allianceId = ?',
      [coalId],
    );
    let anyMemberStillAtWar = false;
    for (const member of members) {
      const mFid = Number(member.factionId);
      // eslint-disable-next-line no-await-in-loop
      const memberStatus = await connection.query(
        'SELECT eventType FROM FactionDiplomacyLogs '
        + 'WHERE eventType IN (\'war_declared\', \'peace_treaty\') '
        + 'AND ((factionA = ? AND factionB = ?) OR (factionA = ? AND factionB = ?)) '
        + 'ORDER BY id DESC LIMIT 1',
        [mFid, targetId, targetId, mFid],
      );
      if (memberStatus[0]?.eventType === 'war_declared') {
        anyMemberStillAtWar = true;
        break;
      }
    }
    if (!anyMemberStillAtWar) {
      // eslint-disable-next-line no-await-in-loop
      await connection.query(
        'UPDATE FactionAlliances SET status = \'disbanded\' WHERE id = ?',
        [coalId],
      );
      // eslint-disable-next-line no-await-in-loop
      await connection.query(
        'DELETE FROM FactionAllianceMembers WHERE allianceId = ?',
        [coalId],
      );
      // eslint-disable-next-line no-await-in-loop
      await connection.query(
        'DELETE FROM FactionAllianceRequests WHERE allianceId = ?',
        [coalId],
      );
    }
  }
}

async function settleSingleInactiveWar(candidate) {
  const warLogId = Number(candidate.warLogId);
  const fidA = Number(candidate.factionA);
  const fidB = Number(candidate.factionB);
  if (!warLogId || !fidA || !fidB) return false;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    // Lock both factions in deterministic ID order to avoid deadlocks with war/peace routes
    const lockedFactions = await connection.query(
      'SELECT id, tag, title FROM Factions WHERE id IN (?, ?) ORDER BY id FOR UPDATE',
      [fidA, fidB].sort((a, b) => a - b),
    );
    if (lockedFactions.length !== 2) {
      await connection.rollback();
      return false;
    }

    // Re-verify latest war log row under lock so concurrent ticks never double-end a war
    const latestRows = await connection.query(
      'SELECT id, factionA, factionB, eventType, '
      + 'UNIX_TIMESTAMP(createdAt) AS createdUnix, '
      + 'UNIX_TIMESTAMP(NOW()) AS nowUnix '
      + 'FROM FactionDiplomacyLogs '
      + 'WHERE eventType IN (\'war_declared\', \'peace_treaty\') '
      + 'AND ((factionA = ? AND factionB = ?) OR (factionA = ? AND factionB = ?)) '
      + 'ORDER BY id DESC LIMIT 1 FOR UPDATE',
      [fidA, fidB, fidB, fidA],
    );
    const latest = latestRows[0];
    if (!latest || latest.eventType !== 'war_declared' || Number(latest.id) !== warLogId) {
      await connection.rollback();
      return false;
    }

    // Re-read authoritative war progress inside transaction to prevent ending a war that just saw activity
    const progressRows = await connection.query(
      'SELECT side, pixels, UNIX_TIMESTAMP(updatedAt) AS updatedUnix '
      + 'FROM WarZoneProgress WHERE warLogId = ? FOR UPDATE',
      [warLogId],
    );
    let attackerPixels = 0;
    let defenderPixels = 0;
    let lastProgressMs = null;
    for (const row of progressRows) {
      const px = Number(row.pixels || 0);
      if (row.side === 'attacker') attackerPixels += px;
      else if (row.side === 'defender') defenderPixels += px;
      if (row.updatedUnix !== null && row.updatedUnix !== undefined) {
        const uMs = Number(row.updatedUnix) * 1000;
        if (Number.isFinite(uMs) && (lastProgressMs === null || uMs > lastProgressMs)) {
          lastProgressMs = uMs;
        }
      }
    }

    const warCreatedMs = Number(latest.createdUnix) * 1000;
    const nowMs = Number(latest.nowUnix) * 1000;
    const evaluation = evaluateWarInactivity({
      warCreatedAt: warCreatedMs,
      lastActivityAt: lastProgressMs,
      now: nowMs,
      attackerPixels,
      defenderPixels,
      factionA: Number(latest.factionA),
      factionB: Number(latest.factionB),
    });

    if (!evaluation.shouldEnd) {
      await connection.rollback();
      return false;
    }

    const infoMap = new Map(lockedFactions.map((f) => [Number(f.id), f]));
    const infoA = infoMap.get(Number(latest.factionA)) || { tag: '', title: `Faction #${latest.factionA}` };
    const infoB = infoMap.get(Number(latest.factionB)) || { tag: '', title: `Faction #${latest.factionB}` };

    const payload = buildAutoWarEndPayload({
      warLogId,
      evaluation,
      factionAInfo: infoA,
      factionBInfo: infoB,
    });

    // Conclude active war in FactionDiplomacyLogs WITHOUT creating any FactionNaps record (no NAP)
    await connection.query(
      'INSERT INTO FactionDiplomacyLogs (factionA, factionB, actorId, eventType, terms) '
      + 'VALUES (?, ?, NULL, \'peace_treaty\', ?)',
      [Number(latest.factionA), Number(latest.factionB), JSON.stringify(payload)],
    );

    await cleanupInactiveCoalitionsForPair(
      connection,
      Number(latest.factionA),
      Number(latest.factionB),
    );

    const labelA = infoA.tag ? `[${infoA.tag}] ${infoA.title}` : infoA.title;
    const labelB = infoB.tag ? `[${infoB.tag}] ${infoB.title}` : infoB.title;
    const winnerLabel = evaluation.winnerSide === 'attacker'
      ? labelA
      : evaluation.winnerSide === 'defender'
        ? labelB
        : null;
    const notifyMsg = winnerLabel
      ? `War between ${labelA} and ${labelB} ended automatically after 3 days of inactivity. Winner: ${winnerLabel} (${evaluation.attackerPixels} px vs ${evaluation.defenderPixels} px). No NAP was established.`
      : `War between ${labelA} and ${labelB} ended automatically in a draw after 3 days of inactivity (${evaluation.attackerPixels} px vs ${evaluation.defenderPixels} px). No NAP was established.`;

    await notifyFactionLeadersSystem(connection, Number(latest.factionA), notifyMsg);
    await notifyFactionLeadersSystem(connection, Number(latest.factionB), notifyMsg);

    await connection.commit();
    return true;
  } catch {
    await connection.rollback().catch(() => {});
    return false;
  } finally {
    connection.release();
  }
}

/**
 * Checks all currently active wars and automatically concludes any war that has
 * had 3 consecutive days (72 hours) with zero war activity from either side.
 * The leading faction wins; no NAP is created between the two sides.
 */
export async function settleInactiveWars(force = false) {
  const now = Date.now();
  if (!force && now - lastWarInactivityCheckMs < WAR_INACTIVITY_CHECK_THROTTLE_MS) {
    return 0;
  }
  return warInactivityFlight.run('settleInactiveWars', async () => {
    const freshNow = Date.now();
    if (!force && freshNow - lastWarInactivityCheckMs < WAR_INACTIVITY_CHECK_THROTTLE_MS) {
      return 0;
    }
    lastWarInactivityCheckMs = freshNow;
    await ensureEconomyAndWarSchema();

    const activeWarRows = await pool.query(
      'SELECT l.id AS warLogId, l.factionA, l.factionB, '
      + 'UNIX_TIMESTAMP(l.createdAt) AS warCreatedUnix, '
      + 'UNIX_TIMESTAMP(MAX(wzp.updatedAt)) AS lastProgressUnix, '
      + 'UNIX_TIMESTAMP(NOW()) AS nowUnix, '
      + 'COALESCE(SUM(CASE WHEN wzp.side = \'attacker\' THEN wzp.pixels ELSE 0 END), 0) AS attackerPixels, '
      + 'COALESCE(SUM(CASE WHEN wzp.side = \'defender\' THEN wzp.pixels ELSE 0 END), 0) AS defenderPixels '
      + 'FROM FactionDiplomacyLogs l '
      + 'LEFT JOIN WarZoneProgress wzp ON wzp.warLogId = l.id '
      + 'WHERE l.eventType = \'war_declared\' '
      + 'AND NOT EXISTS (SELECT newer.id FROM FactionDiplomacyLogs newer '
      + 'WHERE newer.eventType IN (\'war_declared\', \'peace_treaty\') '
      + 'AND ((newer.factionA = l.factionA AND newer.factionB = l.factionB) '
      + 'OR (newer.factionA = l.factionB AND newer.factionB = l.factionA)) '
      + 'AND newer.id > l.id) '
      + 'GROUP BY l.id, l.factionA, l.factionB, l.createdAt',
    );

    const expired = [];
    for (const row of activeWarRows) {
      const warCreatedMs = row.warCreatedUnix !== null && row.warCreatedUnix !== undefined
        ? Number(row.warCreatedUnix) * 1000
        : null;
      const lastProgressMs = row.lastProgressUnix !== null && row.lastProgressUnix !== undefined
        ? Number(row.lastProgressUnix) * 1000
        : null;
      const nowMs = row.nowUnix !== null && row.nowUnix !== undefined
        ? Number(row.nowUnix) * 1000
        : Date.now();

      const check = evaluateWarInactivity({
        warCreatedAt: warCreatedMs,
        lastActivityAt: lastProgressMs,
        now: nowMs,
        attackerPixels: row.attackerPixels,
        defenderPixels: row.defenderPixels,
        factionA: row.factionA,
        factionB: row.factionB,
      });
      if (check.shouldEnd) {
        expired.push(row);
      }
    }

    let settledCount = 0;
    for (const candidate of expired) {
      // eslint-disable-next-line no-await-in-loop
      const settled = await settleSingleInactiveWar(candidate);
      if (settled) settledCount += 1;
    }

    // Also reconcile any active wars contradicted by an already-active unexpired NAP
    try {
      const napConflicts = await pool.query(
        'SELECT l.id AS warLogId, l.factionA, l.factionB, n.id AS napId, n.terms AS napTerms '
        + 'FROM FactionDiplomacyLogs l '
        + 'INNER JOIN FactionNaps n ON n.status = \'active\' '
        + 'AND (n.startDate IS NULL OR n.startDate <= NOW()) '
        + 'AND (n.endDate IS NULL OR n.endDate >= NOW()) '
        + 'AND ((n.factionA = l.factionA AND n.factionB = l.factionB) '
        + 'OR (n.factionA = l.factionB AND n.factionB = l.factionA)) '
        + 'WHERE l.eventType = \'war_declared\' '
        + 'AND NOT EXISTS (SELECT newer.id FROM FactionDiplomacyLogs newer '
        + 'WHERE newer.eventType IN (\'war_declared\', \'peace_treaty\') '
        + 'AND ((newer.factionA = l.factionA AND newer.factionB = l.factionB) '
        + 'OR (newer.factionA = l.factionB AND newer.factionB = l.factionA)) '
        + 'AND newer.id > l.id)',
      );
      for (const conflict of napConflicts) {
        let parsedTerms = [];
        try {
          parsedTerms = conflict.napTerms ? JSON.parse(conflict.napTerms) : [];
        } catch {
          parsedTerms = [];
        }
        // eslint-disable-next-line no-await-in-loop
        await pool.query(
          'INSERT INTO FactionDiplomacyLogs (factionA, factionB, napId, actorId, eventType, terms) '
          + 'VALUES (?, ?, ?, NULL, \'peace_treaty\', ?)',
          [
            conflict.factionA,
            conflict.factionB,
            conflict.napId,
            JSON.stringify({
              terms: Array.isArray(parsedTerms) ? parsedTerms : [],
              notes: 'Concluded automatically by active Non-Aggression Pact.',
              endedByNap: true,
              napId: Number(conflict.napId),
            }),
          ],
        );
        // eslint-disable-next-line no-await-in-loop
        await pool.query(
          'UPDATE WarCalls SET status = \'cancelled\', decidedAt = NOW() '
          + 'WHERE status = \'pending\' AND ('
          + '(callerFactionId = ? AND enemyFactionId = ?) OR (callerFactionId = ? AND enemyFactionId = ?)'
          + ')',
          [conflict.factionA, conflict.factionB, conflict.factionB, conflict.factionA],
        ).catch(() => {});
        settledCount += 1;
      }
    } catch {
      // Ignore if FactionNaps table is not initialized yet
    }

    if (settledCount > 0) {
      invalidateWarGraphCache();
    }
    return settledCount;
  });
}

// Short-lived in-memory cache of active wars & pre-indexed ally graph for low-latency pixel war-progress tracking
const WAR_GRAPH_CACHE_TTL_MS = 15_000;
let warGraphCache = {
  expiresAt: 0,
  wars: [],
  allyMap: new Map(),
  factionWarMatches: new Map(),
  factionAllOpposingArrays: new Map(),
};
const warGraphFlight = createSingleFlight();

export function invalidateWarGraphCache() {
  warGraphCache = {
    expiresAt: 0,
    wars: [],
    allyMap: new Map(),
    factionWarMatches: new Map(),
    factionAllOpposingArrays: new Map(),
  };
}

async function getActiveWarGraph() {
  const now = Date.now();
  if (warGraphCache.expiresAt > now) {
    return warGraphCache;
  }
  return warGraphFlight.run('warGraph', async () => {
    const freshNow = Date.now();
    if (warGraphCache.expiresAt > freshNow) {
      return warGraphCache;
    }
    await ensureEconomyAndWarSchema();
    const [wars, allianceRows] = await Promise.all([
      pool.query(
        'SELECT l.id, l.factionA, l.factionB '
        + 'FROM FactionDiplomacyLogs l '
        + 'WHERE l.eventType = \'war_declared\' '
        + 'AND NOT EXISTS (SELECT newer.id FROM FactionDiplomacyLogs newer '
        + 'WHERE newer.eventType IN (\'war_declared\', \'peace_treaty\') '
        + 'AND ((newer.factionA = l.factionA AND newer.factionB = l.factionB) '
        + 'OR (newer.factionA = l.factionB AND newer.factionB = l.factionA)) '
        + 'AND newer.id > l.id)',
      ),
      pool.query(
        'SELECT am.allianceId, am.factionId FROM FactionAllianceMembers am '
        + 'INNER JOIN FactionAlliances a ON a.id = am.allianceId '
        + 'WHERE a.status = \'active\'',
      ),
    ]);
    const byAlliance = new Map();
    for (const row of allianceRows) {
      const aid = Number(row.allianceId);
      const fid = Number(row.factionId);
      if (!byAlliance.has(aid)) byAlliance.set(aid, []);
      byAlliance.get(aid).push(fid);
    }
    // allyMap: factionId -> Set of allied factionIds (Union + Bilateral + Coalition members)
    const allyMap = new Map();
    for (const members of byAlliance.values()) {
      for (const fid of members) {
        if (!allyMap.has(fid)) allyMap.set(fid, new Set());
        const set = allyMap.get(fid);
        for (const other of members) {
          if (other !== fid) set.add(other);
        }
      }
    }
    const normalizedWars = wars.map((w) => ({
      id: Number(w.id),
      factionA: Number(w.factionA),
      factionB: Number(w.factionB),
    }));
    const indexed = buildIndexedWarGraph(normalizedWars, allyMap, buildWarSideSets);
    warGraphCache = {
      expiresAt: freshNow + WAR_GRAPH_CACHE_TTL_MS,
      wars: normalizedWars,
      allyMap,
      factionWarMatches: indexed.factionWarMatches,
      factionAllOpposingArrays: indexed.factionAllOpposingArrays,
    };
    return warGraphCache;
  });
}

const COMBAT_BUCKET_MS = 60_000;
const COMBAT_TTL_SECONDS = 300; // 5 minutes of combat engagement memory
const COMBAT_REGIONS_CACHE_TTL_MS = 2_500;
const combatRegionsCache = createTtlSingleFlightCache({
  ttlMs: COMBAT_REGIONS_CACHE_TTL_MS,
  maxEntries: 32,
});

const warCombatRedisFlusher = createCoalescedCounterFlusher({
  flushIntervalMs: 1000,
  maxConcurrency: 2,
  maxRetries: 1,
  mergePayload: (existing, incoming) => {
    incoming.fields.forEach((cnt, field) => {
      existing.fields.set(field, (existing.fields.get(field) || 0) + cnt);
    });
    return existing;
  },
  onFlush: async (combatKey, { fields }) => {
    if (!fields.size) return;
    const multi = redis.multi();
    fields.forEach((cnt, field) => {
      multi.hIncrBy(combatKey, field, cnt);
    });
    multi.expire(combatKey, COMBAT_TTL_SECONDS);
    await multi.exec();
  },
  onError: () => {
    // Redis combat footprint is best-effort
  },
});

async function getCombatRegionFactions(canvasId) {
  const key = String(canvasId);
  return combatRegionsCache.getOrLoad(key, async () => {
    const regionFactions = new Map();
    try {
      const currentBucket = Math.floor(Date.now() / COMBAT_BUCKET_MS);
      const multi = redis.multi();
      for (let offset = 0; offset < 4; offset += 1) {
        multi.hGetAll(`warcombat:${canvasId}:${currentBucket - offset}`);
      }
      const hashes = await multi.exec();
      if (Array.isArray(hashes)) {
        for (let b = 0; b < hashes.length; b += 1) {
          const hash = hashes[b];
          if (!hash || typeof hash !== 'object') continue;
          for (const [field, val] of Object.entries(hash)) {
            if (Number(val) <= 0) continue;
            const firstColon = field.indexOf(':');
            const secondColon = field.indexOf(':', firstColon + 1);
            if (firstColon <= 0 || secondColon <= firstColon + 1) continue;
            const actorFid = Number(field.slice(secondColon + 1));
            if (!actorFid) continue;
            const rKey = field.slice(0, secondColon);
            let set = regionFactions.get(rKey);
            if (!set) {
              set = new Set();
              regionFactions.set(rKey, set);
            }
            set.add(actorFid);
          }
        }
      }
    } catch {
      // Redis optional for combat zone detection
    }
    return regionFactions;
  });
}

/**
 * Returns active combat region bounding boxes where TWO opposing warring factions
 * (or their allies) have both placed pixels recently on the given canvas.
 */
export async function getActiveCombatZonesForFaction(canvasId, factionId, canvasSize = 65536) {
  const fid = Number(factionId);
  if (!fid) return { isAtWar: false, combatZones: [] };
  const graph = await getActiveWarGraph();
  const alliedSet = new Set([fid, ...(graph.allyMap.get(fid) || [])]);
  const myWars = graph.wars.filter(
    (w) => alliedSet.has(w.factionA) || alliedSet.has(w.factionB),
  );
  const directWars = graph.wars.filter(
    (w) => w.factionA === fid || w.factionB === fid,
  );
  if (!directWars.length && !myWars.length) {
    return { isAtWar: false, combatZones: [] };
  }
  const enemyFactions = new Set();
  for (const w of directWars) {
    const enemy = w.factionA === fid ? w.factionB : w.factionA;
    enemyFactions.add(enemy);
    const enemyAllies = graph.allyMap.get(enemy);
    if (enemyAllies) {
      enemyAllies.forEach((ea) => enemyFactions.add(ea));
    }
  }
  const combatZones = [];
  const regionFactions = await getCombatRegionFactions(canvasId);
  const half = canvasSize / 2;
  const regionPx = ACTIVITY_CELL_SIZE * 4;
  for (const [rKey, fids] of regionFactions.entries()) {
    let hasFriendly = false;
    let hasEnemy = false;
    for (const f of fids) {
      if (alliedSet.has(f)) hasFriendly = true;
      if (enemyFactions.has(f)) hasEnemy = true;
      if (hasFriendly && hasEnemy) break;
    }
    if (hasFriendly && hasEnemy) {
      const [rx, ry] = rKey.split(':').map(Number);
      const minX = rx * regionPx - half;
      const minY = ry * regionPx - half;
      combatZones.push({
        minX,
        minY,
        maxX: minX + regionPx,
        maxY: minY + regionPx,
        x: minX + regionPx / 2,
        y: minY + regionPx / 2,
      });
    }
  }
  return {
    isAtWar: directWars.length > 0,
    combatZones,
  };
}

async function flushUserPixelCoinAccrual(uid, fid, count) {
  await ensureEconomyAndWarSchema();
  const today = getUtcDateString();

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query(
      'INSERT IGNORE INTO UserEconomy (userId, balance, dailyEarned, pixelProgress, lastEarnedDate) '
      + 'VALUES (?, 0, 0, 0, ?)',
      [uid, today],
    );
    const uRows = await connection.query(
      'SELECT balance, dailyEarned, pixelProgress, '
      + 'DATE_FORMAT(lastEarnedDate, \'%Y-%m-%d\') AS lastEarnedDate '
      + 'FROM UserEconomy WHERE userId = ? FOR UPDATE',
      [uid],
    );
    const prevProgress = Number(uRows[0]?.pixelProgress || 0);
    const accrual = calculatePixelCoinAccrual({
      previousPixelProgress: prevProgress,
      pixelsPlaced: count,
      pixelsPerCoin: PIXELS_PER_COIN,
    });
    const grossCoins = accrual.coinsEarned;
    const nextPixelProgress = accrual.newPixelProgress;

    if (grossCoins > 0) {
      const prevEarnedDate = normalizeUtcDateKey(uRows[0]?.lastEarnedDate);
      const prevDailyEarned = prevEarnedDate === today ? Number(uRows[0]?.dailyEarned || 0) : 0;

      let playerNet = grossCoins;
      let factionTax = 0;
      let newDailyEarned = prevDailyEarned + grossCoins;

      if (fid > 0) {
        await connection.query(
          'INSERT IGNORE INTO FactionEconomy (factionId, balance, taxRate) VALUES (?, 0, ?)',
          [fid, DEFAULT_FACTION_TAX_PERCENT],
        );
        const fRows = await connection.query(
          'SELECT fe.taxRate, f.rankCode, f.memberCount, f.ideology, f.governmentType '
          + 'FROM FactionEconomy fe '
          + 'LEFT JOIN Factions f ON f.id = fe.factionId '
          + 'WHERE fe.factionId = ? FOR UPDATE',
          [fid],
        );
        const baseMaxTax = getMaxFactionTaxRateForRank(
          fRows[0]?.rankCode,
          fRows[0]?.memberCount,
        );
        const maxTaxRate = getEffectiveFactionMaxTaxRate({
          baseMaxTaxRate: baseMaxTax,
          ideology: fRows[0]?.ideology,
          governmentType: fRows[0]?.governmentType,
        });
        const taxRate = resolveEffectiveFactionTaxRate(fRows[0]?.taxRate, maxTaxRate);
        if (taxRate > 0) {
          await connection.query(
            'INSERT IGNORE INTO FactionMemberEconomy (factionId, userId, taxExempt, dailyTaxPaid, lastTaxDate) '
            + 'VALUES (?, ?, 0, 0, ?)',
            [fid, uid, today],
          );
          const mRows = await connection.query(
            'SELECT taxExempt, dailyTaxPaid, DATE_FORMAT(lastTaxDate, \'%Y-%m-%d\') AS lastTaxDate '
            + 'FROM FactionMemberEconomy WHERE factionId = ? AND userId = ? FOR UPDATE',
            [fid, uid],
          );
          const taxExempt = Boolean(Number(mRows[0]?.taxExempt));
          const prevTaxDate = normalizeUtcDateKey(mRows[0]?.lastTaxDate);
          const prevDailyTaxPaid = prevTaxDate === today ? Number(mRows[0]?.dailyTaxPaid || 0) : 0;

          const split = calculateIncrementalMemberTax({
            previousDailyEarned: prevDailyEarned,
            newCoinsEarned: grossCoins,
            previousDailyTaxPaid: prevDailyTaxPaid,
            taxRatePercent: taxRate,
            maxTaxRate,
            taxExempt,
          });
          playerNet = split.playerNet;
          factionTax = split.factionTax;
          newDailyEarned = split.newDailyEarned;

          if (factionTax > 0) {
            await connection.query(
              'UPDATE FactionMemberEconomy SET dailyTaxPaid = ?, lastTaxDate = ? '
              + 'WHERE factionId = ? AND userId = ?',
              [prevDailyTaxPaid + factionTax, today, fid, uid],
            );
            await connection.query(
              'UPDATE FactionEconomy SET balance = balance + ? WHERE factionId = ?',
              [factionTax, fid],
            );
          }
        }
      }

      await connection.query(
        'UPDATE UserEconomy SET balance = balance + ?, dailyEarned = ?, pixelProgress = ?, lastEarnedDate = ? '
        + 'WHERE userId = ?',
        [playerNet, newDailyEarned, nextPixelProgress, today, uid],
      );
    } else {
      await connection.query(
        'UPDATE UserEconomy SET pixelProgress = ? WHERE userId = ?',
        [nextPixelProgress, uid],
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

const pixelCoinFlusher = createCoalescedCounterFlusher({
  flushIntervalMs: 1000,
  maxConcurrency: 2,
  maxRetries: 2,
  mergePayload: (existing, incoming) => ({
    uid: incoming.uid,
    fid: incoming.fid || existing.fid,
    count: existing.count + incoming.count,
  }),
  onFlush: async (_key, { uid, fid, count }) => {
    await flushUserPixelCoinAccrual(uid, fid, count);
  },
  onError: (error) => {
    console.error(`Failed to flush pixel coin accrual: ${error.message}`);
  },
});

const warProgressFlusher = createCoalescedCounterFlusher({
  flushIntervalMs: 1500,
  maxConcurrency: 2,
  maxRetries: 2,
  mergePayload: (existing, incoming) => ({
    warLogId: incoming.warLogId,
    side: incoming.side,
    pixels: existing.pixels + incoming.pixels,
  }),
  onFlush: async (_key, { warLogId, side, pixels }) => {
    await pool.query(
      'INSERT INTO WarZoneProgress (warLogId, side, pixels, updatedAt) VALUES (?, ?, ?, CURRENT_TIMESTAMP) '
      + 'ON DUPLICATE KEY UPDATE pixels = pixels + VALUES(pixels), updatedAt = CURRENT_TIMESTAMP',
      [warLogId, side, pixels],
    );
  },
  onError: (error) => {
    console.error(`Failed to flush war zone progress: ${error.message}`);
  },
});

/**
 * Called asynchronously after successful pixel placement in draw.js:
 * 1) Coalesces placed pixels per user and flushes 1 coin per 1,000 pixels in
 *    bounded-concurrency batches (preventing MariaDB pool/lock saturation).
 * 2) Tracks combat region activity in Redis and coalesces WarZoneProgress
 *    updates for active wars.
 */
export async function recordPixelCoinsAndWarProgress({
  userId,
  factionId = 0,
  canvasId = 0,
  pixels = [],
  pixelCount = 0,
  canvasSize = 65536,
}) {
  const uid = Number(userId);
  const fid = Number(factionId) || 0;
  const count = Math.max(0, Math.floor(Number(pixelCount) || 0));
  if (!uid || count <= 0) return;

  // 1. Batch per-user coin & pixel progress DB writes (1s coalesce window)
  pixelCoinFlusher.enqueue(String(uid), { uid, fid, count });

  // 2. Track War Zone combat presence & War Progress (including Union, Bilateral, and Coalition allies)
  if (!fid || !pixels.length) return;
  try {
    const graph = await getActiveWarGraph();
    if (!graph.wars.length) return;

    // O(1) lookup from pre-indexed war graph (zero per-pixel Set allocations)
    const warMatches = graph.factionWarMatches.get(fid);
    if (!warMatches || !warMatches.length) return;
    const allOpposingFids = graph.factionAllOpposingArrays.get(fid) || [];

    // Coalesce combat region footprint writes in memory (flushed to Redis every 1s)
    const bucket = Math.floor(Date.now() / COMBAT_BUCKET_MS);
    const combatKey = `warcombat:${canvasId}:${bucket}`;
    const touchedRegions = new Map();
    const touchedRegionKeys = new Set();
    const half = canvasSize / 2;
    const worldPts = new Array(pixels.length);
    for (let i = 0; i < pixels.length; i += 1) {
      const [chunkX, chunkY, offset] = pixels[i];
      const px = chunkX * TILE_SIZE + (offset % TILE_SIZE);
      const py = chunkY * TILE_SIZE + Math.floor(offset / TILE_SIZE);
      const cellX = Math.floor(px / ACTIVITY_CELL_SIZE);
      const cellY = Math.floor(py / ACTIVITY_CELL_SIZE);
      const regionX = Math.floor(cellX / COMBAT_REGION_MULTIPLIER);
      const regionY = Math.floor(cellY / COMBAT_REGION_MULTIPLIER);
      const rKey = `${regionX}:${regionY}`;
      const field = `${rKey}:${fid}`;
      touchedRegions.set(field, (touchedRegions.get(field) || 0) + 1);
      touchedRegionKeys.add(rKey);
      worldPts[i] = [px - half, py - half];
    }
    warCombatRedisFlusher.enqueue(combatKey, { fields: touchedRegions });

    // Gather cached combat region snapshot (2.5s TTL) + cached active pixel zones + cached enemy territory hit-masks
    const [activeRegionFactions, activePixelZones, allEnemyHitMasks] = await Promise.all([
      getCombatRegionFactions(canvasId),
      getActivePixelZones(canvasId).catch(() => []),
      getEnemyTerritoryHitMasks(allOpposingFids, canvasId).catch(() => []),
    ]);

    // Immediately reflect this batch's local combat presence into the cached snapshot
    if (activeRegionFactions && touchedRegionKeys.size > 0) {
      touchedRegionKeys.forEach((rKey) => {
        let fids = activeRegionFactions.get(rKey);
        if (!fids) {
          fids = new Set();
          activeRegionFactions.set(rKey, fids);
        }
        fids.add(fid);
      });
    }

    // Rule 1 (opposing combat anywhere) OR Rule 2 (enemy-held territory),
    // with Rule 3 strict deduplication (each unique pixel counted at most ONCE per war).
    for (let i = 0; i < warMatches.length; i += 1) {
      const match = warMatches[i];
      const enemyTerritories = warMatches.length === 1
        ? allEnemyHitMasks
        : allEnemyHitMasks.filter(
            (mask) => match.opposingFactions.has(mask.factionId),
          );
      const qualified = countQualifiedWarPixelsForBatch({
        worldPoints: worldPts,
        opposingFactions: match.opposingFactions,
        activeRegionFactions,
        activePixelZones,
        enemyTerritories,
        canvasSize,
        activityCellSize: ACTIVITY_CELL_SIZE,
      });

      if (qualified.totalQualified > 0) {
        warProgressFlusher.enqueue(`${match.warLogId}:${match.side}`, {
          warLogId: match.warLogId,
          side: match.side,
          pixels: qualified.totalQualified,
        });
      }
    }
  } catch {
    // Non-fatal war progress tracking error
  }
}
