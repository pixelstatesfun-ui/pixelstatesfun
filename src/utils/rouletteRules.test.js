import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROULETTE_WHEEL_ORDER,
  ROULETTE_RED_NUMBERS,
  getRouletteNumberColor,
  doesBetWin,
  evaluateRouletteEligibility,
  validateRouletteRoomCreation,
  validatePlayerRouletteBets,
  calculateRouletteCommission,
  selectReadyRouletteParticipants,
  settleMultiplayerRouletteRound,
  sanitizeRouletteRoundForViewer,
  validateRouletteReadyToggle,
} from './rouletteRules.js';

test('European wheel contains all 37 unique pockets 0..36 with 18 red, 18 black, 1 green', () => {
  assert.equal(ROULETTE_WHEEL_ORDER.length, 37);
  const unique = new Set(ROULETTE_WHEEL_ORDER);
  assert.equal(unique.size, 37);
  let red = 0;
  let black = 0;
  let green = 0;
  for (let n = 0; n <= 36; n += 1) {
    assert.ok(unique.has(n));
    const clr = getRouletteNumberColor(n);
    if (clr === 'red') red += 1;
    else if (clr === 'black') black += 1;
    else if (clr === 'green') green += 1;
  }
  assert.equal(green, 1);
  assert.equal(red, 18);
  assert.equal(black, 18);
  assert.equal(ROULETTE_RED_NUMBERS.size, 18);
});

test('VIP room creation & cumulative daily limits mirror PvP policy (Standard 2, Shop VIP 5, Admin VIP unlimited)', () => {
  const std0 = evaluateRouletteEligibility({ vipTier: 0, hasAdminVip: false, gamesPlayedToday: 0 });
  assert.equal(std0.canCreateRoom, false);
  assert.equal(std0.dailyLimit, 2);
  assert.equal(std0.remainingGames, 2);
  assert.equal(std0.canPlayAnotherGame, true);

  const std1 = evaluateRouletteEligibility({ vipTier: 0, hasAdminVip: false, gamesPlayedToday: 1 });
  assert.equal(std1.remainingGames, 1);
  assert.equal(std1.canPlayAnotherGame, true);

  const std2 = evaluateRouletteEligibility({ vipTier: 0, hasAdminVip: false, gamesPlayedToday: 2 });
  assert.equal(std2.remainingGames, 0);
  assert.equal(std2.canPlayAnotherGame, false);

  const shopAfter2 = evaluateRouletteEligibility({
    vipTier: 1,
    hasAdminVip: false,
    gamesPlayedToday: 2,
  });
  assert.equal(shopAfter2.canCreateRoom, true);
  assert.equal(shopAfter2.dailyLimit, 5);
  assert.equal(shopAfter2.remainingGames, 3);
  assert.equal(shopAfter2.canPlayAnotherGame, true);

  const shopAfter5 = evaluateRouletteEligibility({
    vipTier: 3,
    hasAdminVip: false,
    gamesPlayedToday: 5,
  });
  assert.equal(shopAfter5.canPlayAnotherGame, false);

  const admin = evaluateRouletteEligibility({
    vipTier: 3,
    hasAdminVip: true,
    gamesPlayedToday: 99,
  });
  assert.equal(admin.canCreateRoom, true);
  assert.equal(admin.isUnlimited, true);
  assert.equal(admin.canPlayAnotherGame, true);

  assert.equal(
    validateRouletteRoomCreation({
      vipTier: 0,
      betAmount: 50,
      maxPlayers: 4,
      userBalance: 500,
    }).ok,
    false,
  );
  assert.equal(
    validateRouletteRoomCreation({
      vipTier: 2,
      hasAdminVip: false,
      gamesPlayedToday: 0,
      betAmount: 50,
      maxPlayers: 6,
      userBalance: 500,
    }).ok,
    true,
  );
  assert.equal(
    validateRouletteRoomCreation({
      vipTier: 2,
      hasAdminVip: false,
      gamesPlayedToday: 5,
      betAmount: 50,
      maxPlayers: 6,
      userBalance: 500,
    }).ok,
    false,
  );
});

test('validatePlayerRouletteBets enforces exact room stake and merges duplicate spots', () => {
  const ok = validatePlayerRouletteBets([
    { type: 'red', amount: 20 },
    { type: 'red', amount: 10 },
    { type: 'straight', value: 17, amount: 20 },
  ], 50);
  assert.equal(ok.ok, true);
  assert.equal(ok.totalBet, 50);
  assert.equal(ok.bets.length, 2);

  assert.equal(validatePlayerRouletteBets([{ type: 'red', amount: 40 }], 50).ok, false);
  assert.equal(validatePlayerRouletteBets([{ type: 'straight', value: 37, amount: 50 }], 50).ok, false);
  assert.equal(validatePlayerRouletteBets([], 50).ok, false);
});

test('PvP pot settlement awards 100% of net pot to sole winner and takes exact 3% System Treasury commission', () => {
  // 2 players x 100 = 200 pot -> 3% = 6 commission -> 194 net pot
  const res = settleMultiplayerRouletteRound(
    {
      101: [{ type: 'red', value: null, amount: 100 }],
      202: [{ type: 'black', value: null, amount: 100 }],
    },
    100,
    7, // 7 is red
  );
  assert.equal(res.totalPot, 200);
  assert.equal(res.houseCommission, 6);
  assert.equal(res.netPot, 194);
  assert.deepEqual(res.winners, [101]);
  assert.equal(res.payouts[101], 194);
  assert.equal(res.payouts[202], 0);
  assert.equal(res.payouts[101] + res.payouts[202] + res.houseCommission, res.totalPot);
});

test('PvP pot settlement weights higher-risk straight-up hits above safe outside hits with exact coin conservation', () => {
  // 3 players x 100 = 300 pot -> base 3% = 9 -> 291 distributable
  // Player 101 hits Straight 17 (score 3600), Player 202 hits Black (score 200), Player 303 misses Red (0)
  const res = settleMultiplayerRouletteRound(
    {
      101: [{ type: 'straight', value: 17, amount: 100 }],
      202: [{ type: 'black', value: null, amount: 100 }],
      303: [{ type: 'red', value: null, amount: 100 }],
    },
    100,
    17, // 17 is black
  );
  assert.equal(res.noWinners, false);
  assert.ok(res.payouts[101] > res.payouts[202] * 15);
  assert.equal(res.payouts[303], 0);
  assert.equal(
    res.payouts[101] + res.payouts[202] + res.payouts[303] + res.houseCommission,
    res.totalPot,
  );
});

test('When nobody hits (e.g. 0 lands against outside bets), net pot refunds evenly minus 3% commission', () => {
  const res = settleMultiplayerRouletteRound(
    {
      101: [{ type: 'red', value: null, amount: 50 }],
      202: [{ type: 'black', value: null, amount: 50 }],
      303: [{ type: 'even', value: null, amount: 50 }],
    },
    50,
    0,
  );
  assert.equal(res.noWinners, true);
  assert.equal(doesBetWin({ type: 'red' }, 0), false);
  assert.equal(calculateRouletteCommission(150), 4);
  assert.equal(
    res.payouts[101] + res.payouts[202] + res.payouts[303] + res.houseCommission,
    res.totalPot,
  );
  assert.equal(res.payouts[101], res.payouts[202]);
  assert.equal(res.payouts[202], res.payouts[303]);
});

test('Anti-cheat sanitizer hides opponents bet spots during betting and reveals all on result', () => {
  const raw = {
    phase: 'betting',
    roundNumber: 1,
    betAmount: 50,
    pot: 100,
    participants: [108, 201],
    lockedUserIds: [108, 201],
    betsByUser: {
      108: [{ key: 'red', type: 'red', value: null, amount: 50 }],
      201: [{ key: 'straight:17', type: 'straight', value: 17, amount: 50 }],
    },
    result: { winningNumber: 17 },
  };

  const duringBetting = sanitizeRouletteRoundForViewer(raw, 108);
  assert.equal(duringBetting.betsByUser[108].length, 1);
  assert.equal(duringBetting.betsByUser[201], null);
  assert.equal(duringBetting.result, null);

  const afterSpin = sanitizeRouletteRoundForViewer({ ...raw, phase: 'result' }, 108);
  assert.equal(afterSpin.betsByUser[201].length, 1);
  assert.equal(afterSpin.result.winningNumber, 17);
});

test('selectReadyRouletteParticipants selects only ready players and enforces minimum ready count', () => {
  const sel = selectReadyRouletteParticipants([
    { userId: 1, seatIndex: 0, ready: true },
    { userId: 2, seatIndex: 1, ready: false },
    { userId: 3, seatIndex: 2, ready: 1 },
  ]);
  assert.deepEqual(sel.readyUserIds, [1, 3]);
  assert.equal(sel.spectatingPlayers.length, 1);
  assert.equal(sel.canStart, true);

  const notEnough = selectReadyRouletteParticipants([
    { userId: 1, seatIndex: 0, ready: false },
    { userId: 2, seatIndex: 1, ready: true },
  ]);
  assert.equal(notEnough.canStart, false);
});

test('validateRouletteReadyToggle enforces seating, between-rounds status, balance, and daily limit', () => {
  assert.equal(
    validateRouletteReadyToggle({
      roomStatus: 'betting',
      isSeated: true,
      balance: 500,
      betAmount: 50,
      nextReady: true,
    }).status,
    409,
  );
  assert.equal(
    validateRouletteReadyToggle({
      roomStatus: 'result',
      isSeated: true,
      balance: 500,
      betAmount: 50,
      eligibility: evaluateRouletteEligibility({ vipTier: 1, hasAdminVip: false, gamesPlayedToday: 5 }),
      nextReady: true,
    }).status,
    403,
  );
  assert.equal(
    validateRouletteReadyToggle({
      roomStatus: 'waiting',
      isSeated: true,
      balance: 25,
      betAmount: 50,
      nextReady: true,
    }).status,
    400,
  );
  const ok = validateRouletteReadyToggle({
    roomStatus: 'result',
    isSeated: true,
    balance: 200,
    betAmount: 50,
    eligibility: evaluateRouletteEligibility({ vipTier: 1, hasAdminVip: false, gamesPlayedToday: 4 }),
    nextReady: true,
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.ready, true);
});
