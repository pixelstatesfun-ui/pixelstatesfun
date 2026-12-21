/*
 * Pure economy, war progress, and adaptive soundtrack rules.
 * Shared across MariaDB backend routes, pixel draw hooks, and React/Preact UI.
 */

export const COST_CREATE_FACTION = 50;
export const COST_DECLARE_WAR = 90;
export const COST_CREATE_UNION = 30;
export const COST_UNION_WAR_APPROVAL = 180;

export const DEFAULT_FACTION_TAX_PERCENT = 3;
export const MAX_FACTION_TAX_PERCENT = 20;
export const DEFAULT_FACTION_WEALTH_TAX_PERCENT = 0;
export const MAX_FACTION_WEALTH_TAX_PERCENT = 2;
export const MAX_TRIBUTE_PER_DAY = 25;
export const FACTION_LEADER_DAILY_SEIZE_PERCENT = 10;
export const UNION_DAILY_DUES_PERCENT = 1;
export const PIXELS_PER_COIN = 1000;

export const FACTION_RANK_THRESHOLDS = Object.freeze([
  { code: 'empire', title: 'Empire', minMembers: 500, maxTaxRate: 20 },
  { code: 'great-kingdom', title: 'Great Kingdom', minMembers: 250, maxTaxRate: 18 },
  { code: 'kingdom', title: 'Kingdom', minMembers: 100, maxTaxRate: 15 },
  { code: 'horde', title: 'Horde', minMembers: 50, maxTaxRate: 12 },
  { code: 'princedom', title: 'Princedom', minMembers: 25, maxTaxRate: 10 },
  { code: 'baronship', title: 'Baronship', minMembers: 10, maxTaxRate: 7 },
  { code: 'tribe', title: 'Tribe', minMembers: 5, maxTaxRate: 5 },
  { code: 'chiefdom', title: 'Chiefdom', minMembers: 1, maxTaxRate: 3 },
]);

export const FACTION_RANK_MAX_TAX_RATES = Object.freeze({
  chiefdom: 3,
  tribe: 5,
  baronship: 7,
  princedom: 10,
  horde: 12,
  kingdom: 15,
  'great-kingdom': 18,
  empire: 20,
});

/**
 * Resolves a canonical faction rank code from an explicit rankCode or
 * falls back to memberCount thresholds (chiefdom -> empire).
 */
export function resolveFactionRankCode(rankCode = null, memberCount = 1) {
  if (typeof rankCode === 'string' && rankCode.trim()) {
    const normalized = rankCode.trim().toLowerCase().replace(/\s+/g, '-');
    if (Object.prototype.hasOwnProperty.call(FACTION_RANK_MAX_TAX_RATES, normalized)) {
      return normalized;
    }
  }
  const count = Math.max(1, Math.floor(Number(memberCount) || 1));
  for (let i = 0; i < FACTION_RANK_THRESHOLDS.length; i += 1) {
    if (count >= FACTION_RANK_THRESHOLDS[i].minMembers) {
      return FACTION_RANK_THRESHOLDS[i].code;
    }
  }
  return 'chiefdom';
}

/**
 * Returns the maximum allowed faction income tax percentage for a faction tier.
 * Scales from Chiefdom (3%) up to Princedom (10%) and Empire (20%).
 */
export function getMaxFactionTaxRateForRank(rankCode = null, memberCount = 1) {
  const code = resolveFactionRankCode(rankCode, memberCount);
  return FACTION_RANK_MAX_TAX_RATES[code] ?? DEFAULT_FACTION_TAX_PERCENT;
}

/**
 * Accumulates placed pixels toward in-game coins at a rate of 1 coin per
 * `pixelsPerCoin` (default 1,000) placed pixels, preserving remainder progress.
 */
export function calculatePixelCoinAccrual({
  previousPixelProgress = 0,
  pixelsPlaced = 0,
  pixelsPerCoin = PIXELS_PER_COIN,
} = {}) {
  const rate = Math.max(1, Math.floor(Number(pixelsPerCoin) || PIXELS_PER_COIN));
  const prev = Math.max(0, Math.floor(Number(previousPixelProgress) || 0));
  const placed = Math.max(0, Math.floor(Number(pixelsPlaced) || 0));
  const total = prev + placed;
  return {
    coinsEarned: Math.floor(total / rate),
    newPixelProgress: total % rate,
    pixelsPerCoin: rate,
  };
}

export const SOUNDTRACK_PLAYLISTS = {
  peace: [
    '/assets/aistudio/Fireflies_and_Stardust_28d557e8.mp3',
    '/assets/aistudio/A_Very_Brady_Special_5b7d3a5d.mp3',
    '/assets/aistudio/Wholesome_9eadc79a.mp3',
    '/assets/aistudio/Royal_Coupling_893735fa.mp3',
    '/assets/aistudio/Mana_Two_-_Part_2_68b491c3.mp3',
    '/assets/aistudio/Mana_Two_-_Part_3_1b1024c9.mp3',
  ],
  war: [
    '/assets/aistudio/Vanishing_76c7857f.mp3',
    '/assets/aistudio/The_Britons_00e766ef.mp3',
    '/assets/aistudio/Industrial_Cinematic_bfe3cf4e.mp3',
    '/assets/aistudio/Gothamlicious_93a68499.mp3',
  ],
  combat: [
    '/assets/aistudio/Corruption_46194f2d.mp3',
    '/assets/aistudio/Final_Battle_of_the_Dark_Wizards_f4b4321a.mp3',
    '/assets/aistudio/Killers_5a47315f.mp3',
    '/assets/aistudio/Death_and_Axes_b4b59a09.mp3',
    '/assets/aistudio/Strength_of_the_Titans_7b97a925.mp3',
  ],
};

/**
 * Clamp faction income tax percentage to [0, maxRate] (up to 2 decimals).
 */
export function clampFactionTaxRate(rawRate, maxRate = MAX_FACTION_TAX_PERCENT) {
  const num = Number(rawRate);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const maxNum = Number(maxRate);
  const ceiling = Number.isFinite(maxNum) && maxNum >= 0
    ? Math.min(MAX_FACTION_TAX_PERCENT, maxNum)
    : MAX_FACTION_TAX_PERCENT;
  return Math.min(ceiling, Math.round(num * 100) / 100);
}

/**
 * Resolves a faction's effective income tax rate from persisted DB state,
 * defaulting to DEFAULT_FACTION_TAX_PERCENT (3%) when no explicit rate has been
 * saved yet while preserving explicit 0% overrides and respecting the tier cap.
 */
export function resolveEffectiveFactionTaxRate(rawRate, maxRate = MAX_FACTION_TAX_PERCENT) {
  if (rawRate === null || rawRate === undefined || rawRate === '') {
    return clampFactionTaxRate(DEFAULT_FACTION_TAX_PERCENT, maxRate);
  }
  const num = Number(rawRate);
  if (!Number.isFinite(num)) {
    return clampFactionTaxRate(DEFAULT_FACTION_TAX_PERCENT, maxRate);
  }
  return clampFactionTaxRate(num, maxRate);
}

/**
 * Clamp faction wealth tax percentage to [0, maxRate] (up to 2 decimals).
 */
export function clampFactionWealthTaxRate(rawRate, maxRate = MAX_FACTION_WEALTH_TAX_PERCENT) {
  const cap = Math.max(0, Number(maxRate) || 0);
  if (cap <= 0) return 0;
  const num = Number(rawRate);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(cap, Math.round(num * 100) / 100);
}

/**
 * Resolves a faction's effective daily wealth tax rate (defaults to 0%, max cap).
 */
export function resolveEffectiveFactionWealthTaxRate(
  rawRate,
  maxRate = MAX_FACTION_WEALTH_TAX_PERCENT,
) {
  const cap = Math.max(0, Number(maxRate) || 0);
  if (cap <= 0) return 0;
  if (rawRate === null || rawRate === undefined || rawRate === '') {
    return Math.min(DEFAULT_FACTION_WEALTH_TAX_PERCENT, cap);
  }
  const num = Number(rawRate);
  if (!Number.isFinite(num)) {
    return Math.min(DEFAULT_FACTION_WEALTH_TAX_PERCENT, cap);
  }
  return clampFactionWealthTaxRate(num, cap);
}

/**
 * Computes a member's daily wealth tax based on their current coin balance.
 * Tax-exempt members always pay 0.
 */
export function calculateDailyMemberWealthTax({
  memberBalance = 0,
  wealthTaxRatePercent = 0,
  maxWealthTaxRate = MAX_FACTION_WEALTH_TAX_PERCENT,
  taxExempt = false,
} = {}) {
  if (taxExempt) return 0;
  const bal = Math.max(0, Math.floor(Number(memberBalance) || 0));
  const rate = clampFactionWealthTaxRate(wealthTaxRatePercent, maxWealthTaxRate);
  if (bal <= 0 || rate <= 0) return 0;
  return Math.floor((bal * rate) / 100);
}

/**
 * Clamp treaty daily tribute amount to [1, maxTribute] integer (25 standard, 45 for Liberal Democracy).
 */
export function clampTributeAmount(rawAmount, maxTribute = MAX_TRIBUTE_PER_DAY) {
  const cap = Math.max(1, Math.round(Number(maxTribute) || MAX_TRIBUTE_PER_DAY));
  const num = Number(rawAmount);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round(num);
  if (rounded <= 0) return 0;
  return Math.min(cap, rounded);
}

/**
 * Computes how much tax should be withheld from a batch of newly earned pixels
 * so that total tax paid today never exceeds `taxRatePercent`% of the player's
 * cumulative daily income. Tax-exempt members always pay 0.
 */
export function calculateIncrementalMemberTax({
  previousDailyEarned = 0,
  newCoinsEarned = 0,
  previousDailyTaxPaid = 0,
  taxRatePercent = 0,
  maxTaxRate = MAX_FACTION_TAX_PERCENT,
  taxExempt = false,
} = {}) {
  const earned = Math.max(0, Math.floor(Number(newCoinsEarned) || 0));
  if (earned <= 0) {
    return { playerNet: 0, factionTax: 0, newDailyEarned: Math.max(0, Math.floor(Number(previousDailyEarned) || 0)) };
  }
  const prevEarned = Math.max(0, Math.floor(Number(previousDailyEarned) || 0));
  const prevTax = Math.max(0, Math.floor(Number(previousDailyTaxPaid) || 0));
  const newDailyEarned = prevEarned + earned;

  if (taxExempt) {
    return { playerNet: earned, factionTax: 0, newDailyEarned };
  }
  const rate = clampFactionTaxRate(taxRatePercent, maxTaxRate);
  if (rate <= 0) {
    return { playerNet: earned, factionTax: 0, newDailyEarned };
  }

  const targetTotalTax = Math.floor((newDailyEarned * rate) / 100);
  const deltaTax = Math.max(0, Math.min(earned, targetTotalTax - prevTax));
  return {
    playerNet: earned - deltaTax,
    factionTax: deltaTax,
    newDailyEarned,
  };
}

/**
 * Normalizes a SQL DATE/DATETIME value (string or JS Date returned by MariaDB)
 * into a canonical 'YYYY-MM-DD' date key without String(Date).slice(0, 10)
 * formatting bugs or local-midnight UTC shifts.
 */
export function normalizeUtcDateKey(value) {
  if (!value) return null;
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) return null;
    const isUtcMidnight = value.getUTCHours() === 0
      && value.getUTCMinutes() === 0
      && value.getUTCSeconds() === 0
      && value.getUTCMilliseconds() === 0;
    const year = isUtcMidnight ? value.getUTCFullYear() : value.getFullYear();
    const month = (isUtcMidnight ? value.getUTCMonth() : value.getMonth()) + 1;
    const day = isUtcMidnight ? value.getUTCDate() : value.getDate();
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  const str = String(value).trim();
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(str);
  if (isoMatch) {
    return isoMatch[1];
  }
  const parsed = new Date(str);
  if (!Number.isFinite(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

/**
 * Calculates how much a Faction Leader may withdraw today (max 10% of treasury,
 * at most once per UTC day). Supports an optional `requestedAmount` up to the
 * 10% daily cap; defaults to the full 10% allowance when omitted.
 */
export function calculateFactionLeaderSeizure({
  treasuryBalance = 0,
  lastSeizeDate = null,
  todayDate = new Date().toISOString().slice(0, 10),
  requestedAmount = null,
} = {}) {
  const bal = Math.max(0, Math.floor(Number(treasuryBalance) || 0));
  const today = normalizeUtcDateKey(todayDate);
  const lastSeize = normalizeUtcDateKey(lastSeizeDate);
  if (lastSeize && today && lastSeize === today) {
    return {
      allowed: false,
      amount: 0,
      maxAmount: 0,
      reason: 'Already withdrew daily treasury allowance today.',
    };
  }
  const maxAmount = Math.floor((bal * FACTION_LEADER_DAILY_SEIZE_PERCENT) / 100);
  if (maxAmount <= 0) {
    return {
      allowed: false,
      amount: 0,
      maxAmount: 0,
      reason: `Faction treasury must hold at least 10 coins to withdraw ${FACTION_LEADER_DAILY_SEIZE_PERCENT}%.`,
    };
  }
  let amount = maxAmount;
  if (requestedAmount !== null && requestedAmount !== undefined && requestedAmount !== '') {
    const parsed = Math.floor(Number(requestedAmount));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return {
        allowed: false,
        amount: 0,
        maxAmount,
        reason: 'Enter a valid withdrawal amount.',
      };
    }
    if (parsed > maxAmount) {
      return {
        allowed: false,
        amount: 0,
        maxAmount,
        reason: `Daily leader withdrawal is capped at ${maxAmount} coins (${FACTION_LEADER_DAILY_SEIZE_PERCENT}% of treasury).`,
      };
    }
    amount = parsed;
  }
  return { allowed: true, amount, maxAmount, reason: '' };
}

/**
 * Calculates daily Union dues (1% standard, 4% for Socialism-founded Unions).
 */
export function calculateUnionDailyDues(
  factionTreasuryBalance,
  duesPercent = UNION_DAILY_DUES_PERCENT,
) {
  const bal = Math.max(0, Math.floor(Number(factionTreasuryBalance) || 0));
  const pct = Math.max(0, Number(duesPercent) || 0);
  if (bal <= 0 || pct <= 0) return 0;
  return Math.floor((bal * pct) / 100);
}

/**
 * Calculates how much a Union Leader may seize today.
 * Strictly capped to TODAY's incoming daily dues revenue (dailyTaxPool) —
 * donated funds in Union treasury can NEVER be seized or withdrawn.
 */
export function calculateUnionLeaderSeizure({
  dailyDuesCollectedToday = 0,
  unionBalance = 0,
  lastDuesDate = null,
  lastSeizeDate = null,
  todayDate = new Date().toISOString().slice(0, 10),
} = {}) {
  const today = normalizeUtcDateKey(todayDate);
  const lastSeize = normalizeUtcDateKey(lastSeizeDate);
  const lastDues = normalizeUtcDateKey(lastDuesDate);
  if (lastSeize && today && lastSeize === today) {
    return { allowed: false, amount: 0, reason: 'Already seized today\'s Union dues revenue.' };
  }
  if (!lastDues || !today || lastDues !== today) {
    return { allowed: false, amount: 0, reason: 'No Union daily dues collected today to seize.' };
  }
  const pool = Math.max(0, Math.floor(Number(dailyDuesCollectedToday) || 0));
  const bal = Math.max(0, Math.floor(Number(unionBalance) || 0));
  const amount = Math.min(pool, bal);
  if (amount <= 0) {
    return { allowed: false, amount: 0, reason: 'No seizable daily dues available (donations cannot be withdrawn).' };
  }
  return { allowed: true, amount, reason: '' };
}

/**
 * Computes War Progress tug-of-war percentages between attacker (left) and
 * defender (right). Defaults to 50/50 when no battle pixels have been placed.
 */
export function calculateWarProgress(leftPixels, rightPixels) {
  const left = Math.max(0, Math.floor(Number(leftPixels) || 0));
  const right = Math.max(0, Math.floor(Number(rightPixels) || 0));
  const total = left + right;
  if (total === 0) {
    return {
      leftPixels: 0,
      rightPixels: 0,
      totalPixels: 0,
      leftPercent: 50,
      rightPercent: 50,
      leader: 'tied',
    };
  }
  const leftPercent = Math.max(2, Math.min(98, Math.round((left / total) * 1000) / 10));
  const rightPercent = Math.round((100 - leftPercent) * 10) / 10;
  return {
    leftPixels: left,
    rightPixels: right,
    totalPixels: total,
    leftPercent,
    rightPercent,
    leader: left > right ? 'left' : (right > left ? 'right' : 'tied'),
  };
}

/**
 * Determines which soundtrack mood should play for the player:
 * - 'combat': actively fighting in a battle zone where two warring sides clash
 * - 'war': faction is in at least one active war, not currently in active combat
 * - 'peace': not at war
 */
export function selectSoundtrackMood({
  isAtWar = false,
  inActiveCombat = false,
} = {}) {
  if (inActiveCombat) return 'combat';
  if (isAtWar) return 'war';
  return 'peace';
}

/**
 * Checks whether a point (x, y) is near or inside any active war zone box.
 */
export function isPointInWarZone(x, y, zones = [], padding = 192) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Array.isArray(zones) || !zones.length) {
    return false;
  }
  for (let i = 0; i < zones.length; i += 1) {
    const z = zones[i];
    if (!z) continue;
    const minX = Number.isFinite(z.minX) ? z.minX : (Number(z.x) - 64);
    const maxX = Number.isFinite(z.maxX) ? z.maxX : (Number(z.x) + 64);
    const minY = Number.isFinite(z.minY) ? z.minY : (Number(z.y) - 64);
    const maxY = Number.isFinite(z.maxY) ? z.maxY : (Number(z.y) + 64);
    if (
      x >= minX - padding
      && x <= maxX + padding
      && y >= minY - padding
      && y <= maxY + padding
    ) {
      return true;
    }
  }
  return false;
}

export const VIP_SHOP_ITEMS = [
  {
    id: 'prince_60m',
    tier: 1,
    name: 'PrinceVIP',
    durationMinutes: 60,
    cost: 65,
    requiresDiscord: false,
  },
  {
    id: 'king_60m',
    tier: 2,
    name: 'KingVIP',
    durationMinutes: 60,
    cost: 100,
    requiresDiscord: false,
  },
  {
    id: 'emperor_60m',
    tier: 3,
    name: 'EmperorVIP',
    durationMinutes: 60,
    cost: 190,
    requiresDiscord: false,
  },
];

const LEGACY_VIP_ITEM_ALIASES = new Map([
  ['prince_30m', 'prince_60m'],
  ['king_30m', 'king_60m'],
  ['emperor_30m', 'emperor_60m'],
]);

export function getVipShopItem(itemId) {
  const canonicalId = LEGACY_VIP_ITEM_ALIASES.get(itemId) || itemId;
  return VIP_SHOP_ITEMS.find((it) => it.id === canonicalId) || null;
}

/**
 * Pure validation and expiry calculation for purchasing temporary VIP with
 * in-game coins. Never requires Discord verification.
 */
export function evaluateVipShopPurchase({
  currentVipTier = 0,
  currentVipExpires = null,
  itemId = '',
  userBalance = 0,
  nowMs = Date.now(),
} = {}) {
  const item = getVipShopItem(itemId);
  if (!item) {
    return { ok: false, error: 'Invalid shop item selected.' };
  }
  const balance = Math.max(0, Math.floor(Number(userBalance) || 0));
  if (balance < item.cost) {
    return {
      ok: false,
      error: `Insufficient coins. You need ${item.cost} coins for ${item.name}.`,
    };
  }

  const curTier = Math.max(0, Math.floor(Number(currentVipTier) || 0));
  const curExpMs = currentVipExpires ? new Date(currentVipExpires).getTime() : null;
  const isPermanent = curTier > 0 && curExpMs === null;
  const isActive = curTier > 0 && (isPermanent || (Number.isFinite(curExpMs) && curExpMs > nowMs));

  if (isActive && isPermanent && curTier >= item.tier) {
    return {
      ok: false,
      error: 'You already have permanent VIP of this tier or higher.',
    };
  }
  if (isActive && curTier > item.tier) {
    return {
      ok: false,
      error: 'You already have a higher active VIP tier.',
    };
  }

  const addMs = item.durationMinutes * 60 * 1000;
  const extended = isActive && curTier === item.tier && Number.isFinite(curExpMs) && curExpMs > nowMs;
  const newExpiresMs = extended ? curExpMs + addMs : nowMs + addMs;

  return {
    ok: true,
    item,
    cost: item.cost,
    newVipTier: item.tier,
    newExpiresAt: new Date(newExpiresMs),
    extended,
    requiresDiscord: false,
  };
}

