import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BLACKJACK_DAILY_LIMIT_SHOP_VIP,
  BLACKJACK_DAILY_LIMIT_STANDARD,
  calculateHouseCommission,
  createStandardDeck,
  evaluateBlackjackEligibility,
  evaluateHand,
  mapRelativeTableSeats,
  sanitizeRoundStateForViewer,
  settleBlackjackRound,
  shuffleDeck,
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

test('VIP eligibility enforces 1-game standard cap, cumulative 3-game Shop VIP cap (non-resettable), and unlimited Admin VIP', () => {
  // Standard player: 1 game/day max, cannot create rooms
  const std0 = evaluateBlackjackEligibility({
    vipTier: 0,
    hasAdminVip: false,
    gamesPlayedToday: 0,
  });
  assert.equal(std0.vipMode, 'standard');
  assert.equal(std0.canCreateRoom, false);
  assert.equal(std0.dailyLimit, BLACKJACK_DAILY_LIMIT_STANDARD);
  assert.equal(std0.remainingGames, 1);
  assert.equal(std0.canPlayAnotherGame, true);

  const std1 = evaluateBlackjackEligibility({
    vipTier: 0,
    hasAdminVip: false,
    gamesPlayedToday: 1,
  });
  assert.equal(std1.remainingGames, 0);
  assert.equal(std1.canPlayAnotherGame, false);

  // Same player buys Shop VIP after playing 1 hand -> completes up to 3 total (2 remaining)
  const shopAfter1 = evaluateBlackjackEligibility({
    vipTier: 1,
    hasAdminVip: false,
    gamesPlayedToday: 1,
  });
  assert.equal(shopAfter1.vipMode, 'shop_vip');
  assert.equal(shopAfter1.canCreateRoom, true);
  assert.equal(shopAfter1.dailyLimit, BLACKJACK_DAILY_LIMIT_SHOP_VIP);
  assert.equal(shopAfter1.remainingGames, 2);
  assert.equal(shopAfter1.canPlayAnotherGame, true);

  // After reaching 3 total games, even buying higher/new Shop VIP does not allow a 4th game
  const shopCapped = evaluateBlackjackEligibility({
    vipTier: 3,
    hasAdminVip: false,
    gamesPlayedToday: 3,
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
    gamesPlayedToday: 3,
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

test('sanitizeRoundStateForViewer hides deck and opponent cards during playing and reveals on showdown', () => {
  const raw = {
    phase: 'playing',
    roundNumber: 1,
    betAmount: 50,
    pot: 100,
    deck: [{ rank: 'A', suit: 'clubs', code: 'A:c' }],
    turnOrder: [10, 20],
    currentTurnUserId: 10,
    turnDeadlineMs: 9999999,
    hands: {
      10: [{ rank: 'A', suit: 'spades', code: 'A:s' }, { rank: '9', suit: 'hearts', code: '9:h' }],
      20: [{ rank: 'K', suit: 'diamonds', code: 'K:d' }, { rank: '8', suit: 'clubs', code: '8:c' }],
    },
    statuses: { 10: 'playing', 20: 'waiting' },
  };

  const view10 = sanitizeRoundStateForViewer(raw, 10);
  assert.equal(view10.deck, undefined);
  assert.equal(view10.hands[10].hidden, false);
  assert.equal(view10.hands[10].total, 20);
  assert.equal(view10.hands[10].cards[0].rank, 'A');
  assert.equal(view10.hands[20].hidden, true);
  assert.equal(view10.hands[20].total, null);
  assert.equal(view10.hands[20].cards[0].rank, undefined);
  assert.equal(view10.hands[20].cardCount, 2);

  const showdownView = sanitizeRoundStateForViewer({ ...raw, phase: 'showdown' }, 10);
  assert.equal(showdownView.hands[20].hidden, false);
  assert.equal(showdownView.hands[20].total, 18);
  assert.equal(showdownView.hands[20].cards[0].rank, 'K');
});
