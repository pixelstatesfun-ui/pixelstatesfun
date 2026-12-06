/*
 * Pure normalization, filtering, sorting, and profile-target helpers
 * for the Factions > Faction Statistics leaderboard and Diplomatic News links.
 */

function toSafeNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function toPositiveId(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

/**
 * Resolve a faction click target into a canonical { factionId, factionName } pair.
 * Returns null if the target is a non-faction entity (e.g. a Union/Coalition header)
 * or has neither a valid numeric id nor a non-empty name.
 */
export function resolveFactionProfileTarget(entity) {
  if (!entity || typeof entity !== 'object') return null;
  if (entity.type === 'alliance' || entity.type === 'union' || entity.type === 'coalition') {
    return null;
  }
  const factionId = toPositiveId(entity.factionId ?? entity.id);
  const rawName = entity.name || entity.title || entity.displayName || '';
  const factionName = typeof rawName === 'string' ? rawName.trim() : '';
  if (!factionId && !factionName) return null;
  return {
    factionId,
    factionName: factionName || null,
  };
}

function normalizeTag(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Normalize entries from `/api/factions/rankings` (preferred) or fall back
 * to the legacy Redux `factionRanking` table structure `{ rows, columnIds }`.
 */
export function normalizeFactionLeaderboard(apiEntities, reduxRankingTable) {
  if (Array.isArray(apiEntities) && apiEntities.length > 0) {
    return apiEntities.map((entity, idx) => {
      const isAlliance = entity.type === 'alliance';
      const id = toPositiveId(entity.id);
      const allianceType = isAlliance ? (entity.allianceType || 'coalition') : null;
      const members = isAlliance && Array.isArray(entity.members)
        ? entity.members.map((member) => ({
            id: toPositiveId(member.id),
            tag: normalizeTag(member.tag) || '',
            name: member.name || member.displayName || '',
            displayName: member.displayName || member.name || '',
          }))
        : [];
      return {
        key: isAlliance ? `alliance:${id || idx}` : `faction:${id || entity.name || idx}`,
        id,
        type: isAlliance ? 'alliance' : 'faction',
        allianceType,
        name: entity.name || entity.displayName || '',
        displayName: entity.displayName || entity.name || '',
        tag: normalizeTag(entity.tag),
        rankTitle: entity.title || entity.rankTitle || null,
        avatarId: entity.avatarId || entity.flag || null,
        memberCount: toSafeNumber(entity.memberCount),
        totalPixels: toSafeNumber(entity.totalPixels),
        todayPixels: toSafeNumber(entity.todayPixels),
        rank: toSafeNumber(entity.r) || idx + 1,
        dailyRank: toSafeNumber(entity.dr) || idx + 1,
        members,
      };
    });
  }

  const rows = reduxRankingTable?.rows;
  const columnIds = reduxRankingTable?.columnIds;
  if (!Array.isArray(rows) || !Array.isArray(columnIds) || rows.length === 0) {
    return [];
  }

  const col = (name) => columnIds.indexOf(name);
  const rankIdx = col('rank');
  const todayRankIdx = col('today_rank');
  const avatarIdx = col('avatar');
  const nameIdx = col('name');
  const pixelIdx = col('pixel');
  const todayPixelIdx = col('today_pixel');
  const labelIdx = col('faction_label');

  return rows.map((row, idx) => {
    const rawNameCell = nameIdx >= 0 ? row[nameIdx] : '';
    const label = labelIdx >= 0 ? row[labelIdx] : null;
    const isAlliance = label?.type === 'alliance';
    let parsedTitle = null;
    let parsedName = '';
    if (typeof rawNameCell === 'string') {
      const sep = rawNameCell.lastIndexOf(',');
      if (sep >= 0) {
        parsedTitle = rawNameCell.slice(0, sep) || null;
        parsedName = rawNameCell.slice(sep + 1);
      } else {
        parsedName = rawNameCell;
      }
    }
    const id = isAlliance
      ? toPositiveId(label?.allianceId)
      : toPositiveId(label?.factionId ?? label?.id);
    const displayName = label?.displayName || parsedName || 'Private';
    const members = isAlliance && Array.isArray(label?.members)
      ? label.members.map((member) => ({
          id: toPositiveId(member.id),
          tag: normalizeTag(member.tag) || '',
          name: member.name || member.displayName || '',
          displayName: member.displayName || member.name || '',
        }))
      : [];

    return {
      key: isAlliance ? `alliance:${id || idx}` : `faction:${id || parsedName || idx}`,
      id,
      type: isAlliance ? 'alliance' : 'faction',
      allianceType: isAlliance ? (label?.allianceType || 'coalition') : null,
      name: parsedName || displayName,
      displayName,
      tag: normalizeTag(label?.tag),
      rankTitle: label?.title || parsedTitle || null,
      avatarId: avatarIdx >= 0 ? (row[avatarIdx] || null) : null,
      memberCount: toSafeNumber(label?.memberCount),
      totalPixels: pixelIdx >= 0 ? toSafeNumber(row[pixelIdx]) : 0,
      todayPixels: todayPixelIdx >= 0 ? toSafeNumber(row[todayPixelIdx]) : 0,
      rank: rankIdx >= 0 ? (toSafeNumber(row[rankIdx]) || idx + 1) : idx + 1,
      dailyRank: todayRankIdx >= 0 ? (toSafeNumber(row[todayRankIdx]) || idx + 1) : idx + 1,
      members,
    };
  });
}

/**
 * Filter, sort, and annotate leaderboard rows with proportional bar percentages.
 */
export function buildLeaderboardView(entries, {
  mode = 'overall',
  query = '',
  kindFilter = 'all',
} = {}) {
  const list = Array.isArray(entries) ? entries : [];
  const metricKey = mode === 'daily' ? 'todayPixels' : 'totalPixels';
  const normalizedQuery = String(query || '').trim().toLowerCase();

  const sorted = list
    .filter((entry) => entry[metricKey] > 0)
    .slice()
    .sort((a, b) => (
      b[metricKey] - a[metricKey]
      || b.totalPixels - a.totalPixels
      || a.displayName.localeCompare(b.displayName)
    ));

  const ranked = sorted.map((entry, idx) => ({
    ...entry,
    displayRank: idx + 1,
    activePixels: entry[metricKey],
  }));

  const maxPixels = ranked.length > 0 ? Math.max(1, ranked[0].activePixels) : 1;
  const totalCombinedPixels = ranked.reduce((sum, entry) => sum + entry.activePixels, 0);

  const filtered = ranked
    .filter((entry) => {
      if (kindFilter === 'faction' && entry.type !== 'faction') return false;
      if (kindFilter === 'alliance' && entry.type !== 'alliance') return false;
      if (!normalizedQuery) return true;
      const haystack = [
        entry.displayName,
        entry.name,
        entry.tag,
        entry.rankTitle,
        ...(entry.members || []).map((m) => `${m.tag || ''} ${m.displayName || ''} ${m.name || ''}`),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    })
    .map((entry) => ({
      ...entry,
      barPercent: Math.max(4, Math.min(100, Math.round((entry.activePixels / maxPixels) * 100))),
    }));

  const isFiltered = Boolean(normalizedQuery) || kindFilter !== 'all';
  const showPodium = !isFiltered && filtered.length >= 2;
  const podium = showPodium ? filtered.slice(0, 3) : [];
  const rest = showPodium ? filtered.slice(3) : filtered;

  return {
    items: filtered,
    podium,
    rest,
    totalCount: ranked.length,
    totalCombinedPixels,
    maxPixels,
    isFiltered,
  };
}
