export const MAX_PROFILE_BIO_LENGTH = 300;
export const MAX_PINNED_ACHIEVEMENTS = 6;
export const MAX_PINNED_BADGES = 6;

export const ACHIEVEMENT_RARITY_ORDER = {
  legendary: 5,
  epic: 4,
  rare: 3,
  uncommon: 2,
  common: 1,
};

export const ACHIEVEMENT_CATALOG = [
  {
    id: 'pixels_100',
    category: 'pixels',
    rarity: 'common',
    symbol: '✦',
    target: 100,
    statKey: 'totalPixels',
  },
  {
    id: 'pixels_10k',
    category: 'pixels',
    rarity: 'uncommon',
    symbol: '◈',
    target: 10000,
    statKey: 'totalPixels',
  },
  {
    id: 'pixels_100k',
    category: 'pixels',
    rarity: 'rare',
    symbol: '❖',
    target: 100000,
    statKey: 'totalPixels',
  },
  {
    id: 'pixels_500k',
    category: 'pixels',
    rarity: 'epic',
    symbol: '✧',
    target: 500000,
    statKey: 'totalPixels',
  },
  {
    id: 'pixels_1m',
    category: 'pixels',
    rarity: 'legendary',
    symbol: '★',
    target: 1000000,
    statKey: 'totalPixels',
  },
  {
    id: 'daily_1k',
    category: 'pixels',
    rarity: 'uncommon',
    symbol: '⚡',
    target: 1000,
    statKey: 'dailyPixels',
  },
  {
    id: 'coins_100',
    category: 'economy',
    rarity: 'common',
    symbol: '◎',
    target: 100,
    statKey: 'coins',
  },
  {
    id: 'coins_1000',
    category: 'economy',
    rarity: 'rare',
    symbol: '◉',
    target: 1000,
    statKey: 'coins',
  },
  {
    id: 'faction_member',
    category: 'faction',
    rarity: 'common',
    symbol: '⚑',
    target: 1,
    statKey: 'factionCount',
  },
  {
    id: 'faction_leader',
    category: 'faction',
    rarity: 'rare',
    symbol: '⚜',
    target: 1,
    statKey: 'ownedFactionCount',
  },
  {
    id: 'war_veteran',
    category: 'faction',
    rarity: 'epic',
    symbol: '⚔',
    target: 1,
    statKey: 'warCount',
  },
  {
    id: 'veteran_30d',
    category: 'tenure',
    rarity: 'uncommon',
    symbol: '⌛',
    target: 30,
    statKey: 'accountAgeDays',
  },
  {
    id: 'veteran_180d',
    category: 'tenure',
    rarity: 'epic',
    symbol: '♜',
    target: 180,
    statKey: 'accountAgeDays',
  },
  {
    id: 'royal_patron',
    category: 'support',
    rarity: 'legendary',
    symbol: '♛',
    target: 1,
    statKey: 'vipTier',
  },
  {
    id: 'badge_collector',
    category: 'social',
    rarity: 'rare',
    symbol: '✪',
    target: 3,
    statKey: 'badgeCount',
  },
];

export const ACHIEVEMENT_BY_ID = new Map(
  ACHIEVEMENT_CATALOG.map((item) => [item.id, item]),
);

function toNonNegativeNumber(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) {
    return 0;
  }
  return num;
}

export function validateProfileBio(rawBio) {
  if (rawBio === null || rawBio === undefined) {
    return { ok: true, bio: '', error: null };
  }
  if (typeof rawBio !== 'string') {
    return { ok: false, bio: '', error: 'Bio must be plain text.' };
  }
  // Strip unsafe ASCII control characters except newline and tab
  let cleaned = '';
  for (let i = 0; i < rawBio.length; i += 1) {
    const code = rawBio.charCodeAt(i);
    if (
      (code >= 0x00 && code <= 0x08)
      || code === 0x0B
      || code === 0x0C
      || (code >= 0x0E && code <= 0x1F)
      || code === 0x7F
    ) {
      // Skip invisible control character
    } else {
      cleaned += rawBio[i];
    }
  }
  cleaned = cleaned
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (cleaned.length > MAX_PROFILE_BIO_LENGTH) {
    return {
      ok: false,
      bio: cleaned,
      error: `Bio must be ${MAX_PROFILE_BIO_LENGTH} characters or fewer.`,
    };
  }
  return { ok: true, bio: cleaned, error: null };
}

export function normalizePinnedIds(rawIds, allowedSet, max = MAX_PINNED_ACHIEVEMENTS) {
  if (!Array.isArray(rawIds)) {
    return [];
  }
  const seen = new Set();
  const result = [];
  for (let i = 0; i < rawIds.length; i += 1) {
    const raw = rawIds[i];
    if (raw !== null && raw !== undefined && raw !== '') {
      const normalized = typeof raw === 'number' ? raw : String(raw).trim();
      const allowed = !allowedSet
        || allowedSet.has(normalized)
        || (typeof normalized === 'string' && allowedSet.has(Number(normalized)))
        || (typeof normalized === 'number' && allowedSet.has(String(normalized)));
      if (allowed && !seen.has(String(normalized))) {
        seen.add(String(normalized));
        result.push(normalized);
        if (result.length >= max) {
          break;
        }
      }
    }
  }
  return result;
}

export function evaluatePlayerAchievements(stats = {}, persistedUnlockedMap = new Map()) {
  const safeStats = {
    totalPixels: toNonNegativeNumber(stats.totalPixels),
    dailyPixels: toNonNegativeNumber(stats.dailyPixels),
    coins: toNonNegativeNumber(stats.coins),
    factionCount: toNonNegativeNumber(stats.factionCount),
    ownedFactionCount: toNonNegativeNumber(stats.ownedFactionCount),
    warCount: toNonNegativeNumber(stats.warCount),
    accountAgeDays: toNonNegativeNumber(stats.accountAgeDays),
    vipTier: toNonNegativeNumber(stats.vipTier),
    badgeCount: toNonNegativeNumber(stats.badgeCount),
  };

  const persistedMap = persistedUnlockedMap instanceof Map
    ? persistedUnlockedMap
    : new Map(Object.entries(persistedUnlockedMap || {}));

  const newlyUnlockedIds = [];
  let unlockedCount = 0;

  const achievements = ACHIEVEMENT_CATALOG.map((def) => {
    const rawValue = safeStats[def.statKey] || 0;
    const clampedCurrent = Math.min(rawValue, def.target);
    const persistedAt = persistedMap.get(def.id) || null;
    const metNow = rawValue >= def.target;
    const unlocked = Boolean(persistedAt) || metNow;
    if (unlocked) {
      unlockedCount += 1;
    }
    if (metNow && !persistedAt) {
      newlyUnlockedIds.push(def.id);
    }
    const progressPct = unlocked
      ? 100
      : Math.min(99, Math.floor((clampedCurrent / def.target) * 100));

    return {
      id: def.id,
      category: def.category,
      rarity: def.rarity,
      symbol: def.symbol,
      target: def.target,
      current: unlocked ? Math.max(rawValue, def.target) : rawValue,
      progressPct,
      unlocked,
      unlockedAt: persistedAt || null,
    };
  });

  return {
    achievements,
    unlockedCount,
    totalCount: ACHIEVEMENT_CATALOG.length,
    newlyUnlockedIds,
  };
}

export function selectShowcaseItems(
  items = [],
  pinnedIds = [],
  max = MAX_PINNED_ACHIEVEMENTS,
  idKey = 'id',
) {
  if (!Array.isArray(items) || items.length === 0) {
    return [];
  }
  const byId = new Map();
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item && item[idKey] !== undefined && item[idKey] !== null) {
      byId.set(String(item[idKey]), item);
    }
  }

  const chosen = [];
  const chosenSet = new Set();
  if (Array.isArray(pinnedIds)) {
    for (let i = 0; i < pinnedIds.length; i += 1) {
      const key = String(pinnedIds[i]);
      if (byId.has(key) && !chosenSet.has(key)) {
        chosen.push(byId.get(key));
        chosenSet.add(key);
        if (chosen.length >= max) {
          return chosen;
        }
      }
    }
  }

  if (chosen.length > 0) {
    return chosen;
  }

  // Default showcase if user hasn't pinned anything: highest rarity first
  const sorted = [...items].sort((a, b) => {
    const ra = ACHIEVEMENT_RARITY_ORDER[a.rarity] || 0;
    const rb = ACHIEVEMENT_RARITY_ORDER[b.rarity] || 0;
    return rb - ra;
  });
  return sorted.slice(0, max);
}
