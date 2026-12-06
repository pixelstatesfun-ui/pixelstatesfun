/*
 * Pure domain rules for Player Inventory, Treasure Chests, Stackable VIP Passes,
 * Boosters (1h 10% CD Reducer & 1h 13x13 Brush), Player Marketplace, and
 * Global Rare Drop Announcements.
 */

export const RARE_DROP_PREFIX = '__RARE_DROP__:';

export const BOOST_DURATION_MS = 60 * 60 * 1000; // 1 hour
export const CD_BOOST_MULTIPLIER = 0.9; // -10% applied on top of final cooldown

export const MARKETPLACE_MIN_PRICE = 1;
export const MARKETPLACE_MAX_PRICE = 10_000_000;
export const MARKETPLACE_MAX_QUANTITY = 1000;
export const MARKETPLACE_MAX_ACTIVE_PER_USER = 20;

export const ITEM_CATEGORIES = {
  CHEST: 'chest',
  VIP: 'vip',
  BOOST: 'boost',
};

/**
 * Canonical catalog of stackable inventory items.
 * `referenceValue` is used to determine whether a chest drop is loss-making
 * (`value < chestPrice`) or profitable (`value > chestPrice`).
 */
export const ITEM_CATALOG = {
  'chest_broken': {
    id: 'chest_broken',
    category: ITEM_CATEGORIES.CHEST,
    name: 'Broken Chest',
    nameTr: 'Kırık Sandık',
    description: 'A weathered crate with modest coins and a slim shot at rare passes.',
    descriptionTr: 'İçinden altın ve düşük ihtimalle nadir VIP veya güçlendirici çıkan eski bir sandık.',
    shopPrice: 40,
    referenceValue: 40,
    rarity: 'common',
    purchasableInShop: true,
    tradeable: true,
    usable: true,
  },
  'chest_old_bundle': {
    id: 'chest_old_bundle',
    category: ITEM_CATEGORIES.CHEST,
    name: 'Old Bundle Chest',
    nameTr: 'Eski Bohça Sandığı',
    description: 'A sturdy merchant chest with guaranteed loot and stronger VIP odds.',
    descriptionTr: 'Boş çıkmayan, güçlü VIP ve altın ödülleri barındıran tüccar sandığı.',
    shopPrice: 90,
    referenceValue: 90,
    rarity: 'rare',
    purchasableInShop: true,
    tradeable: true,
    usable: true,
  },
  'chest_treasure': {
    id: 'chest_treasure',
    category: ITEM_CATEGORIES.CHEST,
    name: 'Treasure Chest',
    nameTr: 'Define Sandığı',
    description: 'High-stakes royal coffer containing boosters, chest bundles, and huge coin jackpots.',
    descriptionTr: 'İçinde 13x13 Kalem, %10 CD Düşürücü, sandık paketleri ve büyük altın ödülleri bulunan kraliyet sandığı.',
    shopPrice: 270,
    referenceValue: 270,
    rarity: 'legendary',
    purchasableInShop: true,
    tradeable: true,
    usable: true,
  },
  'vip_prince_1h': {
    id: 'vip_prince_1h',
    category: ITEM_CATEGORIES.VIP,
    name: '1h PrinceVIP',
    nameTr: '1 Saatlik PrinceVIP',
    description: 'Activates or extends PrinceVIP for 1 hour.',
    descriptionTr: '1 saatlik PrinceVIP kazandırır veya mevcut süreyi uzatır.',
    vipShopId: 'prince_60m',
    vipTier: 1,
    durationMinutes: 60,
    shopPrice: 65,
    referenceValue: 65,
    rarity: 'uncommon',
    purchasableInShop: true,
    tradeable: true,
    usable: true,
  },
  'vip_king_1h': {
    id: 'vip_king_1h',
    category: ITEM_CATEGORIES.VIP,
    name: '1h KingVIP',
    nameTr: '1 Saatlik KingVIP',
    description: 'Activates or extends KingVIP for 1 hour.',
    descriptionTr: '1 saatlik KingVIP kazandırır veya mevcut süreyi uzatır.',
    vipShopId: 'king_60m',
    vipTier: 2,
    durationMinutes: 60,
    shopPrice: 100,
    referenceValue: 100,
    rarity: 'rare',
    purchasableInShop: true,
    tradeable: true,
    usable: true,
  },
  'vip_emperor_1h': {
    id: 'vip_emperor_1h',
    category: ITEM_CATEGORIES.VIP,
    name: '1h EmperorVIP',
    nameTr: '1 Saatlik EmperorVIP',
    description: 'Activates or extends EmperorVIP for 1 hour.',
    descriptionTr: '1 saatlik EmperorVIP kazandırır veya mevcut süreyi uzatır.',
    vipShopId: 'emperor_60m',
    vipTier: 3,
    durationMinutes: 60,
    shopPrice: 190,
    referenceValue: 190,
    rarity: 'epic',
    purchasableInShop: true,
    tradeable: true,
    usable: true,
  },
  'boost_cd_10_1h': {
    id: 'boost_cd_10_1h',
    category: ITEM_CATEGORIES.BOOST,
    name: '1h 10% CD Reducer',
    nameTr: '1 Saatlik %10 CD Düşürücü',
    description: 'Reduces final pixel cooldown by an extra 10% for 1 hour. Cannot stack while active.',
    descriptionTr: 'Son bekleme süresini 1 saat boyunca ekstra %10 düşürür. Aktifken ikincisi kullanılamaz.',
    durationMinutes: 60,
    shopPrice: null,
    referenceValue: 300,
    rarity: 'legendary',
    purchasableInShop: false,
    tradeable: true,
    usable: true,
  },
  'boost_brush_13_1h': {
    id: 'boost_brush_13_1h',
    category: ITEM_CATEGORIES.BOOST,
    name: '1h 13x13 Brush',
    nameTr: '1 Saatlik 13x13 Kalem',
    description: 'Unlocks the massive 13x13 brush size for 1 hour.',
    descriptionTr: '1 saat boyunca devasa 13x13 kalem boyutunu açar.',
    durationMinutes: 60,
    shopPrice: null,
    referenceValue: 300,
    rarity: 'legendary',
    purchasableInShop: false,
    tradeable: true,
    usable: true,
  },
};

export const ITEM_LIST = Object.values(ITEM_CATALOG);

export function getCatalogItem(itemId) {
  if (typeof itemId !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(ITEM_CATALOG, itemId)
    ? ITEM_CATALOG[itemId]
    : null;
}

export function getItemByVipShopId(vipShopId) {
  return ITEM_LIST.find((it) => it.vipShopId === vipShopId) || null;
}

function getDropValue(entry) {
  if (entry.rewardType === 'nothing') return 0;
  if (entry.rewardType === 'coins') return Math.max(0, Number(entry.coins) || 0);
  if (entry.rewardType === 'item') {
    const item = getCatalogItem(entry.itemId);
    const qty = Math.max(1, Number(entry.quantity) || 1);
    return (item?.referenceValue || 0) * qty;
  }
  return 0;
}

/**
 * Normalizes a chest's raw loot table so total probability equals EXACTLY
 * 100.00% (10,000 basis points = 0.01% resolution).
 *
 * Any missing percentage below 100% is distributed proportionally across
 * loss-making drops (`value < chestPrice`) using their base weights and
 * largest-remainder basis-point rounding.
 */
export function normalizeChestLootTable(chestPrice, rawDrops) {
  const TOTAL_BPS = 10000;
  const entries = rawDrops.map((raw, idx) => {
    const value = getDropValue(raw);
    const baseBps = Math.round(Number(raw.baseChance) * 100);
    return {
      ...raw,
      index: idx,
      value,
      isLoss: value < chestPrice,
      isProfit: value > chestPrice,
      baseBps,
      finalBps: baseBps,
    };
  });

  const baseSumBps = entries.reduce((sum, e) => sum + e.baseBps, 0);
  const missingBps = TOTAL_BPS - baseSumBps;

  if (missingBps > 0) {
    const lossEntries = entries.filter((e) => e.isLoss && e.baseBps > 0);
    const totalLossBaseBps = lossEntries.reduce((sum, e) => sum + e.baseBps, 0);
    if (totalLossBaseBps > 0) {
      let distributed = 0;
      const remainders = lossEntries.map((entry) => {
        const exactShare = (missingBps * entry.baseBps) / totalLossBaseBps;
        const whole = Math.floor(exactShare);
        distributed += whole;
        entry.finalBps += whole;
        return { entry, frac: exactShare - whole };
      });
      remainders.sort((a, b) => (b.frac - a.frac) || (b.entry.baseBps - a.entry.baseBps));
      const leftover = missingBps - distributed;
      for (let i = 0; i < leftover; i += 1) {
        remainders[i % remainders.length].entry.finalBps += 1;
      }
    }
  }

  return entries.map((e) => ({
    id: e.id,
    rewardType: e.rewardType,
    itemId: e.itemId || null,
    quantity: e.rewardType === 'item' ? Math.max(1, Number(e.quantity) || 1) : 0,
    coins: e.rewardType === 'coins' ? Math.max(0, Number(e.coins) || 0) : 0,
    label: e.label,
    labelTr: e.labelTr,
    value: e.value,
    isLoss: e.isLoss,
    isProfit: e.isProfit,
    baseChance: e.baseBps / 100,
    chance: e.finalBps / 100,
    weightBps: e.finalBps,
  }));
}

const RAW_CHEST_SPECS = [
  {
    id: 'chest_broken',
    price: 40,
    rareAnnounceMaxChance: 3,
    drops: [
      { id: 'cd_10', rewardType: 'item', itemId: 'boost_cd_10_1h', quantity: 1, baseChance: 0.2, label: '1h 10% CD Reducer', labelTr: '1 Saatlik %10 CD Düşürücü' },
      { id: 'vip_emperor', rewardType: 'item', itemId: 'vip_emperor_1h', quantity: 1, baseChance: 1, label: '1h EmperorVIP', labelTr: '1 Saatlik EmperorVIP' },
      { id: 'vip_king', rewardType: 'item', itemId: 'vip_king_1h', quantity: 1, baseChance: 5, label: '1h KingVIP', labelTr: '1 Saatlik KingVIP' },
      { id: 'vip_prince', rewardType: 'item', itemId: 'vip_prince_1h', quantity: 1, baseChance: 5, label: '1h PrinceVIP', labelTr: '1 Saatlik PrinceVIP' },
      { id: 'coins_300', rewardType: 'coins', coins: 300, baseChance: 1, label: '300 Gold', labelTr: '300 Altın' },
      { id: 'coins_150', rewardType: 'coins', coins: 150, baseChance: 2, label: '150 Gold', labelTr: '150 Altın' },
      { id: 'coins_90', rewardType: 'coins', coins: 90, baseChance: 3, label: '90 Gold', labelTr: '90 Altın' },
      { id: 'coins_60', rewardType: 'coins', coins: 60, baseChance: 5, label: '60 Gold', labelTr: '60 Altın' },
      { id: 'coins_50', rewardType: 'coins', coins: 50, baseChance: 5, label: '50 Gold', labelTr: '50 Altın' },
      { id: 'coins_30', rewardType: 'coins', coins: 30, baseChance: 10, label: '30 Gold', labelTr: '30 Altın' },
      { id: 'nothing', rewardType: 'nothing', baseChance: 57.8, label: 'Nothing', labelTr: 'Hiçbir Şey' },
    ],
  },
  {
    id: 'chest_old_bundle',
    price: 90,
    rareAnnounceMaxChance: 3,
    drops: [
      { id: 'cd_10', rewardType: 'item', itemId: 'boost_cd_10_1h', quantity: 1, baseChance: 0.35, label: '1h 10% CD Reducer', labelTr: '1 Saatlik %10 CD Düşürücü' },
      { id: 'vip_emperor', rewardType: 'item', itemId: 'vip_emperor_1h', quantity: 1, baseChance: 2.2, label: '1h EmperorVIP', labelTr: '1 Saatlik EmperorVIP' },
      { id: 'vip_king', rewardType: 'item', itemId: 'vip_king_1h', quantity: 1, baseChance: 15, label: '1h KingVIP', labelTr: '1 Saatlik KingVIP' },
      { id: 'vip_prince', rewardType: 'item', itemId: 'vip_prince_1h', quantity: 1, baseChance: 10, label: '1h PrinceVIP', labelTr: '1 Saatlik PrinceVIP' },
      { id: 'coins_300', rewardType: 'coins', coins: 300, baseChance: 2, label: '300 Gold', labelTr: '300 Altın' },
      { id: 'coins_150', rewardType: 'coins', coins: 150, baseChance: 3, label: '150 Gold', labelTr: '150 Altın' },
      { id: 'coins_90', rewardType: 'coins', coins: 90, baseChance: 5, label: '90 Gold', labelTr: '90 Altın' },
      { id: 'coins_60', rewardType: 'coins', coins: 60, baseChance: 19.85, label: '60 Gold', labelTr: '60 Altın' },
      { id: 'coins_50', rewardType: 'coins', coins: 50, baseChance: 15, label: '50 Gold', labelTr: '50 Altın' },
      { id: 'coins_30', rewardType: 'coins', coins: 30, baseChance: 10, label: '30 Gold', labelTr: '30 Altın' },
    ],
  },
  {
    id: 'chest_treasure',
    price: 270,
    rareAnnounceMaxChance: 5,
    drops: [
      { id: 'vip_emperor', rewardType: 'item', itemId: 'vip_emperor_1h', quantity: 1, baseChance: 20, label: '1h EmperorVIP', labelTr: '1 Saatlik EmperorVIP' },
      { id: 'vip_king', rewardType: 'item', itemId: 'vip_king_1h', quantity: 1, baseChance: 17, label: '1h KingVIP', labelTr: '1 Saatlik KingVIP' },
      { id: 'vip_prince', rewardType: 'item', itemId: 'vip_prince_1h', quantity: 1, baseChance: 15, label: '1h PrinceVIP', labelTr: '1 Saatlik PrinceVIP' },
      { id: 'chest_treasure_1', rewardType: 'item', itemId: 'chest_treasure', quantity: 1, baseChance: 5, label: '1x Treasure Chest', labelTr: '1x Define Sandığı' },
      { id: 'cd_10', rewardType: 'item', itemId: 'boost_cd_10_1h', quantity: 1, baseChance: 1.5, label: '1h 10% CD Reducer', labelTr: '1 Saatlik %10 CD Düşürücü' },
      { id: 'brush_13', rewardType: 'item', itemId: 'boost_brush_13_1h', quantity: 1, baseChance: 1.5, label: '1h 13x13 Brush', labelTr: '1 Saatlik 13x13 Kalem' },
      { id: 'chest_broken_10', rewardType: 'item', itemId: 'chest_broken', quantity: 10, baseChance: 5, label: '10x Broken Chest', labelTr: '10x Kırık Sandık' },
      { id: 'chest_old_bundle_5', rewardType: 'item', itemId: 'chest_old_bundle', quantity: 5, baseChance: 5, label: '5x Old Bundle Chest', labelTr: '5x Eski Bohça Sandığı' },
      { id: 'chest_treasure_2', rewardType: 'item', itemId: 'chest_treasure', quantity: 2, baseChance: 1, label: '2x Treasure Chest', labelTr: '2x Define Sandığı' },
      { id: 'coins_300', rewardType: 'coins', coins: 300, baseChance: 9, label: '300 Gold', labelTr: '300 Altın' },
      { id: 'coins_400', rewardType: 'coins', coins: 400, baseChance: 4, label: '400 Gold', labelTr: '400 Altın' },
      { id: 'coins_800', rewardType: 'coins', coins: 800, baseChance: 1.5, label: '800 Gold', labelTr: '800 Altın' },
    ],
  },
];

export const CHEST_DEFINITIONS = RAW_CHEST_SPECS.reduce((acc, spec) => {
  const catalogItem = ITEM_CATALOG[spec.id];
  const drops = normalizeChestLootTable(spec.price, spec.drops);
  acc[spec.id] = {
    id: spec.id,
    name: catalogItem.name,
    nameTr: catalogItem.nameTr,
    description: catalogItem.description,
    descriptionTr: catalogItem.descriptionTr,
    price: spec.price,
    rarity: catalogItem.rarity,
    rareAnnounceMaxChance: spec.rareAnnounceMaxChance,
    drops,
  };
  return acc;
}, {});

export const CHEST_LIST = Object.values(CHEST_DEFINITIONS);

export function getChestDefinition(chestId) {
  if (typeof chestId !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(CHEST_DEFINITIONS, chestId)
    ? CHEST_DEFINITIONS[chestId]
    : null;
}

/**
 * Returns true if the drop is profitable (`value > chest.price`) AND low
 * probability, qualifying for a server-wide ornamental announcement banner.
 */
export function isRareProfitableDrop(chestId, drop) {
  const chest = getChestDefinition(chestId);
  if (!chest || !drop || drop.rewardType === 'nothing') return false;
  if (drop.value <= chest.price) return false;
  return drop.chance <= chest.rareAnnounceMaxChance;
}

/**
 * Rolls one drop from a chest using an integer basis-point draw in [0, 9999].
 * Callers on the server should pass `(max) => crypto.randomInt(0, max)`.
 */
export function rollChestDrop(chestId, randomIntFn = (max) => Math.floor(Math.random() * max)) {
  const chest = getChestDefinition(chestId);
  if (!chest) {
    throw new Error(`Unknown chest: ${chestId}`);
  }
  const totalWeight = chest.drops.reduce((sum, d) => sum + d.weightBps, 0);
  const rawRoll = Number(randomIntFn(totalWeight));
  const roll = Math.max(0, Math.min(totalWeight - 1, Math.floor(Number.isFinite(rawRoll) ? rawRoll : 0)));

  let cursor = 0;
  for (let i = 0; i < chest.drops.length; i += 1) {
    cursor += chest.drops[i].weightBps;
    if (roll < cursor) {
      return chest.drops[i];
    }
  }
  return chest.drops[chest.drops.length - 1];
}

export function formatChancePercent(chance) {
  const num = Number(chance);
  if (!Number.isFinite(num)) return '0';
  return Number(num.toFixed(2)).toString();
}

export function encodeRareDropEvent(payload) {
  return `${RARE_DROP_PREFIX}${JSON.stringify(payload)}`;
}

export function decodeRareDropEvent(rawMessage) {
  if (typeof rawMessage !== 'string' || !rawMessage.startsWith(RARE_DROP_PREFIX)) {
    return null;
  }
  try {
    const parsed = JSON.parse(rawMessage.slice(RARE_DROP_PREFIX.length));
    if (!parsed || typeof parsed !== 'object' || !parsed.playerName || !parsed.chestId) {
      return null;
    }
    return {
      id: String(parsed.id || `${parsed.playerName}-${parsed.chestId}-${parsed.announcedAt || Date.now()}`),
      playerName: String(parsed.playerName).slice(0, 64),
      chestId: String(parsed.chestId),
      chestName: String(parsed.chestName || ''),
      chestNameTr: String(parsed.chestNameTr || parsed.chestName || ''),
      itemName: String(parsed.itemName || ''),
      itemNameTr: String(parsed.itemNameTr || parsed.itemName || ''),
      chance: Number(parsed.chance) || 0,
      announcedAt: Number(parsed.announcedAt) || Date.now(),
    };
  } catch {
    return null;
  }
}

export function formatRareDropHeadline(payload, lang = 'tr') {
  const player = String(payload?.playerName || 'Player').trim();
  const isTr = String(lang || '').toLowerCase().startsWith('tr');
  const chestName = isTr
    ? String(payload?.chestNameTr || payload?.chestName || 'Sandık')
    : String(payload?.chestName || payload?.chestNameTr || 'Chest');
  const itemName = isTr
    ? String(payload?.itemNameTr || payload?.itemName || 'Nadir Eşya')
    : String(payload?.itemName || payload?.itemNameTr || 'Rare Item');
  const chanceStr = formatChancePercent(payload?.chance);

  if (isTr) {
    return `${player}, ${chestName}'dan %${chanceStr} ihtimalle ${itemName} kazandı!`;
  }
  return `${player} won ${itemName} from ${chestName} (${chanceStr}% chance)!`;
}

/**
 * Checks whether a timed boost (`cdBoostExpires` or `brush13Expires`) is active.
 */
export function isBoostActive(expiresAt, nowMs = Date.now()) {
  if (!expiresAt) return false;
  const expMs = expiresAt instanceof Date
    ? expiresAt.getTime()
    : new Date(expiresAt).getTime();
  return Number.isFinite(expMs) && expMs > nowMs;
}

/**
 * Validates activating a 1-hour 10% Cooldown Reducer.
 * Strictly prohibits activating a second CD reducer while one is already active.
 */
export function evaluateCdBoostActivation({ currentExpiresAt = null, nowMs = Date.now() } = {}) {
  if (isBoostActive(currentExpiresAt, nowMs)) {
    return {
      ok: false,
      error: 'A 10% cooldown reducer is already active. You cannot use another until it expires.',
      newExpiresAt: null,
    };
  }
  return {
    ok: true,
    error: null,
    newExpiresAt: new Date(nowMs + BOOST_DURATION_MS),
  };
}

/**
 * Computes new expiry for activating a 1-hour 13x13 Brush (extends if already active).
 */
export function evaluateBrush13Activation({ currentExpiresAt = null, nowMs = Date.now() } = {}) {
  const baseMs = isBoostActive(currentExpiresAt, nowMs)
    ? new Date(currentExpiresAt).getTime()
    : nowMs;
  return {
    ok: true,
    extended: baseMs > nowMs,
    newExpiresAt: new Date(baseMs + BOOST_DURATION_MS),
  };
}

/**
 * Applies the 10% Cooldown Reducer multiplicatively ON TOP of the final
 * cooldown (after VIP / Void / Chaos / Country reductions).
 */
export function applyCdBoostToCooldown(finalCooldownMs, cdBoostActive = false) {
  const base = Math.max(0, Math.floor(Number(finalCooldownMs) || 0));
  if (!cdBoostActive || base <= 0) {
    return base;
  }
  return Math.max(0, Math.round(base * CD_BOOST_MULTIPLIER));
}

/**
 * Pure validation for creating a player marketplace listing.
 */
export function validateMarketplaceListing({
  itemId,
  quantity,
  totalPrice,
  ownedQuantity = 0,
  activeUserListingCount = 0,
} = {}) {
  const item = getCatalogItem(itemId);
  if (!item || !item.tradeable) {
    return { ok: false, error: 'This item cannot be listed on the marketplace.' };
  }
  const qty = Number(quantity);
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > MARKETPLACE_MAX_QUANTITY) {
    return { ok: false, error: `Quantity must be between 1 and ${MARKETPLACE_MAX_QUANTITY}.` };
  }
  const price = Number(totalPrice);
  if (!Number.isSafeInteger(price) || price < MARKETPLACE_MIN_PRICE || price > MARKETPLACE_MAX_PRICE) {
    return {
      ok: false,
      error: `Price must be between ${MARKETPLACE_MIN_PRICE} and ${MARKETPLACE_MAX_PRICE.toLocaleString()} coins.`,
    };
  }
  const owned = Math.max(0, Math.floor(Number(ownedQuantity) || 0));
  if (owned < qty) {
    return { ok: false, error: 'You do not own enough of this item in your inventory.' };
  }
  if (Number(activeUserListingCount) >= MARKETPLACE_MAX_ACTIVE_PER_USER) {
    return {
      ok: false,
      error: `You can have at most ${MARKETPLACE_MAX_ACTIVE_PER_USER} active marketplace listings at once.`,
    };
  }
  return {
    ok: true,
    item,
    quantity: qty,
    totalPrice: price,
  };
}

/**
 * Pure validation for purchasing an active marketplace listing.
 */
export function validateMarketplacePurchase({
  listing,
  buyerId,
  buyerBalance,
} = {}) {
  if (!listing || listing.status !== 'active') {
    return { ok: false, error: 'This listing is no longer available.' };
  }
  if (Number(listing.sellerId) === Number(buyerId)) {
    return { ok: false, error: 'You cannot buy your own listing.' };
  }
  const price = Math.max(0, Math.floor(Number(listing.totalPrice) || 0));
  const balance = Math.max(0, Math.floor(Number(buyerBalance) || 0));
  if (price <= 0) {
    return { ok: false, error: 'Invalid listing price.' };
  }
  if (balance < price) {
    return { ok: false, error: `Insufficient coins. You need ${price.toLocaleString()} coins.` };
  }
  return {
    ok: true,
    price,
    itemId: listing.itemId,
    quantity: Math.max(1, Math.floor(Number(listing.quantity) || 1)),
    sellerId: Number(listing.sellerId),
  };
}
