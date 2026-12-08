import test from 'node:test';
import assert from 'node:assert/strict';

import { CHEST_DEFINITIONS, rollChestDrop } from './inventoryAndChests.js';
import {
  SYSTEM_SINK_KINDS,
  SYSTEM_TREASURY_ADMIN_UID,
  getChestMinimumTreasuryRequirement,
  getDropTreasuryCost,
  isSystemSinkKind,
  isSystemTreasuryAdmin,
  resolveTreasuryFundedChestDrop,
  shouldRouteDebitToSystemTreasury,
  validateSystemTreasuryWithdrawal,
} from './systemTreasury.js';

test('System sink kinds include all shop, faction, and union system spends and exclude P2P transfers', () => {
  const expectedSinks = [
    'shop_item_purchase',
    'vip_shop_purchase',
    'faction_create',
    'union_create',
    'war_declare',
    'union_war_approval',
  ];
  for (const kind of expectedSinks) {
    assert.equal(SYSTEM_SINK_KINDS.has(kind), true, `${kind} should be a system sink`);
    assert.equal(isSystemSinkKind(kind), true);
    assert.equal(shouldRouteDebitToSystemTreasury(kind), true);
  }

  const peerTransfers = [
    'marketplace_buy',
    'donation_out',
    'leader_seize',
    'union_leader_seize',
    'tribute_out',
    'union_dues_out',
  ];
  for (const kind of peerTransfers) {
    assert.equal(isSystemSinkKind(kind), false, `${kind} must NOT route to system treasury`);
    assert.equal(shouldRouteDebitToSystemTreasury(kind), false);
  }

  // Explicit options override defaults
  assert.equal(shouldRouteDebitToSystemTreasury('custom_fee', { toSystemTreasury: true }), true);
  assert.equal(shouldRouteDebitToSystemTreasury('shop_item_purchase', { toSystemTreasury: false }), false);
});

test('Minimum treasury requirements match each chest cheapest positive drop', () => {
  assert.equal(getChestMinimumTreasuryRequirement('chest_broken'), 30);
  assert.equal(getChestMinimumTreasuryRequirement('chest_old_bundle'), 30);
  assert.equal(getChestMinimumTreasuryRequirement('chest_treasure'), 65);
});

test('Full treasury produces identical drop outcomes to standard rollChestDrop and deducts drop value', () => {
  const sampleRolls = [0, 19, 20, 119, 500, 1500, 3500, 7500, 9999];
  for (const chestId of Object.keys(CHEST_DEFINITIONS)) {
    for (const r of sampleRolls) {
      const standard = rollChestDrop(chestId, () => r);
      const funded = resolveTreasuryFundedChestDrop({
        chestId,
        treasuryBalance: 5000,
        randomIntFn: () => r,
      });
      assert.equal(funded.ok, true);
      assert.equal(funded.filteredByTreasury, false);
      assert.equal(funded.drop.id, standard.id);
      assert.equal(funded.payoutCost, getDropTreasuryCost(standard));
      assert.equal(funded.remainingTreasuryBalance, 5000 - funded.payoutCost);
    }
  }
});

test('Broken Chest empty (nothing) drop draws 0 from System Treasury', () => {
  const res = resolveTreasuryFundedChestDrop({
    chestId: 'chest_broken',
    treasuryBalance: 40,
    randomIntFn: (max) => max - 1,
  });
  assert.equal(res.ok, true);
  assert.equal(res.drop.rewardType, 'nothing');
  assert.equal(res.payoutCost, 0);
  assert.equal(res.remainingTreasuryBalance, 40);
});

test('Partial treasury excludes unaffordable high-value drops and never goes negative', () => {
  // With 100 coins, Treasure Chest can only fund 1h PrinceVIP (65) and 1h KingVIP (100)
  const first = resolveTreasuryFundedChestDrop({
    chestId: 'chest_treasure',
    treasuryBalance: 100,
    randomIntFn: () => 0,
  });
  assert.equal(first.ok, true);
  assert.equal(first.filteredByTreasury, true);
  assert.equal(first.eligibleDropCount, 2);
  assert.equal(first.drop.id, 'vip_king');
  assert.equal(first.payoutCost, 100);
  assert.equal(first.remainingTreasuryBalance, 0);

  const last = resolveTreasuryFundedChestDrop({
    chestId: 'chest_treasure',
    treasuryBalance: 100,
    randomIntFn: (max) => max - 1,
  });
  assert.equal(last.ok, true);
  assert.equal(last.drop.id, 'vip_prince');
  assert.equal(last.payoutCost, 65);
  assert.equal(last.remainingTreasuryBalance, 35);
});

test('Depleted treasury refuses opening so player does not lose chest or force negative balance', () => {
  const brokenDepleted = resolveTreasuryFundedChestDrop({
    chestId: 'chest_broken',
    treasuryBalance: 29,
    randomIntFn: () => 0,
  });
  assert.equal(brokenDepleted.ok, false);
  assert.equal(brokenDepleted.reason, 'INSUFFICIENT_TREASURY');
  assert.equal(brokenDepleted.minRequired, 30);
  assert.equal(brokenDepleted.remainingTreasuryBalance, 29);

  const treasureDepleted = resolveTreasuryFundedChestDrop({
    chestId: 'chest_treasure',
    treasuryBalance: 64,
    randomIntFn: () => 0,
  });
  assert.equal(treasureDepleted.ok, false);
  assert.equal(treasureDepleted.reason, 'INSUFFICIENT_TREASURY');
  assert.equal(treasureDepleted.minRequired, 65);
  assert.equal(treasureDepleted.remainingTreasuryBalance, 64);
});

test('Treasury accounting conserves coins exactly across repeated spends and chest openings', () => {
  let treasury = 0;
  let totalCollected = 0;
  let totalPaidOut = 0;

  // Simulate system spends: faction create (50) + union create (30) + war (90) + 3 chests (40+90+270)
  const spends = [50, 30, 90, 40, 90, 270];
  for (const s of spends) {
    treasury += s;
    totalCollected += s;
  }
  assert.equal(treasury, 570);

  // Open 10 chests sequentially with deterministic pseudo-random rolls
  let seed = 17;
  const nextInt = (max) => {
    seed = (seed * 1103515245 + 12345) % 2147483647;
    return seed % max;
  };
  const sequence = [
    'chest_broken',
    'chest_old_bundle',
    'chest_treasure',
    'chest_broken',
    'chest_old_bundle',
    'chest_treasure',
    'chest_broken',
  ];
  for (const chestId of sequence) {
    const res = resolveTreasuryFundedChestDrop({
      chestId,
      treasuryBalance: treasury,
      randomIntFn: nextInt,
    });
    if (res.ok) {
      assert.ok(res.payoutCost <= treasury, 'Payout must never exceed available treasury');
      treasury -= res.payoutCost;
      totalPaidOut += res.payoutCost;
      assert.equal(treasury, res.remainingTreasuryBalance);
      assert.ok(treasury >= 0, 'Treasury must never go negative');
    }
  }

  assert.equal(totalCollected - totalPaidOut, treasury);
});

test('System Treasury admin access is restricted strictly to UID #108', () => {
  assert.equal(SYSTEM_TREASURY_ADMIN_UID, 108);
  assert.equal(isSystemTreasuryAdmin(108), true);
  assert.equal(isSystemTreasuryAdmin('108'), true);
  assert.equal(isSystemTreasuryAdmin(1), false);
  assert.equal(isSystemTreasuryAdmin(107), false);
  assert.equal(isSystemTreasuryAdmin(109), false);
  assert.equal(isSystemTreasuryAdmin(108.5), false);
  assert.equal(isSystemTreasuryAdmin(0), false);
  assert.equal(isSystemTreasuryAdmin(null), false);
  assert.equal(isSystemTreasuryAdmin(undefined), false);
  assert.equal(isSystemTreasuryAdmin(''), false);
  assert.equal(isSystemTreasuryAdmin('abc'), false);
});

test('validateSystemTreasuryWithdrawal enforces UID #108 auth, positive integers, and available balance', () => {
  const nonAdmin = validateSystemTreasuryWithdrawal({
    actorUserId: 1,
    amount: 50,
    treasuryBalance: 500,
  });
  assert.equal(nonAdmin.ok, false);
  assert.equal(nonAdmin.status, 403);

  const zeroAmt = validateSystemTreasuryWithdrawal({
    actorUserId: 108,
    amount: 0,
    treasuryBalance: 500,
  });
  assert.equal(zeroAmt.ok, false);
  assert.equal(zeroAmt.status, 400);

  const floatAmt = validateSystemTreasuryWithdrawal({
    actorUserId: 108,
    amount: 12.5,
    treasuryBalance: 500,
  });
  assert.equal(floatAmt.ok, false);
  assert.equal(floatAmt.status, 400);

  const overBalance = validateSystemTreasuryWithdrawal({
    actorUserId: 108,
    amount: 501,
    treasuryBalance: 500,
  });
  assert.equal(overBalance.ok, false);
  assert.equal(overBalance.status, 400);

  const valid = validateSystemTreasuryWithdrawal({
    actorUserId: 108,
    amount: 250,
    treasuryBalance: 500,
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.status, 200);
  assert.equal(valid.amount, 250);
  assert.equal(valid.remainingTreasuryBalance, 250);
});

