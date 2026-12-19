import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AUTO_WAR_END_REASON_INACTIVITY,
  WAR_INACTIVITY_DAYS,
  WAR_INACTIVITY_TIMEOUT_MS,
  buildAutoWarEndPayload,
  evaluateWarInactivity,
  formatInactivityRemaining,
  isAutoEndedWarPayload,
  parseAutoWarEndMetadata,
} from './warInactivityRules.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

test('WAR_INACTIVITY_TIMEOUT_MS is exactly 3 days (72 hours)', () => {
  assert.equal(WAR_INACTIVITY_DAYS, 3);
  assert.equal(WAR_INACTIVITY_TIMEOUT_MS, 72 * HOUR_MS);
});

test('war under 3 days old with no activity stays active with accurate remaining time', () => {
  const t0 = Date.UTC(2026, 5, 1, 12, 0, 0);
  const now = t0 + 50 * HOUR_MS;
  const res = evaluateWarInactivity({
    warCreatedAt: t0,
    lastActivityAt: null,
    now,
    attackerPixels: 0,
    defenderPixels: 0,
    factionA: 10,
    factionB: 20,
  });

  assert.equal(res.shouldEnd, false);
  assert.equal(res.inactiveDurationMs, 50 * HOUR_MS);
  assert.equal(res.remainingMs, 22 * HOUR_MS);
  assert.equal(res.createsNap, false);
});

test('war with zero activity from either side for 3 full days ends in a draw with no NAP', () => {
  const t0 = Date.UTC(2026, 5, 1, 12, 0, 0);
  const now = t0 + 3 * DAY_MS;
  const res = evaluateWarInactivity({
    warCreatedAt: t0,
    lastActivityAt: null,
    now,
    attackerPixels: 0,
    defenderPixels: 0,
    factionA: 10,
    factionB: 20,
  });

  assert.equal(res.shouldEnd, true);
  assert.equal(res.remainingMs, 0);
  assert.equal(res.outcome, 'draw');
  assert.equal(res.isDraw, true);
  assert.equal(res.winnerSide, null);
  assert.equal(res.winnerFactionId, null);
  assert.equal(res.loserFactionId, null);
  assert.equal(res.createsNap, false);
});

test('activity on day 2 resets the 3-day inactivity clock', () => {
  const t0 = Date.UTC(2026, 5, 1, 0, 0, 0);
  const lastActivity = t0 + 2 * DAY_MS;
  const dayFour = t0 + 4 * DAY_MS; // 48h since last activity

  const res = evaluateWarInactivity({
    warCreatedAt: t0,
    lastActivityAt: lastActivity,
    now: dayFour,
    attackerPixels: 450,
    defenderPixels: 120,
    factionA: 10,
    factionB: 20,
  });

  assert.equal(res.shouldEnd, false);
  assert.equal(res.effectiveLastActivityMs, lastActivity);
  assert.equal(res.inactiveDurationMs, 2 * DAY_MS);
  assert.equal(res.remainingMs, 1 * DAY_MS);
  assert.equal(res.outcome, 'attacker_win');
  assert.equal(res.createsNap, false);
});

test('attacker ahead after 3 days of inactivity wins the war with no NAP', () => {
  const t0 = Date.UTC(2026, 5, 1, 0, 0, 0);
  const lastActivity = t0 + 10 * HOUR_MS;
  const now = lastActivity + 72 * HOUR_MS + 1000;

  const res = evaluateWarInactivity({
    warCreatedAt: t0,
    lastActivityAt: lastActivity,
    now,
    attackerPixels: 1420,
    defenderPixels: 890,
    factionA: 101,
    factionB: 202,
  });

  assert.equal(res.shouldEnd, true);
  assert.equal(res.outcome, 'attacker_win');
  assert.equal(res.isDraw, false);
  assert.equal(res.winnerSide, 'attacker');
  assert.equal(res.winnerFactionId, 101);
  assert.equal(res.loserFactionId, 202);
  assert.equal(res.attackerPixels, 1420);
  assert.equal(res.defenderPixels, 890);
  assert.equal(res.createsNap, false);
});

test('defender ahead after 3 days of inactivity wins the war with no NAP', () => {
  const t0 = Date.UTC(2026, 5, 1, 0, 0, 0);
  const lastActivity = t0 + 18 * HOUR_MS;
  const now = lastActivity + 75 * HOUR_MS;

  const res = evaluateWarInactivity({
    warCreatedAt: t0,
    lastActivityAt: lastActivity,
    now,
    attackerPixels: 310,
    defenderPixels: 975,
    factionA: 101,
    factionB: 202,
  });

  assert.equal(res.shouldEnd, true);
  assert.equal(res.outcome, 'defender_win');
  assert.equal(res.isDraw, false);
  assert.equal(res.winnerSide, 'defender');
  assert.equal(res.winnerFactionId, 202);
  assert.equal(res.loserFactionId, 101);
  assert.equal(res.createsNap, false);
});

test('tied non-zero score after 3 days of inactivity ends as a draw with no NAP', () => {
  const t0 = Date.UTC(2026, 5, 1, 0, 0, 0);
  const lastActivity = t0 + 6 * HOUR_MS;
  const now = lastActivity + 72 * HOUR_MS;

  const res = evaluateWarInactivity({
    warCreatedAt: t0,
    lastActivityAt: lastActivity,
    now,
    attackerPixels: 600,
    defenderPixels: 600,
    factionA: 5,
    factionB: 6,
  });

  assert.equal(res.shouldEnd, true);
  assert.equal(res.outcome, 'draw');
  assert.equal(res.isDraw, true);
  assert.equal(res.winnerFactionId, null);
  assert.equal(res.loserFactionId, null);
  assert.equal(res.createsNap, false);
});

test('stale lastActivityAt earlier than warCreatedAt safely uses warCreatedAt', () => {
  const t0 = Date.UTC(2026, 5, 10, 0, 0, 0);
  const stale = t0 - 5 * DAY_MS;
  const now = t0 + 2 * DAY_MS;

  const res = evaluateWarInactivity({
    warCreatedAt: t0,
    lastActivityAt: stale,
    now,
    attackerPixels: 50,
    defenderPixels: 10,
    factionA: 1,
    factionB: 2,
  });

  assert.equal(res.effectiveLastActivityMs, t0);
  assert.equal(res.shouldEnd, false);
  assert.equal(res.remainingMs, 1 * DAY_MS);
});

test('buildAutoWarEndPayload and parseAutoWarEndMetadata round-trip cleanly and reject regular peace treaties', () => {
  const t0 = Date.UTC(2026, 5, 1, 0, 0, 0);
  const evaluation = evaluateWarInactivity({
    warCreatedAt: t0,
    lastActivityAt: t0 + DAY_MS,
    now: t0 + 4 * DAY_MS,
    attackerPixels: 2500,
    defenderPixels: 1200,
    factionA: 11,
    factionB: 22,
  });

  const payload = buildAutoWarEndPayload({
    warLogId: 777,
    evaluation,
    factionAInfo: { tag: 'RED', name: 'Red Republic' },
    factionBInfo: { tag: 'BLU', name: 'Blue Empire' },
  });

  const serialized = JSON.stringify(payload);
  assert.equal(isAutoEndedWarPayload(serialized), true);

  const parsed = parseAutoWarEndMetadata(serialized);
  assert.ok(parsed);
  assert.equal(parsed.autoEnded, true);
  assert.equal(parsed.reason, AUTO_WAR_END_REASON_INACTIVITY);
  assert.equal(parsed.noNap, true);
  assert.equal(parsed.isDraw, false);
  assert.equal(parsed.winnerSide, 'attacker');
  assert.equal(parsed.winnerFactionId, 11);
  assert.equal(parsed.winnerTag, 'RED');
  assert.equal(parsed.winnerName, 'Red Republic');
  assert.equal(parsed.loserFactionId, 22);
  assert.equal(parsed.loserTag, 'BLU');
  assert.equal(parsed.loserName, 'Blue Empire');
  assert.equal(parsed.attackerPixels, 2500);
  assert.equal(parsed.defenderPixels, 1200);
  assert.equal(parsed.warLogId, 777);

  // Regular manual peace treaties must NOT be mistaken for auto-ended wars
  assert.equal(isAutoEndedWarPayload(JSON.stringify({ terms: [], notes: 'Signed peace' })), false);
  assert.equal(parseAutoWarEndMetadata(JSON.stringify([{ type: 'custom', description: 'Peace' }])), null);
  assert.equal(parseAutoWarEndMetadata(null), null);
});

test('formatInactivityRemaining produces compact readable durations', () => {
  assert.equal(formatInactivityRemaining(3 * DAY_MS), '3d');
  assert.equal(formatInactivityRemaining(2 * DAY_MS + 5 * HOUR_MS), '2d 5h');
  assert.equal(formatInactivityRemaining(6 * HOUR_MS + 30 * 60 * 1000), '6h 30m');
  assert.equal(formatInactivityRemaining(45 * 1000), '1m');
  assert.equal(formatInactivityRemaining(0), '0m');
});
