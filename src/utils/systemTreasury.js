/*
 * Pure domain rules for the central System Treasury (Reserve Vault).
 *
 * All player-to-system, faction-to-system, and nation/union-to-system coin
 * spends accumulate inside the System Treasury instead of being burned.
 * Treasure chest openings draw their rewards directly from this treasury so
 * payouts never exceed accumulated system funds.
 */

import { getChestDefinition } from './inventoryAndChests.js';

export const SYSTEM_TREASURY_ID = 1;
export const SYSTEM_TREASURY_ADMIN_UID = 108;
export const MAX_TREASURY_WITHDRAWAL = 1_000_000_000;

/**
 * Returns true strictly for the designated System Treasury administrator UID (#108).
 */
export function isSystemTreasuryAdmin(userId) {
  if (userId === null || userId === undefined || userId === '') return false;
  const uid = Number(userId);
  return Number.isSafeInteger(uid) && uid === SYSTEM_TREASURY_ADMIN_UID;
}

/**
 * Pure validation for a System Treasury withdrawal initiated by the vault admin.
 */
export function validateSystemTreasuryWithdrawal({
  actorUserId,
  amount,
  treasuryBalance = 0,
} = {}) {
  if (!isSystemTreasuryAdmin(actorUserId)) {
    return {
      ok: false,
      status: 403,
      error: 'Only the System Treasury administrator can withdraw from the vault.',
      amount: 0,
      remainingTreasuryBalance: Math.max(0, Math.floor(Number(treasuryBalance) || 0)),
    };
  }
  const available = Math.max(0, Math.floor(Number(treasuryBalance) || 0));
  const parsedAmount = Number(amount);
  if (
    !Number.isSafeInteger(parsedAmount)
    || parsedAmount < 1
    || parsedAmount > MAX_TREASURY_WITHDRAWAL
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Enter a valid positive whole coin amount to withdraw.',
      amount: 0,
      remainingTreasuryBalance: available,
    };
  }
  if (parsedAmount > available) {
    return {
      ok: false,
      status: 400,
      error: `Insufficient coins in System Treasury (${available.toLocaleString()} available).`,
      amount: 0,
      remainingTreasuryBalance: available,
    };
  }
  return {
    ok: true,
    status: 200,
    error: null,
    amount: parsedAmount,
    remainingTreasuryBalance: available - parsedAmount,
  };
}

/**
 * Ledger debit kinds representing currency spent to the game system
 * (shop purchases, VIP purchases, faction/union creation, war fees).
 * Peer-to-peer transfers (marketplace trades, donations, tributes, dues,
 * leader seizures) are intentionally excluded.
 */
export const SYSTEM_SINK_KINDS = Object.freeze(new Set([
  'shop_item_purchase',
  'vip_shop_purchase',
  'faction_create',
  'union_create',
  'war_declare',
  'union_war_approval',
]));

export function isSystemSinkKind(kind) {
  if (typeof kind !== 'string') return false;
  return SYSTEM_SINK_KINDS.has(kind.trim());
}

/**
 * Determines whether a coin debit should credit the central System Treasury.
 * Explicit `options.toSystemTreasury` boolean overrides kind-based detection.
 */
export function shouldRouteDebitToSystemTreasury(kind, options = {}) {
  if (options && typeof options.toSystemTreasury === 'boolean') {
    return options.toSystemTreasury;
  }
  return isSystemSinkKind(kind);
}

/**
 * Canonical coin cost drawn from the System Treasury to fund a chest drop.
 * - `nothing` drops cost 0.
 * - `coins` drops cost their exact gold payout.
 * - `item` drops cost their canonical catalog value (`referenceValue * qty`).
 */
export function getDropTreasuryCost(drop) {
  if (!drop || drop.rewardType === 'nothing') return 0;
  if (drop.rewardType === 'coins') {
    return Math.max(0, Math.floor(Number(drop.coins) || 0));
  }
  return Math.max(0, Math.floor(Number(drop.value) || 0));
}

/**
 * Minimum System Treasury balance required to open a chest fairly, equal to
 * the chest's lowest positive-value reward so players never waste a chest on
 * a forced empty drop when the vault is depleted.
 */
export function getChestMinimumTreasuryRequirement(chestId) {
  const chest = getChestDefinition(chestId);
  if (!chest) {
    throw new Error(`Unknown chest: ${chestId}`);
  }
  let minPositive = Infinity;
  for (let i = 0; i < chest.drops.length; i += 1) {
    const cost = getDropTreasuryCost(chest.drops[i]);
    if (cost > 0 && cost < minPositive) {
      minPositive = cost;
    }
  }
  return Number.isFinite(minPositive) ? minPositive : 0;
}

/**
 * Resolves a chest drop funded strictly from the current System Treasury
 * balance.
 *
 * - If `treasuryBalance` is below the chest's minimum positive reward, returns
 *   `ok: false` so the caller can abort without consuming the player's chest.
 * - Otherwise filters the chest's loot table to drops affordable by the
 *   treasury (`cost <= treasuryBalance`) and rolls proportionally by their
 *   normalized `weightBps`. When the treasury covers the chest's highest drop,
 *   the distribution is 100% identical to `rollChestDrop`.
 */
export function resolveTreasuryFundedChestDrop({
  chestId,
  treasuryBalance = 0,
  randomIntFn = (max) => Math.floor(Math.random() * max),
} = {}) {
  const chest = getChestDefinition(chestId);
  if (!chest) {
    throw new Error(`Unknown chest: ${chestId}`);
  }

  const availableBalance = Math.max(0, Math.floor(Number(treasuryBalance) || 0));
  const minRequired = getChestMinimumTreasuryRequirement(chestId);

  if (availableBalance < minRequired) {
    return {
      ok: false,
      reason: 'INSUFFICIENT_TREASURY',
      minRequired,
      availableBalance,
      drop: null,
      payoutCost: 0,
      remainingTreasuryBalance: availableBalance,
      filteredByTreasury: true,
      eligibleDropCount: 0,
      totalDropCount: chest.drops.length,
    };
  }

  const eligibleDrops = chest.drops.filter(
    (entry) => getDropTreasuryCost(entry) <= availableBalance,
  );
  const totalWeight = eligibleDrops.reduce((sum, entry) => sum + entry.weightBps, 0);
  if (!eligibleDrops.length || totalWeight <= 0) {
    return {
      ok: false,
      reason: 'INSUFFICIENT_TREASURY',
      minRequired,
      availableBalance,
      drop: null,
      payoutCost: 0,
      remainingTreasuryBalance: availableBalance,
      filteredByTreasury: true,
      eligibleDropCount: 0,
      totalDropCount: chest.drops.length,
    };
  }

  const rawRoll = Number(randomIntFn(totalWeight));
  const roll = Math.max(
    0,
    Math.min(totalWeight - 1, Math.floor(Number.isFinite(rawRoll) ? rawRoll : 0)),
  );

  let selected = eligibleDrops[eligibleDrops.length - 1];
  let cursor = 0;
  for (let i = 0; i < eligibleDrops.length; i += 1) {
    cursor += eligibleDrops[i].weightBps;
    if (roll < cursor) {
      selected = eligibleDrops[i];
      break;
    }
  }

  const payoutCost = getDropTreasuryCost(selected);
  return {
    ok: true,
    reason: null,
    minRequired,
    availableBalance,
    drop: selected,
    payoutCost,
    remainingTreasuryBalance: availableBalance - payoutCost,
    filteredByTreasury: eligibleDrops.length < chest.drops.length,
    eligibleDropCount: eligibleDrops.length,
    totalDropCount: chest.drops.length,
  };
}
