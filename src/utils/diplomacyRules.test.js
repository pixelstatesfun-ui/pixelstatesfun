import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAllianceType,
  normalizeAllianceTag,
  canFactionJoinOrCreateAlliance,
  normalizeTerritoryPayload,
  normalizeTreatyTerms,
  formatDiplomaticNewsItem,
  isZoneExpanded,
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
