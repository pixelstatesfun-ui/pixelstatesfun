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
  // Emperor filled 15m stack -> VIP expires -> normal stack is 5m
  const res = reconcileVipCooldownState({
    vipTier: 0,
    idCdMs: 15 * MIN,
    ipCdMs: 15 * MIN,
    existingDebtMs: 0,
    targetCdsMs: 5 * MIN,
  });

  assert.equal(res.action, 'park');
  assert.equal(res.changed, true);
  assert.equal(res.updateId, true);
  assert.equal(res.updateIp, true);
  assert.equal(res.nextCdMs, 5 * MIN);
  assert.equal(res.nextDebtMs, 10 * MIN);
});

test('parking is idempotent when idCd was trimmed during sweep and ipCd is trimmed on next draw', () => {
  // Step 1: expireVipTiers sweep trims idCd without knowing ipCd
  const sweep = reconcileVipCooldownState({
    vipTier: 0,
    idCdMs: 15 * MIN,
    ipCdMs: 0,
    existingDebtMs: 0,
    targetCdsMs: 5 * MIN,
  });
  assert.equal(sweep.action, 'park');
  assert.equal(sweep.nextCdMs, 5 * MIN);
  assert.equal(sweep.nextDebtMs, 10 * MIN);

  // Step 2: 2 seconds later user clicks on canvas where ipCd was still 14m58s
  const draw = reconcileVipCooldownState({
    vipTier: 0,
    idCdMs: 5 * MIN - 2000,
    ipCdMs: 15 * MIN - 2000,
    existingDebtMs: 10 * MIN - 2000,
    targetCdsMs: 5 * MIN,
  });
  assert.equal(draw.action, 'park');
  assert.equal(draw.updateIp, true);
  assert.equal(draw.nextCdMs, 5 * MIN);
  // Must NOT double-count debt (should be 10m - 2s, not 20m!)
  assert.equal(draw.nextDebtMs, 10 * MIN - 2000);
});

test('non-VIP user sharing an IP with an active VIP user cannot wipe the VIP IP cooldown', () => {
  // Non-VIP Account B has idCd = 0 and debt = 0, while shared IP has 14m from VIP Account A
  const res = computeCooldownParking({
    idCdMs: 0,
    ipCdMs: 14 * MIN,
    existingDebtMs: 0,
    targetCdsMs: 5 * MIN,
  });
  assert.equal(res.changed, false);
  assert.equal(res.trimIp, false);
  assert.equal(res.nextDebtMs, 0);
});

test('re-buying VIP before parked debt expires restores remaining debt onto active cooldown', () => {
  // 10 seconds after Emperor expired: active cd = 4m50s, parked debt = 9m50s
  // Player buys Emperor (15m cap) again -> restores full 9m50s (total 14m40s, debt cleared)
  const res = reconcileVipCooldownState({
    vipTier: 3,
    idCdMs: 5 * MIN - 10_000,
    ipCdMs: 5 * MIN - 10_000,
    existingDebtMs: 10 * MIN - 10_000,
    targetCdsMs: 15 * MIN,
  });

  assert.equal(res.action, 'restore');
  assert.equal(res.changed, true);
  assert.equal(res.nextCdMs, 15 * MIN - 20_000);
  assert.equal(res.nextDebtMs, 0);
  assert.equal(res.deltaMs, 10 * MIN - 10_000);
});

test('buying a lower VIP tier restores up to new cap and keeps overflow debt parked for later upgrade', () => {
  // Emperor expired (5m active cd, 9m parked debt). Player buys Prince (6m cap).
  const princeRestore = reconcileVipCooldownState({
    vipTier: 1,
    idCdMs: 5 * MIN,
    ipCdMs: 5 * MIN,
    existingDebtMs: 9 * MIN,
    targetCdsMs: 6 * MIN,
  });

  assert.equal(princeRestore.action, 'restore');
  assert.equal(princeRestore.nextCdMs, 6 * MIN);
  assert.equal(princeRestore.nextDebtMs, 8 * MIN);

  // 1 minute later player upgrades to Emperor (15m cap): active cd = 5m, debt = 7m -> restores 7m (12m)
  const emperorUpgrade = computeCooldownDebtRestore({
    idCdMs: 5 * MIN,
    ipCdMs: 5 * MIN,
    existingDebtMs: 7 * MIN,
    targetCdsMs: 15 * MIN,
  });

  assert.equal(emperorUpgrade.changed, true);
  assert.equal(emperorUpgrade.nextCdMs, 12 * MIN);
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

test('multi-IP reconciliation trims every active IP to normal stack without double-counting debt', () => {
  // Player kept Emperor stack at 14m30s across two online IPs when Market VIP expired
  const passIp1 = reconcileVipCooldownState({
    vipTier: 0,
    idCdMs: 14.5 * MIN,
    ipCdMs: 14.5 * MIN,
    existingDebtMs: 0,
    targetCdsMs: 5 * MIN,
  });
  assert.equal(passIp1.action, 'park');
  assert.equal(passIp1.updateId, true);
  assert.equal(passIp1.updateIp, true);
  assert.equal(passIp1.nextCdMs, 5 * MIN);
  assert.equal(passIp1.nextDebtMs, 9.5 * MIN);

  // Second IP in the same reconciliation pass still had 14m30s
  const passIp2 = reconcileVipCooldownState({
    vipTier: 0,
    idCdMs: passIp1.nextCdMs,
    ipCdMs: 14.5 * MIN,
    existingDebtMs: passIp1.nextDebtMs,
    targetCdsMs: 5 * MIN,
  });
  assert.equal(passIp2.action, 'park');
  assert.equal(passIp2.updateIp, true);
  assert.equal(passIp2.nextCdMs, 5 * MIN);
  assert.equal(passIp2.nextDebtMs, 9.5 * MIN);

  // Next draw immediately after expiry (stack still near 5m, never dropped to 0):
  // live vipTier is 0, so parked debt is NOT restored and active cooldown stays <= 5m
  const nextDraw = reconcileVipCooldownState({
    vipTier: 0,
    idCdMs: 5 * MIN - 2000,
    ipCdMs: 5 * MIN - 2000,
    existingDebtMs: 9.5 * MIN - 2000,
    targetCdsMs: 5 * MIN,
  });
  assert.equal(nextDraw.action, 'noop');
  assert.equal(nextDraw.changed, false);
});

