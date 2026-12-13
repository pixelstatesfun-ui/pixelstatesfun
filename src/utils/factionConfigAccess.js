/*
 * Pure helpers for resolving My Faction management permissions and active subtabs.
 */

export const VALID_FACTION_SUBTABS = Object.freeze([
  'home',
  'members',
  'notifications',
  'stats',
  'templates',
  'config',
]);

export function resolveFactionManagementAccess(factionDetails, currentUserId) {
  const details = factionDetails && typeof factionDetails === 'object' ? factionDetails : null;
  const perms = details?.permissions && typeof details.permissions === 'object'
    ? details.permissions
    : {};
  const role = details?.role || '';
  const hasOwnerIdMatch = details?.ownerId !== undefined
    && details?.ownerId !== null
    && currentUserId !== undefined
    && currentUserId !== null
    && Number(details.ownerId) === Number(currentUserId);

  const isOwner = Boolean(details && (role === 'owner' || hasOwnerIdMatch));
  const isLeader = Boolean(details && (isOwner || role === 'leader'));

  const canManageFaction = isOwner || Boolean(perms.manageFaction);
  const canManageAppearance = isOwner || Boolean(perms.manageFactionAppearance);
  const canManageTemplates = isOwner || Boolean(perms.manageTemplates);
  const canManageNaps = isOwner || Boolean(perms.manageNaps);
  const canManageConfigs = isOwner || Boolean(perms.manageConfigs);
  const canManageRanks = isOwner || Boolean(perms.manageRanks);
  const canManageApplications = isOwner || Boolean(perms.manageApplications);
  const canManageMembers = isOwner || Boolean(perms.manageMembers);

  const canEditBasicSettings = isOwner || canManageFaction || canManageConfigs;
  const canEditTaxPolicy = isLeader || canManageConfigs;
  const canAccessConfigTab = Boolean(
    details && (
      isOwner
      || isLeader
      || canManageFaction
      || canManageConfigs
      || canManageTemplates
      || canManageNaps
    ),
  );

  return {
    isOwner,
    isLeader,
    canManageFaction,
    canManageAppearance,
    canManageTemplates,
    canManageNaps,
    canManageConfigs,
    canManageRanks,
    canManageApplications,
    canManageMembers,
    canEditBasicSettings,
    canEditTaxPolicy,
    canAccessConfigTab,
  };
}

export function resolveEffectiveFactionSubTab(requestedSubTab, access) {
  const normalized = typeof requestedSubTab === 'string' ? requestedSubTab : 'home';
  if (!VALID_FACTION_SUBTABS.includes(normalized)) {
    return 'home';
  }
  if (normalized === 'notifications' && !access?.canManageApplications) {
    return 'home';
  }
  if (normalized === 'config' && !access?.canAccessConfigTab) {
    return 'home';
  }
  return normalized;
}
