/*
 * Player Profile Showcase API (Biography, Achievements, Badges).
 * Mounted under /api/factions via factionEconomyAndWar.js.
 *
 * - GET  /api/factions/profile/me                  (auth: own bio, all achievements + progress, badges, pins)
 * - PUT  /api/factions/profile/me                  (auth + same-origin: update bio & pinned achievements/badges)
 * - GET  /api/factions/profile/:uid                (public: player bio, showcased achievements & badges)
 * - POST /api/factions/profile/achievements/grant  (admin-only: manually unlock achievement for a user)
 */

import express from 'express';
import pool from '../../data/sql/mariadb.js';
import { getUserRanks } from '../../data/redis/ranks.js';
import { getBadgesOfUser } from '../../data/sql/Goodies.js';
import { USER_FLAGS, USERLVL } from '../../core/constants.js';
import {
  ACHIEVEMENT_BY_ID,
  ACHIEVEMENT_CATALOG,
  MAX_PINNED_ACHIEVEMENTS,
  MAX_PINNED_BADGES,
  evaluatePlayerAchievements,
  normalizePinnedIds,
  selectShowcaseItems,
  validateProfileBio,
} from '../../utils/profileAchievements.js';
import {
  getLocalizedFactionRankTitle,
  getLocalizedFactionRoleTitle,
  validatePlayerIdeologySelection,
} from '../../utils/factionGovernance.js';

const router = express.Router();

let schemaPromise = null;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function failIf(cond, status, message) {
  if (cond) throw httpError(status, message);
}

function ensureAuth(req, res, next) {
  if (!req.user) {
    next(httpError(401, 'You must be logged in to perform this action.'));
    return;
  }
  next();
}

function ensureSameOrigin(req, res, next) {
  const origin = req.headers?.origin;
  if (typeof origin === 'string' && origin.trim()) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      if (rawHost && originHost !== rawHost) {
        next(httpError(403, 'Cross-origin request denied.'));
        return;
      }
    } catch {
      next(httpError(403, 'Invalid request origin.'));
      return;
    }
  }
  next();
}

function ensureProfileShowcaseSchema() {
  if (schemaPromise) return schemaPromise;
  schemaPromise = (async () => {
    await pool.query(
      'CREATE TABLE IF NOT EXISTS UserProfileShowcase ('
      + 'userId int unsigned NOT NULL PRIMARY KEY,'
      + 'bio varchar(300) NOT NULL DEFAULT \'\','
      + 'ideology varchar(24) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,'
      + 'subIdeology varchar(48) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL,'
      + 'pinnedAchievements text NULL,'
      + 'pinnedBadges text NULL,'
      + 'updatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'
      + ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );
    await pool.query(
      'ALTER TABLE UserProfileShowcase '
      + 'ADD COLUMN IF NOT EXISTS ideology varchar(24) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL',
    ).catch((err) => {
      if (err?.code !== 'ER_DUP_FIELDNAME') throw err;
    });
    await pool.query(
      'ALTER TABLE UserProfileShowcase '
      + 'ADD COLUMN IF NOT EXISTS subIdeology varchar(48) CHARACTER SET ascii COLLATE ascii_bin NULL DEFAULT NULL',
    ).catch((err) => {
      if (err?.code !== 'ER_DUP_FIELDNAME') throw err;
    });
    await pool.query(
      'CREATE TABLE IF NOT EXISTS UserAchievements ('
      + 'userId int unsigned NOT NULL,'
      + 'achievementId varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,'
      + 'unlockedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (userId, achievementId),'
      + 'KEY idx_user_achievements_user (userId)'
      + ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );
  })().catch((err) => {
    schemaPromise = null;
    throw err;
  });
  return schemaPromise;
}

function safeParseJsonArray(raw) {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function safeCountQuery(sql, params) {
  try {
    const [row] = await pool.query(sql, params);
    return Number(row?.cnt || 0);
  } catch {
    return 0;
  }
}

async function gatherPlayerStatsForAchievements(uid, userRow, badgeCount) {
  let totalPixels = 0;
  let dailyPixels = 0;
  try {
    const ranks = await getUserRanks(uid);
    totalPixels = Number(ranks?.totalPixels || 0);
    dailyPixels = Number(ranks?.dailyTotalPixels || 0);
  } catch {
    // Redis stats optional fallback
  }

  let coins = 0;
  try {
    const [eco] = await pool.query(
      'SELECT balance FROM UserEconomy WHERE userId = ? LIMIT 1',
      [uid],
    );
    coins = Number(eco?.balance || 0);
  } catch {
    coins = 0;
  }

  const [factionCount, ownedFactionCount, warCount] = await Promise.all([
    safeCountQuery('SELECT COUNT(*) AS cnt FROM UserFactions WHERE uid = ?', [uid]),
    safeCountQuery('SELECT COUNT(*) AS cnt FROM Factions WHERE owner = ?', [uid]),
    safeCountQuery(
      'SELECT COUNT(DISTINCT d.id) AS cnt FROM FactionDiplomacyLogs d '
      + 'INNER JOIN UserFactions uf ON (uf.fid = d.actorFactionId OR uf.fid = d.targetFactionId) '
      + 'WHERE uf.uid = ? AND d.actionType = \'war_declared\'',
      [uid],
    ),
  ]);

  let accountAgeDays = 0;
  if (userRow?.createdAt) {
    const createdMs = new Date(userRow.createdAt).getTime();
    if (Number.isFinite(createdMs) && createdMs > 0) {
      accountAgeDays = Math.max(0, Math.floor((Date.now() - createdMs) / (24 * 60 * 60 * 1000)));
    }
  }

  let activeVipTier = Number(userRow?.vipTier || 0);
  if (activeVipTier > 0 && userRow?.vipExpires) {
    const expMs = new Date(userRow.vipExpires).getTime();
    if (Number.isFinite(expMs) && expMs <= Date.now()) {
      activeVipTier = 0;
    }
  }

  return {
    totalPixels,
    dailyPixels,
    coins,
    factionCount,
    ownedFactionCount,
    warCount,
    accountAgeDays,
    vipTier: activeVipTier,
    badgeCount: Number(badgeCount || 0),
  };
}

async function buildProfileShowcasePayload(uid, { includeLocked = false, viewer = null } = {}) {
  await ensureProfileShowcaseSchema();

  const [userRow] = await pool.query(
    'SELECT id, name, createdAt, vipTier, vipExpires, flags FROM Users WHERE id = ? LIMIT 1',
    [uid],
  );
  failIf(!userRow, 404, 'Player not found.');

  const isPrivate = (Number(userRow.flags || 0) & (0x01 << USER_FLAGS.PRIV)) !== 0;
  const isSelf = Boolean(viewer && Number(viewer.id) === uid);
  const isStaff = Boolean(viewer && Number(viewer.userlvl || 0) >= USERLVL.MOD);

  if (isPrivate && !isSelf && !isStaff) {
    return {
      uid,
      isPrivate: true,
      bio: '',
      ideology: null,
      subIdeology: null,
      pinnedAchievements: [],
      pinnedBadges: [],
      achievements: [],
      showcasedAchievements: [],
      unlockedCount: 0,
      totalCount: ACHIEVEMENT_CATALOG.length,
      badges: [],
      showcasedBadges: [],
    };
  }

  const [[showcaseRow], persistedRows, badges, primaryFactionRows] = await Promise.all([
    pool.query(
      'SELECT bio, ideology, subIdeology, pinnedAchievements, pinnedBadges '
      + 'FROM UserProfileShowcase WHERE userId = ? LIMIT 1',
      [uid],
    ),
    pool.query(
      'SELECT achievementId, unlockedAt FROM UserAchievements WHERE userId = ?',
      [uid],
    ),
    getBadgesOfUser(uid),
    pool.query(
      'SELECT f.id, f.name, f.tag, f.title, f.rankCode, f.culture, f.ideology, f.subIdeology, '
      + 'f.governmentType, f.flags, uf.`role`, rt.title AS rankTitle '
      + 'FROM UserFactions uf '
      + 'INNER JOIN Factions f ON f.id = uf.fid '
      + 'LEFT JOIN FactionRankThresholds rt ON rt.rankCode = f.rankCode '
      + 'WHERE uf.uid = ? ORDER BY uf.joined DESC LIMIT 1',
      [uid],
    ).catch(() => []),
  ]);

  const pfRow = primaryFactionRows?.[0] || null;
  const primaryFaction = pfRow ? {
    id: Number(pfRow.id),
    name: pfRow.name,
    tag: pfRow.tag || '',
    title: pfRow.title || pfRow.name,
    culture: pfRow.culture || 'european',
    ideology: pfRow.ideology || 'monarchism',
    subIdeology: pfRow.subIdeology || 'feudal_monarchy',
    governmentType: pfRow.governmentType || 'monarchy',
    rankCode: pfRow.rankCode || 'chiefdom',
    rankTitle: getLocalizedFactionRankTitle(pfRow.culture, pfRow.rankCode, pfRow.rankTitle || 'Chiefdom'),
    role: pfRow.role || 'member',
    localizedRoleTitle: getLocalizedFactionRoleTitle(pfRow.culture, pfRow.role || 'member'),
  } : null;

  const persistedMap = new Map();
  for (let i = 0; i < persistedRows.length; i += 1) {
    const r = persistedRows[i];
    persistedMap.set(
      String(r.achievementId),
      r.unlockedAt ? new Date(r.unlockedAt).toISOString() : new Date().toISOString(),
    );
  }

  const stats = await gatherPlayerStatsForAchievements(uid, userRow, badges.length);
  const evaluated = evaluatePlayerAchievements(stats, persistedMap);

  if (evaluated.newlyUnlockedIds.length > 0) {
    const nowIso = new Date().toISOString();
    try {
      const placeholders = evaluated.newlyUnlockedIds.map(() => '(?, ?)').join(', ');
      const values = [];
      for (let i = 0; i < evaluated.newlyUnlockedIds.length; i += 1) {
        values.push(uid, evaluated.newlyUnlockedIds[i]);
      }
      await pool.query(
        `INSERT IGNORE INTO UserAchievements (userId, achievementId) VALUES ${placeholders}`,
        values,
      );
      const newlySet = new Set(evaluated.newlyUnlockedIds);
      for (let i = 0; i < evaluated.achievements.length; i += 1) {
        if (newlySet.has(evaluated.achievements[i].id) && !evaluated.achievements[i].unlockedAt) {
          evaluated.achievements[i].unlockedAt = nowIso;
        }
      }
    } catch {
      // Non-fatal persistence fallback
    }
  }

  const unlockedAchievements = evaluated.achievements.filter((a) => a.unlocked);
  const unlockedIdSet = new Set(unlockedAchievements.map((a) => a.id));
  const badgeIdSet = new Set(badges.map((b) => Number(b.id)));

  const pinnedAchievements = normalizePinnedIds(
    safeParseJsonArray(showcaseRow?.pinnedAchievements),
    unlockedIdSet,
    MAX_PINNED_ACHIEVEMENTS,
  );
  const pinnedBadges = normalizePinnedIds(
    safeParseJsonArray(showcaseRow?.pinnedBadges).map((id) => Number(id)),
    badgeIdSet,
    MAX_PINNED_BADGES,
  );

  const showcasedAchievements = selectShowcaseItems(
    unlockedAchievements,
    pinnedAchievements,
    MAX_PINNED_ACHIEVEMENTS,
    'id',
  );
  const showcasedBadges = selectShowcaseItems(
    badges,
    pinnedBadges,
    MAX_PINNED_BADGES,
    'id',
  );

  const rawIdeologyCheck = validatePlayerIdeologySelection({
    ideology: showcaseRow?.ideology || null,
    subIdeology: showcaseRow?.subIdeology || null,
  });
  const playerIdeology = rawIdeologyCheck.ok
    ? rawIdeologyCheck.value
    : { ideology: null, subIdeology: null };

  return {
    uid,
    isPrivate: false,
    bio: showcaseRow?.bio ? String(showcaseRow.bio) : '',
    ideology: playerIdeology.ideology,
    subIdeology: playerIdeology.subIdeology,
    pinnedAchievements,
    pinnedBadges,
    achievements: includeLocked ? evaluated.achievements : unlockedAchievements,
    showcasedAchievements,
    unlockedCount: evaluated.unlockedCount,
    totalCount: evaluated.totalCount,
    badges,
    showcasedBadges,
    primaryFaction,
  };
}

router.get('/profile/me', ensureAuth, async (req, res, next) => {
  try {
    const payload = await buildProfileShowcasePayload(Number(req.user.id), {
      includeLocked: true,
      viewer: req.user,
    });
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

router.put('/profile/me', ensureAuth, ensureSameOrigin, async (req, res, next) => {
  try {
    await ensureProfileShowcaseSchema();
    const uid = Number(req.user.id);

    // Fetch current showcase so partial updates preserve other fields
    const current = await buildProfileShowcasePayload(uid, {
      includeLocked: true,
      viewer: req.user,
    });

    let nextBio = current.bio;
    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'bio')) {
      const bioCheck = validateProfileBio(req.body.bio);
      failIf(!bioCheck.ok, 400, bioCheck.error || 'Invalid bio.');
      nextBio = bioCheck.bio;
    }

    let nextIdeology = current.ideology || null;
    let nextSubIdeology = current.subIdeology || null;
    const hasIdeologyProp = Boolean(req.body && Object.prototype.hasOwnProperty.call(req.body, 'ideology'));
    const hasSubIdeologyProp = Boolean(req.body && Object.prototype.hasOwnProperty.call(req.body, 'subIdeology'));
    if (hasIdeologyProp || hasSubIdeologyProp) {
      const candidateIdeology = hasIdeologyProp ? req.body.ideology : current.ideology;
      const candidateSubIdeology = hasSubIdeologyProp
        ? req.body.subIdeology
        : (hasIdeologyProp && candidateIdeology !== current.ideology ? null : current.subIdeology);
      const ideoCheck = validatePlayerIdeologySelection({
        ideology: candidateIdeology,
        subIdeology: candidateSubIdeology,
      });
      failIf(!ideoCheck.ok, 400, ideoCheck.error || 'Invalid personal ideology.');
      nextIdeology = ideoCheck.value.ideology;
      nextSubIdeology = ideoCheck.value.subIdeology;
    }

    const unlockedIdSet = new Set(
      current.achievements.filter((a) => a.unlocked).map((a) => a.id),
    );
    const badgeIdSet = new Set(current.badges.map((b) => Number(b.id)));

    const nextPinnedAchievements = (
      req.body && Object.prototype.hasOwnProperty.call(req.body, 'pinnedAchievements')
    )
      ? normalizePinnedIds(req.body.pinnedAchievements, unlockedIdSet, MAX_PINNED_ACHIEVEMENTS)
      : current.pinnedAchievements;

    const nextPinnedBadges = (
      req.body && Object.prototype.hasOwnProperty.call(req.body, 'pinnedBadges')
    )
      ? normalizePinnedIds(
          Array.isArray(req.body.pinnedBadges) ? req.body.pinnedBadges.map((id) => Number(id)) : [],
          badgeIdSet,
          MAX_PINNED_BADGES,
        )
      : current.pinnedBadges;

    await pool.query(
      'INSERT INTO UserProfileShowcase (userId, bio, ideology, subIdeology, pinnedAchievements, pinnedBadges) '
      + 'VALUES (?, ?, ?, ?, ?, ?) '
      + 'ON DUPLICATE KEY UPDATE bio = VALUES(bio), '
      + 'ideology = VALUES(ideology), '
      + 'subIdeology = VALUES(subIdeology), '
      + 'pinnedAchievements = VALUES(pinnedAchievements), '
      + 'pinnedBadges = VALUES(pinnedBadges), updatedAt = CURRENT_TIMESTAMP',
      [
        uid,
        nextBio,
        nextIdeology,
        nextSubIdeology,
        JSON.stringify(nextPinnedAchievements),
        JSON.stringify(nextPinnedBadges),
      ],
    );

    const updated = await buildProfileShowcasePayload(uid, {
      includeLocked: true,
      viewer: req.user,
    });
    res.json({ success: true, ...updated });
  } catch (err) {
    next(err);
  }
});

router.get('/profile/:uid', async (req, res, next) => {
  try {
    const uid = Number(req.params.uid);
    failIf(!Number.isSafeInteger(uid) || uid <= 0, 400, 'Invalid player identifier.');
    const payload = await buildProfileShowcasePayload(uid, {
      includeLocked: false,
      viewer: req.user || null,
    });
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

router.post('/profile/achievements/grant', ensureAuth, ensureSameOrigin, async (req, res, next) => {
  try {
    failIf(
      Number(req.user.userlvl || 0) < USERLVL.ADMIN,
      403,
      'Only administrators can manually grant achievements.',
    );
    await ensureProfileShowcaseSchema();
    const targetUserId = Number(req.body?.userId);
    const achievementId = String(req.body?.achievementId || '').trim();
    failIf(!Number.isSafeInteger(targetUserId) || targetUserId <= 0, 400, 'Invalid userId.');
    failIf(!ACHIEVEMENT_BY_ID.has(achievementId), 400, 'Unknown achievementId.');

    await pool.query(
      'INSERT IGNORE INTO UserAchievements (userId, achievementId) VALUES (?, ?)',
      [targetUserId, achievementId],
    );
    res.json({ success: true, userId: targetUserId, achievementId });
  } catch (err) {
    next(err);
  }
});

export default router;
