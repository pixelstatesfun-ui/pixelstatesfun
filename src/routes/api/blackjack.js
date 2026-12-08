/*
 * Multiplayer PvP Blackjack API & Real-Time SSE Stream.
 * Mounted under /api/factions via factionEconomyAndWar.js.
 *
 * - Players play against each other (2-4 seats per room) using in-game coins.
 * - Server-authoritative cryptographic deck & hidden-card sanitization.
 * - 3% pot commission routed atomically to the central System Treasury.
 * - VIP players can create rooms; standard players are capped at 2 games/UTC day,
 *   Shop-bought VIP at 5 games/UTC day, and Admin-granted VIP has unlimited games.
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
  BLACKJACK_DAILY_LIMIT_SHOP_VIP,
  BLACKJACK_MAX_PLAYERS,
  BLACKJACK_MIN_PLAYERS,
  BLACKJACK_TURN_TIMEOUT_MS,
  createShuffledDeck,
  evaluateBlackjackEligibility,
  evaluateHand,
  sanitizeRoundStateForViewer,
  selectReadyParticipants,
  settleBlackjackRound,
  validateBlackjackReadyToggle,
  validateRoomCreation,
} from '../../utils/blackjackRules.js';

const router = express.Router();

// Active SSE subscribers per roomId: Map<roomId, Set<{ userId, res }>>
const roomSubscribers = new Map();
// Active timeout timers per roomId so turns auto-advance even if clients are idle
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
    next(httpError(401, 'You must be logged in to play Blackjack.'));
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

async function getUserDailyGamesPlayed(connOrPool, userId, today, forUpdate = false) {
  const rows = await connOrPool.query(
    'SELECT gamesPlayed FROM BlackjackDailyUsage WHERE userId = ? AND usageDate = ? LIMIT 1'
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
  const eligibility = evaluateBlackjackEligibility({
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
      'SELECT id, hostUserId, betAmount, maxPlayers, status, roundNumber, stateJson, createdAt, updatedAt '
      + 'FROM BlackjackRooms WHERE id = ? LIMIT 1',
      [roomId],
    ),
    connOrPool.query(
      'SELECT rp.userId, rp.seatIndex, rp.ready, rp.joinedAt, '
      + 'u.name, u.vipTier, '
      + 'CONCAT(a.shortId, \':\', a.extension) AS avatarId, '
      + 'f.id AS factionId, f.tag AS factionTag, f.title AS factionTitle '
      + 'FROM BlackjackRoomPlayers rp '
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

  // Deduplicate players in case a user ever has multiple UserFactions rows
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
    players,
  };
}

function buildViewerRoomPayload(roomData, viewerUserId) {
  if (!roomData) return null;
  const sanitizedState = sanitizeRoundStateForViewer(roomData.state, viewerUserId);
  return {
    id: roomData.id,
    hostUserId: roomData.hostUserId,
    betAmount: roomData.betAmount,
    maxPlayers: roomData.maxPlayers,
    status: roomData.status,
    roundNumber: roomData.roundNumber,
    players: roomData.players,
    round: sanitizedState,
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

function findNextTurnUserId(state) {
  if (!state || !Array.isArray(state.turnOrder)) return null;
  for (let i = 0; i < state.turnOrder.length; i += 1) {
    const uid = Number(state.turnOrder[i]);
    const st = state.statuses?.[uid] || state.statuses?.[String(uid)];
    if (st === 'waiting' || st === 'playing') {
      return uid;
    }
  }
  return null;
}

async function settleRoundInTransaction(conn, roomRow, state) {
  const settlement = settleBlackjackRound(state.hands, state.betAmount);
  const roomId = Number(roomRow.id);
  const roundNum = Number(state.roundNumber || roomRow.roundNumber || 1);

  // Credit 3% System Treasury commission atomically
  if (settlement.houseCommission > 0) {
    await creditSystemTreasury(
      conn,
      settlement.houseCommission,
      'blackjack_commission',
      `Blackjack room #${roomId} round #${roundNum} 3% house commission`,
      null,
    );
  }

  // Credit winners in ascending userId order to avoid deadlocks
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
      'blackjack_win',
      settlement.allBusted
        ? `Blackjack room #${roomId} round #${roundNum} all-bust refund`
        : `Blackjack room #${roomId} round #${roundNum} pot payout`,
      winnerUid,
    );
  }

  const finalState = {
    ...state,
    phase: 'showdown',
    currentTurnUserId: null,
    turnDeadlineMs: null,
    result: {
      totalPot: settlement.totalPot,
      houseCommission: settlement.houseCommission,
      netPot: settlement.netPot,
      allBusted: settlement.allBusted,
      winners: settlement.winners,
      payouts: settlement.payouts,
      handResults: settlement.handResults,
      settledAtMs: Date.now(),
    },
  };

  await conn.query(
    'UPDATE BlackjackRooms SET status = \'showdown\', stateJson = ? WHERE id = ?',
    [JSON.stringify(finalState), roomId],
  );
  await conn.query(
    'UPDATE BlackjackRoomPlayers SET ready = 0 WHERE roomId = ?',
    [roomId],
  );

  return finalState;
}

async function advanceTurnOrSettleInTransaction(conn, roomRow, state) {
  const nextUid = findNextTurnUserId(state);
  if (!nextUid) {
    return settleRoundInTransaction(conn, roomRow, state);
  }

  const updatedStatuses = { ...state.statuses, [nextUid]: 'playing' };
  const updatedState = {
    ...state,
    phase: 'playing',
    statuses: updatedStatuses,
    currentTurnUserId: nextUid,
    turnDeadlineMs: Date.now() + BLACKJACK_TURN_TIMEOUT_MS,
  };

  await conn.query(
    'UPDATE BlackjackRooms SET status = \'playing\', stateJson = ? WHERE id = ?',
    [JSON.stringify(updatedState), Number(roomRow.id)],
  );

  return updatedState;
}

async function broadcastRoomUpdate(roomId) {
  const subs = roomSubscribers.get(roomId);
  const roomData = await fetchRoomWithPlayers(pool, roomId);

  // Schedule auto-timeout if actively playing
  clearRoomTimer(roomId);
  if (roomData && roomData.status === 'playing' && roomData.state?.turnDeadlineMs) {
    const delayMs = Math.max(250, Number(roomData.state.turnDeadlineMs) - Date.now() + 150);
    const timer = setTimeout(() => {
      // eslint-disable-next-line no-use-before-define
      checkAndAdvanceExpiredTurn(roomId).catch(() => {});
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

async function checkAndAdvanceExpiredTurn(roomId) {
  let changed = false;
  await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT id, hostUserId, betAmount, maxPlayers, status, roundNumber, stateJson '
      + 'FROM BlackjackRooms WHERE id = ? FOR UPDATE',
      [roomId],
    );
    if (!rows.length) return;
    const roomRow = rows[0];
    if (roomRow.status !== 'playing') return;
    const state = parseStateJson(roomRow.stateJson);
    if (!state || state.phase !== 'playing') return;
    if (!state.turnDeadlineMs || Date.now() < Number(state.turnDeadlineMs)) return;

    const activeUid = Number(state.currentTurnUserId || 0);
    if (activeUid > 0) {
      state.statuses = { ...state.statuses, [activeUid]: 'stand' };
    }
    await advanceTurnOrSettleInTransaction(conn, roomRow, state);
    changed = true;
  });

  if (changed) {
    await broadcastRoomUpdate(roomId);
  }
}

// ---------------------------------------------------------------------------
// 1. LOBBY & ELIGIBILITY STATUS
// ---------------------------------------------------------------------------

router.get('/blackjack/status', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);

  // Clean up very old empty/closed rooms lazily
  await pool.query(
    'DELETE FROM BlackjackRooms WHERE status = \'closed\' AND updatedAt < NOW() - INTERVAL 1 HOUR',
  ).catch(() => {});

  const [balRows, eligibility, roomRows, mySeatRows] = await Promise.all([
    pool.query('SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1', [uid]),
    getPlayerEligibility(uid),
    pool.query(
      'SELECT r.id, r.hostUserId, r.betAmount, r.maxPlayers, r.status, r.roundNumber, '
      + 'u.name AS hostName, u.vipTier AS hostVipTier, '
      + 'COUNT(rp.userId) AS playerCount '
      + 'FROM BlackjackRooms r '
      + 'INNER JOIN Users u ON u.id = r.hostUserId '
      + 'LEFT JOIN BlackjackRoomPlayers rp ON rp.roomId = r.id '
      + 'WHERE r.status IN (\'waiting\', \'playing\', \'showdown\') '
      + 'GROUP BY r.id '
      + 'HAVING playerCount > 0 '
      + 'ORDER BY r.status = \'waiting\' DESC, r.updatedAt DESC LIMIT 30',
    ),
    pool.query(
      'SELECT rp.roomId FROM BlackjackRoomPlayers rp '
      + 'INNER JOIN BlackjackRooms r ON r.id = rp.roomId '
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

router.post('/blackjack/rooms', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const betAmount = Math.floor(Number(req.body?.betAmount));
  const maxPlayers = Math.floor(Number(req.body?.maxPlayers || BLACKJACK_MAX_PLAYERS));

  const [balRows, eligibility] = await Promise.all([
    pool.query('SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1', [uid]),
    getPlayerEligibility(uid),
  ]);

  const check = validateRoomCreation({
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
      'SELECT rp.roomId FROM BlackjackRoomPlayers rp '
      + 'INNER JOIN BlackjackRooms r ON r.id = rp.roomId '
      + 'WHERE rp.userId = ? AND r.status != \'closed\' LIMIT 1',
      [uid],
    );
    failIf(
      existingSeat.length > 0,
      409,
      'You are already seated in an active Blackjack room. Leave it first.',
    );

    const insertRes = await conn.query(
      'INSERT INTO BlackjackRooms (hostUserId, betAmount, maxPlayers, status, roundNumber) '
      + 'VALUES (?, ?, ?, \'waiting\', 0)',
      [uid, check.betAmount, check.maxPlayers],
    );
    const roomId = Number(insertRes.insertId);
    await conn.query(
      'INSERT INTO BlackjackRoomPlayers (roomId, userId, seatIndex, ready) VALUES (?, ?, 0, 0)',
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

router.get('/blackjack/rooms/:roomId', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');

  await checkAndAdvanceExpiredTurn(roomId);
  const roomData = await fetchRoomWithPlayers(pool, roomId);
  failIf(!roomData || roomData.status === 'closed', 404, 'Blackjack room not found.');

  const isSeated = roomData.players.some((p) => p.userId === uid);
  failIf(!isSeated, 403, 'Join this room to view the live table.');

  res.json({
    room: buildViewerRoomPayload(roomData, uid),
  });
});

router.get('/blackjack/rooms/:roomId/stream', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');

  await checkAndAdvanceExpiredTurn(roomId);
  const roomData = await fetchRoomWithPlayers(pool, roomId);
  failIf(!roomData || roomData.status === 'closed', 404, 'Blackjack room not found.');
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

  // Send immediate initial state snapshot
  const initialPayload = buildViewerRoomPayload(roomData, uid);
  res.write(`event: room\ndata: ${JSON.stringify(initialPayload)}\n\n`);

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

router.post('/blackjack/rooms/:roomId/join', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');

  const eligibility = await getPlayerEligibility(uid);
  failIf(
    !eligibility.canPlayAnotherGame,
    403,
    eligibility.vipMode === 'shop_vip'
      ? `Daily limit reached (${eligibility.dailyLimit} total games/day for Shop VIP). Admin-granted VIP accounts have unlimited games.`
      : `Daily limit reached (${eligibility.dailyLimit} games/day for standard accounts). Buy Shop VIP to complete up to ${BLACKJACK_DAILY_LIMIT_SHOP_VIP} total games today, or use Admin VIP for unlimited games.`,
  );

  await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT id, betAmount, maxPlayers, status FROM BlackjackRooms WHERE id = ? FOR UPDATE',
      [roomId],
    );
    failIf(!rows.length || rows[0].status === 'closed', 404, 'Room not found or closed.');
    const room = rows[0];

    const seated = await conn.query(
      'SELECT userId, seatIndex FROM BlackjackRoomPlayers WHERE roomId = ? ORDER BY seatIndex ASC FOR UPDATE',
      [roomId],
    );

    // Already seated in this room -> idempotent success
    if (seated.some((p) => Number(p.userId) === uid)) {
      return;
    }

    failIf(
      room.status === 'playing',
      409,
      'A hand is currently in progress. Wait a moment for the hand to finish.',
    );
    failIf(
      seated.length >= Number(room.maxPlayers),
      409,
      'This Blackjack table is already full.',
    );

    const otherSeat = await conn.query(
      'SELECT rp.roomId FROM BlackjackRoomPlayers rp '
      + 'INNER JOIN BlackjackRooms r ON r.id = rp.roomId '
      + 'WHERE rp.userId = ? AND rp.roomId != ? AND r.status != \'closed\' LIMIT 1',
      [uid, roomId],
    );
    failIf(otherSeat.length > 0, 409, 'Leave your other active Blackjack room first.');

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
      'INSERT INTO BlackjackRoomPlayers (roomId, userId, seatIndex, ready) VALUES (?, ?, ?, 0)',
      [roomId, uid, freeSeat],
    );
  });

  await broadcastRoomUpdate(roomId);
  const roomData = await fetchRoomWithPlayers(pool, roomId);
  res.json({
    room: buildViewerRoomPayload(roomData, uid),
  });
});

router.post('/blackjack/rooms/:roomId/leave', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');

  await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT id, hostUserId, betAmount, maxPlayers, status, roundNumber, stateJson '
      + 'FROM BlackjackRooms WHERE id = ? FOR UPDATE',
      [roomId],
    );
    if (!rows.length) return;
    const room = rows[0];

    await conn.query(
      'DELETE FROM BlackjackRoomPlayers WHERE roomId = ? AND userId = ?',
      [roomId, uid],
    );

    // If the player leaves mid-round, stand their hand automatically so the round finishes fairly
    if (room.status === 'playing') {
      const state = parseStateJson(room.stateJson);
      if (state && state.phase === 'playing' && state.hands?.[uid]) {
        const curStatus = state.statuses?.[uid];
        if (curStatus === 'waiting' || curStatus === 'playing') {
          state.statuses = { ...state.statuses, [uid]: 'stand' };
        }
        if (Number(state.currentTurnUserId) === uid) {
          await advanceTurnOrSettleInTransaction(conn, room, state);
        } else {
          await conn.query(
            'UPDATE BlackjackRooms SET stateJson = ? WHERE id = ?',
            [JSON.stringify(state), roomId],
          );
        }
      }
    }

    const remaining = await conn.query(
      'SELECT userId FROM BlackjackRoomPlayers WHERE roomId = ? ORDER BY seatIndex ASC',
      [roomId],
    );
    if (!remaining.length) {
      await conn.query(
        'UPDATE BlackjackRooms SET status = \'closed\' WHERE id = ?',
        [roomId],
      );
      clearRoomTimer(roomId);
    } else if (Number(room.hostUserId) === uid) {
      await conn.query(
        'UPDATE BlackjackRooms SET hostUserId = ? WHERE id = ?',
        [Number(remaining[0].userId), roomId],
      );
    }
  });

  await broadcastRoomUpdate(roomId);
  res.json({ success: true });
});

// ---------------------------------------------------------------------------
// 4B. TOGGLE PLAYER READY STATE (REQUIRED BEFORE EVERY HAND)
// ---------------------------------------------------------------------------

router.post('/blackjack/rooms/:roomId/ready', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');
  const requestedReady = typeof req.body?.ready === 'boolean' ? req.body.ready : null;
  const eligibility = await getPlayerEligibility(uid);

  await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT id, betAmount, status FROM BlackjackRooms WHERE id = ? FOR UPDATE',
      [roomId],
    );
    const room = rows[0] || null;
    const seatRows = await conn.query(
      'SELECT userId, ready FROM BlackjackRoomPlayers WHERE roomId = ? AND userId = ? FOR UPDATE',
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

    const check = validateBlackjackReadyToggle({
      roomStatus: room ? String(room.status) : 'closed',
      isSeated,
      balance,
      betAmount: Number(room?.betAmount || 0),
      eligibility,
      nextReady,
    });
    failIf(!check.ok, check.status, check.error);

    await conn.query(
      'UPDATE BlackjackRoomPlayers SET ready = ? WHERE roomId = ? AND userId = ?',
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
// 5. START NEW HAND IN SAME ROOM (WAITING OR SHOWDOWN -> PLAYING)
// ---------------------------------------------------------------------------

router.post('/blackjack/rooms/:roomId/start', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');
  const today = getUtcDateString();

  await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT id, hostUserId, betAmount, maxPlayers, status, roundNumber, stateJson '
      + 'FROM BlackjackRooms WHERE id = ? FOR UPDATE',
      [roomId],
    );
    failIf(!rows.length || rows[0].status === 'closed', 404, 'Room not found.');
    const room = rows[0];
    failIf(room.status === 'playing', 409, 'A hand is already underway.');

    const seated = await conn.query(
      'SELECT rp.userId, rp.seatIndex, rp.ready, u.name '
      + 'FROM BlackjackRoomPlayers rp '
      + 'INNER JOIN Users u ON u.id = rp.userId '
      + 'WHERE rp.roomId = ? ORDER BY rp.seatIndex ASC FOR UPDATE',
      [roomId],
    );
    failIf(
      !seated.some((p) => Number(p.userId) === uid),
      403,
      'You must be seated in this room to start a hand.',
    );

    const { readyPlayers, canStart } = selectReadyParticipants(seated, BLACKJACK_MIN_PLAYERS);
    failIf(
      !readyPlayers.some((p) => Number(p.userId) === uid),
      400,
      'Mark yourself ready first before starting the hand.',
    );
    failIf(
      !canStart,
      400,
      `At least ${BLACKJACK_MIN_PLAYERS} ready players are needed to deal a hand.`,
    );

    const bet = Number(room.betAmount);
    const orderedByUid = readyPlayers
      .map((p) => ({ userId: Number(p.userId), seatIndex: Number(p.seatIndex), name: p.name }))
      .sort((a, b) => a.userId - b.userId);

    // Check daily quota & VIP eligibility for every ready player before debiting
    for (let i = 0; i < orderedByUid.length; i += 1) {
      const p = orderedByUid[i];
      // eslint-disable-next-line no-await-in-loop
      const vipSnap = await getUserVipStatusSnapshot(p.userId);
      // eslint-disable-next-line no-await-in-loop
      const playedToday = await getUserDailyGamesPlayed(conn, p.userId, today, true);
      const elig = evaluateBlackjackEligibility({
        vipTier: vipSnap.tier,
        hasAdminVip: vipSnap.hasAdminVip,
        gamesPlayedToday: playedToday,
      });
      failIf(
        !elig.canPlayAnotherGame,
        403,
        `${p.name} reached the daily ${elig.dailyLimit}-game Blackjack limit.`,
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
        'blackjack_bet',
        `Blackjack room #${roomId} round #${nextRoundNumber} ante`,
        p.userId,
      );
      failIf(
        !ok,
        400,
        `${p.name} does not have enough coins (${bet}) for this hand.`,
      );
      // eslint-disable-next-line no-await-in-loop
      await conn.query(
        'INSERT INTO BlackjackDailyUsage (userId, usageDate, gamesPlayed) VALUES (?, ?, 1) '
        + 'ON DUPLICATE KEY UPDATE gamesPlayed = gamesPlayed + 1',
        [p.userId, today],
      );
    }

    // Reset everyone's ready flag so players must ready up again for the next hand
    await conn.query(
      'UPDATE BlackjackRoomPlayers SET ready = 0 WHERE roomId = ?',
      [roomId],
    );

    // Continue from the room's remaining shuffled deck across hands (sampling without
    // replacement reduces back-to-back repeats) and freshly shuffle & cut whenever the
    // remaining shoe drops below the cut threshold. Deal round-robin like a real table.
    const prevState = parseStateJson(room.stateJson);
    const turnOrder = readyPlayers.map((p) => Number(p.userId));
    const minShoeCards = Math.max(16, turnOrder.length * 5);
    const deck = Array.isArray(prevState?.deck) && prevState.deck.length >= minShoeCards
      ? prevState.deck.slice()
      : createShuffledDeck((max) => randomInt(0, max));
    const hands = {};
    const statuses = {};

    for (let i = 0; i < turnOrder.length; i += 1) {
      hands[turnOrder[i]] = [deck.pop()];
    }
    for (let i = 0; i < turnOrder.length; i += 1) {
      const pUid = turnOrder[i];
      hands[pUid].push(deck.pop());
      const ev = evaluateHand(hands[pUid]);
      statuses[pUid] = ev.isBlackjack ? 'blackjack' : 'waiting';
    }

    const roundState = {
      phase: 'playing',
      roundNumber: nextRoundNumber,
      betAmount: bet,
      pot: bet * turnOrder.length,
      deck,
      turnOrder,
      hands,
      statuses,
      currentTurnUserId: null,
      turnDeadlineMs: null,
      result: null,
    };

    await conn.query(
      'UPDATE BlackjackRooms SET roundNumber = ? WHERE id = ?',
      [nextRoundNumber, roomId],
    );

    await advanceTurnOrSettleInTransaction(
      conn,
      { ...room, roundNumber: nextRoundNumber },
      roundState,
    );
  });

  await broadcastRoomUpdate(roomId);
  const roomData = await fetchRoomWithPlayers(pool, roomId);
  res.json({
    room: buildViewerRoomPayload(roomData, uid),
  });
});

// ---------------------------------------------------------------------------
// 6. PLAYER TURN ACTION (HIT / STAND)
// ---------------------------------------------------------------------------

router.post('/blackjack/rooms/:roomId/action', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const roomId = parseId(req.params.roomId, 'roomId');
  const action = String(req.body?.action || '').trim().toLowerCase();
  failIf(action !== 'hit' && action !== 'stand', 400, 'Invalid action. Use hit or stand.');

  await runTx(async (conn) => {
    const rows = await conn.query(
      'SELECT id, hostUserId, betAmount, maxPlayers, status, roundNumber, stateJson '
      + 'FROM BlackjackRooms WHERE id = ? FOR UPDATE',
      [roomId],
    );
    failIf(!rows.length || rows[0].status !== 'playing', 409, 'No active hand in this room.');
    const room = rows[0];
    const state = parseStateJson(room.stateJson);
    failIf(!state || state.phase !== 'playing', 409, 'Hand is not active.');
    failIf(Number(state.currentTurnUserId) !== uid, 403, 'It is not your turn.');

    const myCards = Array.isArray(state.hands?.[uid]) ? state.hands[uid] : [];

    if (action === 'stand') {
      state.statuses = { ...state.statuses, [uid]: 'stand' };
      await advanceTurnOrSettleInTransaction(conn, room, state);
      return;
    }

    // HIT: draw next card from server deck
    if (!Array.isArray(state.deck) || state.deck.length === 0) {
      const activeCodes = new Set();
      Object.values(state.hands || {}).forEach((cards) => {
        if (Array.isArray(cards)) {
          cards.forEach((c) => {
            if (c?.code) activeCodes.add(c.code);
          });
        }
      });
      state.deck = createShuffledDeck((max) => randomInt(0, max), activeCodes);
    }
    const nextCard = state.deck.pop();
    const updatedCards = [...myCards, nextCard];
    state.hands = { ...state.hands, [uid]: updatedCards };

    const evalRes = evaluateHand(updatedCards);
    if (evalRes.isBust) {
      state.statuses = { ...state.statuses, [uid]: 'bust' };
      await advanceTurnOrSettleInTransaction(conn, room, state);
    } else if (evalRes.total === 21) {
      state.statuses = { ...state.statuses, [uid]: 'stand' };
      await advanceTurnOrSettleInTransaction(conn, room, state);
    } else {
      state.statuses = { ...state.statuses, [uid]: 'playing' };
      state.turnDeadlineMs = Date.now() + BLACKJACK_TURN_TIMEOUT_MS;
      await conn.query(
        'UPDATE BlackjackRooms SET stateJson = ? WHERE id = ?',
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
