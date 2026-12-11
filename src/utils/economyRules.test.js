import test from 'node:test';
import assert from 'node:assert/strict';

import {
  COST_CREATE_FACTION,
  COST_DECLARE_WAR,
  COST_CREATE_UNION,
  COST_UNION_WAR_APPROVAL,
  DEFAULT_FACTION_TAX_PERCENT,
  DEFAULT_FACTION_WEALTH_TAX_PERCENT,
  FACTION_LEADER_DAILY_SEIZE_PERCENT,
  MAX_FACTION_TAX_PERCENT,
  MAX_FACTION_WEALTH_TAX_PERCENT,
  MAX_TRIBUTE_PER_DAY,
  PIXELS_PER_COIN,
  SOUNDTRACK_PLAYLISTS,
  clampFactionTaxRate,
  clampFactionWealthTaxRate,
  getMaxFactionTaxRateForRank,
  resolveEffectiveFactionTaxRate,
  resolveEffectiveFactionWealthTaxRate,
  resolveFactionRankCode,
  clampTributeAmount,
  calculateDailyMemberWealthTax,
  calculatePixelCoinAccrual,
  calculateIncrementalMemberTax,
  calculateFactionLeaderSeizure,
  calculateUnionDailyDues,
  calculateUnionLeaderSeizure,
  calculateWarProgress,
  normalizeUtcDateKey,
  selectSoundtrackMood,
  isPointInWarZone,
} from './economyRules.js';
import {
  normalizeTerritoryPayload,
  normalizeTreatyTerms,
  canSignSeparatePeace,
  evaluateCoalitionPeaceVotes,
  isBannedFromUnionRejoin,
} from './diplomacyRules.js';

test('economy cost constants match specification', () => {
  assert.equal(COST_CREATE_FACTION, 50);
  assert.equal(COST_DECLARE_WAR, 90);
  assert.equal(COST_CREATE_UNION, 30);
  assert.equal(COST_UNION_WAR_APPROVAL, 180);
  assert.equal(DEFAULT_FACTION_TAX_PERCENT, 3);
  assert.equal(MAX_FACTION_TAX_PERCENT, 20);
  assert.equal(DEFAULT_FACTION_WEALTH_TAX_PERCENT, 0);
  assert.equal(MAX_FACTION_WEALTH_TAX_PERCENT, 2);
  assert.equal(FACTION_LEADER_DAILY_SEIZE_PERCENT, 10);
  assert.equal(MAX_TRIBUTE_PER_DAY, 25);
  assert.equal(PIXELS_PER_COIN, 1000);
});

test('pixel-to-coin accrual awards 1 coin per 1000 pixels and preserves remainder progress', () => {
  const below = calculatePixelCoinAccrual({ previousPixelProgress: 0, pixelsPlaced: 999 });
  assert.equal(below.coinsEarned, 0);
  assert.equal(below.newPixelProgress, 999);

  const exact = calculatePixelCoinAccrual({ previousPixelProgress: 999, pixelsPlaced: 1 });
  assert.equal(exact.coinsEarned, 1);
  assert.equal(exact.newPixelProgress, 0);

  const batch = calculatePixelCoinAccrual({ previousPixelProgress: 600, pixelsPlaced: 2500 });
  assert.equal(batch.coinsEarned, 3);
  assert.equal(batch.newPixelProgress, 100);

  let progress = 0;
  let totalCoins = 0;
  for (let i = 0; i < 2005; i += 1) {
    const step = calculatePixelCoinAccrual({ previousPixelProgress: progress, pixelsPlaced: 1 });
    progress = step.newPixelProgress;
    totalCoins += step.coinsEarned;
  }
  assert.equal(totalCoins, 2);
  assert.equal(progress, 5);
});

test('faction tier tax caps scale from Chiefdom 3% to Princedom 10% and Empire 20%', () => {
  assert.equal(getMaxFactionTaxRateForRank('chiefdom'), 3);
  assert.equal(getMaxFactionTaxRateForRank('tribe'), 5);
  assert.equal(getMaxFactionTaxRateForRank('baronship'), 7);
  assert.equal(getMaxFactionTaxRateForRank('princedom'), 10);
  assert.equal(getMaxFactionTaxRateForRank('horde'), 12);
  assert.equal(getMaxFactionTaxRateForRank('kingdom'), 15);
  assert.equal(getMaxFactionTaxRateForRank('great-kingdom'), 18);
  assert.equal(getMaxFactionTaxRateForRank('empire'), 20);

  // Member-count fallback when rankCode is omitted
  assert.equal(resolveFactionRankCode(null, 1), 'chiefdom');
  assert.equal(resolveFactionRankCode(null, 5), 'tribe');
  assert.equal(resolveFactionRankCode(null, 10), 'baronship');
  assert.equal(resolveFactionRankCode(null, 25), 'princedom');
  assert.equal(resolveFactionRankCode(null, 50), 'horde');
  assert.equal(resolveFactionRankCode(null, 100), 'kingdom');
  assert.equal(resolveFactionRankCode(null, 250), 'great-kingdom');
  assert.equal(resolveFactionRankCode(null, 500), 'empire');
  assert.equal(getMaxFactionTaxRateForRank(null, 25), 10);
  assert.equal(getMaxFactionTaxRateForRank(null, 2), 3);
});

test('tax rate, wealth tax, and tribute amounts clamp strictly within tier and global limits', () => {
  assert.equal(clampFactionTaxRate(-2), 0);
  assert.equal(clampFactionTaxRate(3.5, 10), 3.5);
  assert.equal(clampFactionTaxRate(12, 3), 3);
  assert.equal(clampFactionTaxRate(12, 10), 10);
  assert.equal(clampFactionTaxRate(25), 20);
  assert.equal(resolveEffectiveFactionTaxRate(null), 3);
  assert.equal(resolveEffectiveFactionTaxRate(undefined, 3), 3);
  assert.equal(resolveEffectiveFactionTaxRate('', 10), 3);
  assert.equal(resolveEffectiveFactionTaxRate(0, 10), 0);
  assert.equal(resolveEffectiveFactionTaxRate('8.5', 10), 8.5);
  assert.equal(resolveEffectiveFactionTaxRate(14, 10), 10);

  assert.equal(clampFactionWealthTaxRate(-1), 0);
  assert.equal(clampFactionWealthTaxRate(1.5), 1.5);
  assert.equal(clampFactionWealthTaxRate(5), 2);
  assert.equal(resolveEffectiveFactionWealthTaxRate(null), 0);
  assert.equal(resolveEffectiveFactionWealthTaxRate('2'), 2);
  assert.equal(resolveEffectiveFactionWealthTaxRate(4), 2);

  assert.equal(calculateDailyMemberWealthTax({ memberBalance: 500, wealthTaxRatePercent: 2 }), 10);
  assert.equal(calculateDailyMemberWealthTax({ memberBalance: 500, wealthTaxRatePercent: 5 }), 10);
  assert.equal(calculateDailyMemberWealthTax({ memberBalance: 500, wealthTaxRatePercent: 2, taxExempt: true }), 0);
  assert.equal(calculateDailyMemberWealthTax({ memberBalance: 40, wealthTaxRatePercent: 2 }), 0);

  assert.equal(clampTributeAmount(0), 0);
  assert.equal(clampTributeAmount(15), 15);
  assert.equal(clampTributeAmount(100), 25);
});

test('incremental member tax caps at taxRate% of daily income and respects tax exemption', () => {
  // 100 pixels at 5% -> 5 coins tax, 95 net
  const first = calculateIncrementalMemberTax({
    previousDailyEarned: 0,
    newCoinsEarned: 100,
    previousDailyTaxPaid: 0,
    taxRatePercent: 5,
    taxExempt: false,
  });
  assert.equal(first.factionTax, 5);
  assert.equal(first.playerNet, 95);
  assert.equal(first.newDailyEarned, 100);

  // Tax-exempt member pays 0 even at 5%
  const exempt = calculateIncrementalMemberTax({
    previousDailyEarned: 0,
    newCoinsEarned: 200,
    previousDailyTaxPaid: 0,
    taxRatePercent: 5,
    taxExempt: true,
  });
  assert.equal(exempt.factionTax, 0);
  assert.equal(exempt.playerNet, 200);

  // Small 1-pixel increments accumulate accurately without over-taxing
  let dailyEarned = 0;
  let dailyTax = 0;
  let playerTotal = 0;
  for (let i = 0; i < 40; i += 1) {
    const step = calculateIncrementalMemberTax({
      previousDailyEarned: dailyEarned,
      newCoinsEarned: 1,
      previousDailyTaxPaid: dailyTax,
      taxRatePercent: 5,
      taxExempt: false,
    });
    dailyEarned = step.newDailyEarned;
    dailyTax += step.factionTax;
    playerTotal += step.playerNet;
  }
  assert.equal(dailyEarned, 40);
  assert.equal(dailyTax, 2); // 5% of 40 = 2
  assert.equal(playerTotal, 38);
});

test('faction leader daily 10% withdrawal enforces once-per-day, minimum threshold, and custom cap', () => {
  const ok = calculateFactionLeaderSeizure({
    treasuryBalance: 1050,
    lastSeizeDate: '2026-11-29',
    todayDate: '2026-11-30',
  });
  assert.equal(ok.allowed, true);
  assert.equal(ok.amount, 105);
  assert.equal(ok.maxAmount, 105);

  const partial = calculateFactionLeaderSeizure({
    treasuryBalance: 1050,
    lastSeizeDate: null,
    todayDate: '2026-11-30',
    requestedAmount: 50,
  });
  assert.equal(partial.allowed, true);
  assert.equal(partial.amount, 50);

  const overCap = calculateFactionLeaderSeizure({
    treasuryBalance: 1050,
    lastSeizeDate: null,
    todayDate: '2026-11-30',
    requestedAmount: 200,
  });
  assert.equal(overCap.allowed, false);
  assert.equal(overCap.maxAmount, 105);

  const already = calculateFactionLeaderSeizure({
    treasuryBalance: 1050,
    lastSeizeDate: new Date('2026-11-30T00:00:00.000Z'),
    todayDate: '2026-11-30',
  });
  assert.equal(already.allowed, false);
  assert.equal(already.amount, 0);

  const minAllowed = calculateFactionLeaderSeizure({
    treasuryBalance: 10,
    lastSeizeDate: null,
    todayDate: '2026-11-30',
  });
  assert.equal(minAllowed.allowed, true);
  assert.equal(minAllowed.amount, 1);

  const tooSmall = calculateFactionLeaderSeizure({
    treasuryBalance: 9,
    lastSeizeDate: null,
    todayDate: '2026-11-30',
  });
  assert.equal(tooSmall.allowed, false);
});

test('normalizeUtcDateKey handles MariaDB Date objects, local-midnight Date objects, and YYYY-MM-DD strings', () => {
  assert.equal(normalizeUtcDateKey('2026-12-06'), '2026-12-06');
  assert.equal(normalizeUtcDateKey('2026-12-06T14:22:10.000Z'), '2026-12-06');
  assert.equal(normalizeUtcDateKey(new Date('2026-12-06T00:00:00.000Z')), '2026-12-06');
  // Local midnight Date constructed by mariadb driver for SQL DATE column
  assert.equal(normalizeUtcDateKey(new Date(2026, 11, 6)), '2026-12-06');
  assert.equal(normalizeUtcDateKey(null), null);
  assert.equal(normalizeUtcDateKey(''), null);
});

test('union daily dues (1%) and seizure never allow seizing donated funds', () => {
  assert.equal(calculateUnionDailyDues(550), 5);
  assert.equal(calculateUnionDailyDues(50), 0);

  // Union has 5000 total (4980 donated + 20 daily dues today) -> leader can only seize 20!
  const seize = calculateUnionLeaderSeizure({
    dailyDuesCollectedToday: 20,
    unionBalance: 5000,
    lastDuesDate: '2026-11-30',
    lastSeizeDate: '2026-11-29',
    todayDate: '2026-11-30',
  });
  assert.equal(seize.allowed, true);
  assert.equal(seize.amount, 20);

  // Donation-only Union (dailyDuesCollectedToday = 0) -> cannot seize anything
  const noSeize = calculateUnionLeaderSeizure({
    dailyDuesCollectedToday: 0,
    unionBalance: 5000,
    lastDuesDate: '2026-11-30',
    lastSeizeDate: null,
    todayDate: '2026-11-30',
  });
  assert.equal(noSeize.allowed, false);
  assert.equal(noSeize.amount, 0);
});

test('war progress tug-of-war balances accurately', () => {
  const empty = calculateWarProgress(0, 0);
  assert.equal(empty.leftPercent, 50);
  assert.equal(empty.rightPercent, 50);
  assert.equal(empty.leader, 'tied');

  const leadLeft = calculateWarProgress(300, 100);
  assert.equal(leadLeft.leftPercent, 75);
  assert.equal(leadLeft.rightPercent, 25);
  assert.equal(leadLeft.leader, 'left');

  const extreme = calculateWarProgress(10000, 0);
  assert.equal(extreme.leftPercent, 98);
  assert.equal(extreme.rightPercent, 2);
});

test('soundtrack playlists are deduplicated and mood selection prioritizes combat > war > peace', () => {
  assert.equal(SOUNDTRACK_PLAYLISTS.peace.length, 6);
  assert.equal(SOUNDTRACK_PLAYLISTS.war.length, 4);
  assert.equal(SOUNDTRACK_PLAYLISTS.combat.length, 5);
  assert.ok(SOUNDTRACK_PLAYLISTS.peace.includes('/assets/aistudio/Mana_Two_-_Part_2_68b491c3.mp3'));
  assert.ok(SOUNDTRACK_PLAYLISTS.peace.includes('/assets/aistudio/Mana_Two_-_Part_3_1b1024c9.mp3'));
  assert.ok(SOUNDTRACK_PLAYLISTS.war.includes('/assets/aistudio/Gothamlicious_93a68499.mp3'));
  const all = [
    ...SOUNDTRACK_PLAYLISTS.peace,
    ...SOUNDTRACK_PLAYLISTS.war,
    ...SOUNDTRACK_PLAYLISTS.combat,
  ];
  assert.equal(new Set(all).size, 15);

  assert.equal(selectSoundtrackMood({ isAtWar: false, inActiveCombat: false }), 'peace');
  assert.equal(selectSoundtrackMood({ isAtWar: true, inActiveCombat: false }), 'war');
  assert.equal(selectSoundtrackMood({ isAtWar: true, inActiveCombat: true }), 'combat');
  assert.equal(isPointInWarZone(100, 100, [{ minX: 50, maxX: 150, minY: 50, maxY: 150 }], 0), true);
  assert.equal(isPointInWarZone(900, 900, [{ minX: 50, maxX: 150, minY: 50, maxY: 150 }], 64), false);
});

test('multi-zone NAP payload preserves proposer, target, and cease-activity zones', () => {
  const normalized = normalizeTerritoryPayload({
    proposerZone: { canvasId: 0, x1: 10, y1: 20, x2: 100, y2: 200, mode: 'rect' },
    targetZone: { canvasId: 0, x1: 120, y1: 20, x2: 240, y2: 200, mode: 'rect' },
    ceaseActivityZone: { canvasId: 0, x1: 100, y1: 20, x2: 120, y2: 200, mode: 'rect' },
    ceaseActivityParty: 'target',
  });
  assert.ok(normalized.proposerZone);
  assert.ok(normalized.targetZone);
  assert.ok(normalized.ceaseActivityZone);
  assert.equal(normalized.ceaseActivityParty, 'target');
  assert.equal(normalized.myTerritory.x1, 10);
  assert.equal(normalized.targetTerritory.x1, 120);
});

test('tribute treaty term clamps dailyAmount to 1..25', () => {
  const terms = normalizeTreatyTerms([
    { type: 'tribute', dailyAmount: 40, description: 'War reparations' },
  ]);
  assert.equal(terms.length, 1);
  assert.equal(terms[0].type, 'tribute');
  assert.equal(terms[0].dailyAmount, 25);
});

test('coalition separate peace and unanimous coalition-wide peace rules work strictly', () => {
  const coalition = { id: 9, founderFactionId: 1, targetFactionId: 50 };
  // Coalition Leader cannot sign separate peace when coalition has >1 members
  const leaderCheck = canSignSeparatePeace({
    factionId: 1,
    otherFactionId: 50,
    activeCoalition: coalition,
    coalitionMemberCount: 3,
  });
  assert.equal(leaderCheck.allowed, false);

  // Regular coalition member CAN sign separate peace
  const memberCheck = canSignSeparatePeace({
    factionId: 2,
    otherFactionId: 50,
    activeCoalition: coalition,
    coalitionMemberCount: 3,
  });
  assert.equal(memberCheck.allowed, true);

  // Unanimous voting check
  const pending = evaluateCoalitionPeaceVotes([1, 2, 3], { 1: 'accept', 2: 'accept' });
  assert.equal(pending.status, 'pending');
  assert.equal(pending.allAccepted, false);

  const blocked = evaluateCoalitionPeaceVotes([1, 2, 3], { 1: 'accept', 2: 'reject', 3: 'accept' });
  assert.equal(blocked.status, 'blocked');
  assert.deepEqual(blocked.rejected, [2]);

  const approved = evaluateCoalitionPeaceVotes([1, 2, 3], { 1: 'accept', 2: 'accept', 3: 'accept' });
  assert.equal(approved.status, 'approved');
  assert.equal(approved.allAccepted, true);
});

test('union war rejoin ban blocks rejoin only while that specific war is active', () => {
  assert.equal(isBannedFromUnionRejoin([{ warLogId: 77 }], [77, 88]), true);
  assert.equal(isBannedFromUnionRejoin([{ warLogId: 77 }], [88]), false);
});
