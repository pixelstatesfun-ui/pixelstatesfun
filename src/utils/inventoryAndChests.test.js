import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CHEST_DEFINITIONS,
  CHEST_LIST,
  ITEM_CATALOG,
  applyCdBoostToCooldown,
  decodeRareDropEvent,
  encodeRareDropEvent,
  evaluateBrush13Activation,
  evaluateCdBoostActivation,
  formatRareDropHeadline,
  isRareProfitableDrop,
  rollChestDrop,
  validateMarketplaceListing,
  validateMarketplacePurchase,
} from './inventoryAndChests.js';

test('All treasure chests normalize to EXACTLY 100.00% (10,000 bps)', () => {
  assert.equal(CHEST_LIST.length, 3);
  for (const chest of CHEST_LIST) {
    const totalBps = chest.drops.reduce((sum, d) => sum + d.weightBps, 0);
    assert.equal(totalBps, 10000, `${chest.id} total bps should be 10000`);
    const totalPct = Number(chest.drops.reduce((sum, d) => sum + d.chance, 0).toFixed(2));
    assert.equal(totalPct, 100, `${chest.id} total percentage should be 100`);
  }
});

test('Kırık Sandık (40 coins) distributes 5% missing weight across loss-making drops (< 40 coins)', () => {
  const chest = CHEST_DEFINITIONS.chest_broken;
  assert.equal(chest.price, 40);
  assert.equal(ITEM_CATALOG.chest_broken.shopPrice, 40);
  assert.equal(ITEM_CATALOG.vip_prince_1h.shopPrice, 65);
  assert.equal(ITEM_CATALOG.vip_king_1h.shopPrice, 100);
  assert.equal(ITEM_CATALOG.vip_emperor_1h.shopPrice, 190);
  const byId = Object.fromEntries(chest.drops.map((d) => [d.id, d]));

  // Profitable drops retain exact base probabilities
  assert.equal(byId.cd_10.chance, 0.2);
  assert.equal(byId.vip_emperor.chance, 1);
  assert.equal(byId.vip_king.chance, 5);
  assert.equal(byId.vip_prince.chance, 5);
  assert.equal(byId.coins_300.chance, 1);
  assert.equal(byId.coins_150.chance, 2);
  assert.equal(byId.coins_90.chance, 3);
  assert.equal(byId.coins_60.chance, 5);
  assert.equal(byId.coins_50.chance, 5);

  // Loss-making drops (< 40 coins: 30 Gold and Nothing) receive the 5% remainder proportionally
  assert.equal(byId.coins_30.isLoss, true);
  assert.equal(byId.nothing.isLoss, true);
  assert.equal(byId.coins_30.chance, 10.74);
  assert.equal(byId.nothing.chance, 62.06);
});

test('Eski Bohça Sandığı (90 coins) distributes 17.6% missing weight proportionally across loss-making drops', () => {
  const chest = CHEST_DEFINITIONS.chest_old_bundle;
  assert.equal(chest.price, 90);
  assert.equal(ITEM_CATALOG.chest_old_bundle.shopPrice, 90);
  const byId = Object.fromEntries(chest.drops.map((d) => [d.id, d]));

  // Profitable & break-even drops unchanged
  assert.equal(byId.cd_10.chance, 0.35);
  assert.equal(byId.vip_emperor.chance, 2.2);
  assert.equal(byId.vip_king.chance, 15);
  assert.equal(byId.coins_300.chance, 2);
  assert.equal(byId.coins_150.chance, 3);
  assert.equal(byId.coins_90.chance, 5);

  // Loss-making drops (< 90 coins: PrinceVIP=65, 60g, 50g, 30g; base weights 10:19.85:15:10)
  assert.equal(byId.vip_prince.chance, 13.21);
  assert.equal(byId.coins_60.chance, 26.22);
  assert.equal(byId.coins_50.chance, 19.81);
  assert.equal(byId.coins_30.chance, 13.21);
});

test('Define Sandığı (270 coins) treats VIP passes (<270) as loss-making and distributes 14.5% proportionally', () => {
  const chest = CHEST_DEFINITIONS.chest_treasure;
  assert.equal(chest.price, 270);
  assert.equal(ITEM_CATALOG.chest_treasure.shopPrice, 270);
  const byId = Object.fromEntries(chest.drops.map((d) => [d.id, d]));

  // Non-loss drops unchanged
  assert.equal(byId.chest_treasure_1.chance, 5); // 270 == 270 break-even
  assert.equal(byId.cd_10.chance, 1.5);
  assert.equal(byId.brush_13.chance, 1.5);
  assert.equal(byId.chest_broken_10.chance, 5);
  assert.equal(byId.chest_old_bundle_5.chance, 5);
  assert.equal(byId.chest_treasure_2.chance, 1);
  assert.equal(byId.coins_300.chance, 9);
  assert.equal(byId.coins_400.chance, 4);
  assert.equal(byId.coins_800.chance, 1.5);

  // Loss-making drops: EmperorVIP (190), KingVIP (100), PrinceVIP (65); base weights 20:17:15
  assert.equal(byId.vip_emperor.isLoss, true);
  assert.equal(byId.vip_king.isLoss, true);
  assert.equal(byId.vip_prince.isLoss, true);
  assert.equal(byId.vip_emperor.chance, 25.58);
  assert.equal(byId.vip_king.chance, 21.74);
  assert.equal(byId.vip_prince.chance, 19.18);
});

test('rollChestDrop selects deterministic boundaries accurately', () => {
  const first = rollChestDrop('chest_broken', () => 0);
  assert.equal(first.id, 'cd_10');

  const second = rollChestDrop('chest_broken', () => 20); // right after 0.2% (20 bps)
  assert.equal(second.id, 'vip_emperor');

  const last = rollChestDrop('chest_broken', () => 9999);
  assert.equal(last.id, 'nothing');
});

test('isRareProfitableDrop announces rare profitable wins and ignores losses or common drops', () => {
  const brokenDrops = Object.fromEntries(CHEST_DEFINITIONS.chest_broken.drops.map((d) => [d.id, d]));
  assert.equal(isRareProfitableDrop('chest_broken', brokenDrops.cd_10), true);
  assert.equal(isRareProfitableDrop('chest_broken', brokenDrops.vip_emperor), true);
  assert.equal(isRareProfitableDrop('chest_broken', brokenDrops.coins_300), true);
  assert.equal(isRareProfitableDrop('chest_broken', brokenDrops.nothing), false);
  assert.equal(isRareProfitableDrop('chest_broken', brokenDrops.coins_30), false);

  const treasureDrops = Object.fromEntries(CHEST_DEFINITIONS.chest_treasure.drops.map((d) => [d.id, d]));
  assert.equal(isRareProfitableDrop('chest_treasure', treasureDrops.vip_emperor), false); // loss (<230)
  assert.equal(isRareProfitableDrop('chest_treasure', treasureDrops.chest_treasure_1), false); // break-even
  assert.equal(isRareProfitableDrop('chest_treasure', treasureDrops.brush_13), true);
  assert.equal(isRareProfitableDrop('chest_treasure', treasureDrops.cd_10), true);
  assert.equal(isRareProfitableDrop('chest_treasure', treasureDrops.coins_800), true);
  assert.equal(isRareProfitableDrop('chest_treasure', treasureDrops.chest_treasure_2), true);
  assert.equal(isRareProfitableDrop('chest_treasure', treasureDrops.coins_300), false); // 9% not low-probability
});

test('10% CD Reducer applies multiplicatively on top of final cooldown and blocks stacking while active', () => {
  // Regular 1000ms -> 900ms
  assert.equal(applyCdBoostToCooldown(1000, true), 900);
  assert.equal(applyCdBoostToCooldown(1000, false), 1000);
  // EmperorVIP already reduced 1000ms -> 800ms; 10% reducer applies ON TOP -> 720ms (NOT 700ms)
  assert.equal(applyCdBoostToCooldown(800, true), 720);
  // Void + EmperorVIP 400ms -> 360ms
  assert.equal(applyCdBoostToCooldown(400, true), 360);

  const now = 1_700_000_000_000;
  const firstUse = evaluateCdBoostActivation({ currentExpiresAt: null, nowMs: now });
  assert.equal(firstUse.ok, true);
  assert.equal(firstUse.newExpiresAt.getTime(), now + 3_600_000);

  // Attempting to activate a second one while active MUST fail
  const secondUse = evaluateCdBoostActivation({
    currentExpiresAt: firstUse.newExpiresAt,
    nowMs: now + 60_000,
  });
  assert.equal(secondUse.ok, false);

  // Once expired, activating again succeeds
  const afterExpiry = evaluateCdBoostActivation({
    currentExpiresAt: firstUse.newExpiresAt,
    nowMs: now + 3_600_001,
  });
  assert.equal(afterExpiry.ok, true);
});

test('13x13 Brush activation sets 1 hour or extends active timer', () => {
  const now = 1_700_000_000_000;
  const first = evaluateBrush13Activation({ currentExpiresAt: null, nowMs: now });
  assert.equal(first.ok, true);
  assert.equal(first.extended, false);
  assert.equal(first.newExpiresAt.getTime(), now + 3_600_000);

  const second = evaluateBrush13Activation({
    currentExpiresAt: first.newExpiresAt,
    nowMs: now + 10_000,
  });
  assert.equal(second.ok, true);
  assert.equal(second.extended, true);
  assert.equal(second.newExpiresAt.getTime(), now + 7_200_000);
});

test('Rare drop announcement encode/decode & Turkish headline formatting', () => {
  const payload = {
    id: 'drop-1',
    playerName: 'SultanMurad',
    chestId: 'chest_broken',
    chestName: ITEM_CATALOG.chest_broken.name,
    chestNameTr: ITEM_CATALOG.chest_broken.nameTr,
    itemName: '1h 10% CD Reducer',
    itemNameTr: '1 Saatlik %10 CD Düşürücü',
    chance: 0.1,
    announcedAt: 1700000000000,
  };
  const encoded = encodeRareDropEvent(payload);
  const decoded = decodeRareDropEvent(encoded);
  assert.equal(decoded.playerName, 'SultanMurad');
  assert.equal(decoded.chance, 0.1);
  assert.equal(
    formatRareDropHeadline(decoded, 'tr'),
    'SultanMurad, Kırık Sandık\'dan %0.1 ihtimalle 1 Saatlik %10 CD Düşürücü kazandı!',
  );
  assert.equal(decodeRareDropEvent('normal announcement'), null);
});

test('Marketplace listing and purchase validation enforces ownership, bounds, and no self-buy', () => {
  const badQty = validateMarketplaceListing({
    itemId: 'vip_emperor_1h',
    quantity: 3,
    totalPrice: 500,
    ownedQuantity: 2,
  });
  assert.equal(badQty.ok, false);

  const okList = validateMarketplaceListing({
    itemId: 'vip_emperor_1h',
    quantity: 2,
    totalPrice: 250,
    ownedQuantity: 2,
  });
  assert.equal(okList.ok, true);

  const selfBuy = validateMarketplacePurchase({
    listing: { id: 1, sellerId: 7, itemId: 'vip_emperor_1h', quantity: 1, totalPrice: 120, status: 'active' },
    buyerId: 7,
    buyerBalance: 500,
  });
  assert.equal(selfBuy.ok, false);

  const poorBuy = validateMarketplacePurchase({
    listing: { id: 1, sellerId: 7, itemId: 'vip_emperor_1h', quantity: 1, totalPrice: 120, status: 'active' },
    buyerId: 9,
    buyerBalance: 100,
  });
  assert.equal(poorBuy.ok, false);

  const okBuy = validateMarketplacePurchase({
    listing: { id: 1, sellerId: 7, itemId: 'vip_emperor_1h', quantity: 1, totalPrice: 120, status: 'active' },
    buyerId: 9,
    buyerBalance: 200,
  });
  assert.equal(okBuy.ok, true);
  assert.equal(okBuy.price, 120);
});
