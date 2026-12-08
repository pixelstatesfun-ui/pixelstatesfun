import test from 'node:test';
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';

import {
  BLACKJACK_DAILY_LIMIT_SHOP_VIP,
  BLACKJACK_DAILY_LIMIT_STANDARD,
  CARD_RANKS,
  calculateHouseCommission,
  createShuffledDeck,
  createStandardDeck,
  cutDeck,
  evaluateBlackjackEligibility,
  evaluateHand,
  mapRelativeTableSeats,
  sanitizeRoundStateForViewer,
  selectReadyParticipants,
  settleBlackjackRound,
  shuffleDeck,
  validateBlackjackReadyToggle,
  validateRoomCreation,
} from './blackjackRules.js';

test('Standard deck has 52 unique cards and Fisher-Yates shuffle preserves all 52', () => {
  const deck = createStandardDeck();
  assert.equal(deck.length, 52);
  const uniqueCodes = new Set(deck.map((c) => c.code));
  assert.equal(uniqueCodes.size, 52);

  let seed = 42;
  const deterministicRand = (max) => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed % max;
  };
  const shuffled = shuffleDeck(deck, deterministicRand);
  assert.equal(shuffled.length, 52);
  assert.equal(new Set(shuffled.map((c) => c.code)).size, 52);
  assert.notDeepEqual(shuffled.map((c) => c.code), deck.map((c) => c.code));

  const cut = cutDeck(shuffled, deterministicRand);
  assert.equal(cut.length, 52);
  assert.equal(new Set(cut.map((c) => c.code)).size, 52);

  // Mid-hand reshuffle excludes cards currently on the table
  const filtered = createShuffledDeck((max) => randomInt(0, max), ['A:s', 'K:h']);
  assert.equal(filtered.length, 50);
  assert.equal(filtered.some((c) => c.code === 'A:s' || c.code === 'K:h'), false);
});

test('createShuffledDeck produces statistically uniform rank distribution with crypto.randomInt', () => {
  const rankCounts = Object.fromEntries(CARD_RANKS.map((r) => [r, 0]));
  const trials = 13000; // Expected 1000 per rank on top card
  for (let t = 0; t < trials; t += 1) {
    const deck = createShuffledDeck((max) => randomInt(0, max));
    rankCounts[deck[deck.length - 1].rank] += 1;
  }
  const expected = trials / CARD_RANKS.length;
  let chiSquare = 0;
  for (let i = 0; i < CARD_RANKS.length; i += 1) {
    const observed = rankCounts[CARD_RANKS[i]];
    chiSquare += ((observed - expected) ** 2) / expected;
  }
  // df = 12; p < 0.0001 threshold is ~38.9; unbiased CSPRNG stays well below 40
  assert.ok(chiSquare < 40, `Rank distribution skewed (chiSquare=${chiSquare.toFixed(2)})`);
});

test('evaluateHand scores soft Aces, multi-Aces, natural Blackjack, 3-card 21, and bust accurately', () => {
  const natural = evaluateHand([
    { rank: 'A', suit: 'spades' },
    { rank: 'K', suit: 'hearts' },
  ]);
  assert.equal(natural.total, 21);
  assert.equal(natural.isBlackjack, true);
  assert.equal(natural.isBust, false);
  assert.equal(natural.soft, true);

  const threeCard21 = evaluateHand([
    { rank: '7', suit: 'spades' },
    { rank: '7', suit: 'hearts' },
    { rank: '7', suit: 'clubs' },
  ]);
  assert.equal(threeCard21.total, 21);
  assert.equal(threeCard21.isBlackjack, false);
  assert.equal(threeCard21.isBust, false);

  const multiAce = evaluateHand([
    { rank: 'A', suit: 'spades' },
    { rank: 'A', suit: 'hearts' },
    { rank: '9', suit: 'diamonds' },
  ]);
  assert.equal(multiAce.total, 21);
  assert.equal(multiAce.soft, true);
  assert.equal(multiAce.isBlackjack, false);

  const busted = evaluateHand([
    { rank: '10', suit: 'spades' },
    { rank: '8', suit: 'hearts' },
    { rank: '6', suit: 'clubs' },
  ]);
  assert.equal(busted.total, 24);
  assert.equal(busted.isBust, true);
});

test('settleBlackjackRound takes 3% System Treasury commission and conserves 100% of pot coins', () => {
  assert.equal(calculateHouseCommission(100), 3);
  assert.equal(calculateHouseCommission(1000), 30);
  assert.equal(calculateHouseCommission(20), 1);

  // Natural Blackjack beats 3-card 21
  const res = settleBlackjackRound({
    10: [{ rank: 'A', suit: 'spades' }, { rank: 'Q', suit: 'hearts' }],
    20: [{ rank: '7', suit: 'clubs' }, { rank: '7', suit: 'diamonds' }, { rank: '7', suit: 'spades' }],
    30: [{ rank: 'K', suit: 'clubs' }, { rank: '9', suit: 'diamonds' }],
  }, 100);

  assert.equal(res.totalPot, 300);
  assert.equal(res.houseCommission, 9);
  assert.deepEqual(res.winners, [10]);
  assert.equal(res.payouts[10], 291);
  assert.equal(res.payouts[20], 0);
  assert.equal(res.payouts[30], 0);
  assert.equal(res.payouts[10] + res.payouts[20] + res.payouts[30] + res.houseCommission, res.totalPot);

  // Tie between 2 players splits net pot and routes 1-coin remainder to System Treasury
  const tie = settleBlackjackRound({
    10: [{ rank: '10', suit: 'spades' }, { rank: '9', suit: 'hearts' }],
    20: [{ rank: 'K', suit: 'clubs' }, { rank: '9', suit: 'diamonds' }],
  }, 50);
  assert.equal(tie.totalPot, 100);
  assert.equal(tie.baseCommission, 3);
  assert.deepEqual(tie.winners, [10, 20]);
  assert.equal(tie.payouts[10], 48);
  assert.equal(tie.payouts[20], 48);
  assert.equal(tie.houseCommission, 4); // 3 base + 1 integer remainder
  assert.equal(tie.payouts[10] + tie.payouts[20] + tie.houseCommission, tie.totalPot);

  // All bust splits post-commission return equally
  const allBust = settleBlackjackRound({
    10: [{ rank: 'K', suit: 'spades' }, { rank: '8', suit: 'hearts' }, { rank: '7', suit: 'clubs' }],
    20: [{ rank: 'Q', suit: 'diamonds' }, { rank: '9', suit: 'spades' }, { rank: '5', suit: 'hearts' }],
  }, 100);
  assert.equal(allBust.allBusted, true);
  assert.deepEqual(allBust.winners, [10, 20]);
  assert.equal(allBust.payouts[10], 97);
  assert.equal(allBust.payouts[20], 97);
  assert.equal(allBust.houseCommission, 6);
  assert.equal(allBust.payouts[10] + allBust.payouts[20] + allBust.houseCommission, allBust.totalPot);
});

test('VIP eligibility enforces 2-game standard cap, cumulative 5-game Shop VIP cap (non-resettable), and unlimited Admin VIP', () => {
  // Standard player: 2 games/day max, cannot create rooms
  const std0 = evaluateBlackjackEligibility({
    vipTier: 0,
    hasAdminVip: false,
    gamesPlayedToday: 0,
  });
  assert.equal(std0.vipMode, 'standard');
  assert.equal(std0.canCreateRoom, false);
  assert.equal(std0.dailyLimit, BLACKJACK_DAILY_LIMIT_STANDARD);
  assert.equal(std0.dailyLimit, 2);
  assert.equal(std0.remainingGames, 2);
  assert.equal(std0.canPlayAnotherGame, true);

  const std1 = evaluateBlackjackEligibility({
    vipTier: 0,
    hasAdminVip: false,
    gamesPlayedToday: 1,
  });
  assert.equal(std1.remainingGames, 1);
  assert.equal(std1.canPlayAnotherGame, true);

  const std2 = evaluateBlackjackEligibility({
    vipTier: 0,
    hasAdminVip: false,
    gamesPlayedToday: 2,
  });
  assert.equal(std2.remainingGames, 0);
  assert.equal(std2.canPlayAnotherGame, false);

  // Same player buys Shop VIP after playing 2 hands -> completes up to 5 total (3 remaining)
  const shopAfter2 = evaluateBlackjackEligibility({
    vipTier: 1,
    hasAdminVip: false,
    gamesPlayedToday: 2,
  });
  assert.equal(shopAfter2.vipMode, 'shop_vip');
  assert.equal(shopAfter2.canCreateRoom, true);
  assert.equal(shopAfter2.dailyLimit, BLACKJACK_DAILY_LIMIT_SHOP_VIP);
  assert.equal(shopAfter2.dailyLimit, 5);
  assert.equal(shopAfter2.remainingGames, 3);
  assert.equal(shopAfter2.canPlayAnotherGame, true);

  // After reaching 5 total games, even buying higher/new Shop VIP does not allow a 6th game
  const shopCapped = evaluateBlackjackEligibility({
    vipTier: 3,
    hasAdminVip: false,
    gamesPlayedToday: 5,
  });
  assert.equal(shopCapped.canCreateRoom, true);
  assert.equal(shopCapped.remainingGames, 0);
  assert.equal(shopCapped.canPlayAnotherGame, false);

  // Admin-granted VIP: unlimited games & can create rooms
  const adminVip = evaluateBlackjackEligibility({
    vipTier: 2,
    hasAdminVip: true,
    gamesPlayedToday: 25,
  });
  assert.equal(adminVip.canCreateRoom, true);
  assert.equal(adminVip.isUnlimited, true);
  assert.equal(adminVip.dailyLimit, null);
  assert.equal(adminVip.canPlayAnotherGame, true);

  const nonVipCreate = validateRoomCreation({
    vipTier: 0,
    hasAdminVip: false,
    gamesPlayedToday: 0,
    betAmount: 50,
    maxPlayers: 4,
    userBalance: 500,
  });
  assert.equal(nonVipCreate.ok, false);
  assert.equal(nonVipCreate.status, 403);

  const shopVipBlockedCreate = validateRoomCreation({
    vipTier: 1,
    hasAdminVip: false,
    gamesPlayedToday: 5,
    betAmount: 50,
    maxPlayers: 4,
    userBalance: 500,
  });
  assert.equal(shopVipBlockedCreate.ok, false);
  assert.equal(shopVipBlockedCreate.status, 403);
});

test('mapRelativeTableSeats places viewer at bottom and opponents at left, top, right', () => {
  const fourPlayers = [
    { userId: 10, seatIndex: 0, name: 'A' },
    { userId: 20, seatIndex: 1, name: 'B' },
    { userId: 30, seatIndex: 2, name: 'C' },
    { userId: 40, seatIndex: 3, name: 'D' },
  ];
  const fromB = mapRelativeTableSeats(fourPlayers, 20);
  assert.equal(fromB.bottom.userId, 20);
  assert.equal(fromB.left.userId, 30);
  assert.equal(fromB.top.userId, 40);
  assert.equal(fromB.right.userId, 10);

  // 2 players head-to-head places sole opponent at top-center
  const twoPlayers = [
    { userId: 10, seatIndex: 0, name: 'A' },
    { userId: 20, seatIndex: 1, name: 'B' },
  ];
  const headToHead = mapRelativeTableSeats(twoPlayers, 10);
  assert.equal(headToHead.bottom.userId, 10);
  assert.equal(headToHead.top.userId, 20);
  assert.equal(headToHead.left, null);
  assert.equal(headToHead.right, null);
});

test('sanitizeRoundStateForViewer hides deck, opponent cards, and opponent bust/blackjack status until showdown', () => {
  const raw = {
    phase: 'playing',
    roundNumber: 1,
    betAmount: 50,
    pot: 150,
    deck: [{ rank: 'A', suit: 'clubs', code: 'A:c' }],
    turnOrder: [20, 30, 10],
    currentTurnUserId: 10,
    turnDeadlineMs: 9999999,
    hands: {
      10: [{ rank: 'A', suit: 'spades', code: 'A:s' }, { rank: '9', suit: 'hearts', code: '9:h' }],
      20: [
        { rank: 'K', suit: 'diamonds', code: 'K:d' },
        { rank: '8', suit: 'clubs', code: '8:c' },
        { rank: '7', suit: 'spades', code: '7:s' },
      ],
      30: [{ rank: 'A', suit: 'hearts', code: 'A:h' }, { rank: 'Q', suit: 'clubs', code: 'Q:c' }],
    },
    statuses: { 10: 'playing', 20: 'bust', 30: 'blackjack' },
  };

  const view10 = sanitizeRoundStateForViewer(raw, 10);
  assert.equal(view10.deck, undefined);
  assert.equal(view10.hands[10].hidden, false);
  assert.equal(view10.hands[10].total, 20);
  assert.equal(view10.hands[10].cards[0].rank, 'A');

  // Opponent 20 busted, but viewer 10 MUST NOT know before showdown
  assert.equal(view10.hands[20].hidden, true);
  assert.equal(view10.hands[20].total, null);
  assert.equal(view10.hands[20].cards[0].rank, undefined);
  assert.equal(view10.hands[20].cardCount, 3);
  assert.equal(view10.hands[20].isBust, false);
  assert.equal(view10.hands[20].status, 'done');

  // Opponent 30 has natural blackjack, also masked as 'done' before showdown
  assert.equal(view10.hands[30].hidden, true);
  assert.equal(view10.hands[30].isBlackjack, false);
  assert.equal(view10.hands[30].status, 'done');

  // At showdown, opponent bust and blackjack are revealed
  const showdownView = sanitizeRoundStateForViewer({ ...raw, phase: 'showdown' }, 10);
  assert.equal(showdownView.hands[20].hidden, false);
  assert.equal(showdownView.hands[20].total, 25);
  assert.equal(showdownView.hands[20].isBust, true);
  assert.equal(showdownView.hands[20].status, 'bust');
  assert.equal(showdownView.hands[20].cards[0].rank, 'K');
  assert.equal(showdownView.hands[30].isBlackjack, true);
  assert.equal(showdownView.hands[30].status, 'blackjack');
});

test('selectReadyParticipants includes only ready players in seat order and enforces minimum ready count', () => {
  const players = [
    { userId: 30, seatIndex: 2, ready: true },
    { userId: 10, seatIndex: 0, ready: false },
    { userId: 20, seatIndex: 1, ready: 1 },
    { userId: 40, seatIndex: 3, ready: 0 },
  ];
  const sel = selectReadyParticipants(players);
  assert.deepEqual(sel.readyUserIds, [20, 30]);
  assert.equal(sel.readyCount, 2);
  assert.equal(sel.spectatingPlayers.length, 2);
  assert.equal(sel.canStart, true);

  const singleReady = selectReadyParticipants([
    { userId: 10, seatIndex: 0, ready: true },
    { userId: 20, seatIndex: 1, ready: false },
  ]);
  assert.equal(singleReady.readyCount, 1);
  assert.equal(singleReady.canStart, false);
});

test('validateBlackjackReadyToggle blocks mid-hand toggles, daily-limit-exhausted players, and low balances', () => {
  const okReady = validateBlackjackReadyToggle({
    roomStatus: 'waiting',
    isSeated: true,
    balance: 200,
    betAmount: 100,
    eligibility: evaluateBlackjackEligibility({ vipTier: 0, gamesPlayedToday: 1 }),
    nextReady: true,
  });
  assert.equal(okReady.ok, true);
  assert.equal(okReady.ready, true);

  const midHand = validateBlackjackReadyToggle({
    roomStatus: 'playing',
    isSeated: true,
    balance: 200,
    betAmount: 100,
    nextReady: true,
  });
  assert.equal(midHand.ok, false);
  assert.equal(midHand.status, 409);

  const overLimit = validateBlackjackReadyToggle({
    roomStatus: 'showdown',
    isSeated: true,
    balance: 200,
    betAmount: 100,
    eligibility: evaluateBlackjackEligibility({ vipTier: 0, gamesPlayedToday: 2 }),
    nextReady: true,
  });
  assert.equal(overLimit.ok, false);
  assert.equal(overLimit.status, 403);

  const lowBal = validateBlackjackReadyToggle({
    roomStatus: 'waiting',
    isSeated: true,
    balance: 50,
    betAmount: 100,
    nextReady: true,
  });
  assert.equal(lowBal.ok, false);
  assert.equal(lowBal.status, 400);

  // Unreadying is always allowed while seated between hands even if balance dropped
  const unready = validateBlackjackReadyToggle({
    roomStatus: 'showdown',
    isSeated: true,
    balance: 0,
    betAmount: 100,
    eligibility: evaluateBlackjackEligibility({ vipTier: 0, gamesPlayedToday: 2 }),
    nextReady: false,
  });
  assert.equal(unready.ok, true);
  assert.equal(unready.ready, false);
});
