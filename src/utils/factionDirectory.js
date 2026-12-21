/*
 * Pure helpers for normalizing Faction List rows and computing per-card
 * action states cleanly (preventing empty "[]" tags or stray numeric "0"
 * values from leaking into rendered JSX).
 */

export function normalizeFactionDescription(description, isPrivate = false) {
  if (isPrivate) return '';
  if (typeof description !== 'string') return '';
  return description.replace(/\s+/g, ' ').trim();
}

export function normalizeFactionListItem(raw) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const id = Number(raw.id);
  if (!Number.isFinite(id) || id <= 0) {
    return null;
  }
  const isPrivate = Boolean(raw.isPrivate);
  const openJoin = !isPrivate && Boolean(raw.openJoin);
  const tag = typeof raw.tag === 'string' ? raw.tag.trim() : '';
  const rankTitle = typeof raw.rankTitle === 'string'
    ? raw.rankTitle.trim() : '';
  const name = typeof raw.name === 'string' && raw.name.trim()
    ? raw.name.trim()
    : `Faction #${id}`;
  const membersRaw = Number(raw.members ?? raw.memberCount ?? 0);
  const members = Number.isFinite(membersRaw) && membersRaw > 0
    ? Math.floor(membersRaw)
    : 0;

  return {
    id,
    name,
    tag,
    rankCode: typeof raw.rankCode === 'string' ? raw.rankCode.trim() : null,
    rankTitle,
    culture: typeof raw.culture === 'string' ? raw.culture.trim() : 'european',
    ideology: typeof raw.ideology === 'string' ? raw.ideology.trim() : 'monarchism',
    subIdeology: typeof raw.subIdeology === 'string' ? raw.subIdeology.trim() : null,
    governmentType: typeof raw.governmentType === 'string' ? raw.governmentType.trim() : 'monarchy',
    flag: raw.flag || raw.flagUrl || raw.avatarId || null,
    description: normalizeFactionDescription(raw.description, isPrivate),
    members,
    isPrivate,
    openJoin,
  };
}

export function resolveFactionDirectoryAction(
  faction,
  {
    userId = 0,
    myFaction = null,
    submittedApplications = null,
  } = {},
) {
  const isLoggedIn = Number(userId) > 0;
  const myFactionId = myFaction ? Number(myFaction.id) : 0;

  if (faction.isPrivate) {
    return { kind: 'private', disabled: true };
  }
  if (myFactionId > 0 && myFactionId === Number(faction.id)) {
    return { kind: 'member', disabled: false };
  }
  if (isLoggedIn && myFactionId <= 0) {
    if (submittedApplications && submittedApplications[faction.id]) {
      return { kind: 'applied', disabled: true };
    }
    if (faction.openJoin) {
      return { kind: 'join', disabled: false };
    }
    return { kind: 'apply', disabled: false };
  }
  return { kind: 'view', disabled: false };
}
