/*
 * Pure layered VIP entitlement resolution.
 *
 * Preserves a player's underlying paid/monthly/permanent VIP membership when
 * temporary VIP passes (e.g., 1-hour shop/chest VIP) are activated on top, and
 * deterministically restores the highest remaining active VIP once the
 * temporary pass expires.
 */

export const MIN_VIP_TIER = 1;
export const MAX_VIP_TIER = 3;
export const DEFAULT_MAX_FACTIONS_PER_USER = 1;
export const MONTHLY_VIP_MAX_FACTIONS_PER_USER = 2;

/**
 * Returns true when a player holds an active paid/monthly/permanent VIP
 * membership (Patreon subscription or Admin/monthly grant — NOT a temporary
 * 1-hour shop/chest VIP pass alone).
 */
export function isMonthlyVipEligible(vipSnapshot = {}) {
  if (!vipSnapshot || typeof vipSnapshot !== 'object') {
    return false;
  }
  const tier = Math.floor(Number(vipSnapshot.vipTier ?? vipSnapshot.tier ?? 0));
  if (!Number.isInteger(tier) || tier < MIN_VIP_TIER) {
    return false;
  }
  if (vipSnapshot.hasPatreonVip || vipSnapshot.hasAdminVip || vipSnapshot.hasMonthlyVip) {
    return true;
  }
  const source = vipSnapshot.vipSource ?? vipSnapshot.source ?? null;
  return source === 'patreon' || source === 'admin';
}

/**
 * Computes the maximum number of simultaneous factions a user can belong to.
 * Monthly/paid VIP members (Patreon or Admin VIP) can join up to 2 factions;
 * standard players and temporary shop-only VIP passes remain capped at 1.
 */
export function getMaxFactionsForUser(vipSnapshot = {}) {
  return isMonthlyVipEligible(vipSnapshot)
    ? MONTHLY_VIP_MAX_FACTIONS_PER_USER
    : DEFAULT_MAX_FACTIONS_PER_USER;
}

function toValidDate(value) {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function normalizeVipSource(rawSource, isPermanent) {
  if (rawSource === 'patreon') return 'patreon';
  if (!isPermanent && rawSource === 'shop') return 'shop';
  return 'admin';
}

const SOURCE_PRIORITY = {
  admin: 3,
  patreon: 2,
  shop: 1,
};

/**
 * Normalizes a single VIP entitlement entry and drops expired/invalid entries.
 * Returns null if inactive or expired at `nowMs`.
 */
export function normalizeVipEntitlement(entry, nowMs = Date.now()) {
  if (!entry || typeof entry !== 'object') return null;
  const tier = Math.floor(Number(entry.tier ?? entry.vipTier ?? 0));
  if (!Number.isInteger(tier) || tier < MIN_VIP_TIER || tier > MAX_VIP_TIER) {
    return null;
  }

  const rawExpires = entry.expiresAt !== undefined ? entry.expiresAt : entry.vipExpires;
  const isPermanent = Boolean(
    entry.isPermanent
    || rawExpires === null
    || rawExpires === undefined,
  );
  const source = normalizeVipSource(entry.source, isPermanent);

  if (isPermanent) {
    return {
      tier,
      expiresAt: null,
      isPermanent: true,
      source: source === 'patreon' ? 'patreon' : 'admin',
    };
  }

  const expiresDate = toValidDate(rawExpires);
  if (!expiresDate || expiresDate.getTime() <= nowMs) {
    return null;
  }

  return {
    tier,
    expiresAt: new Date(expiresDate.getTime()),
    isPermanent: false,
    source,
  };
}

function mergeTwoSameTier(a, b) {
  if (!a) return b;
  if (!b) return a;
  const pa = SOURCE_PRIORITY[a.source] || 0;
  const pb = SOURCE_PRIORITY[b.source] || 0;
  const mergedSource = pa >= pb ? a.source : b.source;
  if (a.isPermanent || b.isPermanent) {
    return {
      tier: a.tier,
      expiresAt: null,
      isPermanent: true,
      source: mergedSource === 'patreon' ? 'patreon' : 'admin',
    };
  }
  const winner = a.expiresAt.getTime() >= b.expiresAt.getTime() ? a : b;
  return { ...winner, source: mergedSource };
}

/**
 * Merges persisted per-tier entitlements with the active Users.vipTier/vipExpires
 * row so externally granted paid/monthly/permanent VIPs are automatically captured.
 */
export function mergeVipEntitlements(existingList = [], userRow = null, nowMs = Date.now()) {
  const byTier = new Map();

  if (Array.isArray(existingList)) {
    for (let i = 0; i < existingList.length; i += 1) {
      const normalized = normalizeVipEntitlement(existingList[i], nowMs);
      if (normalized) {
        byTier.set(
          normalized.tier,
          mergeTwoSameTier(byTier.get(normalized.tier), normalized),
        );
      }
    }
  }

  if (userRow && typeof userRow === 'object') {
    const rawTier = Math.floor(Number(userRow.vipTier || 0));
    if (rawTier >= MIN_VIP_TIER && rawTier <= MAX_VIP_TIER) {
      const existingAtTier = byTier.get(rawTier);
      const userIsPerm = userRow.vipExpires === null || userRow.vipExpires === undefined;
      let inferredSource = 'admin';
      if (existingAtTier) {
        inferredSource = existingAtTier.source;
      } else if (!userIsPerm) {
        inferredSource = 'admin';
      }
      const normalizedUser = normalizeVipEntitlement({
        tier: rawTier,
        expiresAt: userRow.vipExpires ?? null,
        isPermanent: userIsPerm,
        source: inferredSource,
      }, nowMs);
      if (normalizedUser) {
        byTier.set(
          normalizedUser.tier,
          mergeTwoSameTier(byTier.get(normalizedUser.tier), normalizedUser),
        );
      }
    }
  }

  return Array.from(byTier.values()).sort((a, b) => b.tier - a.tier);
}

/**
 * Resolves the highest currently active VIP entitlement (and optional fallback
 * lower-tier entitlement waiting underneath).
 */
export function resolveHighestActiveVip(entitlements = [], nowMs = Date.now()) {
  const active = mergeVipEntitlements(entitlements, null, nowMs);
  if (!active.length) {
    return {
      vipTier: 0,
      vipExpires: null,
      isPermanent: false,
      vipSource: null,
      hasAdminVip: false,
      hasPatreonVip: false,
      hasShopVip: false,
      activeEntitlements: [],
      fallbackVip: null,
    };
  }
  const top = active[0];
  const fallback = active.length > 1 ? active[1] : null;
  const hasAdminVip = active.some((entry) => entry.source === 'admin');
  const hasPatreonVip = active.some((entry) => entry.source === 'patreon');
  const hasShopVip = active.some((entry) => entry.source === 'shop');
  return {
    vipTier: top.tier,
    vipExpires: top.isPermanent ? null : top.expiresAt,
    isPermanent: top.isPermanent,
    vipSource: top.source,
    hasAdminVip,
    hasPatreonVip,
    hasShopVip,
    activeEntitlements: active,
    fallbackVip: fallback
      ? {
          tier: fallback.tier,
          expiresAt: fallback.isPermanent ? null : fallback.expiresAt,
          isPermanent: fallback.isPermanent,
          source: fallback.source,
        }
      : null,
  };
}

/**
 * Applies a temporary VIP grant (e.g., 1-hour shop purchase or inventory VIP pass)
 * while preserving any active underlying monthly/permanent VIP tiers.
 */
export function applyTemporaryVipGrant({
  existingEntitlements = [],
  currentVipTier = 0,
  currentVipExpires = null,
  grantTier = 0,
  durationMinutes = 60,
  nowMs = Date.now(),
} = {}) {
  const tier = Math.floor(Number(grantTier) || 0);
  const minutes = Math.floor(Number(durationMinutes) || 0);
  if (!Number.isInteger(tier) || tier < MIN_VIP_TIER || tier > MAX_VIP_TIER || minutes <= 0) {
    return { ok: false, error: 'Invalid VIP grant parameters.' };
  }

  const mergedList = mergeVipEntitlements(
    existingEntitlements,
    { vipTier: currentVipTier, vipExpires: currentVipExpires },
    nowMs,
  );
  const byTier = new Map(mergedList.map((entry) => [entry.tier, entry]));
  const currentActive = resolveHighestActiveVip(mergedList, nowMs);

  const hasHigherOrEqualPermanent = mergedList.some(
    (entry) => entry.isPermanent && entry.tier >= tier,
  );
  if (hasHigherOrEqualPermanent) {
    return {
      ok: false,
      error: 'You already have permanent VIP of this tier or higher.',
    };
  }

  if (currentActive.vipTier > tier) {
    return {
      ok: false,
      error: 'You already have a higher active VIP tier.',
    };
  }

  const addMs = minutes * 60 * 1000;
  const existingSameTier = byTier.get(tier) || null;
  const extended = Boolean(
    existingSameTier
    && !existingSameTier.isPermanent
    && existingSameTier.expiresAt
    && existingSameTier.expiresAt.getTime() > nowMs,
  );
  const newTierExpires = new Date(
    extended ? existingSameTier.expiresAt.getTime() + addMs : nowMs + addMs,
  );
  const preservedSource = (extended && existingSameTier.source === 'admin')
    ? 'admin'
    : 'shop';

  byTier.set(tier, {
    tier,
    expiresAt: newTierExpires,
    isPermanent: false,
    source: preservedSource,
  });

  const nextEntitlements = Array.from(byTier.values()).sort((a, b) => b.tier - a.tier);
  const resolved = resolveHighestActiveVip(nextEntitlements, nowMs);

  return {
    ok: true,
    entitlementsToSave: nextEntitlements,
    newVipTier: resolved.vipTier,
    newExpiresAt: resolved.vipExpires,
    isPermanent: resolved.isPermanent,
    hasAdminVip: resolved.hasAdminVip,
    extended,
    fallbackVip: resolved.fallbackVip,
  };
}

/**
 * Applies an explicit administrative/paid VIP grant (or full revocation when
 * grantTier === 0) while preserving any active higher temporary tier if present.
 */
export function applyExplicitVipGrant({
  existingEntitlements = [],
  currentVipTier = 0,
  currentVipExpires = null,
  grantTier = 0,
  grantExpires = null,
  nowMs = Date.now(),
} = {}) {
  const tier = Math.floor(Number(grantTier) || 0);
  if (tier <= 0) {
    return {
      entitlementsToSave: [],
      clearAll: true,
      activeVipTier: 0,
      activeVipExpires: null,
      isPermanent: false,
      hasAdminVip: false,
      fallbackVip: null,
    };
  }

  const mergedList = mergeVipEntitlements(
    existingEntitlements,
    { vipTier: currentVipTier, vipExpires: currentVipExpires },
    nowMs,
  );
  const byTier = new Map(mergedList.map((entry) => [entry.tier, entry]));

  const normalizedGrant = normalizeVipEntitlement({
    tier,
    expiresAt: grantExpires,
    isPermanent: grantExpires === null || grantExpires === undefined,
    source: 'admin',
  }, nowMs);

  if (normalizedGrant) {
    byTier.set(tier, normalizedGrant);
  } else {
    byTier.delete(tier);
  }

  const nextEntitlements = Array.from(byTier.values()).sort((a, b) => b.tier - a.tier);
  const resolved = resolveHighestActiveVip(nextEntitlements, nowMs);

  return {
    entitlementsToSave: nextEntitlements,
    clearAll: false,
    activeVipTier: resolved.vipTier,
    activeVipExpires: resolved.vipExpires,
    isPermanent: resolved.isPermanent,
    hasAdminVip: resolved.hasAdminVip,
    hasPatreonVip: resolved.hasPatreonVip,
    fallbackVip: resolved.fallbackVip,
  };
}

/**
 * Synchronizes a user's Patreon-backed VIP entitlement (grant, upgrade, downgrade,
 * or revoke when patreonTier === 0) without wiping independent Admin or Shop VIPs.
 */
export function applyPatreonVipSync({
  existingEntitlements = [],
  currentVipTier = 0,
  currentVipExpires = null,
  patreonTier = 0,
  patreonExpiresAt = null,
  nowMs = Date.now(),
} = {}) {
  const tier = Math.floor(Number(patreonTier) || 0);
  const normalizedExisting = [];
  const hadPatreonAtTier = new Set();

  if (Array.isArray(existingEntitlements)) {
    for (let i = 0; i < existingEntitlements.length; i += 1) {
      const normalized = normalizeVipEntitlement(existingEntitlements[i], nowMs);
      if (normalized) {
        if (normalized.source === 'patreon') {
          hadPatreonAtTier.add(normalized.tier);
        } else {
          normalizedExisting.push(normalized);
        }
      }
    }
  }

  // Only fold Users.vipTier into non-patreon entitlements if it was NOT already
  // represented as a patreon entitlement (e.g. an external admin grant).
  const rawUserTier = Math.floor(Number(currentVipTier || 0));
  const shouldFoldUserRow = rawUserTier >= MIN_VIP_TIER
    && rawUserTier <= MAX_VIP_TIER
    && !hadPatreonAtTier.has(rawUserTier);

  const baseList = mergeVipEntitlements(
    normalizedExisting,
    shouldFoldUserRow ? { vipTier: currentVipTier, vipExpires: currentVipExpires } : null,
    nowMs,
  );
  const byTier = new Map(baseList.map((entry) => [entry.tier, entry]));

  if (tier >= MIN_VIP_TIER && tier <= MAX_VIP_TIER) {
    const normalizedPatreon = normalizeVipEntitlement({
      tier,
      expiresAt: patreonExpiresAt,
      isPermanent: patreonExpiresAt === null || patreonExpiresAt === undefined,
      source: 'patreon',
    }, nowMs);
    if (normalizedPatreon) {
      byTier.set(
        normalizedPatreon.tier,
        mergeTwoSameTier(byTier.get(normalizedPatreon.tier), normalizedPatreon),
      );
    }
  }

  const nextEntitlements = Array.from(byTier.values()).sort((a, b) => b.tier - a.tier);
  const resolved = resolveHighestActiveVip(nextEntitlements, nowMs);

  return {
    entitlementsToSave: nextEntitlements,
    activeVipTier: resolved.vipTier,
    activeVipExpires: resolved.vipExpires,
    isPermanent: resolved.isPermanent,
    vipSource: resolved.vipSource,
    hasAdminVip: resolved.hasAdminVip,
    hasPatreonVip: resolved.hasPatreonVip,
    hasShopVip: resolved.hasShopVip,
    fallbackVip: resolved.fallbackVip,
  };
}

/**
 * Computes what Users.vipTier and Users.vipExpires should become after an
 * expiration event or lazy sync check.
 */
export function resolvePostExpiryVip({
  existingEntitlements = [],
  currentVipTier = 0,
  currentVipExpires = null,
  nowMs = Date.now(),
} = {}) {
  const active = mergeVipEntitlements(
    existingEntitlements,
    { vipTier: currentVipTier, vipExpires: currentVipExpires },
    nowMs,
  );
  const resolved = resolveHighestActiveVip(active, nowMs);

  const rawTier = Math.max(0, Math.floor(Number(currentVipTier) || 0));
  const rawExp = toValidDate(currentVipExpires);
  const rawExpired = rawTier > 0 && rawExp !== null && rawExp.getTime() <= nowMs;

  const targetExpMs = resolved.vipExpires ? resolved.vipExpires.getTime() : null;
  const rawExpMs = rawExp ? rawExp.getTime() : null;

  const needsUpdate = rawExpired
    || resolved.vipTier !== rawTier
    || targetExpMs !== rawExpMs;

  return {
    ...resolved,
    needsUpdate,
    wasExpired: rawExpired,
    restoredUnderlyingVip: rawExpired && resolved.vipTier > 0,
  };
}

/**
 * Pure check for whether a short-lived server-side VIP cache entry is still
 * valid at `nowMs`. Immediately invalidates on the exact millisecond a timed
 * VIP expires—even if the cache TTL has not elapsed yet—so active pixel
 * painting can never outlive an expired temporary/market VIP.
 */
export function isLiveVipCacheValid(cacheEntry, nowMs = Date.now()) {
  if (!cacheEntry || typeof cacheEntry !== 'object') {
    return false;
  }
  const cachedUntil = Number(cacheEntry.cachedUntil || 0);
  if (!Number.isFinite(cachedUntil) || cachedUntil <= nowMs) {
    return false;
  }
  const tier = Math.floor(Number(cacheEntry.vipTier || 0));
  if (tier > 0 && !cacheEntry.isPermanent) {
    const expiresDate = toValidDate(cacheEntry.vipExpires);
    if (expiresDate && expiresDate.getTime() <= nowMs) {
      return false;
    }
  }
  return true;
}

/**
 * Pure decision helper for client-side timer tick: determines whether the
 * client should dispatch a `/api/me` refresh because a timed VIP has passed
 * its expiration timestamp (with grace window and anti-spam debounce).
 */
export function shouldTriggerClientVipExpiryRefresh({
  vipTier = 0,
  vipExpires = null,
  nowMs = Date.now(),
  lastFetchAt = 0,
  graceMs = 1000,
  debounceMs = 10000,
} = {}) {
  if (Math.floor(Number(vipTier) || 0) <= 0) {
    return false;
  }
  const expiresDate = toValidDate(vipExpires);
  if (!expiresDate) {
    return false;
  }
  if (nowMs < expiresDate.getTime() + Math.max(0, Number(graceMs) || 0)) {
    return false;
  }
  const last = Number(lastFetchAt) || 0;
  if (last > 0 && nowMs - last < Math.max(0, Number(debounceMs) || 0)) {
    return false;
  }
  return true;
}

