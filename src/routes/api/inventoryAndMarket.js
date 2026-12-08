/*
 * Player Inventory, Treasure Chest Shop & Opening, Timed Boosters
 * (1h 10% CD Reducer & 1h 13x13 Brush), Player Marketplace, and
 * Global Rare Drop Announcements API routes.
 * Mounted under /api/factions via factionEconomyAndWar.js.
 */

import { randomInt } from 'crypto';
import express from 'express';
import pool from '../../data/sql/mariadb.js';
import socketEvents from '../../socket/socketEvents.js';
import {
  reconcileUserVipCooldownAllCanvases,
} from '../../core/CooldownManager.js';
import {
  ensureEconomyAndWarSchema,
  debitUserCoins,
  creditUserCoins,
  getSystemTreasuryForUpdate,
  debitSystemTreasury,
  getSystemTreasurySnapshot,
  addUserInventoryItem,
  consumeUserInventoryItem,
  getUserActiveBoosts,
  invalidateUserBoostCache,
  getUserVipStatusSnapshot,
  grantTemporaryVipInTransaction,
} from '../../core/economy.js';
import { getVipShopItem } from '../../utils/economyRules.js';
import {
  CHEST_DEFINITIONS,
  CHEST_LIST,
  ITEM_CATALOG,
  ITEM_CATEGORIES,
  MARKETPLACE_MAX_ACTIVE_PER_USER,
  encodeRareDropEvent,
  evaluateBrush13Activation,
  evaluateCdBoostActivation,
  getCatalogItem,
  getChestDefinition,
  isRareProfitableDrop,
  validateMarketplaceListing,
  validateMarketplacePurchase,
} from '../../utils/inventoryAndChests.js';
import {
  isSystemTreasuryAdmin,
  resolveTreasuryFundedChestDrop,
} from '../../utils/systemTreasury.js';

const router = express.Router();

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function failIf(cond, status, message) {
  if (cond) throw httpError(status, message);
}

function parseId(val, field = 'id') {
  const id = Number(val);
  failIf(!Number.isSafeInteger(id) || id <= 0, 400, `Invalid identifier: ${field}.`);
  return id;
}

function ensureAuth(req, res, next) {
  if (!req.user) {
    next(httpError(401, 'You must be logged in to perform this action.'));
    return;
  }
  next();
}

async function runTx(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function loadInventorySnapshot(uid) {
  const isTreasuryAdmin = isSystemTreasuryAdmin(uid);
  const [balRows, invRows, vipStatus, boosts, systemTreasury] = await Promise.all([
    pool.query('SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1', [uid]),
    pool.query(
      'SELECT itemId, quantity, updatedAt FROM UserInventory WHERE userId = ? AND quantity > 0 ORDER BY itemId ASC',
      [uid],
    ),
    getUserVipStatusSnapshot(uid),
    getUserActiveBoosts(uid),
    isTreasuryAdmin ? getSystemTreasurySnapshot() : Promise.resolve(null),
  ]);

  const items = invRows
    .map((row) => {
      const meta = getCatalogItem(row.itemId);
      if (!meta) return null;
      return {
        itemId: row.itemId,
        quantity: Number(row.quantity || 0),
        item: meta,
      };
    })
    .filter(Boolean);

  return {
    balance: Number(balRows[0]?.balance || 0),
    systemTreasury: isTreasuryAdmin ? systemTreasury : null,
    items,
    vip: vipStatus,
    activeBoosts: {
      cdBoostActive: boosts.cdBoostActive,
      cdBoostExpires: boosts.cdBoostExpires ? boosts.cdBoostExpires.toISOString() : null,
      brush13Active: boosts.brush13Active,
      brush13Expires: boosts.brush13Expires ? boosts.brush13Expires.toISOString() : null,
    },
  };
}

// GET /api/factions/inventory/me
router.get('/inventory/me', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const snapshot = await loadInventorySnapshot(uid);
  res.json({
    ...snapshot,
    chests: CHEST_LIST,
    catalog: ITEM_CATALOG,
  });
});

// POST /api/factions/shop/buy-item
// Purchases a chest or VIP pass directly into the user's stackable inventory.
router.post('/shop/buy-item', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const itemId = String(req.body?.itemId || '').trim();
  const quantity = Math.floor(Number(req.body?.quantity ?? 1));
  const item = getCatalogItem(itemId);

  failIf(!item || !item.purchasableInShop || !Number.isFinite(item.shopPrice) || item.shopPrice <= 0, 400, 'Invalid shop item.');
  failIf(!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 50, 400, 'Quantity must be between 1 and 50.');

  const totalCost = item.shopPrice * quantity;
  failIf(!Number.isSafeInteger(totalCost) || totalCost <= 0, 400, 'Invalid total purchase cost.');

  const out = await runTx(async (conn) => {
    const debited = await debitUserCoins(
      conn,
      uid,
      totalCost,
      'shop_item_purchase',
      `Bought ${quantity}x ${item.name} to inventory`,
      { toSystemTreasury: true },
    );
    failIf(!debited, 400, `Insufficient coins. You need ${totalCost.toLocaleString()} coins.`);

    await addUserInventoryItem(conn, uid, item.id, quantity);

    const [balRow] = await conn.query(
      'SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1',
      [uid],
    );
    const [invRow] = await conn.query(
      'SELECT quantity FROM UserInventory WHERE userId = ? AND itemId = ? LIMIT 1',
      [uid, item.id],
    );
    const systemTreasury = isSystemTreasuryAdmin(uid)
      ? await getSystemTreasurySnapshot(conn)
      : null;
    return {
      balance: Number(balRow?.balance || 0),
      systemTreasury,
      itemId: item.id,
      quantityPurchased: quantity,
      ownedQuantity: Number(invRow?.quantity || 0),
      totalCost,
    };
  });

  res.json({ success: true, ...out });
});

// POST /api/factions/inventory/open-chest
// Atomically opens 1 chest from inventory funded strictly from SystemTreasury.
router.post('/inventory/open-chest', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const chestId = String(req.body?.chestId || '').trim();
  const chest = getChestDefinition(chestId);
  failIf(!chest, 400, 'Invalid chest selected.');

  const playerName = String(req.user.name || 'Player').slice(0, 64);

  const out = await runTx(async (conn) => {
    // Canonical lock order matching /shop/buy-item: UserEconomy -> SystemTreasury -> UserInventory
    await conn.query(
      'INSERT IGNORE INTO UserEconomy (userId, balance, dailyEarned) VALUES (?, 0, 0)',
      [uid],
    );
    await conn.query(
      'SELECT balance FROM UserEconomy WHERE userId = ? FOR UPDATE',
      [uid],
    );

    const treasury = await getSystemTreasuryForUpdate(conn);
    const funding = resolveTreasuryFundedChestDrop({
      chestId: chest.id,
      treasuryBalance: treasury.balance,
      randomIntFn: (max) => randomInt(0, max),
    });
    failIf(
      !funding.ok,
      409,
      'System treasury does not currently have enough coins to fund rewards for this chest. '
      + 'Your chest was not consumed.',
    );

    const consumed = await consumeUserInventoryItem(conn, uid, chest.id, 1);
    failIf(!consumed, 400, 'You do not have this chest in your inventory.');

    const { drop, payoutCost } = funding;
    if (payoutCost > 0) {
      const payoutKind = drop.rewardType === 'coins'
        ? 'chest_payout_coins'
        : 'chest_payout_item';
      const paidFromTreasury = await debitSystemTreasury(
        conn,
        payoutCost,
        payoutKind,
        `Funded ${chest.name} reward (${drop.label}) for ${playerName}`,
        uid,
      );
      failIf(
        !paidFromTreasury,
        409,
        'System treasury balance changed before payout completed. Please try again.',
      );
    }

    if (drop.rewardType === 'coins' && drop.coins > 0) {
      await creditUserCoins(
        conn,
        uid,
        drop.coins,
        'chest_reward_coins',
        `Opened ${chest.name}: won ${drop.coins} coins`,
        uid,
      );
    } else if (drop.rewardType === 'item' && drop.itemId && drop.quantity > 0) {
      await addUserInventoryItem(conn, uid, drop.itemId, drop.quantity);
    }

    let rareAnnouncement = null;
    if (isRareProfitableDrop(chest.id, drop)) {
      const insertRes = await conn.query(
        'INSERT INTO RareDropAnnouncements (userId, playerName, chestId, itemName, itemNameTr, chance) '
        + 'VALUES (?, ?, ?, ?, ?, ?)',
        [uid, playerName, chest.id, drop.label, drop.labelTr, drop.chance],
      );
      rareAnnouncement = {
        id: String(insertRes.insertId || `${uid}-${Date.now()}`),
        playerName,
        chestId: chest.id,
        chestName: chest.name,
        chestNameTr: chest.nameTr,
        itemName: drop.label,
        itemNameTr: drop.labelTr,
        chance: drop.chance,
        announcedAt: Date.now(),
      };
    }

    const [balRow] = await conn.query(
      'SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1',
      [uid],
    );
    const [remainingChestRow] = await conn.query(
      'SELECT quantity FROM UserInventory WHERE userId = ? AND itemId = ? LIMIT 1',
      [uid, chest.id],
    );
    const isTreasuryAdmin = isSystemTreasuryAdmin(uid);
    const systemTreasury = isTreasuryAdmin
      ? {
          ...(await getSystemTreasurySnapshot(conn)),
          payoutCost,
          filteredByTreasury: funding.filteredByTreasury,
        }
      : null;

    return {
      chestId: chest.id,
      drop,
      balance: Number(balRow?.balance || 0),
      remainingChests: Number(remainingChestRow?.quantity || 0),
      systemTreasury,
      rareAnnouncement,
    };
  });

  if (out.rareAnnouncement) {
    try {
      const encoded = encodeRareDropEvent(out.rareAnnouncement);
      if (typeof socketEvents.broadcastAnnouncement === 'function') {
        socketEvents.broadcastAnnouncement(encoded);
      }
    } catch {
      // Non-fatal broadcast error; DB polling fallback remains active
    }
  }

  res.json({ success: true, ...out });
});

// POST /api/factions/inventory/use-item
// Uses a stacked VIP pass or timed booster from inventory.
router.post('/inventory/use-item', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const itemId = String(req.body?.itemId || '').trim();
  const item = getCatalogItem(itemId);
  failIf(!item || !item.usable, 400, 'Invalid item selected.');
  failIf(item.category === ITEM_CATEGORIES.CHEST, 400, 'Use open-chest to open treasure chests.');

  let shouldReconcileVipTier = null;
  let shouldReloadUser = false;

  const out = await runTx(async (conn) => {
    if (item.category === ITEM_CATEGORIES.VIP) {
      const vipShopItem = getVipShopItem(item.vipShopId);
      failIf(!vipShopItem, 400, 'Invalid VIP item selected.');

      const [uRow] = await conn.query(
        'SELECT id, vipTier, vipExpires FROM Users WHERE id = ? FOR UPDATE',
        [uid],
      );
      failIf(!uRow, 404, 'User account not found.');

      const consumed = await consumeUserInventoryItem(conn, uid, item.id, 1);
      failIf(!consumed, 400, 'You do not have this item in your inventory.');

      const grantResult = await grantTemporaryVipInTransaction(conn, {
        userId: uid,
        currentVipTier: Number(uRow.vipTier || 0),
        currentVipExpires: uRow.vipExpires || null,
        grantTier: vipShopItem.tier,
        durationMinutes: vipShopItem.durationMinutes,
        nowMs: Date.now(),
      });
      failIf(!grantResult.ok, 400, grantResult.error);

      shouldReconcileVipTier = grantResult.newVipTier;
      shouldReloadUser = true;
      return {
        usedItemId: item.id,
        effect: 'vip',
        vipTier: grantResult.newVipTier,
        vipExpires: grantResult.newExpiresAt ? grantResult.newExpiresAt.toISOString() : null,
        extended: grantResult.extended,
      };
    }

    if (item.id === 'boost_cd_10_1h') {
      await conn.query(
        'INSERT IGNORE INTO UserActiveBoosts (userId, cdBoostExpires, brush13Expires) VALUES (?, NULL, NULL)',
        [uid],
      );
      const [bRow] = await conn.query(
        'SELECT cdBoostExpires FROM UserActiveBoosts WHERE userId = ? FOR UPDATE',
        [uid],
      );
      const evaluation = evaluateCdBoostActivation({
        currentExpiresAt: bRow?.cdBoostExpires || null,
        nowMs: Date.now(),
      });
      failIf(!evaluation.ok, 400, evaluation.error);

      const consumed = await consumeUserInventoryItem(conn, uid, item.id, 1);
      failIf(!consumed, 400, 'You do not have this item in your inventory.');

      await conn.query(
        'UPDATE UserActiveBoosts SET cdBoostExpires = ? WHERE userId = ?',
        [evaluation.newExpiresAt, uid],
      );
      shouldReloadUser = true;
      return {
        usedItemId: item.id,
        effect: 'cd_boost',
        cdBoostExpires: evaluation.newExpiresAt.toISOString(),
      };
    }

    if (item.id === 'boost_brush_13_1h') {
      await conn.query(
        'INSERT IGNORE INTO UserActiveBoosts (userId, cdBoostExpires, brush13Expires) VALUES (?, NULL, NULL)',
        [uid],
      );
      const [bRow] = await conn.query(
        'SELECT brush13Expires FROM UserActiveBoosts WHERE userId = ? FOR UPDATE',
        [uid],
      );
      const evaluation = evaluateBrush13Activation({
        currentExpiresAt: bRow?.brush13Expires || null,
        nowMs: Date.now(),
      });

      const consumed = await consumeUserInventoryItem(conn, uid, item.id, 1);
      failIf(!consumed, 400, 'You do not have this item in your inventory.');

      await conn.query(
        'UPDATE UserActiveBoosts SET brush13Expires = ? WHERE userId = ?',
        [evaluation.newExpiresAt, uid],
      );
      shouldReloadUser = true;
      return {
        usedItemId: item.id,
        effect: 'brush_13',
        brush13Expires: evaluation.newExpiresAt.toISOString(),
        extended: evaluation.extended,
      };
    }

    throw httpError(400, 'This item cannot be used.');
  });

  invalidateUserBoostCache(uid);

  if (shouldReconcileVipTier !== null) {
    try {
      await reconcileUserVipCooldownAllCanvases(uid, shouldReconcileVipTier, req.ip || null);
    } catch {
      // Non-fatal
    }
  }
  if (shouldReloadUser) {
    try {
      socketEvents.reloadUser(uid);
    } catch {
      // Non-fatal
    }
  }

  res.json({ success: true, ...out });
});

// GET /api/factions/marketplace/listings
router.get('/marketplace/listings', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const filterItemId = String(req.query?.itemId || '').trim();
  const sort = String(req.query?.sort || 'newest').trim();

  const whereParts = ['m.status = \'active\''];
  const params = [];
  if (filterItemId && getCatalogItem(filterItemId)) {
    whereParts.push('m.itemId = ?');
    params.push(filterItemId);
  }

  let orderBy = 'm.id DESC';
  if (sort === 'price_asc') {
    orderBy = 'm.totalPrice ASC, m.id DESC';
  } else if (sort === 'price_desc') {
    orderBy = 'm.totalPrice DESC, m.id DESC';
  } else if (sort === 'unit_asc') {
    orderBy = '(m.totalPrice / m.quantity) ASC, m.id DESC';
  }

  const [rows, myRows] = await Promise.all([
    pool.query(
      'SELECT m.id, m.sellerId, u.name AS sellerName, m.itemId, m.quantity, m.totalPrice, m.createdAt '
      + 'FROM MarketplaceListings m '
      + 'LEFT JOIN Users u ON u.id = m.sellerId '
      + `WHERE ${whereParts.join(' AND ')} `
      + `ORDER BY ${orderBy} LIMIT 100`,
      params,
    ),
    pool.query(
      'SELECT id, sellerId, itemId, quantity, totalPrice, createdAt '
      + 'FROM MarketplaceListings WHERE sellerId = ? AND status = \'active\' ORDER BY id DESC LIMIT 50',
      [uid],
    ),
  ]);

  const formatListing = (row) => ({
    id: Number(row.id),
    sellerId: Number(row.sellerId),
    sellerName: row.sellerName || `#${row.sellerId}`,
    isMine: Number(row.sellerId) === uid,
    itemId: row.itemId,
    item: getCatalogItem(row.itemId),
    quantity: Number(row.quantity || 1),
    totalPrice: Number(row.totalPrice || 0),
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
  });

  res.json({
    listings: rows.map(formatListing).filter((l) => l.item),
    myListings: myRows.map((r) => formatListing({ ...r, sellerName: req.user.name })).filter((l) => l.item),
  });
});

// POST /api/factions/marketplace/list
router.post('/marketplace/list', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const itemId = String(req.body?.itemId || '').trim();
  const quantity = Math.floor(Number(req.body?.quantity ?? 1));
  const totalPrice = Math.floor(Number(req.body?.totalPrice ?? 0));

  const out = await runTx(async (conn) => {
    const [invRow] = await conn.query(
      'SELECT quantity FROM UserInventory WHERE userId = ? AND itemId = ? FOR UPDATE',
      [uid, itemId],
    );
    const [countRow] = await conn.query(
      'SELECT COUNT(*) AS cnt FROM MarketplaceListings WHERE sellerId = ? AND status = \'active\' FOR UPDATE',
      [uid],
    );
    const check = validateMarketplaceListing({
      itemId,
      quantity,
      totalPrice,
      ownedQuantity: Number(invRow?.quantity || 0),
      activeUserListingCount: Number(countRow?.cnt || 0),
    });
    failIf(!check.ok, 400, check.error);
    failIf(
      Number(countRow?.cnt || 0) >= MARKETPLACE_MAX_ACTIVE_PER_USER,
      400,
      `You can have at most ${MARKETPLACE_MAX_ACTIVE_PER_USER} active listings.`,
    );

    const consumed = await consumeUserInventoryItem(conn, uid, check.item.id, check.quantity);
    failIf(!consumed, 400, 'You do not own enough of this item.');

    const insertRes = await conn.query(
      'INSERT INTO MarketplaceListings (sellerId, itemId, quantity, totalPrice, status) '
      + 'VALUES (?, ?, ?, ?, \'active\')',
      [uid, check.item.id, check.quantity, check.totalPrice],
    );

    return {
      listingId: Number(insertRes.insertId),
      itemId: check.item.id,
      quantity: check.quantity,
      totalPrice: check.totalPrice,
    };
  });

  res.json({ success: true, ...out });
});

// POST /api/factions/marketplace/buy
router.post('/marketplace/buy', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const listingId = parseId(req.body?.listingId, 'listingId');

  const out = await runTx(async (conn) => {
    const [listing] = await conn.query(
      'SELECT id, sellerId, itemId, quantity, totalPrice, status '
      + 'FROM MarketplaceListings WHERE id = ? FOR UPDATE',
      [listingId],
    );
    failIf(!listing, 404, 'Listing not found.');

    await conn.query(
      'INSERT IGNORE INTO UserEconomy (userId, balance, dailyEarned) VALUES (?, 0, 0)',
      [uid],
    );
    const [buyerBalRow] = await conn.query(
      'SELECT balance FROM UserEconomy WHERE userId = ? FOR UPDATE',
      [uid],
    );

    const check = validateMarketplacePurchase({
      listing,
      buyerId: uid,
      buyerBalance: Number(buyerBalRow?.balance || 0),
    });
    failIf(!check.ok, 400, check.error);

    const item = getCatalogItem(check.itemId);
    failIf(!item, 400, 'Listing item is no longer valid.');

    const debited = await debitUserCoins(
      conn,
      uid,
      check.price,
      'marketplace_buy',
      `Bought ${check.quantity}x ${item.name} from listing #${listingId}`,
    );
    failIf(!debited, 400, 'Insufficient coin balance.');

    await creditUserCoins(
      conn,
      check.sellerId,
      check.price,
      'marketplace_sell',
      `Sold ${check.quantity}x ${item.name} (listing #${listingId})`,
      uid,
    );

    await addUserInventoryItem(conn, uid, check.itemId, check.quantity);

    await conn.query(
      'UPDATE MarketplaceListings SET status = \'sold\', buyerId = ? WHERE id = ?',
      [uid, listingId],
    );

    const [updatedBal] = await conn.query(
      'SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1',
      [uid],
    );

    return {
      listingId,
      itemId: check.itemId,
      quantity: check.quantity,
      totalPrice: check.price,
      balance: Number(updatedBal?.balance || 0),
    };
  });

  res.json({ success: true, ...out });
});

// POST /api/factions/marketplace/cancel
router.post('/marketplace/cancel', ensureAuth, async (req, res) => {
  await ensureEconomyAndWarSchema();
  const uid = Number(req.user.id);
  const listingId = parseId(req.body?.listingId, 'listingId');

  const out = await runTx(async (conn) => {
    const [listing] = await conn.query(
      'SELECT id, sellerId, itemId, quantity, status '
      + 'FROM MarketplaceListings WHERE id = ? FOR UPDATE',
      [listingId],
    );
    failIf(!listing, 404, 'Listing not found.');
    failIf(Number(listing.sellerId) !== uid, 403, 'You can only cancel your own listings.');
    failIf(listing.status !== 'active', 400, 'This listing is no longer active.');

    await conn.query(
      'UPDATE MarketplaceListings SET status = \'cancelled\' WHERE id = ?',
      [listingId],
    );
    await addUserInventoryItem(conn, uid, listing.itemId, Number(listing.quantity || 1));

    return {
      listingId,
      itemId: listing.itemId,
      quantity: Number(listing.quantity || 1),
    };
  });

  res.json({ success: true, ...out });
});

// GET /api/factions/announcements/rare-drops
// Polling fallback alongside instant WebSocket rare-drop broadcasts.
router.get('/announcements/rare-drops', async (req, res) => {
  await ensureEconomyAndWarSchema();
  const rows = await pool.query(
    'SELECT id, playerName, chestId, itemName, itemNameTr, chance, createdAt '
    + 'FROM RareDropAnnouncements '
    + 'WHERE createdAt >= NOW() - INTERVAL 60 SECOND '
    + 'ORDER BY id DESC LIMIT 10',
  );
  const drops = rows.map((row) => {
    const chest = CHEST_DEFINITIONS[row.chestId];
    return {
      id: String(row.id),
      playerName: row.playerName,
      chestId: row.chestId,
      chestName: chest?.name || row.chestId,
      chestNameTr: chest?.nameTr || chest?.name || row.chestId,
      itemName: row.itemName,
      itemNameTr: row.itemNameTr || row.itemName,
      chance: Number(row.chance || 0),
      announcedAt: row.createdAt ? new Date(row.createdAt).getTime() : Date.now(),
    };
  });
  res.json({ drops });
});

export default router;
