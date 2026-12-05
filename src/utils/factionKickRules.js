/*
 * Pure faction role hierarchy, permission resolution, and kick authorization rules.
 */

export const FACTION_ROLE_ORDER = ['member', 'officer', 'deputy', 'leader', 'owner'];

export const FACTION_ROLE_LEVEL = {
  member: 0,
  officer: 25,
  deputy: 50,
  leader: 80,
  owner: 100,
};

export const FACTION_PERMISSIONS_BY_ROLE = {
  member: [],
  officer: ['manageApplications'],
  deputy: ['manageApplications', 'manageInvites', 'manageMembers', 'manageTemplateAdds'],
  leader: [
    'manageFaction', 'manageApplications', 'manageInvites', 'manageMembers',
    'manageRanks', 'manageTemplates', 'manageTemplateAdds', 'manageConfigs',
    'manageCoordination', 'manageNaps',
  ],
  owner: [
    'manageFaction', 'manageFactionAppearance', 'manageApplications', 'manageInvites',
    'manageMembers', 'manageRanks', 'manageTemplates', 'manageTemplateAdds',
    'manageConfigs', 'manageCoordination', 'manageNaps', 'drawCoordination',
  ],
};

export const FACTION_PERMISSION_NAMES = [
  'manageFaction', 'manageFactionAppearance', 'manageApplications', 'manageInvites',
  'manageMembers', 'manageRanks', 'manageTemplates', 'manageTemplateAdds',
  'manageConfigs', 'manageCoordination', 'manageNaps', 'drawCoordination',
];

export function normalizeFactionRole(role, isOwner = false) {
  if (isOwner) return 'owner';
  const normalized = String(role || 'member').trim().toLowerCase();
  if (FACTION_ROLE_ORDER.includes(normalized)) {
    return normalized;
  }
  return 'member';
}

export function getFactionRoleLevel(role, isOwner = false) {
  const normalized = normalizeFactionRole(role, isOwner);
  return FACTION_ROLE_LEVEL[normalized] ?? 0;
}

export function resolveFactionPermissions(role, customPermissions = null, isOwner = false) {
  const effectiveRole = normalizeFactionRole(role, isOwner);
  if (effectiveRole === 'owner') {
    return Object.fromEntries(FACTION_PERMISSION_NAMES.map((name) => [name, true]));
  }
  const allowed = new Set(FACTION_PERMISSIONS_BY_ROLE[effectiveRole] || []);
  const base = Object.fromEntries(
    FACTION_PERMISSION_NAMES.map((name) => [name, allowed.has(name)]),
  );
  if (customPermissions) {
    let custom = customPermissions;
    if (typeof customPermissions === 'string') {
      try {
        custom = JSON.parse(customPermissions);
      } catch {
        custom = null;
      }
    }
    if (custom && typeof custom === 'object') {
      for (const [perm, val] of Object.entries(custom)) {
        if (FACTION_PERMISSION_NAMES.includes(perm)) {
          base[perm] = Boolean(val);
        }
      }
    }
  }
  return base;
}

/**
 * Evaluates whether `actor` is authorized to kick `target` from a faction.
 * Guarantees faction founders (`owner`) can always kick any non-owner member,
 * prevents self-kick and owner-kick, and enforces strict role hierarchy.
 */
export function evaluateFactionKick({
  actorUserId,
  targetUserId,
  factionOwnerId = null,
  actorRole = 'member',
  actorPermissions = null,
  targetRole = 'member',
} = {}) {
  const actorId = Number(actorUserId);
  const targetId = Number(targetUserId);
  const ownerId = factionOwnerId === null || factionOwnerId === undefined
    ? null
    : Number(factionOwnerId);

  if (!Number.isSafeInteger(actorId) || actorId <= 0
    || !Number.isSafeInteger(targetId) || targetId <= 0) {
    return { ok: false, status: 400, error: 'Invalid user identifier.' };
  }

  if (actorId === targetId) {
    return { ok: false, status: 400, error: 'You cannot kick yourself.' };
  }

  const actorIsOwner = (ownerId !== null && ownerId === actorId)
    || String(actorRole || '').trim().toLowerCase() === 'owner';
  const targetIsOwner = (ownerId !== null && ownerId === targetId)
    || String(targetRole || '').trim().toLowerCase() === 'owner';

  const perms = resolveFactionPermissions(actorRole, actorPermissions, actorIsOwner);
  if (!perms.manageMembers) {
    return { ok: false, status: 403, error: 'Insufficient permissions for this action.' };
  }

  if (targetIsOwner) {
    return {
      ok: false,
      status: 403,
      error: 'Cannot kick the owner or a member with an equal or higher role.',
    };
  }

  if (actorIsOwner) {
    return { ok: true, status: 200, error: '' };
  }

  const actorLevel = getFactionRoleLevel(actorRole, false);
  const targetLevel = getFactionRoleLevel(targetRole, false);
  if (actorLevel <= targetLevel) {
    return {
      ok: false,
      status: 403,
      error: 'Cannot kick the owner or a member with an equal or higher role.',
    };
  }

  return { ok: true, status: 200, error: '' };
}
