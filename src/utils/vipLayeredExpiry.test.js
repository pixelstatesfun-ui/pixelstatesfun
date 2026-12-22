import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_MAX_FACTIONS_PER_USER,
  MONTHLY_VIP_MAX_FACTIONS_PER_USER,
  applyExplicitVipGrant,
  applyPatreonVipSync,
  applyTemporaryVipGrant,
  getMaxFactionsForUser,
  isLiveVipCacheValid,
  isMonthlyVipEligible,
  mergeVipEntitlements,
  resolveHighestActiveVip,
  resolvePostExpiryVip,
  shouldTriggerClientVipExpiryRefresh,
} from './vipLayeredExpiry.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const BASE_NOW = Date.parse('2026-06-01T12:00:00.000Z');

test('30-day monthly PrinceVIP is preserved when 1h EmperorVIP is activated and restored after 1h expiry', () => {
  const monthlyExpiry = new Date(BASE_NOW + 30 * DAY);

  // User already has paid 30-day PrinceVIP only in Users table (empty entitlements table)
  const grant = applyTemporaryVipGrant({
    existingEntitlements: [],
    currentVipTier: 1,
    currentVipExpires: monthlyExpiry,
    grantTier: 3,
    durationMinutes: 60,
    nowMs: BASE_NOW,
  });

  assert.equal(grant.ok, true);
  assert.equal(grant.newVipTier, 3);
  assert.equal(grant.newExpiresAt.getTime(), BASE_NOW + HOUR);
  assert.equal(grant.extended, false);
  assert.equal(grant.entitlementsToSave.length, 2);
  assert.equal(grant.fallbackVip.tier, 1);
  assert.equal(grant.fallbackVip.expiresAt.getTime(), monthlyExpiry.getTime());

  // 1 hour + 1 second later: EmperorVIP expires, monthly PrinceVIP MUST be restored
  const afterExpiry = resolvePostExpiryVip({
    existingEntitlements: grant.entitlementsToSave,
    currentVipTier: grant.newVipTier,
    currentVipExpires: grant.newExpiresAt,
    nowMs: BASE_NOW + HOUR + 1000,
  });

  assert.equal(afterExpiry.wasExpired, true);
  assert.equal(afterExpiry.restoredUnderlyingVip, true);
  assert.equal(afterExpiry.needsUpdate, true);
  assert.equal(afterExpiry.vipTier, 1);
  assert.equal(afterExpiry.isPermanent, false);
  assert.equal(afterExpiry.vipExpires.getTime(), monthlyExpiry.getTime());
  assert.equal(afterExpiry.activeEntitlements.length, 1);
});

test('30-day monthly KingVIP is preserved beneath 1h EmperorVIP and restored on expiry', () => {
  const monthlyKingExpiry = new Date(BASE_NOW + 30 * DAY);
  const grant = applyTemporaryVipGrant({
    existingEntitlements: [],
    currentVipTier: 2,
    currentVipExpires: monthlyKingExpiry,
    grantTier: 3,
    durationMinutes: 60,
    nowMs: BASE_NOW,
  });

  assert.equal(grant.ok, true);
  assert.equal(grant.newVipTier, 3);
  assert.equal(grant.fallbackVip.tier, 2);

  const after1h = resolvePostExpiryVip({
    existingEntitlements: grant.entitlementsToSave,
    currentVipTier: grant.newVipTier,
    currentVipExpires: grant.newExpiresAt,
    nowMs: BASE_NOW + HOUR + 5000,
  });

  assert.equal(after1h.vipTier, 2);
  assert.equal(after1h.vipExpires.getTime(), monthlyKingExpiry.getTime());
  assert.equal(after1h.restoredUnderlyingVip, true);
});

test('Permanent lower-tier VIP is preserved beneath temporary higher-tier VIP and restored as permanent', () => {
  const grant = applyTemporaryVipGrant({
    existingEntitlements: [],
    currentVipTier: 1,
    currentVipExpires: null, // Permanent PrinceVIP
    grantTier: 3,
    durationMinutes: 60,
    nowMs: BASE_NOW,
  });

  assert.equal(grant.ok, true);
  assert.equal(grant.newVipTier, 3);
  assert.equal(grant.isPermanent, false);
  assert.equal(grant.newExpiresAt.getTime(), BASE_NOW + HOUR);
  assert.equal(grant.fallbackVip.tier, 1);
  assert.equal(grant.fallbackVip.isPermanent, true);
  assert.equal(grant.fallbackVip.expiresAt, null);

  const after1h = resolvePostExpiryVip({
    existingEntitlements: grant.entitlementsToSave,
    currentVipTier: grant.newVipTier,
    currentVipExpires: grant.newExpiresAt,
    nowMs: BASE_NOW + HOUR + 1000,
  });

  assert.equal(after1h.vipTier, 1);
  assert.equal(after1h.isPermanent, true);
  assert.equal(after1h.vipExpires, null);
  assert.equal(after1h.restoredUnderlyingVip, true);
});

test('Same-tier 1h temporary VIP extends 30-day monthly VIP instead of shortening it', () => {
  const monthlyExpiry = new Date(BASE_NOW + 30 * DAY);
  const grant = applyTemporaryVipGrant({
    existingEntitlements: [],
    currentVipTier: 2,
    currentVipExpires: monthlyExpiry,
    grantTier: 2,
    durationMinutes: 60,
    nowMs: BASE_NOW,
  });

  assert.equal(grant.ok, true);
  assert.equal(grant.extended, true);
  assert.equal(grant.newVipTier, 2);
  assert.equal(grant.newExpiresAt.getTime(), monthlyExpiry.getTime() + HOUR);
});

test('Multi-layer VIP cascade: 30d Prince -> +2h King -> +1h Emperor expires tier by tier cleanly', () => {
  const princeExp = new Date(BASE_NOW + 30 * DAY);

  // Add 2h King on top of 30d Prince
  const step1 = applyTemporaryVipGrant({
    existingEntitlements: [],
    currentVipTier: 1,
    currentVipExpires: princeExp,
    grantTier: 2,
    durationMinutes: 120,
    nowMs: BASE_NOW,
  });
  assert.equal(step1.ok, true);
  assert.equal(step1.newVipTier, 2);

  // Add 1h Emperor on top of King + Prince
  const step2 = applyTemporaryVipGrant({
    existingEntitlements: step1.entitlementsToSave,
    currentVipTier: step1.newVipTier,
    currentVipExpires: step1.newExpiresAt,
    grantTier: 3,
    durationMinutes: 60,
    nowMs: BASE_NOW,
  });
  assert.equal(step2.ok, true);
  assert.equal(step2.newVipTier, 3);
  assert.equal(step2.entitlementsToSave.length, 3);

  // T + 1h01m: Emperor expires -> falls back to King (with ~59m left)
  const at61m = resolvePostExpiryVip({
    existingEntitlements: step2.entitlementsToSave,
    currentVipTier: step2.newVipTier,
    currentVipExpires: step2.newExpiresAt,
    nowMs: BASE_NOW + 61 * MINUTE,
  });
  assert.equal(at61m.vipTier, 2);
  assert.equal(at61m.vipExpires.getTime(), BASE_NOW + 120 * MINUTE);

  // T + 2h01m: King expires -> falls back to 30d Prince
  const at121m = resolvePostExpiryVip({
    existingEntitlements: at61m.activeEntitlements,
    currentVipTier: at61m.vipTier,
    currentVipExpires: at61m.vipExpires,
    nowMs: BASE_NOW + 121 * MINUTE,
  });
  assert.equal(at121m.vipTier, 1);
  assert.equal(at121m.vipExpires.getTime(), princeExp.getTime());

  // T + 31d: Prince expires -> falls back to 0 (none)
  const at31d = resolvePostExpiryVip({
    existingEntitlements: at121m.activeEntitlements,
    currentVipTier: at121m.vipTier,
    currentVipExpires: at121m.vipExpires,
    nowMs: BASE_NOW + 31 * DAY,
  });
  assert.equal(at31d.vipTier, 0);
  assert.equal(at31d.vipExpires, null);
  assert.equal(at31d.restoredUnderlyingVip, false);
});

test('Stacking a second 1h EmperorVIP extends EmperorVIP while preserving underlying 30d PrinceVIP', () => {
  const princeExp = new Date(BASE_NOW + 30 * DAY);
  const first = applyTemporaryVipGrant({
    existingEntitlements: [],
    currentVipTier: 1,
    currentVipExpires: princeExp,
    grantTier: 3,
    durationMinutes: 60,
    nowMs: BASE_NOW,
  });

  const second = applyTemporaryVipGrant({
    existingEntitlements: first.entitlementsToSave,
    currentVipTier: first.newVipTier,
    currentVipExpires: first.newExpiresAt,
    grantTier: 3,
    durationMinutes: 60,
    nowMs: BASE_NOW + 10 * MINUTE,
  });

  assert.equal(second.ok, true);
  assert.equal(second.extended, true);
  assert.equal(second.newVipTier, 3);
  assert.equal(second.newExpiresAt.getTime(), BASE_NOW + 2 * HOUR);
  assert.equal(second.fallbackVip.tier, 1);
  assert.equal(second.fallbackVip.expiresAt.getTime(), princeExp.getTime());
});

test('Blocks lower temporary tier when a higher VIP is active, and blocks permanent equal/higher tier', () => {
  const monthlyEmperor = new Date(BASE_NOW + 30 * DAY);
  const blockedLower = applyTemporaryVipGrant({
    existingEntitlements: [],
    currentVipTier: 3,
    currentVipExpires: monthlyEmperor,
    grantTier: 2,
    durationMinutes: 60,
    nowMs: BASE_NOW,
  });
  assert.equal(blockedLower.ok, false);
  assert.match(blockedLower.error, /higher active VIP/i);

  const blockedPermSame = applyTemporaryVipGrant({
    existingEntitlements: [],
    currentVipTier: 2,
    currentVipExpires: null,
    grantTier: 2,
    durationMinutes: 60,
    nowMs: BASE_NOW,
  });
  assert.equal(blockedPermSame.ok, false);
  assert.match(blockedPermSame.error, /permanent VIP/i);
});

test('Using same-tier temporary VIP right after higher temp VIP expired (before sweeper ran) extends underlying paid tier', () => {
  const monthlyKing = new Date(BASE_NOW + 30 * DAY);
  const emp = applyTemporaryVipGrant({
    existingEntitlements: [],
    currentVipTier: 2,
    currentVipExpires: monthlyKing,
    grantTier: 3,
    durationMinutes: 60,
    nowMs: BASE_NOW,
  });

  // 1h + 2s later, before expireVipTiers() ran, Users still holds expired tier 3
  const extendKing = applyTemporaryVipGrant({
    existingEntitlements: emp.entitlementsToSave,
    currentVipTier: emp.newVipTier,
    currentVipExpires: emp.newExpiresAt,
    grantTier: 2,
    durationMinutes: 60,
    nowMs: BASE_NOW + HOUR + 2000,
  });

  assert.equal(extendKing.ok, true);
  assert.equal(extendKing.extended, true);
  assert.equal(extendKing.newVipTier, 2);
  assert.equal(extendKing.newExpiresAt.getTime(), monthlyKing.getTime() + HOUR);
});

test('Explicit paid grant preserves active temporary higher VIP, and tier 0 revocation clears all', () => {
  const tempEmpExp = new Date(BASE_NOW + HOUR);
  const monthlyPrinceExp = new Date(BASE_NOW + 30 * DAY);

  const paidGrant = applyExplicitVipGrant({
    existingEntitlements: [{ tier: 3, expiresAt: tempEmpExp, isPermanent: false }],
    currentVipTier: 3,
    currentVipExpires: tempEmpExp,
    grantTier: 1,
    grantExpires: monthlyPrinceExp,
    nowMs: BASE_NOW,
  });

  // Still Emperor for the remaining hour, with 30d Prince saved underneath
  assert.equal(paidGrant.activeVipTier, 3);
  assert.equal(paidGrant.fallbackVip.tier, 1);
  assert.equal(paidGrant.fallbackVip.expiresAt.getTime(), monthlyPrinceExp.getTime());

  // Full revocation clears everything
  const revoked = applyExplicitVipGrant({
    existingEntitlements: paidGrant.entitlementsToSave,
    currentVipTier: paidGrant.activeVipTier,
    currentVipExpires: paidGrant.activeVipExpires,
    grantTier: 0,
    grantExpires: null,
    nowMs: BASE_NOW,
  });
  assert.equal(revoked.clearAll, true);
  assert.equal(revoked.activeVipTier, 0);
  assert.equal(revoked.entitlementsToSave.length, 0);
});

test('mergeVipEntitlements keeps longer expiry when Users row was extended externally', () => {
  const oldExp = new Date(BASE_NOW + 10 * DAY);
  const extendedExp = new Date(BASE_NOW + 45 * DAY);
  const merged = mergeVipEntitlements(
    [{ tier: 1, expiresAt: oldExp, isPermanent: false }],
    { vipTier: 1, vipExpires: extendedExp },
    BASE_NOW,
  );
  const resolved = resolveHighestActiveVip(merged, BASE_NOW);
  assert.equal(resolved.vipTier, 1);
  assert.equal(resolved.vipExpires.getTime(), extendedExp.getTime());
});

test('VIP entitlement source distinguishes Shop-bought temporary VIP from Admin-granted VIP', () => {
  const shopOnly = applyTemporaryVipGrant({
    existingEntitlements: [],
    currentVipTier: 0,
    currentVipExpires: null,
    grantTier: 2,
    durationMinutes: 60,
    nowMs: BASE_NOW,
  });
  assert.equal(shopOnly.ok, true);
  assert.equal(shopOnly.hasAdminVip, false);
  assert.equal(shopOnly.entitlementsToSave[0].source, 'shop');

  // Admin-granted timed VIP sets hasAdminVip = true even when not permanent
  const adminTimed = applyExplicitVipGrant({
    existingEntitlements: [],
    currentVipTier: 0,
    currentVipExpires: null,
    grantTier: 1,
    grantExpires: new Date(BASE_NOW + 30 * DAY),
    nowMs: BASE_NOW,
  });
  assert.equal(adminTimed.hasAdminVip, true);
  assert.equal(adminTimed.entitlementsToSave[0].source, 'admin');

  // Layering a 1h Shop VIP on top of Admin VIP preserves hasAdminVip = true
  const layered = applyTemporaryVipGrant({
    existingEntitlements: adminTimed.entitlementsToSave,
    currentVipTier: adminTimed.activeVipTier,
    currentVipExpires: adminTimed.activeVipExpires,
    grantTier: 3,
    durationMinutes: 60,
    nowMs: BASE_NOW,
  });
  assert.equal(layered.ok, true);
  assert.equal(layered.hasAdminVip, true);
});

test('isLiveVipCacheValid invalidates immediately when timed Market VIP reaches vipExpires', () => {
  const vipExpires = new Date(BASE_NOW + 1500);
  const entry = {
    vipTier: 3,
    vipExpires,
    isPermanent: false,
    cachedUntil: BASE_NOW + 3000,
  };

  // Valid 1ms before expiry
  assert.equal(isLiveVipCacheValid(entry, BASE_NOW + 1499), true);
  // Immediately invalid on exact expiry millisecond even though cachedUntil > now
  assert.equal(isLiveVipCacheValid(entry, BASE_NOW + 1500), false);
  assert.equal(isLiveVipCacheValid(entry, BASE_NOW + 1501), false);

  // Permanent VIP stays valid until cachedUntil
  const permEntry = {
    vipTier: 2,
    vipExpires: null,
    isPermanent: true,
    cachedUntil: BASE_NOW + 3000,
  };
  assert.equal(isLiveVipCacheValid(permEntry, BASE_NOW + 2999), true);
  assert.equal(isLiveVipCacheValid(permEntry, BASE_NOW + 3000), false);

  // Non-VIP cached entry stays valid until cachedUntil
  const nonVipEntry = {
    vipTier: 0,
    vipExpires: null,
    isPermanent: false,
    cachedUntil: BASE_NOW + 3000,
  };
  assert.equal(isLiveVipCacheValid(nonVipEntry, BASE_NOW + 2500), true);
  assert.equal(isLiveVipCacheValid(null, BASE_NOW), false);
});

test('shouldTriggerClientVipExpiryRefresh fires after grace window and respects debounce', () => {
  const vipExpiresIso = new Date(BASE_NOW + 5000).toISOString();

  // Never triggers for non-VIP or permanent VIP
  assert.equal(shouldTriggerClientVipExpiryRefresh({
    vipTier: 0,
    vipExpires: vipExpiresIso,
    nowMs: BASE_NOW + 10000,
  }), false);
  assert.equal(shouldTriggerClientVipExpiryRefresh({
    vipTier: 3,
    vipExpires: null,
    nowMs: BASE_NOW + 10000,
  }), false);

  // Does not trigger before vipExpires + graceMs (1000ms default)
  assert.equal(shouldTriggerClientVipExpiryRefresh({
    vipTier: 2,
    vipExpires: vipExpiresIso,
    nowMs: BASE_NOW + 5500,
  }), false);

  // Triggers right at vipExpires + graceMs
  const firstTriggerAt = BASE_NOW + 6000;
  assert.equal(shouldTriggerClientVipExpiryRefresh({
    vipTier: 2,
    vipExpires: vipExpiresIso,
    nowMs: firstTriggerAt,
    lastFetchAt: 0,
  }), true);

  // Debounced inside 10s window
  assert.equal(shouldTriggerClientVipExpiryRefresh({
    vipTier: 2,
    vipExpires: vipExpiresIso,
    nowMs: firstTriggerAt + 5000,
    lastFetchAt: firstTriggerAt,
  }), false);

  // Retries after debounce window if state still shows expired VIP
  assert.equal(shouldTriggerClientVipExpiryRefresh({
    vipTier: 2,
    vipExpires: vipExpiresIso,
    nowMs: firstTriggerAt + 10000,
    lastFetchAt: firstTriggerAt,
  }), true);
});

test('applyPatreonVipSync grants, upgrades, downgrades, and revokes Patreon VIP cleanly', () => {
  // Grant PrinceVIP via Patreon
  const granted = applyPatreonVipSync({
    existingEntitlements: [],
    currentVipTier: 0,
    currentVipExpires: null,
    patreonTier: 1,
    patreonExpiresAt: null,
    nowMs: BASE_NOW,
  });
  assert.equal(granted.activeVipTier, 1);
  assert.equal(granted.vipSource, 'patreon');
  assert.equal(granted.hasPatreonVip, true);
  assert.equal(granted.hasAdminVip, false);
  assert.equal(granted.entitlementsToSave.length, 1);
  assert.equal(granted.entitlementsToSave[0].source, 'patreon');

  // Upgrade to EmperorVIP via Patreon (old Patreon PrinceVIP is replaced)
  const upgraded = applyPatreonVipSync({
    existingEntitlements: granted.entitlementsToSave,
    currentVipTier: granted.activeVipTier,
    currentVipExpires: granted.activeVipExpires,
    patreonTier: 3,
    patreonExpiresAt: null,
    nowMs: BASE_NOW + DAY,
  });
  assert.equal(upgraded.activeVipTier, 3);
  assert.equal(upgraded.entitlementsToSave.length, 1);
  assert.equal(upgraded.entitlementsToSave[0].tier, 3);
  assert.equal(upgraded.entitlementsToSave[0].source, 'patreon');

  // Downgrade to KingVIP via Patreon
  const downgraded = applyPatreonVipSync({
    existingEntitlements: upgraded.entitlementsToSave,
    currentVipTier: upgraded.activeVipTier,
    currentVipExpires: upgraded.activeVipExpires,
    patreonTier: 2,
    patreonExpiresAt: null,
    nowMs: BASE_NOW + 2 * DAY,
  });
  assert.equal(downgraded.activeVipTier, 2);
  assert.equal(downgraded.entitlementsToSave.length, 1);

  // Membership ends -> Patreon VIP revoked cleanly to 0
  const revoked = applyPatreonVipSync({
    existingEntitlements: downgraded.entitlementsToSave,
    currentVipTier: downgraded.activeVipTier,
    currentVipExpires: downgraded.activeVipExpires,
    patreonTier: 0,
    patreonExpiresAt: null,
    nowMs: BASE_NOW + 3 * DAY,
  });
  assert.equal(revoked.activeVipTier, 0);
  assert.equal(revoked.hasPatreonVip, false);
  assert.equal(revoked.entitlementsToSave.length, 0);
});

test('applyPatreonVipSync revocation preserves underlying Admin VIP and active Shop VIP', () => {
  const shopExp = new Date(BASE_NOW + HOUR);
  const existing = [
    { tier: 3, expiresAt: shopExp, isPermanent: false, source: 'shop' },
    { tier: 2, expiresAt: null, isPermanent: true, source: 'patreon' },
    { tier: 1, expiresAt: null, isPermanent: true, source: 'admin' },
  ];

  // Patreon membership expires while Shop Emperor & Admin Prince exist
  const afterPatreonEnd = applyPatreonVipSync({
    existingEntitlements: existing,
    currentVipTier: 3,
    currentVipExpires: shopExp,
    patreonTier: 0,
    nowMs: BASE_NOW,
  });
  assert.equal(afterPatreonEnd.activeVipTier, 3);
  assert.equal(afterPatreonEnd.vipSource, 'shop');
  assert.equal(afterPatreonEnd.hasPatreonVip, false);
  assert.equal(afterPatreonEnd.hasAdminVip, true);
  assert.equal(afterPatreonEnd.fallbackVip.tier, 1);
  assert.equal(afterPatreonEnd.fallbackVip.source, 'admin');

  // Once 1h Shop Emperor expires, Admin Prince is restored cleanly
  const afterShopEnd = resolvePostExpiryVip({
    existingEntitlements: afterPatreonEnd.entitlementsToSave,
    currentVipTier: afterPatreonEnd.activeVipTier,
    currentVipExpires: afterPatreonEnd.activeVipExpires,
    nowMs: BASE_NOW + HOUR + 1000,
  });
  assert.equal(afterShopEnd.vipTier, 1);
  assert.equal(afterShopEnd.vipSource, 'admin');
  assert.equal(afterShopEnd.isPermanent, true);
});

test('getMaxFactionsForUser grants 2 factions to monthly Patreon/Admin VIPs and 1 to non-VIP or shop-only VIPs', () => {
  assert.equal(DEFAULT_MAX_FACTIONS_PER_USER, 1);
  assert.equal(MONTHLY_VIP_MAX_FACTIONS_PER_USER, 2);

  // Standard player (no VIP)
  assert.equal(isMonthlyVipEligible({ tier: 0, hasAdminVip: false, hasPatreonVip: false }), false);
  assert.equal(getMaxFactionsForUser({ tier: 0, hasAdminVip: false, hasPatreonVip: false }), 1);

  // Temporary 1-hour shop/chest VIP only -> stays at 1 faction
  assert.equal(isMonthlyVipEligible({
    tier: 3,
    hasAdminVip: false,
    hasPatreonVip: false,
    vipSource: 'shop',
  }), false);
  assert.equal(getMaxFactionsForUser({
    tier: 3,
    hasAdminVip: false,
    hasPatreonVip: false,
    vipSource: 'shop',
  }), 1);

  // Patreon monthly VIP -> 2 factions
  assert.equal(isMonthlyVipEligible({
    tier: 1,
    hasAdminVip: false,
    hasPatreonVip: true,
    vipSource: 'patreon',
  }), true);
  assert.equal(getMaxFactionsForUser({
    tier: 1,
    hasAdminVip: false,
    hasPatreonVip: true,
    vipSource: 'patreon',
  }), 2);

  // Admin / monthly grant VIP -> 2 factions
  assert.equal(isMonthlyVipEligible({
    tier: 2,
    hasAdminVip: true,
    hasPatreonVip: false,
    vipSource: 'admin',
  }), true);
  assert.equal(getMaxFactionsForUser({
    tier: 2,
    hasAdminVip: true,
    hasPatreonVip: false,
    vipSource: 'admin',
  }), 2);

  // Layered: 1h shop Emperor VIP on top of monthly Patreon Prince VIP -> STILL 2 factions!
  assert.equal(isMonthlyVipEligible({
    tier: 3,
    hasAdminVip: false,
    hasPatreonVip: true,
    vipSource: 'shop',
  }), true);
  assert.equal(getMaxFactionsForUser({
    tier: 3,
    hasAdminVip: false,
    hasPatreonVip: true,
    vipSource: 'shop',
  }), 2);

  // Expired VIP (tier 0 even if stale flags) -> 1 faction
  assert.equal(getMaxFactionsForUser({
    tier: 0,
    hasAdminVip: true,
    hasPatreonVip: true,
    vipSource: 'patreon',
  }), 1);
});



