import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FACTION_CULTURES,
  FACTION_GOVERNMENTS,
  FACTION_IDEOLOGIES,
  FACTION_RANK_CODES,
  LIBERAL_DEMOCRACY_MAX_NAP_TRIBUTE,
  MAX_DEMOCRACY_TERM_DAYS,
  MAX_FACTION_IDEOLOGY_CHANGES,
  MIN_DEMOCRACY_TERM_DAYS,
  STANDARD_MAX_NAP_TRIBUTE,
  calculateCollectivizeTransfer,
  calculateFascistConfiscation,
  calculatePlunderTransfer,
  canTransferFactionLeadership,
  evaluateDemocraticElection,
  evaluateIdeologyChangeRequest,
  getAllowedGovernmentsForIdeology,
  getAllowedNapSpecialClauses,
  getDefaultSubIdeologyFor,
  getEffectiveDiplomaticCost,
  getEffectiveFactionMaxTaxRate,
  getEffectiveFactionMaxWealthTaxRate,
  getEffectiveUnionDuesPercent,
  getLocalizedFactionRankTitle,
  getLocalizedFactionRoleTitle,
  getMaxNapTributePerDay,
  isLiberalDemocracy,
  validateFactionGovernanceSelection,
  validatePlayerIdeologySelection,
} from './factionGovernance.js';

test('catalog completeness: 16 cultures, 6 ideologies with sub-ideologies, 4 governments', () => {
  assert.equal(FACTION_CULTURES.length, 16);
  assert.equal(FACTION_IDEOLOGIES.length, 6);
  assert.equal(FACTION_GOVERNMENTS.length, 4);

  const expectedCultureIds = [
    'european', 'anglo_saxon', 'hungarian', 'french', 'german',
    'latinx', 'slavic', 'islamic', 'ottoman', 'iranian',
    'central_asian_turkic', 'chinese', 'far_eastern', 'indian', 'native_american', 'armenian',
  ];
  assert.deepEqual(FACTION_CULTURES.map((c) => c.id), expectedCultureIds);

  const seenCulturePortraits = new Set();
  const seenAllCultureAndIdeologyPortraits = new Set();
  for (const culture of FACTION_CULTURES) {
    assert.ok(culture.portraitUrl && culture.portraitUrl.startsWith('/assets/factions/'));
    assert.equal(
      seenCulturePortraits.has(culture.portraitUrl),
      false,
      `Duplicate culture portrait: ${culture.id} -> ${culture.portraitUrl}`,
    );
    seenCulturePortraits.add(culture.portraitUrl);
    seenAllCultureAndIdeologyPortraits.add(culture.portraitUrl);
    const diskPath = path.resolve(process.cwd(), 'public', culture.portraitUrl.replace(/^\//, ''));
    assert.equal(fs.existsSync(diskPath), true, `Missing asset on disk: ${diskPath}`);
    if (culture.bannerUrl) {
      const bannerDiskPath = path.resolve(process.cwd(), 'public', culture.bannerUrl.replace(/^\//, ''));
      assert.equal(fs.existsSync(bannerDiskPath), true, `Missing banner asset on disk: ${bannerDiskPath}`);
    }
    for (const rankCode of FACTION_RANK_CODES) {
      assert.ok(culture.ranks[rankCode], `Culture ${culture.id} missing rank ${rankCode}`);
    }
    for (const role of ['owner', 'leader', 'deputy', 'officer', 'member']) {
      assert.ok(culture.roles[role], `Culture ${culture.id} missing role ${role}`);
    }
  }

  const seenIdeologyPortraits = new Set();
  for (const ideology of FACTION_IDEOLOGIES) {
    assert.ok(ideology.subIdeologies.length >= 6, `${ideology.id} should have rich sub-ideologies`);
    assert.ok(ideology.allowedGovernments.length >= 1);
    assert.ok(ideology.portraitUrl && ideology.portraitUrl.startsWith('/assets/factions/'));
    assert.equal(
      seenIdeologyPortraits.has(ideology.portraitUrl),
      false,
      `Duplicate ideology portrait: ${ideology.id} -> ${ideology.portraitUrl}`,
    );
    assert.equal(
      seenAllCultureAndIdeologyPortraits.has(ideology.portraitUrl),
      false,
      `Ideology ${ideology.id} shares portrait with a culture: ${ideology.portraitUrl}`,
    );
    seenIdeologyPortraits.add(ideology.portraitUrl);
    seenAllCultureAndIdeologyPortraits.add(ideology.portraitUrl);
    const diskPath = path.resolve(process.cwd(), 'public', ideology.portraitUrl.replace(/^\//, ''));
    assert.equal(fs.existsSync(diskPath), true, `Missing asset on disk: ${diskPath}`);
  }
  assert.equal(seenAllCultureAndIdeologyPortraits.size, 22);
});

test('localization of ranks and roles per culture including Armenian', () => {
  assert.equal(getLocalizedFactionRankTitle('ottoman', 'empire'), 'Devlet-i Aliyye');
  assert.equal(getLocalizedFactionRoleTitle('ottoman', 'owner'), 'Padishah');
  assert.equal(getLocalizedFactionRankTitle('french', 'kingdom'), 'Royaume');
  assert.equal(getLocalizedFactionRoleTitle('french', 'owner'), 'Empereur');
  assert.equal(getLocalizedFactionRankTitle('central_asian_turkic', 'empire'), 'Khaganate');
  assert.equal(getLocalizedFactionRoleTitle('slavic', 'sovereign'), 'Tsar');
  assert.equal(getLocalizedFactionRankTitle('armenian', 'kingdom'), 'Tagavorutyun');
  assert.equal(getLocalizedFactionRankTitle('armenian', 'empire'), 'Haykakan Kaysrutyun');
  assert.equal(getLocalizedFactionRoleTitle('armenian', 'owner'), 'Tagavor');
  assert.equal(getLocalizedFactionRoleTitle('armenian', 'leader'), 'Sparapet');
  assert.equal(getDefaultSubIdeologyFor('monarchism', 'armenian').id, 'armenian_kingdom');
});

test('ideology-government compatibility and mandatory sub-ideology validation', () => {
  // Missing sub-ideology must fail
  const missingSub = validateFactionGovernanceSelection({
    culture: 'french',
    ideology: 'democracy',
    subIdeology: '',
    governmentType: 'democracy',
  });
  assert.equal(missingSub.ok, false);

  // Democracy can ONLY adopt Democracy government
  assert.deepEqual(getAllowedGovernmentsForIdeology('democracy'), ['democracy']);
  const badDemGov = validateFactionGovernanceSelection({
    culture: 'ottoman',
    ideology: 'democracy',
    subIdeology: 'kemalism',
    governmentType: 'monarchy',
  });
  assert.equal(badDemGov.ok, false);

  // Valid Kemalism Democracy with 30-day term
  const validKemalism = validateFactionGovernanceSelection({
    culture: 'ottoman',
    ideology: 'democracy',
    subIdeology: 'kemalism',
    governmentType: 'democracy',
    electionTermDays: 30,
  });
  assert.equal(validKemalism.ok, true);
  assert.equal(validKemalism.value.electionTermDays, 30);

  // Democracy term length strictly clamped to 14..60 days
  const tooShortTerm = validateFactionGovernanceSelection({
    culture: 'european',
    ideology: 'democracy',
    subIdeology: 'liberal_democracy',
    governmentType: 'democracy',
    electionTermDays: MIN_DEMOCRACY_TERM_DAYS - 1,
  });
  assert.equal(tooShortTerm.ok, false);

  const tooLongTerm = validateFactionGovernanceSelection({
    culture: 'european',
    ideology: 'democracy',
    subIdeology: 'liberal_democracy',
    governmentType: 'democracy',
    electionTermDays: MAX_DEMOCRACY_TERM_DAYS + 1,
  });
  assert.equal(tooLongTerm.ok, false);

  // Non-Fascist cannot adopt Tyranny
  const badTyranny = validateFactionGovernanceSelection({
    culture: 'german',
    ideology: 'monarchism',
    subIdeology: 'imperial_monarchy',
    governmentType: 'tyranny',
  });
  assert.equal(badTyranny.ok, false);

  // Fascist CAN adopt Tyranny
  const validTyranny = validateFactionGovernanceSelection({
    culture: 'german',
    ideology: 'fascism',
    subIdeology: 'classical_fascism',
    governmentType: 'tyranny',
  });
  assert.equal(validTyranny.ok, true);

  // Communism, Socialism, Anarchism, and Fascism MUST NOT allow Monarchy government
  assert.deepEqual(getAllowedGovernmentsForIdeology('monarchism'), ['monarchy']);
  assert.deepEqual(getAllowedGovernmentsForIdeology('communism'), ['commune']);
  assert.deepEqual(getAllowedGovernmentsForIdeology('socialism'), ['democracy']);
  assert.deepEqual(getAllowedGovernmentsForIdeology('anarchism'), ['commune']);
  assert.deepEqual(getAllowedGovernmentsForIdeology('fascism'), ['tyranny']);

  for (const [ideo, sub] of [
    ['communism', 'marxism_leninism'],
    ['socialism', 'democratic_socialism'],
    ['anarchism', 'anarcho_communism'],
    ['fascism', 'classical_fascism'],
  ]) {
    const forbiddenMonarchy = validateFactionGovernanceSelection({
      culture: 'armenian',
      ideology: ideo,
      subIdeology: sub,
      governmentType: 'monarchy',
    });
    assert.equal(forbiddenMonarchy.ok, false, `${ideo} should not allow monarchy`);
  }
});

test('gameplay modifiers: taxes, union dues, diplomatic costs, NAP tribute, leadership transfer', () => {
  // Commune cannot tax at all (0%)
  assert.equal(getEffectiveFactionMaxTaxRate({ baseMaxTaxRate: 15, ideology: 'communism', governmentType: 'commune' }), 0);
  assert.equal(getEffectiveFactionMaxWealthTaxRate({ baseMaxWealthTaxRate: 2, ideology: 'anarchism', governmentType: 'commune' }), 0);

  // Democracy gets +1% tax cap
  assert.equal(getEffectiveFactionMaxTaxRate({ baseMaxTaxRate: 10, ideology: 'democracy', governmentType: 'democracy' }), 11);

  // Socialism gets +3% tax cap AND +3% union daily dues AND +1% if Democracy gov (stacked cleanly)
  assert.equal(getEffectiveFactionMaxTaxRate({ baseMaxTaxRate: 10, ideology: 'socialism', governmentType: 'monarchy' }), 13);
  assert.equal(getEffectiveFactionMaxTaxRate({ baseMaxTaxRate: 10, ideology: 'socialism', governmentType: 'democracy' }), 14);
  assert.equal(getEffectiveUnionDuesPercent({ basePercent: 1, founderIdeology: 'socialism' }), 4);
  assert.equal(getEffectiveUnionDuesPercent({ basePercent: 1, founderIdeology: 'monarchism' }), 1);

  // Socialism gets 50% discount on Union creation (30 -> 15) and War declaration (90 -> 45)
  assert.equal(getEffectiveDiplomaticCost(30, 'socialism'), 15);
  assert.equal(getEffectiveDiplomaticCost(90, 'socialism'), 45);
  assert.equal(getEffectiveDiplomaticCost(180, 'socialism'), 90);
  assert.equal(getEffectiveDiplomaticCost(90, 'monarchism'), 90);

  // Liberal Democracy NAP tribute cap is 45 vs 25 for others
  assert.equal(isLiberalDemocracy('democracy', 'liberal_democracy'), true);
  assert.equal(isLiberalDemocracy('democracy', 'kemalism'), false);
  assert.equal(getMaxNapTributePerDay({ ideology: 'democracy', subIdeology: 'liberal_democracy' }), LIBERAL_DEMOCRACY_MAX_NAP_TRIBUTE);
  assert.equal(getMaxNapTributePerDay({ ideology: 'democracy', subIdeology: 'kemalism' }), STANDARD_MAX_NAP_TRIBUTE);
  assert.equal(getMaxNapTributePerDay({ ideology: 'monarchism', subIdeology: 'feudal_monarchy' }), STANDARD_MAX_NAP_TRIBUTE);

  // Special NAP clauses per ideology
  assert.deepEqual(getAllowedNapSpecialClauses('communism'), ['collectivize']);
  assert.deepEqual(getAllowedNapSpecialClauses('anarchism'), ['plunder']);
  assert.deepEqual(getAllowedNapSpecialClauses('fascism'), ['treasury_confiscation']);
  assert.deepEqual(getAllowedNapSpecialClauses('socialism'), []);

  // Tyranny blocks leadership transfer
  assert.equal(canTransferFactionLeadership('tyranny').allowed, false);
  assert.equal(canTransferFactionLeadership('monarchy').allowed, true);
  assert.equal(canTransferFactionLeadership('democracy').allowed, true);
});

test('Communism Collectivize seizure math: 50% treasury + 50% top 2 richest -> 25% Commune / 75% members', () => {
  const res = calculateCollectivizeTransfer({
    targetTreasury: 1000, // 50% = 500
    targetMembers: [
      { userId: 1, balance: 200 },
      { userId: 2, balance: 600 }, // top 1 -> 50% = 300
      { userId: 3, balance: 400 }, // top 2 -> 50% = 200
      { userId: 4, balance: 100 },
    ],
    communistMemberIds: [10, 11, 12],
  });
  // Total seized: 500 + 300 + 200 = 1000
  assert.equal(res.treasurySeized, 500);
  assert.deepEqual(res.playerDebits, [
    { userId: 2, amount: 300 },
    { userId: 3, amount: 200 },
  ]);
  assert.equal(res.totalSeized, 1000);
  // 25% = 250 to Commune treasury, 75% = 750 split across 3 members = 250 each
  assert.equal(res.communeTreasuryShare, 250);
  assert.equal(res.perMemberAmount, 250);
  assert.deepEqual(res.memberPayouts, [
    { userId: 10, amount: 250 },
    { userId: 11, amount: 250 },
    { userId: 12, amount: 250 },
  ]);
});

test('Anarchism Plunder seizure math: 10% of every enemy member split across Anarchist members', () => {
  const res = calculatePlunderTransfer({
    targetMembers: [
      { userId: 1, balance: 150 }, // 15
      { userId: 2, balance: 250 }, // 25
      { userId: 3, balance: 9 }, // 0 (below 10%)
    ],
    anarchistMemberIds: [20, 21, 22],
  });
  assert.equal(res.totalSeized, 40);
  assert.deepEqual(res.playerDebits, [
    { userId: 1, amount: 15 },
    { userId: 2, amount: 25 },
  ]);
  // 40 / 3 = 13 remainder 1 -> 14, 13, 13 (100% distributed to members)
  assert.deepEqual(res.memberPayouts, [
    { userId: 20, amount: 14 },
    { userId: 21, amount: 13 },
    { userId: 22, amount: 13 },
  ]);
});

test('Fascism Treasury Confiscation math: 50% of opposing treasury', () => {
  const res = calculateFascistConfiscation({ targetTreasury: 751 });
  assert.equal(res.treasurySeized, 375);
  assert.equal(res.fascistTreasuryGain, 375);
});

test('Democracy election evaluation and deterministic tie-breaker', () => {
  const now = Date.parse('2026-12-20T12:00:00Z');
  const active = evaluateDemocraticElection({
    governmentType: 'democracy',
    termEndsAt: '2026-12-19T12:00:00Z',
    electionTermDays: 21,
    nowMs: now,
    incumbentOwnerId: 101,
    votes: [
      { candidateUserId: 102 },
      { candidateUserId: 102 },
      { candidateUserId: 101 },
    ],
  });
  assert.equal(active.electionDue, true);
  assert.equal(active.winnerUserId, 102);

  // Tie goes to incumbent
  const tied = evaluateDemocraticElection({
    governmentType: 'democracy',
    termEndsAt: '2026-12-19T12:00:00Z',
    electionTermDays: 21,
    nowMs: now,
    incumbentOwnerId: 101,
    votes: [
      { candidateUserId: 102 },
      { candidateUserId: 101 },
    ],
  });
  assert.equal(tied.winnerUserId, 101);
});

test('once-per-lifetime ideology reform allows exactly one valid change and blocks repeats or no-ops', () => {
  assert.equal(MAX_FACTION_IDEOLOGY_CHANGES, 1);

  // First change from Monarchism -> Democracy (Kemalism) succeeds and preserves Ottoman culture
  const first = evaluateIdeologyChangeRequest({
    currentCulture: 'ottoman',
    currentIdeology: 'monarchism',
    currentSubIdeology: 'sultanate',
    currentGovernmentType: 'monarchy',
    ideologyChangeCount: 0,
    nextIdeology: 'democracy',
    nextSubIdeology: 'kemalism',
    nextGovernmentType: 'democracy',
    nextElectionTermDays: 28,
  });
  assert.equal(first.ok, true);
  assert.equal(first.value.culture, 'ottoman');
  assert.equal(first.value.ideology, 'democracy');
  assert.equal(first.value.subIdeology, 'kemalism');
  assert.equal(first.value.governmentType, 'democracy');
  assert.equal(first.value.electionTermDays, 28);
  assert.equal(first.value.nextIdeologyChangeCount, 1);
  assert.equal(first.value.remainingChanges, 0);

  // Second change is strictly blocked
  const second = evaluateIdeologyChangeRequest({
    currentCulture: 'ottoman',
    currentIdeology: 'democracy',
    currentSubIdeology: 'kemalism',
    currentGovernmentType: 'democracy',
    ideologyChangeCount: 1,
    nextIdeology: 'communism',
    nextSubIdeology: 'marxism_leninism',
    nextGovernmentType: 'commune',
  });
  assert.equal(second.ok, false);
  assert.equal(second.code, 'LIMIT_REACHED');

  // No-op change cannot waste the single lifetime reform
  const noop = evaluateIdeologyChangeRequest({
    currentCulture: 'french',
    currentIdeology: 'monarchism',
    currentSubIdeology: 'absolute_monarchy',
    currentGovernmentType: 'monarchy',
    ideologyChangeCount: 0,
    nextIdeology: 'monarchism',
    nextSubIdeology: 'absolute_monarchy',
    nextGovernmentType: 'monarchy',
  });
  assert.equal(noop.ok, false);
  assert.equal(noop.code, 'NO_CHANGE');

  // Incompatible government is rejected (including Monarchy for Communism/Fascism/Socialism/Anarchism)
  const badGov = evaluateIdeologyChangeRequest({
    currentCulture: 'german',
    currentIdeology: 'monarchism',
    currentSubIdeology: 'imperial_monarchy',
    currentGovernmentType: 'monarchy',
    ideologyChangeCount: 0,
    nextIdeology: 'democracy',
    nextSubIdeology: 'liberal_democracy',
    nextGovernmentType: 'tyranny',
  });
  assert.equal(badGov.ok, false);
  assert.equal(badGov.code, 'INVALID_SELECTION');

  const communistMonarchy = evaluateIdeologyChangeRequest({
    currentCulture: 'slavic',
    currentIdeology: 'monarchism',
    currentSubIdeology: 'tsardom',
    currentGovernmentType: 'monarchy',
    ideologyChangeCount: 0,
    nextIdeology: 'communism',
    nextSubIdeology: 'marxism_leninism',
    nextGovernmentType: 'monarchy',
  });
  assert.equal(communistMonarchy.ok, false);
  assert.equal(communistMonarchy.code, 'INVALID_SELECTION');

  // Culture-only reform succeeds (e.g., switching to Armenian culture)
  const cultureOnly = evaluateIdeologyChangeRequest({
    currentCulture: 'european',
    currentIdeology: 'monarchism',
    currentSubIdeology: 'feudal_monarchy',
    currentGovernmentType: 'monarchy',
    ideologyChangeCount: 0,
    nextCulture: 'armenian',
    nextIdeology: 'monarchism',
    nextSubIdeology: 'armenian_kingdom',
    nextGovernmentType: 'monarchy',
  });
  assert.equal(cultureOnly.ok, true);
  assert.equal(cultureOnly.value.culture, 'armenian');
  assert.equal(cultureOnly.value.subIdeology, 'armenian_kingdom');

  // Unknown culture is rejected
  const badCulture = evaluateIdeologyChangeRequest({
    currentCulture: 'european',
    currentIdeology: 'monarchism',
    currentSubIdeology: 'feudal_monarchy',
    currentGovernmentType: 'monarchy',
    ideologyChangeCount: 0,
    nextCulture: 'atlantean',
    nextIdeology: 'democracy',
    nextSubIdeology: 'liberal_democracy',
    nextGovernmentType: 'democracy',
  });
  assert.equal(badCulture.ok, false);
  assert.equal(badCulture.code, 'INVALID_SELECTION');
});

test('player personal ideology selection validates main/sub-ideology and allows clearing', () => {
  const cleared = validatePlayerIdeologySelection({ ideology: null, subIdeology: null });
  assert.equal(cleared.ok, true);
  assert.deepEqual(cleared.value, { ideology: null, subIdeology: null });

  const mainOnly = validatePlayerIdeologySelection({ ideology: 'communism', subIdeology: '' });
  assert.equal(mainOnly.ok, true);
  assert.deepEqual(mainOnly.value, { ideology: 'communism', subIdeology: null });

  const withSub = validatePlayerIdeologySelection({
    ideology: 'monarchism',
    subIdeology: 'armenian_kingdom',
  });
  assert.equal(withSub.ok, true);
  assert.deepEqual(withSub.value, { ideology: 'monarchism', subIdeology: 'armenian_kingdom' });

  const invalidIdeo = validatePlayerIdeologySelection({
    ideology: 'not_real',
    subIdeology: 'kemalism',
  });
  assert.equal(invalidIdeo.ok, false);

  const mismatchedSub = validatePlayerIdeologySelection({
    ideology: 'democracy',
    subIdeology: 'juche',
  });
  assert.equal(mismatchedSub.ok, false);
});

