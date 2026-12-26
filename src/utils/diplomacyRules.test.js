import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAllianceType,
  normalizeAllianceTag,
  canFactionJoinOrCreateAlliance,
  normalizeTerritoryPayload,
  normalizeTreatyTerms,
  resolveNapTerms,
  summarizeTreatyTerm,
  formatDiplomaticNewsItem,
  isNapDiplomaticNewsItem,
  extractNapTerritoryZones,
  computeNapMapViewport,
  mergeFactionProfileNaps,
  isZoneExpanded,
  canDrawOnUnionLayer,
  evaluateNapDecisionAccess,
  WAR_DECLARATION_COOLDOWN_MS,
  evaluateWarDeclarationCooldown,
} from './diplomacyRules.js';

test('normalizeAllianceType maps bilateral and alliance consistently', () => {
  assert.equal(normalizeAllianceType('bilateral'), 'alliance');
  assert.equal(normalizeAllianceType('alliance'), 'alliance');
  assert.equal(normalizeAllianceType('union'), 'union');
  assert.equal(normalizeAllianceType('coalition'), 'coalition');
  assert.equal(normalizeAllianceType('invalid'), null);
});

test('normalizeAllianceTag accepts valid 2-5 char tags and rejects invalid ones', () => {
  assert.equal(normalizeAllianceTag(' bru '), 'BRU');
  assert.equal(normalizeAllianceTag(''), null);
  assert.deepEqual(normalizeAllianceTag('A'), {
    error: 'Pact tag must be 2 to 5 uppercase letters or numbers.',
  });
});

test('canFactionJoinOrCreateAlliance allows multiple bilateral pacts alongside a union or coalition', () => {
  const inUnion = [{ allianceId: 10, allianceType: 'union' }];
  // Can create/join bilateral pacts while already in a Union
  assert.equal(canFactionJoinOrCreateAlliance(inUnion, 'alliance').ok, true);
  assert.equal(canFactionJoinOrCreateAlliance(inUnion, 'bilateral').ok, true);
  // Cannot create/join a second Union or Coalition while in a Union
  assert.equal(canFactionJoinOrCreateAlliance(inUnion, 'union').ok, false);
  assert.equal(canFactionJoinOrCreateAlliance(inUnion, 'coalition').ok, false);

  const inBilateral = [{ allianceId: 20, allianceType: 'alliance' }];
  // Existing bilateral pact does NOT block creating a Union, Coalition, or another Bilateral Pact
  assert.equal(canFactionJoinOrCreateAlliance(inBilateral, 'union').ok, true);
  assert.equal(canFactionJoinOrCreateAlliance(inBilateral, 'coalition').ok, true);
  assert.equal(canFactionJoinOrCreateAlliance(inBilateral, 'alliance', 21).ok, true);
  // Cannot join the exact same alliance twice
  assert.equal(canFactionJoinOrCreateAlliance(inBilateral, 'alliance', 20).ok, false);
});

test('normalizeTerritoryPayload preserves canvasId, polygon, and template_mask fields', () => {
  const poly = normalizeTerritoryPayload({
    mode: 'polygon',
    canvasId: 1,
    x1: 100,
    y1: 200,
    x2: 50,
    y2: 260,
    polygon: [[50, 200], [100, 200], [100, 260]],
  });
  assert.equal(poly.canvasId, 1);
  assert.equal(poly.mode, 'polygon');
  assert.equal(poly.x1, 50);
  assert.equal(poly.x2, 100);
  assert.equal(poly.polygon.length, 3);

  const legacy = normalizeTerritoryPayload({
    myTerritory: { canvasId: 2, x1: 10, y1: 20, x2: 30, y2: 40 },
    targetTerritory: { canvasId: 2, x1: 50, y1: 60, x2: 70, y2: 80 },
  });
  assert.equal(legacy.canvasId, 2);
  assert.equal(legacy.myTerritory.canvasId, 2);
  assert.equal(legacy.targetTerritory.x2, 70);
});

test('normalizeTreatyTerms accepts both legacy strings and multi-condition term arrays', () => {
  const fromString = normalizeTreatyTerms('Withdraw behind the river.');
  assert.equal(fromString.length, 1);
  assert.equal(fromString[0].type, 'custom');

  const fromArray = normalizeTreatyTerms([
    { type: 'cease_activity', description: 'No griefing.' },
    {
      type: 'sever_coalition',
      targetPactId: 42,
      targetPactName: 'Iron Pact',
      forcesCoalitionDissolution: true,
    },
  ]);
  assert.equal(fromArray.length, 2);
  assert.equal(fromArray[1].targetPactId, 42);
  assert.equal(fromArray[1].forcesCoalitionDissolution, true);
});

test('formatDiplomaticNewsItem maps DB log rows to DiplomaticNews card shape', () => {
  const item = formatDiplomaticNewsItem({
    id: 99,
    eventType: 'alliance_created',
    allianceType: 'union',
    allianceId: 5,
    allianceName: 'Boreal Union',
    factionA: 1,
    factionB: 1,
    tagA: 'BOR',
    nameA: 'Boreal Republic',
    terms: JSON.stringify(['Mutual defense']),
    createdAt: '2026-11-28T12:00:00.000Z',
  });
  assert.equal(item.type, 'union_formed');
  assert.match(item.headline, /Boreal Union/);
  assert.equal(item.factions.length, 1);
  assert.equal(item.terms.length, 1);
});

test('isZoneExpanded detects war zone expansion cleanly', () => {
  const prev = { minX: 100, minY: 100, maxX: 164, maxY: 164 };
  assert.equal(isZoneExpanded(prev, { minX: 100, minY: 100, maxX: 164, maxY: 164 }), false);
  assert.equal(isZoneExpanded(prev, { minX: 100, minY: 100, maxX: 228, maxY: 164 }), true);
  assert.equal(isZoneExpanded(prev, { minX: 68, minY: 100, maxX: 164, maxY: 164 }), true);
});

test('canDrawOnUnionLayer enforces union draw modes without blocking standard members/officers', () => {
  // all_members allows any member even without faction-level drawCoordination
  assert.equal(canDrawOnUnionLayer({
    role: 'member',
    hasFactionDrawPermission: false,
    isFounderFaction: false,
    coordinationDrawMode: 'all_members',
  }), true);

  // officers_only allows officers/leaders/owners or members with drawCoordination
  assert.equal(canDrawOnUnionLayer({
    role: 'member',
    hasFactionDrawPermission: false,
    isFounderFaction: false,
    coordinationDrawMode: 'officers_only',
  }), false);
  assert.equal(canDrawOnUnionLayer({
    role: 'officer',
    hasFactionDrawPermission: false,
    isFounderFaction: false,
    coordinationDrawMode: 'officers_only',
  }), true);
  assert.equal(canDrawOnUnionLayer({
    role: 'member',
    hasFactionDrawPermission: true,
    isFounderFaction: false,
    coordinationDrawMode: 'officers_only',
  }), true);

  // founders_only restricts to founder faction officers/drawers
  assert.equal(canDrawOnUnionLayer({
    role: 'owner',
    hasFactionDrawPermission: true,
    isFounderFaction: false,
    coordinationDrawMode: 'founders_only',
  }), false);
  assert.equal(canDrawOnUnionLayer({
    role: 'leader',
    hasFactionDrawPermission: false,
    isFounderFaction: true,
    coordinationDrawMode: 'founders_only',
  }), true);
  assert.equal(canDrawOnUnionLayer({
    role: 'member',
    hasFactionDrawPermission: false,
    isFounderFaction: true,
    coordinationDrawMode: 'founders_only',
  }), false);
});

test('evaluateNapDecisionAccess strictly allows only target faction to approve pending NAPs', () => {
  // Proposing faction (factionA) can NEVER approve its own outgoing NAP, only cancel
  const proposer = evaluateNapDecisionAccess({
    status: 'pending',
    factionA: 10,
    factionB: 20,
    actorFactionId: 10,
    hasManageNaps: true,
  });
  assert.equal(proposer.isPending, true);
  assert.equal(proposer.isIncoming, false);
  assert.equal(proposer.isOutgoing, true);
  assert.equal(proposer.canApprove, false);
  assert.equal(proposer.canReject, false);
  assert.equal(proposer.canCancel, true);

  // Target faction (factionB) with manageNaps can approve or reject
  const target = evaluateNapDecisionAccess({
    status: 'pending',
    factionA: 10,
    factionB: 20,
    actorFactionId: 20,
    hasManageNaps: true,
  });
  assert.equal(target.isIncoming, true);
  assert.equal(target.isOutgoing, false);
  assert.equal(target.canApprove, true);
  assert.equal(target.canReject, true);
  assert.equal(target.canCancel, false);

  // Target faction member without manageNaps cannot approve
  const targetMember = evaluateNapDecisionAccess({
    status: 'pending',
    factionA: 10,
    factionB: 20,
    actorFactionId: 20,
    hasManageNaps: false,
  });
  assert.equal(targetMember.canApprove, false);
  assert.equal(targetMember.canReject, false);

  // Already active NAP cannot be re-approved
  const active = evaluateNapDecisionAccess({
    status: 'active',
    factionA: 10,
    factionB: 20,
    actorFactionId: 20,
    hasManageNaps: true,
  });
  assert.equal(active.canApprove, false);
  assert.equal(active.canReject, false);
});

test('evaluateWarDeclarationCooldown enforces 1-hour cooldown per declaring faction', () => {
  const now = 1760000000000;

  // No previous war declared -> allowed
  const firstWar = evaluateWarDeclarationCooldown(null, now);
  assert.equal(firstWar.allowed, true);
  assert.equal(firstWar.remainingMs, 0);

  // Declared 15 minutes ago -> blocked with 45m 0s remaining
  const fifteenMinAgo = now - (15 * 60 * 1000);
  const blocked = evaluateWarDeclarationCooldown(fifteenMinAgo, now);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remainingMinutes, 45);
  assert.equal(blocked.remainingSeconds, 0);
  assert.equal(blocked.retryAfterSeconds, 45 * 60);
  assert.match(blocked.message, /once per hour/i);
  assert.match(blocked.message, /45m 0s/);

  // Declared 59m 20s ago -> blocked with 40s remaining
  const almostReady = now - (WAR_DECLARATION_COOLDOWN_MS - 40000);
  const shortWait = evaluateWarDeclarationCooldown(almostReady, now);
  assert.equal(shortWait.allowed, false);
  assert.equal(shortWait.remainingMinutes, 0);
  assert.equal(shortWait.remainingSeconds, 40);
  assert.match(shortWait.message, /40s/);

  // Declared exactly 1 hour ago -> allowed
  const exactHour = evaluateWarDeclarationCooldown(now - WAR_DECLARATION_COOLDOWN_MS, now);
  assert.equal(exactHour.allowed, true);
  assert.equal(exactHour.remainingMs, 0);

  // ISO date string support
  const isoBlocked = evaluateWarDeclarationCooldown(
    new Date(now - 30 * 60 * 1000).toISOString(),
    now,
  );
  assert.equal(isoBlocked.allowed, false);
  assert.equal(isoBlocked.remainingMinutes, 30);
});

test('formatDiplomaticNewsItem preserves NAP content, territory, dates, and nap_rejected status', () => {
  const signed = formatDiplomaticNewsItem({
    id: 401,
    napId: 77,
    eventType: 'nap_approved',
    factionA: 10,
    factionB: 20,
    tagA: 'ALP',
    nameA: 'Alpha',
    tagB: 'BET',
    nameB: 'Beta',
    terms: null,
    napStatus: 'active',
    napTerms: JSON.stringify([{ type: 'border_agreement', description: 'Keep river border clear' }]),
    napTerritory: JSON.stringify({ canvasId: 0, x1: 10, y1: 20, x2: 80, y2: 90, mode: 'rect' }),
    napStartDate: '2026-12-01',
    napEndDate: '2027-01-01',
    createdAt: '2026-12-01T10:00:00.000Z',
  });
  assert.equal(signed.type, 'nap_signed');
  assert.equal(signed.napId, 77);
  assert.equal(signed.napStatus, 'active');
  assert.equal(signed.startDate, '2026-12-01');
  assert.equal(signed.endDate, '2027-01-01');
  assert.equal(signed.territory.x2, 80);
  assert.equal(signed.terms.length, 1);
  assert.equal(signed.terms[0].label, 'Border Agreement');
  assert.match(signed.terms[0].summary, /river border/i);

  const rejected = formatDiplomaticNewsItem({
    id: 402,
    napId: 78,
    eventType: 'nap_rejected',
    factionA: 10,
    factionB: 20,
    tagA: 'ALP',
    nameA: 'Alpha',
    tagB: 'BET',
    nameB: 'Beta',
    napStatus: 'rejected',
    createdAt: '2026-12-02T10:00:00.000Z',
  });
  assert.equal(rejected.type, 'nap_rejected');
  assert.equal(rejected.napId, 78);
  assert.equal(summarizeTreatyTerm({ type: 'protect_area', description: 'North coast' }).label, 'Protected Territory');
});

test('mergeFactionProfileNaps keeps third-party NAPs visible and flags viewer-owned NAPs', () => {
  const viewedProfileNaps = [
    {
      id: 101,
      factionA: 20,
      factionB: 30,
      status: 'active',
      otherFaction: { id: 30, tag: 'GAM', name: 'Gamma' },
      terms: [{ type: 'no_attack', description: 'Peace in north' }],
    },
    {
      id: 102,
      factionA: 10,
      factionB: 20,
      status: 'active',
      otherFaction: { id: 10, tag: 'ALP', name: 'Alpha' },
      terms: [],
    },
  ];
  const viewerNaps = [
    {
      id: 102,
      factionA: 10,
      factionB: 20,
      status: 'active',
      otherFaction: { id: 20, tag: 'BET', name: 'Beta' },
      terms: [{ type: 'custom', description: 'Shared border' }],
      incoming: false,
    },
    {
      id: 103,
      factionA: 10,
      factionB: 20,
      status: 'pending',
      otherFaction: { id: 20, tag: 'BET', name: 'Beta' },
      incoming: false,
    },
    {
      id: 104,
      factionA: 10,
      factionB: 99,
      status: 'active',
      otherFaction: { id: 99, tag: 'OTH', name: 'Other' },
    },
  ];

  // Viewer is faction 10 viewing faction 20's profile:
  // Must keep faction 20's third-party NAP #101 (with Gamma), plus #102 & pending #103, and exclude #104
  const merged = mergeFactionProfileNaps(viewedProfileNaps, viewerNaps, 20, 10);
  assert.deepEqual(merged.map((n) => n.id), [102, 101, 103]);

  const thirdParty = merged.find((n) => n.id === 101);
  assert.equal(thirdParty.isOwnFactionParty, false);

  const sharedActive = merged.find((n) => n.id === 102);
  assert.equal(sharedActive.isOwnFactionParty, true);
  assert.equal(sharedActive.otherFaction.tag, 'ALP');
  assert.equal(sharedActive.terms.length, 1);

  const sharedPending = merged.find((n) => n.id === 103);
  assert.equal(sharedPending.isOwnFactionParty, true);
  assert.equal(sharedPending.status, 'pending');
});

test('resolveNapTerms provides default standard NAP clause when optional terms are omitted', () => {
  const fromEmpty = resolveNapTerms([]);
  assert.equal(fromEmpty.length, 1);
  assert.equal(fromEmpty[0].type, 'no_attack');
  assert.match(fromEmpty[0].description, /non-aggression/i);

  const fromNull = resolveNapTerms(null);
  assert.equal(fromNull.length, 1);
  assert.equal(fromNull[0].type, 'no_attack');

  const explicit = resolveNapTerms([{ type: 'cease_activity', description: 'Stop painting in zone' }]);
  assert.equal(explicit.length, 1);
  assert.equal(explicit[0].type, 'cease_activity');
});

test('isNapDiplomaticNewsItem matches all NAP events even without optional clauses', () => {
  assert.equal(isNapDiplomaticNewsItem({ type: 'nap_signed' }), true);
  assert.equal(isNapDiplomaticNewsItem({ type: 'nap_proposed' }), true);
  assert.equal(isNapDiplomaticNewsItem({ type: 'nap_rejected' }), true);
  assert.equal(isNapDiplomaticNewsItem({ type: 'nap_terminated' }), true);
  assert.equal(isNapDiplomaticNewsItem({ eventType: 'nap_approved' }), true);
  assert.equal(isNapDiplomaticNewsItem({ napId: 42, type: 'custom' }), true);
  assert.equal(isNapDiplomaticNewsItem({ type: 'war_declared' }), false);
});

test('extractNapTerritoryZones and computeNapMapViewport frame protected zones for WebP preview', () => {
  const territory = {
    canvasId: 12,
    proposerZone: {
      canvasId: 12,
      mode: 'polygon',
      x1: -200,
      y1: -100,
      x2: 50,
      y2: 120,
      polygon: [[-200, -100], [50, -100], [50, 120], [-200, 120]],
    },
    targetZone: {
      canvasId: 12,
      mode: 'rect',
      x1: 80,
      y1: -60,
      x2: 240,
      y2: 90,
    },
    ceaseActivityZone: {
      canvasId: 12,
      mode: 'rect',
      x1: 40,
      y1: -30,
      x2: 90,
      y2: 40,
    },
    ceaseActivityParty: 'both',
  };

  const zones = extractNapTerritoryZones(territory, '[ALP] Alpha', '[BET] Beta');
  assert.equal(zones.length, 3);
  assert.equal(zones[0].key, 'proposer');
  assert.equal(zones[1].key, 'target');
  assert.equal(zones[2].key, 'cease');
  assert.equal(zones[2].dashed, true);

  const viewport = computeNapMapViewport(zones, 16384, 520, 280);
  assert.ok(viewport);
  assert.ok(viewport.viewMinX <= -200);
  assert.ok(viewport.viewMaxX >= 240);
  assert.ok(viewport.viewMinY <= -100);
  assert.ok(viewport.viewMaxY >= 120);
  assert.ok(viewport.tiles.length >= 1 && viewport.tiles.length <= 24);
  assert.equal(computeNapMapViewport([], 65536), null);
});

test('formatDiplomaticNewsItem maps 3-day inactivity auto-ended wars to war_ended without NAP', () => {
  const victory = formatDiplomaticNewsItem({
    id: 901,
    eventType: 'peace_treaty',
    factionA: 10,
    factionB: 20,
    tagA: 'ALP',
    nameA: 'Alpha',
    tagB: 'BET',
    nameB: 'Beta',
    terms: JSON.stringify({
      autoEnded: true,
      reason: 'inactivity_3_days',
      inactivityDays: 3,
      noNap: true,
      isDraw: false,
      winnerSide: 'defender',
      winnerFactionId: 20,
      loserFactionId: 10,
      attackerPixels: 340,
      defenderPixels: 1290,
      terms: [],
      notes: '',
    }),
    createdAt: '2026-12-19T12:00:00.000Z',
  });

  assert.equal(victory.type, 'war_ended');
  assert.equal(isNapDiplomaticNewsItem(victory), false);
  assert.match(victory.headline, /\[BET\] Beta won the war against \[ALP\] Alpha/);
  assert.match(victory.summary, /3 days of inactivity/i);
  assert.match(victory.summary, /No NAP/i);
  assert.ok(victory.autoWarEnd);
  assert.equal(victory.autoWarEnd.winnerFactionId, 20);
  assert.equal(victory.autoWarEnd.noNap, true);

  const draw = formatDiplomaticNewsItem({
    id: 902,
    eventType: 'peace_treaty',
    factionA: 10,
    factionB: 20,
    tagA: 'ALP',
    nameA: 'Alpha',
    tagB: 'BET',
    nameB: 'Beta',
    terms: JSON.stringify({
      autoEnded: true,
      reason: 'inactivity_3_days',
      inactivityDays: 3,
      noNap: true,
      isDraw: true,
      winnerSide: null,
      attackerPixels: 0,
      defenderPixels: 0,
    }),
    createdAt: '2026-12-19T12:00:00.000Z',
  });

  assert.equal(draw.type, 'war_ended');
  assert.match(draw.headline, /ended in a draw/i);
  assert.match(draw.summary, /No NAP/i);
  assert.equal(draw.autoWarEnd.isDraw, true);

  const manualPeace = formatDiplomaticNewsItem({
    id: 903,
    eventType: 'peace_treaty',
    factionA: 10,
    factionB: 20,
    tagA: 'ALP',
    nameA: 'Alpha',
    tagB: 'BET',
    nameB: 'Beta',
    terms: JSON.stringify({ terms: [], notes: 'Mutual peace' }),
    createdAt: '2026-12-19T12:00:00.000Z',
  });

  assert.equal(manualPeace.type, 'peace_signed');
  assert.equal(manualPeace.autoWarEnd, null);
});

test('NAP activation war-resolution helpers handle symmetric pairs and conflicting wars', async () => {
  const {
    isSameFactionPair,
    shouldEndWarOnNapActivation,
    extractPeaceFocusCoords,
    findActiveWarsConflictingWithNaps,
  } = await import('./diplomacyRules.js');

  assert.equal(isSameFactionPair(10, 20, 20, 10), true);
  assert.equal(isSameFactionPair(10, 20, 10, 20), true);
  assert.equal(isSameFactionPair(10, 20, 10, 30), false);
  assert.equal(shouldEndWarOnNapActivation('war_declared'), true);
  assert.equal(shouldEndWarOnNapActivation('peace_treaty'), false);
  assert.equal(shouldEndWarOnNapActivation('nap_approved'), false);

  assert.deepEqual(
    extractPeaceFocusCoords({
      canvasId: 0,
      proposerZone: { canvasId: 0, x1: 100, y1: -200, x2: 200, y2: -100 },
    }),
    { canvasId: 0, x: 150, y: -150 },
  );
  assert.equal(extractPeaceFocusCoords(null), null);

  const now = Date.parse('2026-12-26T00:00:00.000Z');
  const conflicts = findActiveWarsConflictingWithNaps(
    [
      { id: 1, factionA: 10, factionB: 20 },
      { id: 2, factionA: 30, factionB: 40 },
    ],
    [
      { id: 9, factionA: 20, factionB: 10, status: 'active', startDate: '2026-12-20T00:00:00.000Z', endDate: '2026-12-30T00:00:00.000Z' },
      { id: 10, factionA: 30, factionB: 40, status: 'active', endDate: '2026-12-01T00:00:00.000Z' },
    ],
    now,
  );
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].war.id, 1);
  assert.equal(conflicts[0].nap.id, 9);
});

test('hasActiveNapBetween detects active unexpired NAPs symmetrically and ignores inactive ones', async () => {
  const { hasActiveNapBetween } = await import('./diplomacyRules.js');
  const now = Date.parse('2026-12-26T00:00:00.000Z');
  const naps = [
    {
      id: 1,
      factionA: 10,
      factionB: 20,
      status: 'active',
      startDate: '2026-12-20T00:00:00.000Z',
      endDate: '2026-12-30T00:00:00.000Z',
    },
    {
      id: 2,
      factionA: 10,
      factionB: 30,
      status: 'pending',
    },
    {
      id: 3,
      factionA: 10,
      factionB: 40,
      status: 'active',
      endDate: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 4,
      factionA: 10,
      factionB: 50,
      status: 'active',
      startDate: '2026-12-28T00:00:00.000Z',
    },
    {
      id: 5,
      factionA: 10,
      factionB: 60,
      status: 'terminated',
    },
  ];
  assert.equal(hasActiveNapBetween(10, 20, naps, now), true);
  assert.equal(hasActiveNapBetween(20, 10, naps, now), true);
  assert.equal(hasActiveNapBetween(10, 30, naps, now), false);
  assert.equal(hasActiveNapBetween(10, 40, naps, now), false);
  assert.equal(hasActiveNapBetween(10, 50, naps, now), false);
  assert.equal(hasActiveNapBetween(10, 60, naps, now), false);
  assert.equal(hasActiveNapBetween(10, 10, naps, now), false);
  assert.equal(hasActiveNapBetween(null, 20, naps, now), false);
});





