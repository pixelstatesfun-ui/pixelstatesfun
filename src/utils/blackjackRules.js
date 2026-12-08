/*
 * Pure multiplayer PvP Blackjack rules, hand evaluation, 3% System Treasury
 * commission math, VIP daily-game eligibility, seat mapping, and anti-cheat
 * state sanitization.
 */

export const BLACKJACK_MIN_PLAYERS = 2;
export const BLACKJACK_MAX_PLAYERS = 4;
export const BLACKJACK_MIN_BET = 10;
export const BLACKJACK_MAX_BET = 100000;
export const BLACKJACK_COMMISSION_BPS = 300; // 3.00%
export const BLACKJACK_DAILY_LIMIT_STANDARD = 1;
export const BLACKJACK_DAILY_LIMIT_SHOP_VIP = 3;
export const BLACKJACK_TURN_TIMEOUT_MS = 30000;

export const CARD_SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];
export const CARD_RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function createStandardDeck() {
  const deck = [];
  for (let s = 0; s < CARD_SUITS.length; s += 1) {
    const suit = CARD_SUITS[s];
    for (let r = 0; r < CARD_RANKS.length; r += 1) {
      const rank = CARD_RANKS[r];
      deck.push({
        suit,
        rank,
        code: `${rank}:${suit[0]}`,
      });
    }
  }
  return deck;
}

/**
 * Unbiased Fisher-Yates shuffle accepting a cryptographically secure randomInt(max) fn.
 */
export function shuffleDeck(deck, randomIntFn) {
  const copy = deck.slice();
  const rand = typeof randomIntFn === 'function'
    ? randomIntFn
    : (max) => Math.floor(Math.random() * max);
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = rand(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Evaluates a Blackjack hand. Aces count as 11 unless doing so exceeds 21,
 * in which case Aces downgrade to 1 as needed.
 */
export function evaluateHand(cards = []) {
  const list = Array.isArray(cards) ? cards : [];
  let total = 0;
  let acesAsEleven = 0;

  for (let i = 0; i < list.length; i += 1) {
    const rank = String(list[i]?.rank || '');
    if (rank === 'A') {
      total += 11;
      acesAsEleven += 1;
    } else if (rank === 'K' || rank === 'Q' || rank === 'J' || rank === '10') {
      total += 10;
    } else {
      const n = Number(rank);
      if (Number.isInteger(n) && n >= 2 && n <= 9) {
        total += n;
      }
    }
  }

  while (total > 21 && acesAsEleven > 0) {
    total -= 10;
    acesAsEleven -= 1;
  }

  const cardCount = list.length;
  const isBust = total > 21;
  const isBlackjack = cardCount === 2 && total === 21;

  return {
    total,
    soft: acesAsEleven > 0 && !isBust,
    isBlackjack,
    isBust,
    cardCount,
  };
}

/**
 * Calculates the 3% System Treasury commission on a Blackjack pot.
 * Minimum 1 coin for pots >= 2 coins so small pots still feed the vault cleanly.
 */
export function calculateHouseCommission(totalPot) {
  const pot = Math.floor(Number(totalPot) || 0);
  if (pot < 2) return 0;
  const exactThreePercent = Math.floor((pot * BLACKJACK_COMMISSION_BPS) / 10000);
  return Math.min(pot, Math.max(1, exactThreePercent));
}

/**
 * Settles a completed PvP Blackjack round with 100% exact coin conservation:
 *   sum(payouts) + houseCommission === totalPot
 *
 * Rules:
 * - Players over 21 bust.
 * - Among non-busted players, highest score <= 21 wins.
 * - Natural Blackjack (21 on 2 cards) beats a 3+-card 21.
 * - Tied winners split the net pot evenly; any 1-2 coin integer remainder
 *   is routed into the System Treasury commission to preserve exact conservation.
 * - If every player busts, the pot minus 3% commission is returned evenly.
 */
export function settleBlackjackRound(handsByUserId = {}, betAmount = 0) {
  const bet = Math.max(0, Math.floor(Number(betAmount) || 0));
  const userIds = Object.keys(handsByUserId)
    .map((k) => Number(k))
    .filter((id) => Number.isSafeInteger(id) && id > 0)
    .sort((a, b) => a - b);

  const totalPot = userIds.length * bet;
  if (!userIds.length || totalPot <= 0) {
    return {
      totalPot: 0,
      baseCommission: 0,
      houseCommission: 0,
      netPot: 0,
      allBusted: false,
      winners: [],
      payouts: {},
      handResults: {},
    };
  }

  const handResults = {};
  const alive = [];

  for (let i = 0; i < userIds.length; i += 1) {
    const uid = userIds[i];
    const cards = Array.isArray(handsByUserId[uid])
      ? handsByUserId[uid]
      : (Array.isArray(handsByUserId[String(uid)]) ? handsByUserId[String(uid)] : []);
    const evalRes = evaluateHand(cards);
    handResults[uid] = evalRes;
    if (!evalRes.isBust) {
      alive.push({ uid, ...evalRes });
    }
  }

  let winners = [];
  let allBusted = false;

  if (alive.length > 0) {
    alive.sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      if (b.isBlackjack !== a.isBlackjack) return b.isBlackjack ? 1 : -1;
      return a.uid - b.uid;
    });
    const best = alive[0];
    winners = alive
      .filter((p) => p.total === best.total && p.isBlackjack === best.isBlackjack)
      .map((p) => p.uid);
  } else {
    allBusted = true;
    winners = userIds.slice();
  }

  const baseCommission = calculateHouseCommission(totalPot);
  const distributable = Math.max(0, totalPot - baseCommission);
  const perWinner = winners.length > 0 ? Math.floor(distributable / winners.length) : 0;
  const remainder = distributable - (perWinner * winners.length);
  const houseCommission = baseCommission + remainder;
  const netPot = perWinner * winners.length;

  const payouts = {};
  for (let i = 0; i < userIds.length; i += 1) {
    payouts[userIds[i]] = 0;
  }
  for (let i = 0; i < winners.length; i += 1) {
    payouts[winners[i]] = perWinner;
  }

  return {
    totalPot,
    baseCommission,
    houseCommission,
    netPot,
    allBusted,
    winners,
    payouts,
    handResults,
  };
}

/**
 * Evaluates a player's VIP privileges and daily Blackjack game quota:
 * - Admin-granted VIP: can create rooms, unlimited games/day.
 * - Shop-bought VIP: can create rooms, up to 3 total cumulative games/day
 *   (buying or re-buying Shop VIP never resets today's played count).
 * - Standard (non-VIP): cannot create rooms, 1 game/day; buying Shop VIP
 *   after playing 1 game allows completing up to 3 total games for that day.
 */
export function evaluateBlackjackEligibility({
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
    : (vipMode === 'shop_vip' ? BLACKJACK_DAILY_LIMIT_SHOP_VIP : BLACKJACK_DAILY_LIMIT_STANDARD);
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

export function validateRoomCreation({
  vipTier = 0,
  hasAdminVip = false,
  gamesPlayedToday = 0,
  betAmount = 0,
  maxPlayers = 4,
  userBalance = 0,
} = {}) {
  const eligibility = evaluateBlackjackEligibility({
    vipTier,
    hasAdminVip,
    gamesPlayedToday,
  });

  if (!eligibility.canCreateRoom) {
    return {
      ok: false,
      status: 403,
      error: 'Only VIP players can create a Blackjack room.',
    };
  }
  if (!eligibility.canPlayAnotherGame) {
    return {
      ok: false,
      status: 403,
      error: 'Daily limit reached: Shop VIP accounts can play up to 3 Blackjack games per day.',
    };
  }

  const bet = Number(betAmount);
  if (!Number.isSafeInteger(bet) || bet < BLACKJACK_MIN_BET || bet > BLACKJACK_MAX_BET) {
    return {
      ok: false,
      status: 400,
      error: `Bet must be a whole number between ${BLACKJACK_MIN_BET} and ${BLACKJACK_MAX_BET} coins.`,
    };
  }

  const seats = Number(maxPlayers);
  if (
    !Number.isSafeInteger(seats)
    || seats < BLACKJACK_MIN_PLAYERS
    || seats > BLACKJACK_MAX_PLAYERS
  ) {
    return {
      ok: false,
      status: 400,
      error: `Room capacity must be between ${BLACKJACK_MIN_PLAYERS} and ${BLACKJACK_MAX_PLAYERS} players.`,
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
 * Maps up to 4 physical seats (0..3) into viewer-relative positions:
 * - bottom: current player (their cards sit right in front of them)
 * - left:   opponent on middle-left
 * - top:    opponent on top-center
 * - right:  opponent on middle-right
 */
export function mapRelativeTableSeats(players = [], viewerUserId = 0) {
  const viewerId = Number(viewerUserId) || 0;
  const list = Array.isArray(players) ? players : [];
  const bySeat = new Map();
  let viewerSeat = -1;

  for (let i = 0; i < list.length; i += 1) {
    const p = list[i];
    const seat = Number(p?.seatIndex);
    if (Number.isInteger(seat) && seat >= 0 && seat < 4) {
      bySeat.set(seat, p);
      if (Number(p?.userId) === viewerId) {
        viewerSeat = seat;
      }
    }
  }

  const baseSeat = viewerSeat >= 0 ? viewerSeat : 0;
  const selfPlayer = bySeat.get(baseSeat) || null;
  const others = [1, 2, 3]
    .map((offset) => bySeat.get((baseSeat + offset) % 4) || null);

  // If there is exactly 1 opponent seated, place them across at top-center
  // for natural head-to-head symmetry while keeping left/top/right slots clear.
  const occupiedOthers = others.filter(Boolean);
  if (occupiedOthers.length === 1) {
    return {
      bottom: selfPlayer,
      left: null,
      top: occupiedOthers[0],
      right: null,
    };
  }

  return {
    bottom: selfPlayer,
    left: others[0],
    top: others[1],
    right: others[2],
  };
}

/**
 * Strips server-only deck and hides opponents' hole cards while a hand is
 * actively in progress so clients cannot inspect hidden cards over the wire.
 */
export function sanitizeRoundStateForViewer(rawState, viewerUserId = 0) {
  if (!rawState || typeof rawState !== 'object') {
    return null;
  }
  const viewerId = Number(viewerUserId) || 0;
  const phase = String(rawState.phase || 'waiting');
  const revealAll = phase === 'showdown';
  const handsIn = rawState.hands && typeof rawState.hands === 'object' ? rawState.hands : {};
  const statusesIn = rawState.statuses && typeof rawState.statuses === 'object'
    ? rawState.statuses
    : {};

  const sanitizedHands = {};
  const keys = Object.keys(handsIn);
  for (let i = 0; i < keys.length; i += 1) {
    const uid = Number(keys[i]);
    const cards = Array.isArray(handsIn[keys[i]]) ? handsIn[keys[i]] : [];
    const canSeeCards = revealAll || uid === viewerId;
    const status = String(statusesIn[keys[i]] || 'playing');

    if (canSeeCards) {
      const evalRes = evaluateHand(cards);
      sanitizedHands[uid] = {
        cards: cards.map((c) => ({ suit: c.suit, rank: c.rank, code: c.code })),
        cardCount: cards.length,
        total: evalRes.total,
        soft: evalRes.soft,
        isBlackjack: evalRes.isBlackjack,
        isBust: evalRes.isBust,
        status,
        hidden: false,
      };
    } else {
      sanitizedHands[uid] = {
        cards: cards.map((_, idx) => ({ hidden: true, idx })),
        cardCount: cards.length,
        total: null,
        soft: false,
        isBlackjack: false,
        isBust: status === 'bust',
        status,
        hidden: true,
      };
    }
  }

  return {
    phase,
    roundNumber: Number(rawState.roundNumber || 0),
    betAmount: Number(rawState.betAmount || 0),
    pot: Number(rawState.pot || 0),
    turnOrder: Array.isArray(rawState.turnOrder) ? rawState.turnOrder.map(Number) : [],
    currentTurnUserId: rawState.currentTurnUserId ? Number(rawState.currentTurnUserId) : null,
    turnDeadlineMs: rawState.turnDeadlineMs ? Number(rawState.turnDeadlineMs) : null,
    hands: sanitizedHands,
    result: revealAll && rawState.result ? rawState.result : null,
  };
}
