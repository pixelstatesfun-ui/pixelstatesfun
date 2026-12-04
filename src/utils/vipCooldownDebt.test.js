import test from 'node:test';
import assert from 'node:assert/strict';

import {
  clampBrushSizeForVip,
  computeCooldownParking,
  computeCooldownDebtRestore,
  reconcileVipCooldownState,
} from './vipCooldownDebt.js';

const MIN = 60 * 1000;

test('clampBrushSizeForVip keeps allowed sizes and downgrades expired VIP brushes cleanly', () => {
  // Non-VIP / Prince max is 5x5
  assert.equal(clampBrushSizeForVip(1, 0), 1);
  assert.equal(clampBrushSizeForVip(3, 0), 3);
  assert.equal(clampBrushSizeForVip(5, 0), 5);
  assert.equal(clampBrushSizeForVip(7, 0), 5);
  assert.equal(clampBrushSizeForVip(9, 0), 5);
  assert.equal(clampBrushSizeForVip(10, 0), 5);
  assert.equal(clampBrushSizeForVip(10, 1), 5);

  // King max is 7x7
  assert.equal(clampBrushSizeForVip(7, 2), 7);
  assert.equal(clampBrushSizeForVip(9, 2), 7);
  assert.equal(clampBrushSizeForVip(10, 2), 7);

  // Emperor allows up to 10x10
  assert.equal(clampBrushSizeForVip(9, 3), 9);
  assert.equal(clampBrushSizeForVip(10, 3), 10);

  // When VIP feature is disabled, even Emperor clamps to 5x5
  assert.equal(clampBrushSizeForVip(10, 3, false), 5);

  // Invalid sizes fall back to 1
  assert.equal(clampBrushSizeForVip(0, 3), 1);
  assert.equal(clampBrushSizeForVip(6, 3), 1);
  assert.equal(clampBrushSizeForVip(99, 3), 1);
});

test('VIP expiration parks excess cooldown above normal stack into background debt', () => {
  // Emperor filled 20m stack -> VIP expires -> normal stack is 5m
  const res = reconcileVipCooldownState({
    vipTier: 0,
    idCdMs: 20 * MIN,
    ipCdMs: 20 * MIN,
    existingDebtMs: 0,
    targetCdsMs: 5 * MIN,
  });

  assert.equal(res.action, 'park');
  assert.equal(res.changed, true);
  assert.equal(res.updateId, true);
  assert.equal(res.updateIp, true);
  assert.equal(res.nextCdMs, 5 * MIN);
  assert.equal(res.nextDebtMs, 15 * MIN);
});

test('parking is idempotent when idCd was trimmed during sweep and ipCd is trimmed on next draw', () => {
  // Step 1: expireVipTiers sweep trims idCd without knowing ipCd
  const sweep = reconcileVipCooldownState({
    vipTier: 0,
    idCdMs: 20 * MIN,
    ipCdMs: 0,
    existingDebtMs: 0,
    targetCdsMs: 5 * MIN,
  });
  assert.equal(sweep.action, 'park');
  assert.equal(sweep.nextCdMs, 5 * MIN);
  assert.equal(sweep.nextDebtMs, 15 * MIN);

  // Step 2: 2 seconds later user clicks on canvas where ipCd was still 19m58s
  const draw = reconcileVipCooldownState({
    vipTier: 0,
    idCdMs: 5 * MIN - 2000,
    ipCdMs: 20 * MIN - 2000,
    existingDebtMs: 15 * MIN - 2000,
    targetCdsMs: 5 * MIN,
  });
  assert.equal(draw.action, 'park');
  assert.equal(draw.updateIp, true);
  assert.equal(draw.nextCdMs, 5 * MIN);
  // Must NOT double-count debt (should be 15m - 2s, not 30m!)
  assert.equal(draw.nextDebtMs, 15 * MIN - 2000);
});

test('non-VIP user sharing an IP with an active VIP user cannot wipe the VIP IP cooldown', () => {
  // Non-VIP Account B has idCd = 0 and debt = 0, while shared IP has 18m from VIP Account A
  const res = computeCooldownParking({
    idCdMs: 0,
    ipCdMs: 18 * MIN,
    existingDebtMs: 0,
    targetCdsMs: 5 * MIN,
  });
  assert.equal(res.changed, false);
  assert.equal(res.trimIp, false);
  assert.equal(res.nextDebtMs, 0);
});

test('re-buying VIP before parked debt expires restores remaining debt onto active cooldown', () => {
  // 10 seconds after Emperor expired: active cd = 4m50s, parked debt = 14m50s
  // Player buys Emperor (20m cap) again -> restores full 14m50s (total 19m40s, debt cleared)
  const res = reconcileVipCooldownState({
    vipTier: 3,
    idCdMs: 5 * MIN - 10_000,
    ipCdMs: 5 * MIN - 10_000,
    existingDebtMs: 15 * MIN - 10_000,
    targetCdsMs: 20 * MIN,
  });

  assert.equal(res.action, 'restore');
  assert.equal(res.changed, true);
  assert.equal(res.nextCdMs, 20 * MIN - 20_000);
  assert.equal(res.nextDebtMs, 0);
  assert.equal(res.deltaMs, 15 * MIN - 10_000);
});

test('buying a lower VIP tier restores up to new cap and keeps overflow debt parked for later upgrade', () => {
  // Emperor expired (5m active cd, 14m parked debt). Player buys Prince (10m cap).
  const princeRestore = reconcileVipCooldownState({
    vipTier: 1,
    idCdMs: 5 * MIN,
    ipCdMs: 5 * MIN,
    existingDebtMs: 14 * MIN,
    targetCdsMs: 10 * MIN,
  });

  assert.equal(princeRestore.action, 'restore');
  assert.equal(princeRestore.nextCdMs, 10 * MIN);
  assert.equal(princeRestore.nextDebtMs, 9 * MIN);

  // 1 minute later player upgrades to Emperor (20m cap): active cd = 9m, debt = 8m -> restores 8m (17m)
  const emperorUpgrade = computeCooldownDebtRestore({
    idCdMs: 9 * MIN,
    ipCdMs: 9 * MIN,
    existingDebtMs: 8 * MIN,
    targetCdsMs: 20 * MIN,
  });

  assert.equal(emperorUpgrade.changed, true);
  assert.equal(emperorUpgrade.nextCdMs, 17 * MIN);
  assert.equal(emperorUpgrade.nextDebtMs, 0);
});

test('normal active cooldown within cap with zero debt is a fast no-op', () => {
  const res = reconcileVipCooldownState({
    vipTier: 0,
    idCdMs: 2 * MIN,
    ipCdMs: 2 * MIN,
    existingDebtMs: 0,
    targetCdsMs: 5 * MIN,
  });
  assert.equal(res.action, 'noop');
  assert.equal(res.changed, false);
});
