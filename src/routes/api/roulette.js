/*
 * Multiplayer PvP European Single-Zero Roulette API & Real-Time SSE Stream.
 * Mounted under /api/factions via factionEconomyAndWar.js.
 *
 * - 2-6 players compete against each other in real-time rooms using in-game coins.
 * - Synchronized betting phase: players allocate their room stake across 0-36 & outside
 *   spots; opponent picks stay hidden until the wheel spins.
 * - Server-authoritative cryptographic spin (crypto.randomInt(37)) broadcasts to all
 *   seated players simultaneously via SSE.
 * - 3% pot commission routed atomically to the central System Treasury; winning players
 *   share the net pot weighted by hit risk/multiplier (100% exact coin conservation).
 * - VIP players can create rooms; Standard (2/day), Shop VIP (5/day), Admin VIP (unlimited).
 */

import { randomInt } from 'crypto';
import express from 'express';
import pool from '../../data/sql/mariadb.js';
import {
  ensureEconomyAndWarSchema,
  getUtcDateString,
  debitUserCoins,
  creditUserCoins,
  creditSystemTreasury,
  getUserVipStatusSnapshot,
} from '../../core/economy.js';
import {
  ROULETTE_BETTING_TIMEOUT_MS,
  ROULETTE_DAILY_LIMIT_SHOP_VIP,
  ROULETTE_MAX_PLAYERS,
  ROULETTE_MIN_PLAYERS,
  evaluateRouletteEligibility,
  sanitizeRouletteRoundForViewer,
  selectReadyRouletteParticipants,
  settleMultiplayerRouletteRound,
  validatePlayerRouletteBets,
  validateRouletteReadyToggle,
  validateRouletteRoomCreation,
} from '../../utils/rouletteRules.js';

const router = express.Router();

// Active SSE subscribers per roomId: Map<roomId, Set<{ userId, res }>>
const roomSubscribers = new Map();
// Active betting countdown timers per roomId so rounds settle even if someone idles
const roomTimers = new Map();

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
    next(httpError(401, 'You must be logged in to play Roulette.'));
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

function parseStateJson(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function parseHistoryJson(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function getUserDailyGamesPlayed(connOrPool, userId, today, forUpdate = false) {
  const rows = await connOrPool.query(
    'SELECT gamesPlayed FROM RouletteDailyUsage WHERE userId = ? AND usageDate = ? LIMIT 1'
    + (forUpdate ? ' FOR UPDATE' : ''),
    [userId, today],
  );
  return Number(rows[0]?.gamesPlayed || 0);
}

async function getPlayerEligibility(userId) {
  const today = getUtcDateString();
  const [vipStatus, gamesPlayedToday] = await Promise.all([
    getUserVipStatusSnapshot(userId),
    getUserDailyGamesPlayed(pool, userId, today),
  ]);
  const eligibility = evaluateRouletteEligibility({
    vipTier: vipStatus.tier,
    hasAdminVip: vipStatus.hasAdminVip,
    gamesPlayedToday,
  });
  return {
    ...eligibility,
    vipStatus,
  };
}

async function fetchRoomWithPlayers(connOrPool, roomId) {
  const [roomRows, playerRows] = await Promise.all([
    connOrPool.query(
      'SELECT id, hostUserId, betAmount, maxPlayers, status, roundNumber, stateJson, historyJson, createdAt, updatedAt '
      + 'FROM RouletteRooms WHERE id = ? LIMIT 1',
      [roomId],
    ),
    connOrPool.query(
      'SELECT rp.userId, rp.seatIndex, rp.ready, rp.joinedAt, '
      + 'u.name, u.vipTier, '
      + 'CONCAT(a.shortId, \':\', a.extension) AS avatarId, '
      + 'f.id AS factionId, f.tag AS factionTag, f.title AS factionTitle '
      + 'FROM RouletteRoomPlayers rp '
      + 'INNER JOIN Users u ON u.id = rp.userId '
      + 'LEFT JOIN Profiles p ON p.uid = u.id '
      + 'LEFT JOIN Media a ON a.id = p.avatar '
      + 'LEFT JOIN UserFactions uf ON uf.uid = u.id '
      + 'LEFT JOIN Factions f ON f.id = uf.fid '
      + 'WHERE rp.roomId = ? '
      + 'ORDER BY rp.seatIndex ASC',
      [roomId],
    ),
  ]);

  if (!roomRows.length) return null;
  const room = roomRows[0];

  const seen = new Set();
  const players = [];
  for (let i = 0; i < playerRows.length; i += 1) {
    const r = playerRows[i];
    const uid = Number(r.userId);
    if (!seen.has(uid)) {
      seen.add(uid);
      players.push({
        userId: uid,
        seatIndex: Number(r.seatIndex),
        ready: Boolean(Number(r.ready)),
        name: r.name || `User #${uid}`,
        vipTier: Number(r.vipTier || 0),
        avatarId: r.avatarId || null,
        faction: r.factionId
          ? {
              id: Number(r.factionId),
              tag: r.factionTag || '',
              title: r.factionTitle || '',
            }
          : null,
      });
    }
  }

  return {
    id: Number(room.id),
    hostUserId: Number(room.hostUserId),
    betAmount: Number(room.betAmount),
    maxPlayers: Number(room.maxPlayers),
    status: String(room.status || 'waiting'),
    roundNumber: Number(room.roundNumber || 0),
    state: parseStateJson(room.stateJson),
    history: parseHistoryJson(room.historyJson),
    players,
  };
}

function buildViewerRoomPayload(roomData, viewerUserId) {
  if (!roomData) return null;
  return {
    id: roomData.id,
    hostUserId: roomData.hostUserId,
    betAmount: roomData.betAmount,
    maxPlayers: roomData.maxPlayers,
    status: roomData.status,
    roundNumber: roomData.roundNumber,
    players: roomData.players,
    history: roomData.history || [],
    round: sanitizeRouletteRoundForViewer(roomData.state, viewerUserId),
    serverNowMs: Date.now(),
  };
}

function clearRoomTimer(roomId) {
  const existing = roomTimers.get(roomId);
  if (existing) {
    clearTimeout(existing);
    roomTimers.delete(roomId);
  }
}

async function spinAndSettleInTransaction(conn, roomRow, state) {
  const roomId = Number(roomRow.id);
  const roundNum = Number(state.roundNumber || roomRow.roundNumber || 1);
  const stake = Number(state.betAmount || roomRow.betAmount || 0);
  const participants = Array.isArray(state.participants) ? state.participants.map(Number) : [];
  const betsByUser = { ...(state.betsByUser || {}) };
  const lockedSet = new Set((state.lockedUserIds || []).map(Number));

  // Auto-assign a fair Red/Black pick for any participant who timed out before locking
  for (let i = 0; i < participants.length; i += 1) {
    const pUid = participants[i];
    if (!lockedSet.has(pUid) || !Array.isArray(betsByUser[pUid]) || !betsByUser[pUid].length) {
      const fallbackType = randomInt(2) === 0 ? 'red' : 'black';
      betsByUser[pUid] = [{
        key: fallbackType,
        type: fallbackType,
        value: null,
        amount: stake,
      }];
      lockedSet.add(pUid);
    }
  }

  // Cryptographically uniform European 0..36 spin
  const winningNumber = randomInt(37);
  const settlement = settleMultiplayerRouletteRound(betsByUser, stake, winningNumber);

  // Route 3% commission atomically to System Treasury
  if (settlement.houseCommission > 0) {
    await creditSystemTreasury(
      conn,
      settlement.houseCommission,
      'roulette_commission',
      `PvP Roulette room #${roomId} round #${roundNum} 3% house commission`,
      null,
    );
  }

  // Credit winners in ascending userId order (deadlock-free)
  const payoutEntries = Object.entries(settlement.payouts)
    .map(([uidStr, amt]) => [Number(uidStr), Number(amt)])
    .filter(([, amt]) => amt > 0)
    .sort((a, b) => a[0] - b[0]);

  for (let i = 0; i < payoutEntries.length; i += 1) {
    const [winnerUid, payout] = payoutEntries[i];
    // eslint-disable-next-line no-await-in-loop
    await creditUserCoins(
      conn,
      winnerUid,
      payout,
      'roulette_win',
      settlement.noWinners
        ? `PvP Roulette room #${roomId} round #${roundNum} no-hit refund`
        : `PvP Roulette room #${roomId} round #${roundNum} pot payout (pocket ${winningNumber})`,
      winnerUid,
    );
  }

  const finalState = {
    ...state,
    phase: 'result',
    betsByUser,
    lockedUserIds: Array.from(lockedSet),
    bettingDeadlineMs: null,
    result: {
      winningNumber: settlement.winningNumber,
      color: settlement.color,
      totalPot: settlement.totalPot,
      houseCommission: settlement.houseCommission,
      netPot: settlement.netPot,
      noWinners: settlement.noWinners,
      winners: settlement.winners,
      scores: settlement.scores,
      payouts: settlement.payouts,
      settledAtMs: Date.now(),
    },
  };

  const prevHistory = parseHistoryJson(roomRow.historyJson);
  const nextHistory = [
    {
      roundNumber: roundNum,
      winningNumber: settlement.winningNumber,
      color: settlement.color,
    },
    ...prevHistory,
  ].slice(0, 14);

  await conn.query(
    'UPDATE RouletteRooms SET status = \'result\', stateJson = ?, historyJson = ? WHERE id = ?',
    [JSON.stringify(finalState), JSON.stringify(nextHistory), roomId],
  );
  await conn.query(
    'UPDATE RouletteRoomPlayers SET ready = 0 WHERE roomId = ?',
    [roomId],
  );

  return finalState;
}

async function broadcastRoomUpdate(roomId) {
  const subs = roomSubscribers.get(roomId);
  const roomData = await fetchRoomWithPlayers(pool, roomId);

  clearRoomTimer(roomId);
  if (roomData && roomData.status === 'betting' && roomData.state?.bettingDeadlineMs) {
    const delayMs = Math.max(250, Number(roomData.state.bettingDeadlineMs) - Date.now() + 150);
    const timer = setTimeout(() => {
      // eslint-disable-next-line no-use-before-define
      checkAndSettleExpiredBetting(roomId).catch(() => {});
    }, delayMs);
    if (typeof timer.unref === 'function') timer.unref();
    roomTimers.set(roomId, timer);
  }

  if (!subs || subs.size === 0) return;

  const dead = [];
  subs.forEach((sub) => {
    try {
      const payload = roomData
        ? buildViewerRoomPayload(roomData, sub.userId)
        : { closed: true, id: roomId };
      sub.res.write(`event: room\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      dead.push(sub);
    }
  });
  for (let i = 0; i < dead.length; i += 1) {
    subs.delete(dead[i]);
  }
  if (subs.size === 0) {
    roomSubscribers.delete(roomId);
  }
}

async function checkAndSettleExpiredBetting(roomId) {
  let changed = false;
  await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT id, hostUserId, betAmount, maxPlayers, status, roundNumber, stateJson, historyJson '
      + 'FROM RouletteRooms WHERE id = ? FOR UPDATE',
      [roomId],
    );
    if (!rows.length) return;
    const roomRow = rows[0];
    if (roomRow.status !== 'betting') return;
    const state = parseStateJson(roomRow.stateJson);
    if (!state || state.phase !== 'betting') return;
    if (!state.bettingDeadlineMs || Date.now() < Number(state.bettingDeadlineMs)) return;

    await spinAndSettleInTransaction(conn, roomRow, state);
    changed = true;
  });

  if (changed) {
    await broadcastRoomUpdate(roomId);
  }
}

// ---------------------------------------------------------------------------
// 1. LOBBY & ELIGIBILITY STATUS
// ---------------------------------------------------------------------------

router.get('/roulette/status', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);

  await pool.query(
    'DELETE FROM RouletteRooms WHERE status = \'closed\' AND updatedAt < NOW() - INTERVAL 1 HOUR',
  ).catch(() => {});

  const [balRows, eligibility, roomRows, mySeatRows] = await Promise.all([
    pool.query('SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1', [uid]),
    getPlayerEligibility(uid),
    pool.query(
      'SELECT r.id, r.hostUserId, r.betAmount, r.maxPlayers, r.status, r.roundNumber, '
      + 'u.name AS hostName, u.vipTier AS hostVipTier, '
      + 'COUNT(rp.userId) AS playerCount '
      + 'FROM RouletteRooms r '
      + 'INNER JOIN Users u ON u.id = r.hostUserId '
      + 'LEFT JOIN RouletteRoomPlayers rp ON rp.roomId = r.id '
      + 'WHERE r.status IN (\'waiting\', \'betting\', \'result\') '
      + 'GROUP BY r.id '
      + 'HAVING playerCount > 0 '
      + 'ORDER BY r.status = \'waiting\' DESC, r.updatedAt DESC LIMIT 30',
    ),
    pool.query(
      'SELECT rp.roomId FROM RouletteRoomPlayers rp '
      + 'INNER JOIN RouletteRooms r ON r.id = rp.roomId '
      + 'WHERE rp.userId = ? AND r.status != \'closed\' LIMIT 1',
      [uid],
    ),
  ]);

  res.json({
    balance: Number(balRows[0]?.balance || 0),
    eligibility,
    activeRoomId: mySeatRows.length ? Number(mySeatRows[0].roomId) : null,
    rooms: roomRows.map((r) => ({
      id: Number(r.id),
      hostUserId: Number(r.hostUserId),
      hostName: r.hostName || `User #${r.hostUserId}`,
      hostVipTier: Number(r.hostVipTier || 0),
      betAmount: Number(r.betAmount),
      maxPlayers: Number(r.maxPlayers),
      playerCount: Number(r.playerCount || 0),
      status: String(r.status),
      roundNumber: Number(r.roundNumber || 0),
    })),
  });
});

// ---------------------------------------------------------------------------
// 2. CREATE ROOM (VIP ONLY)
// ---------------------------------------------------------------------------

router.post('/roulette/rooms', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const betAmount = Math.floor(Number(req.body?.betAmount));
  const maxPlayers = Math.floor(Number(req.body?.maxPlayers || ROULETTE_MAX_PLAYERS));

  const [balRows, eligibility] = await Promise.all([
    pool.query('SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1', [uid]),
    getPlayerEligibility(uid),
  ]);

  const check = validateRouletteRoomCreation({
    vipTier: eligibility.vipTier,
    hasAdminVip: eligibility.hasAdminVip,
    gamesPlayedToday: eligibility.gamesPlayedToday,
    betAmount,
    maxPlayers,
    userBalance: Number(balRows[0]?.balance || 0),
  });
  failIf(!check.ok, check.status, check.error);

  const createdRoomId = await runTx(async (conn) => {
    const existingSeat = await conn.query(
      'SELECT rp.roomId FROM RouletteRoomPlayers rp '
      + 'INNER JOIN RouletteRooms r ON r.id = rp.roomId '
      + 'WHERE rp.userId = ? AND r.status != \'closed\' LIMIT 1',
      [uid],
    );
    failIf(
      existingSeat.length > 0,
      409,
      'You are already seated in an active Roulette room. Leave it first.',
    );

    const insertRes = await conn.query(
      'INSERT INTO RouletteRooms (hostUserId, betAmount, maxPlayers, status, roundNumber, historyJson) '
      + 'VALUES (?, ?, ?, \'waiting\', 0, \'[]\')',
      [uid, check.betAmount, check.maxPlayers],
    );
    const roomId = Number(insertRes.insertId);
    await conn.query(
      'INSERT INTO RouletteRoomPlayers (roomId, userId, seatIndex, ready) VALUES (?, ?, 0, 0)',
      [roomId, uid],
    );
    return roomId;
  });

  const roomData = await fetchRoomWithPlayers(pool, createdRoomId);
  res.json({
    room: buildViewerRoomPayload(roomData, uid),
  });
});

// ---------------------------------------------------------------------------
// 3. GET ROOM SNAPSHOT & REAL-TIME SSE STREAM
// ---------------------------------------------------------------------------

router.get('/roulette/rooms/:roomId', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');

  await checkAndSettleExpiredBetting(roomId);
  const roomData = await fetchRoomWithPlayers(pool, roomId);
  failIf(!roomData || roomData.status === 'closed', 404, 'Roulette room not found.');

  const isSeated = roomData.players.some((p) => p.userId === uid);
  failIf(!isSeated, 403, 'Join this room to view the live table.');

  res.json({
    room: buildViewerRoomPayload(roomData, uid),
  });
});

router.get('/roulette/rooms/:roomId/stream', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');

  await checkAndSettleExpiredBetting(roomId);
  const roomData = await fetchRoomWithPlayers(pool, roomId);
  failIf(!roomData || roomData.status === 'closed', 404, 'Roulette room not found.');
  const isSeated = roomData.players.some((p) => p.userId === uid);
  failIf(!isSeated, 403, 'Join this room to stream table updates.');

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  const subscriber = { userId: uid, res };
  if (!roomSubscribers.has(roomId)) {
    roomSubscribers.set(roomId, new Set());
  }
  roomSubscribers.get(roomId).add(subscriber);

  res.write(`event: room\ndata: ${JSON.stringify(buildViewerRoomPayload(roomData, uid))}\n\n`);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 15000);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  req.on('close', () => {
    clearInterval(heartbeat);
    const set = roomSubscribers.get(roomId);
    if (set) {
      set.delete(subscriber);
      if (set.size === 0) roomSubscribers.delete(roomId);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. JOIN & LEAVE ROOM
// ---------------------------------------------------------------------------

router.post('/roulette/rooms/:roomId/join', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');

  const eligibility = await getPlayerEligibility(uid);
  failIf(
    !eligibility.canPlayAnotherGame,
    403,
    eligibility.vipMode === 'shop_vip'
      ? `Daily limit reached (${eligibility.dailyLimit} total rounds/day for Shop VIP). Admin VIP has unlimited play.`
      : `Daily limit reached (${eligibility.dailyLimit} rounds/day for standard accounts). Buy Shop VIP to complete up to ${ROULETTE_DAILY_LIMIT_SHOP_VIP} total rounds today.`,
  );

  await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT id, betAmount, maxPlayers, status FROM RouletteRooms WHERE id = ? FOR UPDATE',
      [roomId],
    );
    failIf(!rows.length || rows[0].status === 'closed', 404, 'Room not found or closed.');
    const room = rows[0];

    const seated = await conn.query(
      'SELECT userId, seatIndex FROM RouletteRoomPlayers WHERE roomId = ? ORDER BY seatIndex ASC FOR UPDATE',
      [roomId],
    );

    if (seated.some((p) => Number(p.userId) === uid)) {
      return;
    }

    failIf(
      room.status === 'betting',
      409,
      'A spin round is currently underway. Join as soon as the wheel settles.',
    );
    failIf(
      seated.length >= Number(room.maxPlayers),
      409,
      'This Roulette table is already full.',
    );

    const otherSeat = await conn.query(
      'SELECT rp.roomId FROM RouletteRoomPlayers rp '
      + 'INNER JOIN RouletteRooms r ON r.id = rp.roomId '
      + 'WHERE rp.userId = ? AND rp.roomId != ? AND r.status != \'closed\' LIMIT 1',
      [uid, roomId],
    );
    failIf(otherSeat.length > 0, 409, 'Leave your other active Roulette room first.');

    const balRows = await conn.query(
      'SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1',
      [uid],
    );
    const bal = Number(balRows[0]?.balance || 0);
    failIf(
      bal < Number(room.betAmount),
      400,
      `You need at least ${room.betAmount} coins to join this table.`,
    );

    const occupiedSeats = new Set(seated.map((p) => Number(p.seatIndex)));
    let freeSeat = -1;
    for (let s = 0; s < Number(room.maxPlayers); s += 1) {
      if (!occupiedSeats.has(s)) {
        freeSeat = s;
        break;
      }
    }
    failIf(freeSeat < 0, 409, 'No open seat available.');

    await conn.query(
      'INSERT INTO RouletteRoomPlayers (roomId, userId, seatIndex, ready) VALUES (?, ?, ?, 0)',
      [roomId, uid, freeSeat],
    );
  });

  await broadcastRoomUpdate(roomId);
  const roomData = await fetchRoomWithPlayers(pool, roomId);
  res.json({
    room: buildViewerRoomPayload(roomData, uid),
  });
});

router.post('/roulette/rooms/:roomId/leave', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');

  await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT id, hostUserId, betAmount, maxPlayers, status, roundNumber, stateJson, historyJson '
      + 'FROM RouletteRooms WHERE id = ? FOR UPDATE',
      [roomId],
    );
    if (!rows.length) return;
    const room = rows[0];

    await conn.query(
      'DELETE FROM RouletteRoomPlayers WHERE roomId = ? AND userId = ?',
      [roomId, uid],
    );

    // If the leaver was mid-betting without locking, auto-lock them so the round finishes cleanly
    if (room.status === 'betting') {
      const state = parseStateJson(room.stateJson);
      if (state && state.phase === 'betting' && Array.isArray(state.participants)) {
        const locked = new Set((state.lockedUserIds || []).map(Number));
        if (state.participants.includes(uid) && !locked.has(uid)) {
          const fallbackType = randomInt(2) === 0 ? 'red' : 'black';
          state.betsByUser = {
            ...(state.betsByUser || {}),
            [uid]: [{ key: fallbackType, type: fallbackType, value: null, amount: Number(state.betAmount) }],
          };
          locked.add(uid);
          state.lockedUserIds = Array.from(locked);
        }
        if (state.participants.every((pUid) => locked.has(Number(pUid)))) {
          await spinAndSettleInTransaction(conn, room, state);
        } else {
          await conn.query(
            'UPDATE RouletteRooms SET stateJson = ? WHERE id = ?',
            [JSON.stringify(state), roomId],
          );
        }
      }
    }

    const remaining = await conn.query(
      'SELECT userId FROM RouletteRoomPlayers WHERE roomId = ? ORDER BY seatIndex ASC',
      [roomId],
    );
    if (!remaining.length) {
      await conn.query(
        'UPDATE RouletteRooms SET status = \'closed\' WHERE id = ?',
        [roomId],
      );
      clearRoomTimer(roomId);
    } else if (Number(room.hostUserId) === uid) {
      await conn.query(
        'UPDATE RouletteRooms SET hostUserId = ? WHERE id = ?',
        [Number(remaining[0].userId), roomId],
      );
    }
  });

  await broadcastRoomUpdate(roomId);
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// 4B. TOGGLE PLAYER READY STATE (REQUIRED BEFORE EVERY ROUND)
// ---------------------------------------------------------------------------

router.post('/roulette/rooms/:roomId/ready', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');
  const requestedReady = typeof req.body?.ready === 'boolean' ? req.body.ready : null;
  const eligibility = await getPlayerEligibility(uid);

  await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT id, betAmount, status FROM RouletteRooms WHERE id = ? FOR UPDATE',
      [roomId],
    );
    const room = rows[0] || null;
    const seatRows = await conn.query(
      'SELECT userId, ready FROM RouletteRoomPlayers WHERE roomId = ? AND userId = ? FOR UPDATE',
      [roomId, uid],
    );
    const isSeated = seatRows.length > 0;
    const currentReady = isSeated ? Boolean(Number(seatRows[0].ready)) : false;
    const nextReady = requestedReady !== null ? requestedReady : !currentReady;

    const balRows = await conn.query(
      'SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1',
      [uid],
    );
    const balance = Number(balRows[0]?.balance || 0);

    const check = validateRouletteReadyToggle({
      roomStatus: room ? String(room.status) : 'closed',
      isSeated,
      balance,
      betAmount: Number(room?.betAmount || 0),
      eligibility,
      nextReady,
    });
    failIf(!check.ok, check.status, check.error);

    await conn.query(
      'UPDATE RouletteRoomPlayers SET ready = ? WHERE roomId = ? AND userId = ?',
      [check.ready ? 1 : 0, roomId, uid],
    );
  });

  await broadcastRoomUpdate(roomId);
  const roomData = await fetchRoomWithPlayers(pool, roomId);
  res.json({
    room: buildViewerRoomPayload(roomData, uid),
  });
});

// ---------------------------------------------------------------------------
// 5. START NEW PVP BETTING ROUND (WAITING OR RESULT -> BETTING)
// ---------------------------------------------------------------------------

router.post('/roulette/rooms/:roomId/start', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');
  const today = getUtcDateString();

  await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT id, hostUserId, betAmount, maxPlayers, status, roundNumber, stateJson, historyJson '
      + 'FROM RouletteRooms WHERE id = ? FOR UPDATE',
      [roomId],
    );
    failIf(!rows.length || rows[0].status === 'closed', 404, 'Room not found.');
    const room = rows[0];
    failIf(room.status === 'betting', 409, 'A betting round is already underway.');

    const seated = await conn.query(
      'SELECT rp.userId, rp.seatIndex, rp.ready, u.name '
      + 'FROM RouletteRoomPlayers rp '
      + 'INNER JOIN Users u ON u.id = rp.userId '
      + 'WHERE rp.roomId = ? ORDER BY rp.seatIndex ASC FOR UPDATE',
      [roomId],
    );
    failIf(
      !seated.some((p) => Number(p.userId) === uid),
      403,
      'You must be seated in this room to start a round.',
    );

    const { readyPlayers, canStart } = selectReadyRouletteParticipants(seated, ROULETTE_MIN_PLAYERS);
    failIf(
      !readyPlayers.some((p) => Number(p.userId) === uid),
      400,
      'Mark yourself ready first before starting the round.',
    );
    failIf(
      !canStart,
      400,
      `At least ${ROULETTE_MIN_PLAYERS} ready players are needed to start a PvP Roulette round.`,
    );

    const bet = Number(room.betAmount);
    const orderedByUid = readyPlayers
      .map((p) => ({ userId: Number(p.userId), seatIndex: Number(p.seatIndex), name: p.name }))
      .sort((a, b) => a.userId - b.userId);

    // Verify daily limits for all ready players
    for (let i = 0; i < orderedByUid.length; i += 1) {
      const p = orderedByUid[i];
      // eslint-disable-next-line no-await-in-loop
      const vipSnap = await getUserVipStatusSnapshot(p.userId);
      // eslint-disable-next-line no-await-in-loop
      const playedToday = await getUserDailyGamesPlayed(conn, p.userId, today, true);
      const elig = evaluateRouletteEligibility({
        vipTier: vipSnap.tier,
        hasAdminVip: vipSnap.hasAdminVip,
        gamesPlayedToday: playedToday,
      });
      failIf(
        !elig.canPlayAnotherGame,
        403,
        `${p.name} reached the daily ${elig.dailyLimit}-round Roulette limit.`,
      );
    }

    // Debit all ready players in ascending userId order (deadlock-free)
    const nextRoundNumber = Number(room.roundNumber || 0) + 1;
    for (let i = 0; i < orderedByUid.length; i += 1) {
      const p = orderedByUid[i];
      // eslint-disable-next-line no-await-in-loop
      const ok = await debitUserCoins(
        conn,
        p.userId,
        bet,
        'roulette_bet',
        `PvP Roulette room #${roomId} round #${nextRoundNumber} ante`,
        { toSystemTreasury: false },
      );
      failIf(
        !ok,
        400,
        `${p.name} does not have enough coins (${bet}) for this round.`,
      );
      // eslint-disable-next-line no-await-in-loop
      await conn.query(
        'INSERT INTO RouletteDailyUsage (userId, usageDate, gamesPlayed) VALUES (?, ?, 1) '
        + 'ON DUPLICATE KEY UPDATE gamesPlayed = gamesPlayed + 1',
        [p.userId, today],
      );
    }

    // Reset everyone's ready flag so players must ready up again for the next round
    await conn.query(
      'UPDATE RouletteRoomPlayers SET ready = 0 WHERE roomId = ?',
      [roomId],
    );

    const participants = readyPlayers.map((p) => Number(p.userId));
    const roundState = {
      phase: 'betting',
      roundNumber: nextRoundNumber,
      betAmount: bet,
      pot: bet * participants.length,
      participants,
      lockedUserIds: [],
      betsByUser: {},
      bettingDeadlineMs: Date.now() + ROULETTE_BETTING_TIMEOUT_MS,
      result: null,
    };

    await conn.query(
      'UPDATE RouletteRooms SET status = \'betting\', roundNumber = ?, stateJson = ? WHERE id = ?',
      [nextRoundNumber, JSON.stringify(roundState), roomId],
    );
  });

  await broadcastRoomUpdate(roomId);
  const roomData = await fetchRoomWithPlayers(pool, roomId);
  res.json({
    room: buildViewerRoomPayload(roomData, uid),
  });
});

// ---------------------------------------------------------------------------
// 6. LOCK PLAYER'S FELT PREDICTIONS (AUTO-SPINS ONCE ALL PLAYERS LOCK)
// ---------------------------------------------------------------------------

router.post('/roulette/rooms/:roomId/bet', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');

  await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT id, hostUserId, betAmount, maxPlayers, status, roundNumber, stateJson, historyJson '
      + 'FROM RouletteRooms WHERE id = ? FOR UPDATE',
      [roomId],
    );
    failIf(!rows.length || rows[0].status !== 'betting', 409, 'Betting is not currently open.');
    const room = rows[0];
    const state = parseStateJson(room.stateJson);
    failIf(!state || state.phase !== 'betting', 409, 'Betting phase is closed.');

    const participants = Array.isArray(state.participants) ? state.participants.map(Number) : [];
    failIf(!participants.includes(uid), 403, 'You are not a participant in this round.');

    const lockedSet = new Set((state.lockedUserIds || []).map(Number));
    failIf(lockedSet.has(uid), 409, 'Your bet is already locked for this spin.');

    const check = validatePlayerRouletteBets(req.body?.bets, Number(state.betAmount));
    failIf(!check.ok, check.status, check.error);

    state.betsByUser = {
      ...(state.betsByUser || {}),
      [uid]: check.bets,
    };
    lockedSet.add(uid);
    state.lockedUserIds = Array.from(lockedSet);

    if (participants.every((pUid) => lockedSet.has(pUid))) {
      await spinAndSettleInTransaction(conn, room, state);
    } else {
      await conn.query(
        'UPDATE RouletteRooms SET stateJson = ? WHERE id = ?',
        [JSON.stringify(state), roomId],
      );
    }
  });

  await broadcastRoomUpdate(roomId);
  const roomData = await fetchRoomWithPlayers(pool, roomId);
  res.json({
    room: buildViewerRoomPayload(roomData, uid),
  });
});

export default router;
