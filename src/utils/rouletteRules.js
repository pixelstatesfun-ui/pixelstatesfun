/*
 * Pure Multiplayer PvP European Single-Zero Roulette (0-36) rules:
 * - Room creation & VIP daily-game eligibility (Standard: 2/day, Shop VIP: 5/day, Admin VIP: unlimited)
 * - Per-player bet allocation validation (exact room stake split across 1..N felt spots)
 * - 3% System Treasury commission & 100% exact coin-conserving PvP pot settlement
 * - Anti-cheat state sanitization (hides opponents' exact spots until spin)
 */

export const ROULETTE_WHEEL_ORDER = Object.freeze([
  0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
  5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
]);

export const ROULETTE_RED_NUMBERS = Object.freeze(new Set([
  1, 3, 5, 7, 9, 12, 14, 16, 18,
  19, 21, 23, 25, 27, 30, 32, 34, 36,
]));

export const ROULETTE_MIN_PLAYERS = 2;
export const ROULETTE_MAX_PLAYERS = 6;
export const ROULETTE_MIN_BET = 10;
export const ROULETTE_MAX_BET = 100000;
export const ROULETTE_MAX_BETS_PER_PLAYER = 20;
export const ROULETTE_COMMISSION_BPS = 300; // 3.00%
export const ROULETTE_DAILY_LIMIT_STANDARD = 2;
export const ROULETTE_DAILY_LIMIT_SHOP_VIP = 5;
export const ROULETTE_BETTING_TIMEOUT_MS = 35000;

export const ROULETTE_BET_TYPES = Object.freeze([
  'straight',
  'red',
  'black',
  'even',
  'odd',
  'low',
  'high',
  'dozen',
  'column',
]);

const VALID_BET_TYPE_SET = new Set(ROULETTE_BET_TYPES);

/**
 * Returns 'green' for 0, 'red' for red pockets, and 'black' for black pockets.
 */
export function getRouletteNumberColor(num) {
  const n = Number(num);
  if (!Number.isInteger(n) || n < 0 || n > 36) return null;
  if (n === 0) return 'green';
  return ROULETTE_RED_NUMBERS.has(n) ? 'red' : 'black';
}

/**
 * Canonical string key for deduplicating / merging bets on the same spot.
 */
export function getRouletteBetKey(type, value = null) {
  if (type === 'straight' || type === 'dozen' || type === 'column') {
    return `${type}:${Number(value)}`;
  }
  return String(type);
}

/**
 * Hit score multiplier for PvP pot weighting:
 * - straight (0-36): 36x
 * - dozen / column: 3x
 * - red / black / even / odd / low / high: 2x
 */
export function getBetReturnMultiplier(type) {
  if (type === 'straight') return 36;
  if (type === 'dozen' || type === 'column') return 3;
  return 2;
}

/**
 * Returns true if a normalized bet wins on the given pocket number (0..36).
 */
export function doesBetWin(bet, winningNumber) {
  const n = Number(winningNumber);
  if (!Number.isInteger(n) || n < 0 || n > 36) return false;
  if (!bet || typeof bet !== 'object') return false;

  switch (bet.type) {
    case 'straight':
      return n === Number(bet.value);
    case 'red':
      return n > 0 && ROULETTE_RED_NUMBERS.has(n);
    case 'black':
      return n > 0 && !ROULETTE_RED_NUMBERS.has(n);
    case 'even':
      return n > 0 && n % 2 === 0;
    case 'odd':
      return n > 0 && n % 2 === 1;
    case 'low':
      return n >= 1 && n <= 18;
    case 'high':
      return n >= 19 && n <= 36;
    case 'dozen': {
      const d = Number(bet.value);
      if (d === 1) return n >= 1 && n <= 12;
      if (d === 2) return n >= 13 && n <= 24;
      if (d === 3) return n >= 25 && n <= 36;
      return false;
    }
    case 'column': {
      const c = Number(bet.value);
      if (n === 0) return false;
      if (c === 1) return n % 3 === 1;
      if (c === 2) return n % 3 === 2;
      if (c === 3) return n % 3 === 0;
      return false;
    }
    default:
      return false;
  }
}

/**
 * Evaluates VIP room-creation privilege and cumulative daily game limits:
 * - Admin VIP: can create rooms, unlimited games/day.
 * - Shop VIP: can create rooms, up to 5 total games/UTC day.
 * - Standard: cannot create rooms, 2 games/UTC day (buying Shop VIP completes up to 5).
 */
export function evaluateRouletteEligibility({
  vipTier = 0,
  hasAdminVip = false,
  gamesPlayedToday = 0,
} = {}) {
  const tier = Math.max(0, Math.floor(Number(vipTier) || 0));
  const adminVip = Boolean(hasAdminVip && tier > 0);
  const played = Math.max(0, Math.floor(Number(gamesPlayedToday) || 0));
  const canCreateRoom = tier > 0;
  const vipMode = adminVip ? 'admin_vip' : (tier > 0 ? 'shop_vip' : 'standard');
  const dailyLimit = adminVip
    ? null
    : (vipMode === 'shop_vip' ? ROULETTE_DAILY_LIMIT_SHOP_VIP : ROULETTE_DAILY_LIMIT_STANDARD);
  const remainingGames = adminVip
    ? null
    : Math.max(0, dailyLimit - played);
  const canPlayAnotherGame = adminVip || played < dailyLimit;

  return {
    vipTier: tier,
    hasAdminVip: adminVip,
    vipMode,
    canCreateRoom,
    isUnlimited: adminVip,
    dailyLimit,
    gamesPlayedToday: played,
    remainingGames,
    canPlayAnotherGame,
  };
}

/**
 * Validates VIP room creation parameters for a multiplayer PvP Roulette table.
 */
export function validateRouletteRoomCreation({
  vipTier = 0,
  hasAdminVip = false,
  gamesPlayedToday = 0,
  betAmount = 0,
  maxPlayers = ROULETTE_MAX_PLAYERS,
  userBalance = 0,
} = {}) {
  const eligibility = evaluateRouletteEligibility({
    vipTier,
    hasAdminVip,
    gamesPlayedToday,
  });

  if (!eligibility.canCreateRoom) {
    return {
      ok: false,
      status: 403,
      error: 'Only VIP players can create a Roulette room.',
    };
  }
  if (!eligibility.canPlayAnotherGame) {
    return {
      ok: false,
      status: 403,
      error: `Daily limit reached: Shop VIP accounts can play up to ${ROULETTE_DAILY_LIMIT_SHOP_VIP} Roulette rounds per day.`,
    };
  }

  const bet = Number(betAmount);
  if (!Number.isSafeInteger(bet) || bet < ROULETTE_MIN_BET || bet > ROULETTE_MAX_BET) {
    return {
      ok: false,
      status: 400,
      error: `Table bet must be a whole number between ${ROULETTE_MIN_BET} and ${ROULETTE_MAX_BET.toLocaleString()} coins.`,
    };
  }

  const seats = Number(maxPlayers);
  if (
    !Number.isSafeInteger(seats)
    || seats < ROULETTE_MIN_PLAYERS
    || seats > ROULETTE_MAX_PLAYERS
  ) {
    return {
      ok: false,
      status: 400,
      error: `Room capacity must be between ${ROULETTE_MIN_PLAYERS} and ${ROULETTE_MAX_PLAYERS} players.`,
    };
  }

  const bal = Math.max(0, Math.floor(Number(userBalance) || 0));
  if (bal < bet) {
    return {
      ok: false,
      status: 400,
      error: 'Insufficient coins to cover the table bet.',
    };
  }

  return {
    ok: true,
    status: 200,
    betAmount: bet,
    maxPlayers: seats,
    eligibility,
  };
}

/**
 * Splits seated players into ready participants and non-ready spectators
 * (preserving seat order). Only ready players join the next spin round.
 */
export function selectReadyRouletteParticipants(players = [], minPlayers = ROULETTE_MIN_PLAYERS) {
  const list = Array.isArray(players)
    ? players
        .slice()
        .sort((a, b) => Number(a?.seatIndex ?? 0) - Number(b?.seatIndex ?? 0))
    : [];
  const readyPlayers = [];
  const spectatingPlayers = [];

  for (let i = 0; i < list.length; i += 1) {
    const p = list[i];
    if (Boolean(Number(p?.ready ?? 0)) || p?.ready === true) {
      readyPlayers.push(p);
    } else {
      spectatingPlayers.push(p);
    }
  }

  return {
    readyPlayers,
    spectatingPlayers,
    readyUserIds: readyPlayers.map((p) => Number(p.userId)),
    readyCount: readyPlayers.length,
    canStart: readyPlayers.length >= minPlayers,
  };
}

/**
 * Validates toggling a player's ready state before a Roulette spin round begins.
 * Players must ready up before every round; ready state cannot be changed mid-round.
 */
export function validateRouletteReadyToggle({
  roomStatus = 'waiting',
  isSeated = false,
  balance = 0,
  betAmount = 0,
  eligibility = null,
  nextReady = true,
} = {}) {
  if (roomStatus === 'closed') {
    return { ok: false, status: 404, error: 'Room not found or closed.' };
  }
  if (!isSeated) {
    return { ok: false, status: 403, error: 'You must be seated in this room.' };
  }
  if (roomStatus === 'betting') {
    return {
      ok: false,
      status: 409,
      error: 'Wait for the current spin round to finish before readying up for the next round.',
    };
  }

  const ready = Boolean(nextReady);
  if (ready) {
    if (eligibility && !eligibility.canPlayAnotherGame) {
      return {
        ok: false,
        status: 403,
        error: eligibility.vipMode === 'shop_vip'
          ? `Daily limit reached (${eligibility.dailyLimit} total rounds/day for Shop VIP).`
          : `Daily limit reached (${eligibility.dailyLimit} rounds/day for standard accounts). Buy Shop VIP for up to ${ROULETTE_DAILY_LIMIT_SHOP_VIP} rounds/day.`,
      };
    }
    const bal = Math.max(0, Math.floor(Number(balance) || 0));
    const bet = Math.max(0, Math.floor(Number(betAmount) || 0));
    if (bal < bet) {
      return {
        ok: false,
        status: 400,
        error: `You need at least ${bet} coins to ready up for this round.`,
      };
    }
  }

  return { ok: true, status: 200, ready };
}

/**
 * Validates and normalizes a player's bet slip for a PvP Roulette round.
 * Total allocated chips across spots must equal the room's exact table bet (`requiredStake`).
 */
export function validatePlayerRouletteBets(rawBets, requiredStake = 0) {
  const targetStake = Math.floor(Number(requiredStake) || 0);
  if (!Number.isSafeInteger(targetStake) || targetStake < ROULETTE_MIN_BET) {
    return { ok: false, status: 400, error: 'Invalid table stake.' };
  }
  if (!Array.isArray(rawBets) || rawBets.length === 0) {
    return { ok: false, status: 400, error: 'Place at least one bet on the table.' };
  }
  if (rawBets.length > ROULETTE_MAX_BETS_PER_PLAYER * 4) {
    return { ok: false, status: 400, error: 'Too many bet entries.' };
  }

  const merged = new Map();
  let totalBet = 0;

  for (let i = 0; i < rawBets.length; i += 1) {
    const entry = rawBets[i];
    if (!entry || typeof entry !== 'object') {
      return { ok: false, status: 400, error: 'Invalid bet payload.' };
    }
    const type = String(entry.type || '').trim().toLowerCase();
    if (!VALID_BET_TYPE_SET.has(type)) {
      return { ok: false, status: 400, error: 'Unsupported roulette bet type.' };
    }
    const amount = Number(entry.amount);
    if (!Number.isSafeInteger(amount) || amount < 1) {
      return { ok: false, status: 400, error: 'Bet amounts must be positive whole numbers.' };
    }

    let value = null;
    if (type === 'straight') {
      const v = Number(entry.value);
      if (!Number.isInteger(v) || v < 0 || v > 36) {
        return { ok: false, status: 400, error: 'Straight bet number must be between 0 and 36.' };
      }
      value = v;
    } else if (type === 'dozen' || type === 'column') {
      const v = Number(entry.value);
      if (!Number.isInteger(v) || v < 1 || v > 3) {
        return { ok: false, status: 400, error: 'Dozen and column bets must be 1, 2, or 3.' };
      }
      value = v;
    }

    const key = getRouletteBetKey(type, value);
    const prev = merged.get(key);
    if (prev) {
      prev.amount += amount;
    } else {
      merged.set(key, { key, type, value, amount });
    }
    totalBet += amount;

    if (merged.size > ROULETTE_MAX_BETS_PER_PLAYER) {
      return {
        ok: false,
        status: 400,
        error: `Maximum ${ROULETTE_MAX_BETS_PER_PLAYER} distinct bet spots per round.`,
      };
    }
  }

  if (totalBet !== targetStake) {
    return {
      ok: false,
      status: 400,
      error: `Your total chips (${totalBet.toLocaleString()}) must equal the table bet (${targetStake.toLocaleString()} coins).`,
    };
  }

  return {
    ok: true,
    status: 200,
    bets: Array.from(merged.values()),
    totalBet,
  };
}

/**
 * Calculates the 3% System Treasury commission on a PvP Roulette pot.
 * Minimum 1 coin for pots >= 2 coins.
 */
export function calculateRouletteCommission(totalPot) {
  const pot = Math.floor(Number(totalPot) || 0);
  if (pot < 2) return 0;
  const exactThreePercent = Math.floor((pot * ROULETTE_COMMISSION_BPS) / 10000);
  return Math.min(pot, Math.max(1, exactThreePercent));
}

/**
 * Settles a Multiplayer PvP Roulette round with 100% exact coin conservation:
 *   sum(payouts) + houseCommission === totalPot
 *
 * - Each participating player stakes `betAmount` allocated across felt spots.
 * - For each player, raw hit score = sum of (bet.amount * multiplier) over winning bets.
 * - 3% goes to System Treasury (`baseCommission`); the remaining `distributable` pot is
 *   split among winning players strictly proportional to their hit score.
 * - Higher-risk hits (e.g. 36x straight-up) win a much larger share of the pot than
 *   safe 2x outside hits; identical hits split evenly.
 * - If nobody hits the winning pocket (`noWinners: true`), the pot minus 3% commission
 *   is returned evenly among all participating players.
 * - Any 1-N coin integer division remainder is routed into `houseCommission`.
 */
export function settleMultiplayerRouletteRound(
  betsByUserId = {},
  betAmount = 0,
  winningNumber = 0,
) {
  const n = Number(winningNumber);
  if (!Number.isInteger(n) || n < 0 || n > 36) {
    throw new Error('Invalid roulette pocket number.');
  }

  const stake = Math.max(0, Math.floor(Number(betAmount) || 0));
  const userIds = Object.keys(betsByUserId)
    .map((k) => Number(k))
    .filter((id) => Number.isSafeInteger(id) && id > 0)
    .sort((a, b) => a - b);

  const totalPot = userIds.length * stake;
  if (!userIds.length || totalPot <= 0) {
    return {
      winningNumber: n,
      color: getRouletteNumberColor(n),
      totalPot: 0,
      baseCommission: 0,
      houseCommission: 0,
      netPot: 0,
      noWinners: false,
      winners: [],
      scores: {},
      payouts: {},
    };
  }

  const scores = {};
  let totalWinningScore = 0;
  const hitUsers = [];

  for (let i = 0; i < userIds.length; i += 1) {
    const uid = userIds[i];
    const slip = Array.isArray(betsByUserId[uid])
      ? betsByUserId[uid]
      : (Array.isArray(betsByUserId[String(uid)]) ? betsByUserId[String(uid)] : []);
    let playerScore = 0;
    for (let j = 0; j < slip.length; j += 1) {
      const b = slip[j];
      if (doesBetWin(b, n)) {
        playerScore += Math.floor(Number(b.amount) || 0) * getBetReturnMultiplier(b.type);
      }
    }
    scores[uid] = playerScore;
    if (playerScore > 0) {
      totalWinningScore += playerScore;
      hitUsers.push(uid);
    }
  }

  const baseCommission = calculateRouletteCommission(totalPot);
  const distributable = Math.max(0, totalPot - baseCommission);
  const payouts = {};
  for (let i = 0; i < userIds.length; i += 1) {
    payouts[userIds[i]] = 0;
  }

  let noWinners = false;
  let winners = [];
  let distributedSum = 0;

  if (hitUsers.length > 0 && totalWinningScore > 0) {
    winners = hitUsers.slice();
    for (let i = 0; i < hitUsers.length; i += 1) {
      const uid = hitUsers[i];
      const share = Math.floor((distributable * scores[uid]) / totalWinningScore);
      payouts[uid] = share;
      distributedSum += share;
    }
  } else {
    noWinners = true;
    winners = userIds.slice();
    const refundEach = Math.floor(distributable / userIds.length);
    for (let i = 0; i < userIds.length; i += 1) {
      payouts[userIds[i]] = refundEach;
      distributedSum += refundEach;
    }
  }

  const remainder = distributable - distributedSum;
  const houseCommission = baseCommission + remainder;

  return {
    winningNumber: n,
    color: getRouletteNumberColor(n),
    totalPot,
    baseCommission,
    houseCommission,
    netPot: distributedSum,
    noWinners,
    winners,
    scores,
    payouts,
  };
}

/**
 * Strips opponents' exact bet spots while betting is still open so players
 * cannot peek at or counter-snipe rivals' picks over the network.
 */
export function sanitizeRouletteRoundForViewer(rawState, viewerUserId = 0) {
  if (!rawState || typeof rawState !== 'object') {
    return null;
  }
  const viewerId = Number(viewerUserId) || 0;
  const phase = String(rawState.phase || 'waiting');
  const revealAll = phase === 'result';
  const rawBets = rawState.betsByUser && typeof rawState.betsByUser === 'object'
    ? rawState.betsByUser
    : {};
  const lockedIds = Array.isArray(rawState.lockedUserIds)
    ? rawState.lockedUserIds.map(Number)
    : [];
  const participantIds = Array.isArray(rawState.participants)
    ? rawState.participants.map(Number)
    : [];

  const sanitizedBets = {};
  const keys = Object.keys(rawBets);
  for (let i = 0; i < keys.length; i += 1) {
    const uid = Number(keys[i]);
    const list = Array.isArray(rawBets[keys[i]]) ? rawBets[keys[i]] : [];
    if (revealAll || uid === viewerId) {
      sanitizedBets[uid] = list.map((b) => ({
        key: b.key || getRouletteBetKey(b.type, b.value),
        type: b.type,
        value: b.value ?? null,
        amount: Number(b.amount || 0),
      }));
    } else {
      sanitizedBets[uid] = null;
    }
  }

  return {
    phase,
    roundNumber: Number(rawState.roundNumber || 0),
    betAmount: Number(rawState.betAmount || 0),
    pot: Number(rawState.pot || 0),
    participants: participantIds,
    lockedUserIds: lockedIds,
    bettingDeadlineMs: rawState.bettingDeadlineMs ? Number(rawState.bettingDeadlineMs) : null,
    betsByUser: sanitizedBets,
    result: revealAll && rawState.result ? rawState.result : null,
  };
}
