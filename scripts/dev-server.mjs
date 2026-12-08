import { randomInt } from 'crypto';
import fs from 'fs';
import path from 'path';
import express from 'express';
import webpack from 'webpack';

import {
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
} from '../src/utils/blackjackRules.js';
import {
  ROULETTE_BETTING_TIMEOUT_MS,
  ROULETTE_MIN_PLAYERS,
  evaluateRouletteEligibility,
  getRouletteNumberColor,
  sanitizeRouletteRoundForViewer,
  selectReadyRouletteParticipants,
  settleMultiplayerRouletteRound,
  validatePlayerRouletteBets,
  validateRouletteReadyToggle,
  validateRouletteRoomCreation,
} from '../src/utils/rouletteRules.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, '.preview-dist');
const PORT = Number(process.env.PORT) || 3000;

function compilePreviewBundle() {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const compiler = webpack({
      mode: 'development',
      devtool: 'cheap-module-source-map',
      entry: path.join(ROOT, 'scripts/dev/preview-entry.jsx'),
      output: {
        path: OUT_DIR,
        filename: 'preview.bundle.js',
        chunkFilename: '[name].preview.js',
        publicPath: '/',
      },
      resolve: {
        extensions: ['.js', '.jsx'],
        alias: {
          react: 'preact/compat',
          'react-dom': 'preact/compat',
        },
      },
      module: {
        rules: [
          {
            test: /\.(js|jsx)$/,
            exclude: /node_modules/,
            use: {
              loader: 'babel-loader',
              options: {
                configFile: path.join(ROOT, 'babel.config.js'),
              },
            },
          },
          {
            test: /\.svg$/,
            use: ['@svgr/webpack'],
          },
        ],
      },
      plugins: [
        new webpack.DefinePlugin({
          'process.env.BROWSER': JSON.stringify(true),
          'process.env.NODE_ENV': JSON.stringify('development'),
          'process.env': JSON.stringify({
            BROWSER: true,
            NODE_ENV: 'development',
          }),
        }),
      ],
    });

    compiler.run((err, stats) => {
      compiler.close(() => {});
      if (err) {
        reject(err);
        return;
      }
      if (stats?.hasErrors()) {
        reject(new Error(stats.toString({ colors: false, all: false, errors: true })));
        return;
      }
      resolve();
    });
  });
}

// ---------------------------------------------------------------------------
// In-memory preview state (using shared production rules)
// ---------------------------------------------------------------------------

const DEMO_USER = {
  id: 101,
  name: 'PixelPlayer',
  vipTier: 1,
  hasAdminVip: false,
  balance: 1500,
  bjPlayedToday: 0,
  rlPlayedToday: 0,
  faction: { id: 1, tag: 'PX', title: 'PixelStates' },
};

let systemTreasuryBalance = 12450;

const BOT_PLAYERS = {
  201: {
    userId: 201,
    name: 'KaanBey',
    vipTier: 2,
    avatarId: null,
    faction: { id: 2, tag: 'TR', title: 'Anatolia' },
  },
  202: {
    userId: 202,
    name: 'SelinArt',
    vipTier: 0,
    avatarId: null,
    faction: { id: 3, tag: 'ART', title: 'Atelier' },
  },
};

let nextBjRoomId = 2;
const bjRooms = new Map([
  [1, {
    id: 1,
    hostUserId: 201,
    betAmount: 100,
    maxPlayers: 4,
    status: 'waiting',
    roundNumber: 0,
    state: null,
    players: [
      { ...BOT_PLAYERS[201], seatIndex: 0, ready: true },
      { ...BOT_PLAYERS[202], seatIndex: 1, ready: false },
    ],
  }],
]);
const bjSseClients = new Map();

let nextRlRoomId = 2;
const rlRooms = new Map([
  [1, {
    id: 1,
    hostUserId: 201,
    betAmount: 50,
    maxPlayers: 6,
    status: 'waiting',
    roundNumber: 0,
    state: null,
    history: [
      { number: 17, color: 'black', roundNumber: 0 },
      { number: 32, color: 'red', roundNumber: 0 },
      { number: 0, color: 'green', roundNumber: 0 },
    ],
    players: [
      { ...BOT_PLAYERS[201], seatIndex: 0, ready: true },
      { ...BOT_PLAYERS[202], seatIndex: 1, ready: false },
    ],
  }],
]);
const rlSseClients = new Map();

function getBjEligibility() {
  return evaluateBlackjackEligibility({
    vipTier: DEMO_USER.vipTier,
    hasAdminVip: DEMO_USER.hasAdminVip,
    gamesPlayedToday: DEMO_USER.bjPlayedToday,
  });
}

function getRlEligibility() {
  return evaluateRouletteEligibility({
    vipTier: DEMO_USER.vipTier,
    hasAdminVip: DEMO_USER.hasAdminVip,
    gamesPlayedToday: DEMO_USER.rlPlayedToday,
  });
}

function formatBjRoomPayload(room, viewerId) {
  if (!room) return null;
  return {
    id: room.id,
    hostUserId: room.hostUserId,
    betAmount: room.betAmount,
    maxPlayers: room.maxPlayers,
    status: room.status,
    roundNumber: room.roundNumber,
    players: room.players,
    round: sanitizeRoundStateForViewer(room.state, viewerId),
    serverNowMs: Date.now(),
  };
}

function formatRlRoomPayload(room, viewerId) {
  if (!room) return null;
  return {
    id: room.id,
    hostUserId: room.hostUserId,
    betAmount: room.betAmount,
    maxPlayers: room.maxPlayers,
    status: room.status,
    roundNumber: room.roundNumber,
    players: room.players,
    history: room.history || [],
    round: sanitizeRouletteRoundForViewer(room.state, viewerId),
    serverNowMs: Date.now(),
  };
}

function broadcastSse(clientMap, roomId, room, formatter) {
  const clients = clientMap.get(roomId);
  if (!clients || !clients.size) return;
  for (const client of clients) {
    try {
      const payload = formatter(room, client.userId);
      client.res.write(`event: room\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      // ignore closed socket
    }
  }
}

function findNextBjTurn(state) {
  if (!state || !Array.isArray(state.turnOrder)) return null;
  for (const uid of state.turnOrder) {
    const st = state.statuses?.[uid];
    if (st === 'waiting' || st === 'playing') {
      return Number(uid);
    }
  }
  return null;
}

function settleBjRoom(room) {
  const state = room.state;
  const settlement = settleBlackjackRound(state.hands, state.betAmount);
  const myPayout = Number(settlement.payouts[DEMO_USER.id] || 0);
  if (myPayout > 0) {
    DEMO_USER.balance += myPayout;
  }
  systemTreasuryBalance += settlement.houseCommission;
  state.phase = 'showdown';
  state.currentTurnUserId = null;
  state.turnDeadlineMs = null;
  state.result = settlement;
  room.status = 'showdown';
  room.players.forEach((p) => { p.ready = false; });
}

function runBotBjTurns(room) {
  const state = room.state;
  if (!state || state.phase !== 'playing') return;
  while (state.currentTurnUserId && state.currentTurnUserId !== DEMO_USER.id) {
    const botId = state.currentTurnUserId;
    const hand = state.hands[botId] || [];
    let evalRes = evaluateHand(hand);
    while (evalRes.total < 17 && state.deck.length > 0) {
      hand.push(state.deck.pop());
      evalRes = evaluateHand(hand);
    }
    state.statuses[botId] = evalRes.isBust ? 'bust' : 'stand';
    const nextUid = findNextBjTurn(state);
    if (nextUid) {
      state.currentTurnUserId = nextUid;
      state.statuses[nextUid] = 'playing';
      state.turnDeadlineMs = Date.now() + BLACKJACK_TURN_TIMEOUT_MS;
    } else {
      settleBjRoom(room);
      return;
    }
  }
}

function settleRlRoom(room) {
  const state = room.state;
  const participants = state.participants || [];
  const betsByUser = { ...(state.betsByUser || {}) };
  const locked = new Set(state.lockedUserIds || []);

  for (const uid of participants) {
    if (!locked.has(uid) || !Array.isArray(betsByUser[uid]) || !betsByUser[uid].length) {
      const pick = randomInt(2) === 0 ? 'red' : 'black';
      betsByUser[uid] = [{
        key: pick,
        type: pick,
        value: null,
        amount: state.betAmount,
      }];
      locked.add(uid);
    }
  }

  const winningNumber = randomInt(37);
  const settlement = settleMultiplayerRouletteRound(betsByUser, state.betAmount, winningNumber);
  const myPayout = Number(settlement.payouts[DEMO_USER.id] || 0);
  if (myPayout > 0) {
    DEMO_USER.balance += myPayout;
  }
  systemTreasuryBalance += settlement.houseCommission;

  state.phase = 'result';
  state.betsByUser = betsByUser;
  state.lockedUserIds = Array.from(locked);
  state.bettingDeadlineMs = null;
  state.result = settlement;

  room.status = 'result';
  room.history = [
    {
      number: winningNumber,
      color: getRouletteNumberColor(winningNumber),
      roundNumber: state.roundNumber,
    },
    ...(room.history || []),
  ].slice(0, 20);
  room.players.forEach((p) => { p.ready = false; });
}

function createApp() {
  const app = express();
  app.use(express.json());

  app.use('/styles', express.static(path.join(ROOT, 'src/styles')));
  app.use(express.static(path.join(ROOT, 'public')));
  app.use(express.static(OUT_DIR));

  app.get('/', (_req, res) => {
    res.type('html').send(`<!doctype html>
<html lang="tr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>PixelStates Preview</title>
    <link rel="stylesheet" href="/styles/default.css" />
    <link id="preview-theme-css" rel="stylesheet" href="/styles/theme-pixelstates.css" />
    <style>
      html, body, #app {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: #0c1420;
      }
    </style>
  </head>
  <body>
    <div id="app"></div>
    <script>
      window.ssv = { lang: 'tr', basename: '', apiUrl: '', cdnUrl: '', cdnTestUrl: null };
    </script>
    <script src="/preview.bundle.js"></script>
  </body>
</html>`);
  });

  // Inventory & Marketplace preview endpoints
  app.get('/api/factions/inventory/me', (_req, res) => {
    res.json({
      balance: DEMO_USER.balance,
      systemTreasury: { balance: systemTreasuryBalance },
      items: [],
      activeBoosts: {
        cdBoostActive: false,
        cdBoostExpires: null,
        brush13Active: false,
        brush13Expires: null,
      },
      vip: {
        tier: DEMO_USER.vipTier,
        expiresAt: null,
        isPermanent: false,
      },
    });
  });

  app.get('/api/factions/marketplace/listings', (_req, res) => {
    res.json({ listings: [], myListings: [] });
  });

  // -------------------------------------------------------------------------
  // Blackjack preview API
  // -------------------------------------------------------------------------

  app.get('/api/factions/blackjack/status', (_req, res) => {
    let activeRoomId = null;
    const rooms = [];
    for (const room of bjRooms.values()) {
      if (room.status === 'closed' || !room.players.length) continue;
      if (room.players.some((p) => p.userId === DEMO_USER.id)) {
        activeRoomId = room.id;
      }
      const host = room.players.find((p) => p.userId === room.hostUserId) || room.players[0];
      rooms.push({
        id: room.id,
        hostUserId: room.hostUserId,
        hostName: host?.name || `User #${room.hostUserId}`,
        hostVipTier: host?.vipTier || 0,
        betAmount: room.betAmount,
        maxPlayers: room.maxPlayers,
        playerCount: room.players.length,
        status: room.status,
        roundNumber: room.roundNumber,
      });
    }
    res.json({
      balance: DEMO_USER.balance,
      eligibility: getBjEligibility(),
      activeRoomId,
      rooms,
    });
  });

  app.post('/api/factions/blackjack/rooms', (req, res) => {
    const check = validateRoomCreation({
      vipTier: DEMO_USER.vipTier,
      hasAdminVip: DEMO_USER.hasAdminVip,
      gamesPlayedToday: DEMO_USER.bjPlayedToday,
      betAmount: req.body?.betAmount,
      maxPlayers: req.body?.maxPlayers,
      userBalance: DEMO_USER.balance,
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }

    const id = nextBjRoomId;
    nextBjRoomId += 1;
    const room = {
      id,
      hostUserId: DEMO_USER.id,
      betAmount: check.betAmount,
      maxPlayers: check.maxPlayers,
      status: 'waiting',
      roundNumber: 0,
      state: null,
      players: [
        {
          userId: DEMO_USER.id,
          seatIndex: 0,
          ready: false,
          name: DEMO_USER.name,
          vipTier: DEMO_USER.vipTier,
          avatarId: null,
          faction: DEMO_USER.faction,
        },
        { ...BOT_PLAYERS[201], seatIndex: 1, ready: true },
      ],
    };
    bjRooms.set(id, room);
    res.json({ room: formatBjRoomPayload(room, DEMO_USER.id) });
  });

  app.get('/api/factions/blackjack/rooms/:roomId', (req, res) => {
    const room = bjRooms.get(Number(req.params.roomId));
    if (!room || room.status === 'closed') {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    res.json({ room: formatBjRoomPayload(room, DEMO_USER.id) });
  });

  app.get('/api/factions/blackjack/rooms/:roomId/stream', (req, res) => {
    const roomId = Number(req.params.roomId);
    const room = bjRooms.get(roomId);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const client = { res, userId: DEMO_USER.id };
    if (!bjSseClients.has(roomId)) bjSseClients.set(roomId, new Set());
    bjSseClients.get(roomId).add(client);

    if (room) {
      res.write(`event: room\ndata: ${JSON.stringify(formatBjRoomPayload(room, DEMO_USER.id))}\n\n`);
    }

    const ping = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(ping);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(ping);
      bjSseClients.get(roomId)?.delete(client);
    });
  });

  app.post('/api/factions/blackjack/rooms/:roomId/join', (req, res) => {
    const room = bjRooms.get(Number(req.params.roomId));
    if (!room || room.status === 'closed') {
      res.status(404).json({ error: 'Room not found or closed.' });
      return;
    }
    if (!room.players.some((p) => p.userId === DEMO_USER.id)) {
      if (room.players.length >= room.maxPlayers) {
        res.status(409).json({ error: 'This Blackjack table is full.' });
        return;
      }
      const usedSeats = new Set(room.players.map((p) => p.seatIndex));
      let seatIndex = 0;
      while (usedSeats.has(seatIndex)) seatIndex += 1;
      room.players.push({
        userId: DEMO_USER.id,
        seatIndex,
        ready: false,
        name: DEMO_USER.name,
        vipTier: DEMO_USER.vipTier,
        avatarId: null,
        faction: DEMO_USER.faction,
      });
    }
    broadcastSse(bjSseClients, room.id, room, formatBjRoomPayload);
    res.json({ room: formatBjRoomPayload(room, DEMO_USER.id) });
  });

  app.post('/api/factions/blackjack/rooms/:roomId/leave', (req, res) => {
    const room = bjRooms.get(Number(req.params.roomId));
    if (!room) {
      res.json({ ok: true });
      return;
    }
    room.players = room.players.filter((p) => p.userId !== DEMO_USER.id);
    if (!room.players.length) {
      room.status = 'closed';
    } else if (room.hostUserId === DEMO_USER.id) {
      room.hostUserId = room.players[0].userId;
    }
    broadcastSse(bjSseClients, room.id, room, formatBjRoomPayload);
    res.json({ ok: true });
  });

  app.post('/api/factions/blackjack/rooms/:roomId/ready', (req, res) => {
    const room = bjRooms.get(Number(req.params.roomId));
    if (!room || room.status === 'closed') {
      res.status(404).json({ error: 'Room not found or closed.' });
      return;
    }
    const player = room.players.find((p) => p.userId === DEMO_USER.id);
    const nextReady = typeof req.body?.ready === 'boolean'
      ? req.body.ready
      : !player?.ready;
    const check = validateBlackjackReadyToggle({
      roomStatus: room.status,
      isSeated: Boolean(player),
      balance: DEMO_USER.balance,
      betAmount: room.betAmount,
      eligibility: getBjEligibility(),
      nextReady,
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }
    player.ready = check.ready;
    broadcastSse(bjSseClients, room.id, room, formatBjRoomPayload);
    res.json({ room: formatBjRoomPayload(room, DEMO_USER.id) });
  });

  app.post('/api/factions/blackjack/rooms/:roomId/start', (req, res) => {
    const room = bjRooms.get(Number(req.params.roomId));
    if (!room || room.status === 'closed') {
      res.status(404).json({ error: 'Room not found or closed.' });
      return;
    }
    if (room.status === 'playing') {
      res.status(409).json({ error: 'A hand is already in progress.' });
      return;
    }
    const me = room.players.find((p) => p.userId === DEMO_USER.id);
    if (!me) {
      res.status(403).json({ error: 'You must be seated in this room.' });
      return;
    }
    if (!me.ready) {
      res.status(400).json({ error: 'Click Ready Up before starting the hand.' });
      return;
    }
    const selection = selectReadyParticipants(room.players, BLACKJACK_MIN_PLAYERS);
    if (!selection.canStart) {
      res.status(400).json({ error: 'At least 2 ready players are required to start a hand.' });
      return;
    }

    const myEligible = getBjEligibility();
    if (!myEligible.canPlayAnotherGame) {
      res.status(403).json({ error: 'Daily Blackjack game limit reached.' });
      return;
    }
    if (DEMO_USER.balance < room.betAmount) {
      res.status(400).json({ error: 'Insufficient coins to cover the table bet.' });
      return;
    }

    DEMO_USER.balance -= room.betAmount;
    DEMO_USER.bjPlayedToday += 1;

    const deck = createShuffledDeck((max) => randomInt(max));
    const hands = {};
    const statuses = {};
    const turnOrder = selection.readyUserIds;

    for (const uid of turnOrder) {
      hands[uid] = [deck.pop(), deck.pop()];
      const ev = evaluateHand(hands[uid]);
      statuses[uid] = ev.isBlackjack ? 'blackjack' : 'waiting';
    }

    room.roundNumber += 1;
    room.status = 'playing';
    room.state = {
      phase: 'playing',
      roundNumber: room.roundNumber,
      betAmount: room.betAmount,
      pot: room.betAmount * turnOrder.length,
      deck,
      hands,
      statuses,
      turnOrder,
      currentTurnUserId: null,
      turnDeadlineMs: null,
      result: null,
    };

    room.players.forEach((p) => { p.ready = false; });

    const firstTurn = findNextBjTurn(room.state);
    if (firstTurn) {
      room.state.currentTurnUserId = firstTurn;
      room.state.statuses[firstTurn] = 'playing';
      room.state.turnDeadlineMs = Date.now() + BLACKJACK_TURN_TIMEOUT_MS;
      runBotBjTurns(room);
    } else {
      settleBjRoom(room);
    }

    broadcastSse(bjSseClients, room.id, room, formatBjRoomPayload);
    res.json({ room: formatBjRoomPayload(room, DEMO_USER.id) });
  });

  app.post('/api/factions/blackjack/rooms/:roomId/action', (req, res) => {
    const room = bjRooms.get(Number(req.params.roomId));
    if (!room || room.status !== 'playing' || !room.state) {
      res.status(409).json({ error: 'No active hand.' });
      return;
    }
    const state = room.state;
    if (state.currentTurnUserId !== DEMO_USER.id) {
      res.status(409).json({ error: 'Not your turn.' });
      return;
    }
    const action = String(req.body?.action || '').toLowerCase();
    if (action !== 'hit' && action !== 'stand') {
      res.status(400).json({ error: 'Invalid action.' });
      return;
    }

    if (action === 'hit') {
      if (!state.deck.length) {
        const activeCodes = Object.values(state.hands).flat().map((c) => c.code);
        state.deck = createShuffledDeck((max) => randomInt(max), activeCodes);
      }
      state.hands[DEMO_USER.id].push(state.deck.pop());
      const ev = evaluateHand(state.hands[DEMO_USER.id]);
      if (ev.isBust) {
        state.statuses[DEMO_USER.id] = 'bust';
      } else if (ev.total === 21) {
        state.statuses[DEMO_USER.id] = 'stand';
      } else {
        state.turnDeadlineMs = Date.now() + BLACKJACK_TURN_TIMEOUT_MS;
      }
    } else {
      state.statuses[DEMO_USER.id] = 'stand';
    }

    if (state.statuses[DEMO_USER.id] !== 'playing') {
      const nextUid = findNextBjTurn(state);
      if (nextUid) {
        state.currentTurnUserId = nextUid;
        state.statuses[nextUid] = 'playing';
        state.turnDeadlineMs = Date.now() + BLACKJACK_TURN_TIMEOUT_MS;
        runBotBjTurns(room);
      } else {
        settleBjRoom(room);
      }
    }

    broadcastSse(bjSseClients, room.id, room, formatBjRoomPayload);
    res.json({ room: formatBjRoomPayload(room, DEMO_USER.id) });
  });

  // -------------------------------------------------------------------------
  // Roulette preview API
  // -------------------------------------------------------------------------

  app.get('/api/factions/roulette/status', (_req, res) => {
    let activeRoomId = null;
    const rooms = [];
    for (const room of rlRooms.values()) {
      if (room.status === 'closed' || !room.players.length) continue;
      if (room.players.some((p) => p.userId === DEMO_USER.id)) {
        activeRoomId = room.id;
      }
      const host = room.players.find((p) => p.userId === room.hostUserId) || room.players[0];
      rooms.push({
        id: room.id,
        hostUserId: room.hostUserId,
        hostName: host?.name || `User #${room.hostUserId}`,
        hostVipTier: host?.vipTier || 0,
        betAmount: room.betAmount,
        maxPlayers: room.maxPlayers,
        playerCount: room.players.length,
        status: room.status,
        roundNumber: room.roundNumber,
      });
    }
    res.json({
      balance: DEMO_USER.balance,
      eligibility: getRlEligibility(),
      activeRoomId,
      rooms,
    });
  });

  app.post('/api/factions/roulette/rooms', (req, res) => {
    const check = validateRouletteRoomCreation({
      vipTier: DEMO_USER.vipTier,
      hasAdminVip: DEMO_USER.hasAdminVip,
      gamesPlayedToday: DEMO_USER.rlPlayedToday,
      betAmount: req.body?.betAmount,
      maxPlayers: req.body?.maxPlayers,
      userBalance: DEMO_USER.balance,
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }
    const id = nextRlRoomId;
    nextRlRoomId += 1;
    const room = {
      id,
      hostUserId: DEMO_USER.id,
      betAmount: check.betAmount,
      maxPlayers: check.maxPlayers,
      status: 'waiting',
      roundNumber: 0,
      state: null,
      history: [],
      players: [
        {
          userId: DEMO_USER.id,
          seatIndex: 0,
          ready: false,
          name: DEMO_USER.name,
          vipTier: DEMO_USER.vipTier,
          avatarId: null,
          faction: DEMO_USER.faction,
        },
        { ...BOT_PLAYERS[201], seatIndex: 1, ready: true },
      ],
    };
    rlRooms.set(id, room);
    res.json({ room: formatRlRoomPayload(room, DEMO_USER.id) });
  });

  app.get('/api/factions/roulette/rooms/:roomId', (req, res) => {
    const room = rlRooms.get(Number(req.params.roomId));
    if (!room || room.status === 'closed') {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    res.json({ room: formatRlRoomPayload(room, DEMO_USER.id) });
  });

  app.get('/api/factions/roulette/rooms/:roomId/stream', (req, res) => {
    const roomId = Number(req.params.roomId);
    const room = rlRooms.get(roomId);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const client = { res, userId: DEMO_USER.id };
    if (!rlSseClients.has(roomId)) rlSseClients.set(roomId, new Set());
    rlSseClients.get(roomId).add(client);

    if (room) {
      res.write(`event: room\ndata: ${JSON.stringify(formatRlRoomPayload(room, DEMO_USER.id))}\n\n`);
    }

    const ping = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(ping);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(ping);
      rlSseClients.get(roomId)?.delete(client);
    });
  });

  app.post('/api/factions/roulette/rooms/:roomId/join', (req, res) => {
    const room = rlRooms.get(Number(req.params.roomId));
    if (!room || room.status === 'closed') {
      res.status(404).json({ error: 'Room not found or closed.' });
      return;
    }
    if (!room.players.some((p) => p.userId === DEMO_USER.id)) {
      if (room.players.length >= room.maxPlayers) {
        res.status(409).json({ error: 'This Roulette room is full.' });
        return;
      }
      const usedSeats = new Set(room.players.map((p) => p.seatIndex));
      let seatIndex = 0;
      while (usedSeats.has(seatIndex)) seatIndex += 1;
      room.players.push({
        userId: DEMO_USER.id,
        seatIndex,
        ready: false,
        name: DEMO_USER.name,
        vipTier: DEMO_USER.vipTier,
        avatarId: null,
        faction: DEMO_USER.faction,
      });
    }
    broadcastSse(rlSseClients, room.id, room, formatRlRoomPayload);
    res.json({ room: formatRlRoomPayload(room, DEMO_USER.id) });
  });

  app.post('/api/factions/roulette/rooms/:roomId/leave', (req, res) => {
    const room = rlRooms.get(Number(req.params.roomId));
    if (!room) {
      res.json({ ok: true });
      return;
    }
    room.players = room.players.filter((p) => p.userId !== DEMO_USER.id);
    if (!room.players.length) {
      room.status = 'closed';
    } else if (room.hostUserId === DEMO_USER.id) {
      room.hostUserId = room.players[0].userId;
    }
    broadcastSse(rlSseClients, room.id, room, formatRlRoomPayload);
    res.json({ ok: true });
  });

  app.post('/api/factions/roulette/rooms/:roomId/ready', (req, res) => {
    const room = rlRooms.get(Number(req.params.roomId));
    if (!room || room.status === 'closed') {
      res.status(404).json({ error: 'Room not found or closed.' });
      return;
    }
    const player = room.players.find((p) => p.userId === DEMO_USER.id);
    const nextReady = typeof req.body?.ready === 'boolean'
      ? req.body.ready
      : !player?.ready;
    const check = validateRouletteReadyToggle({
      roomStatus: room.status,
      isSeated: Boolean(player),
      balance: DEMO_USER.balance,
      betAmount: room.betAmount,
      eligibility: getRlEligibility(),
      nextReady,
    });
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }
    player.ready = check.ready;
    broadcastSse(rlSseClients, room.id, room, formatRlRoomPayload);
    res.json({ room: formatRlRoomPayload(room, DEMO_USER.id) });
  });

  app.post('/api/factions/roulette/rooms/:roomId/start', (req, res) => {
    const room = rlRooms.get(Number(req.params.roomId));
    if (!room || room.status === 'closed') {
      res.status(404).json({ error: 'Room not found or closed.' });
      return;
    }
    if (room.status === 'betting') {
      res.status(409).json({ error: 'A round is already open for betting.' });
      return;
    }
    const me = room.players.find((p) => p.userId === DEMO_USER.id);
    if (!me) {
      res.status(403).json({ error: 'You must be seated in this room.' });
      return;
    }
    if (!me.ready) {
      res.status(400).json({ error: 'Click Ready Up before starting the round.' });
      return;
    }
    const selection = selectReadyRouletteParticipants(room.players, ROULETTE_MIN_PLAYERS);
    if (!selection.canStart) {
      res.status(400).json({ error: 'At least 2 ready players are required to start a round.' });
      return;
    }

    const myEligible = getRlEligibility();
    if (!myEligible.canPlayAnotherGame) {
      res.status(403).json({ error: 'Daily Roulette limit reached.' });
      return;
    }
    if (DEMO_USER.balance < room.betAmount) {
      res.status(400).json({ error: 'Insufficient coins to cover the table bet.' });
      return;
    }

    DEMO_USER.balance -= room.betAmount;
    DEMO_USER.rlPlayedToday += 1;

    const participants = selection.readyUserIds;
    const betsByUser = {};
    const lockedUserIds = [];

    for (const uid of participants) {
      if (uid !== DEMO_USER.id) {
        const pick = randomInt(2) === 0 ? 'red' : 'black';
        betsByUser[uid] = [{
          key: pick,
          type: pick,
          value: null,
          amount: room.betAmount,
        }];
        lockedUserIds.push(uid);
      }
    }

    room.roundNumber += 1;
    room.status = 'betting';
    room.state = {
      phase: 'betting',
      roundNumber: room.roundNumber,
      betAmount: room.betAmount,
      pot: room.betAmount * participants.length,
      participants,
      lockedUserIds,
      bettingDeadlineMs: Date.now() + ROULETTE_BETTING_TIMEOUT_MS,
      betsByUser,
      result: null,
    };

    room.players.forEach((p) => { p.ready = false; });

    broadcastSse(rlSseClients, room.id, room, formatRlRoomPayload);
    res.json({ room: formatRlRoomPayload(room, DEMO_USER.id) });
  });

  app.post('/api/factions/roulette/rooms/:roomId/bet', (req, res) => {
    const room = rlRooms.get(Number(req.params.roomId));
    if (!room || room.status !== 'betting' || !room.state) {
      res.status(409).json({ error: 'No active betting round.' });
      return;
    }
    const state = room.state;
    if (!state.participants.includes(DEMO_USER.id)) {
      res.status(403).json({ error: 'You are spectating this round.' });
      return;
    }
    const check = validatePlayerRouletteBets(req.body?.bets, state.betAmount);
    if (!check.ok) {
      res.status(check.status).json({ error: check.error });
      return;
    }
    state.betsByUser[DEMO_USER.id] = check.bets;
    if (!state.lockedUserIds.includes(DEMO_USER.id)) {
      state.lockedUserIds.push(DEMO_USER.id);
    }

    if (state.participants.every((uid) => state.lockedUserIds.includes(uid))) {
      settleRlRoom(room);
    }

    broadcastSse(rlSseClients, room.id, room, formatRlRoomPayload);
    res.json({ room: formatRlRoomPayload(room, DEMO_USER.id) });
  });

  return app;
}

async function main() {
  console.log('[dev-server] Compiling preview bundle...');
  await compilePreviewBundle();
  console.log('[dev-server] Preview bundle ready.');

  const app = createApp();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[dev-server] Running on http://localhost:${PORT}`);
  });
}

main().catch((err) => {
  console.error('[dev-server] Failed to start:', err);
  process.exit(1);
});
