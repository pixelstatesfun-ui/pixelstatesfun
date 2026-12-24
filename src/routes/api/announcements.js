/*
 * Game Announcements API.
 * Mounted under /api/factions via factionEconomyAndWar.js.
 *
 * Staff (trial mod and above) can publish announcements. Every role has its
 * own cooldown between publishes/edits (see announcementRules.js).
 * Trial mods and mods can only change their own announcements or those of
 * lower roles, admins can change everything.
 *
 * - GET    /api/factions/announcements        (public: active announcements for game entry)
 * - GET    /api/factions/announcements/admin  (staff: all active & hidden announcements)
 * - POST   /api/factions/announcements        (staff: create announcement)
 * - PUT    /api/factions/announcements/:id    (staff: edit/pin/toggle active)
 * - DELETE /api/factions/announcements/:id    (staff: delete announcement)
 */

import express from 'express';
import { logAnnouncement } from '../../core/DiscordLogs.js';
import pool from '../../data/sql/mariadb.js';
import redis from '../../data/redis/client.js';
import {
  canEditAnnouncement,
  canManageAnnouncements,
  getAnnouncementCooldownMs,
  getAnnouncementRole,
  parseAnnouncementMediaJson,
  validateAnnouncementInput,
} from '../../utils/announcementRules.js';

const router = express.Router();

const ACTIVE_ANNOUNCEMENTS_CACHE_KEY = 'game:announcements:active:v3';
const ACTIVE_CACHE_TTL_SEC = 15;
const COOLDOWN_KEY_PREFIX = 'game:announcements:cooldown:';

const ANNOUNCEMENT_COLUMNS = 'id, title, content, mediaJson, category, pinned, active, '
  + 'authorId, authorName, authorLvl, createdAt, updatedAt';

// Fallback if Redis is not reachable: uid -> timestamp when cooldown ends
const localCooldowns = new Map();

let schemaPromise = null;

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function failIf(cond, status, message) {
  if (cond) throw httpError(status, message);
}

function parseAnnouncementId(rawId) {
  const id = Number(rawId);
  failIf(!Number.isSafeInteger(id) || id <= 0, 400, 'Invalid announcement identifier.');
  return id;
}

function ensureStaff(req, res, next) {
  if (!req.user) {
    next(httpError(401, 'You must be logged in to perform this action.'));
    return;
  }
  if (!canManageAnnouncements(req.user.userlvl)) {
    next(httpError(403, 'Only trial mods, moderators and administrators can manage announcements.'));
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

async function ensureAnnouncementsSchema() {
  if (schemaPromise) return schemaPromise;
  schemaPromise = (async () => {
    await pool.query(
      'CREATE TABLE IF NOT EXISTS GameAnnouncements ('
      + 'id int unsigned NOT NULL AUTO_INCREMENT,'
      + 'title varchar(160) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,'
      + 'content text CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,'
      + 'mediaJson mediumtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL,'
      + 'category varchar(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'general\','
      + 'pinned tinyint(1) NOT NULL DEFAULT 0,'
      + 'active tinyint(1) NOT NULL DEFAULT 1,'
      + 'authorId int unsigned DEFAULT NULL,'
      + 'authorName varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT \'\','
      + 'authorLvl tinyint unsigned NOT NULL DEFAULT 100,'
      + 'createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (id),'
      + 'KEY GameAnnouncements_active_pin (active, pinned, createdAt)'
      + ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );
    // Tables created before roles existed. Only admins could write
    // announcements back then, so 100 (admin) is the right default.
    await pool.query(
      'ALTER TABLE GameAnnouncements '
      + 'ADD COLUMN IF NOT EXISTS authorLvl tinyint unsigned NOT NULL DEFAULT 100 '
      + 'AFTER authorName',
    );
    await pool.query(
      'ALTER TABLE GameAnnouncements '
      + 'ADD COLUMN IF NOT EXISTS mediaJson mediumtext CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci DEFAULT NULL '
      + 'AFTER content',
    );
  })().catch((err) => {
    schemaPromise = null;
    throw err;
  });
  return schemaPromise;
}

function serializeAnnouncement(row) {
  const createdMs = row.createdAt ? new Date(row.createdAt).getTime() : Date.now();
  const updatedMs = row.updatedAt ? new Date(row.updatedAt).getTime() : createdMs;
  return {
    id: Number(row.id),
    title: String(row.title || ''),
    content: String(row.content || ''),
    media: parseAnnouncementMediaJson(row.mediaJson),
    category: String(row.category || 'general'),
    pinned: Boolean(row.pinned),
    active: Boolean(row.active),
    authorId: row.authorId ? Number(row.authorId) : null,
    authorName: String(row.authorName || ''),
    authorLvl: Number(row.authorLvl ?? 100),
    authorRole: getAnnouncementRole(row.authorLvl ?? 100),
    createdAt: Number.isFinite(createdMs) ? createdMs : Date.now(),
    updatedAt: Number.isFinite(updatedMs) ? updatedMs : createdMs,
  };
}

/*
 * Cooldown between two publishes/edits of the same user.
 * Returns 0 if the cooldown was started, otherwise the remaining ms.
 */
async function startCooldown(uid, cooldownMs) {
  if (!cooldownMs) return 0;
  const key = `${COOLDOWN_KEY_PREFIX}${uid}`;
  try {
    const claimed = await redis.set(key, '1', { NX: true, PX: cooldownMs });
    if (claimed) return 0;
    const remaining = await redis.pTTL(key);
    return remaining > 0 ? remaining : cooldownMs;
  } catch {
    // Redis unavailable, use the process-local fallback
    const now = Date.now();
    const until = localCooldowns.get(uid) || 0;
    if (until > now) return until - now;
    localCooldowns.set(uid, now + cooldownMs);
    return 0;
  }
}

async function clearCooldown(uid) {
  localCooldowns.delete(uid);
  try {
    await redis.del(`${COOLDOWN_KEY_PREFIX}${uid}`);
  } catch {
    // Non-fatal: the cooldown just runs out on its own
  }
}

async function enforceCooldown(user) {
  const remainingMs = await startCooldown(
    user.id,
    getAnnouncementCooldownMs(user.userlvl),
  );
  if (remainingMs) {
    const seconds = Math.ceil(remainingMs / 1000);
    const err = httpError(
      429,
      `Please wait ${seconds}s before publishing another announcement.`,
    );
    err.retryAfterSec = seconds;
    throw err;
  }
}

async function loadAnnouncement(id) {
  const rows = await pool.query(
    `SELECT ${ANNOUNCEMENT_COLUMNS} `
    + 'FROM GameAnnouncements WHERE id = ? LIMIT 1',
    [id],
  );
  return rows[0] ? serializeAnnouncement(rows[0]) : null;
}

async function invalidateAnnouncementsCache() {
  try {
    await redis.del(ACTIVE_ANNOUNCEMENTS_CACHE_KEY);
  } catch {
    // Non-fatal Redis cache invalidation failure
  }
}

router.get('/announcements', async (req, res, next) => {
  try {
    try {
      const cached = await redis.get(ACTIVE_ANNOUNCEMENTS_CACHE_KEY);
      if (cached) {
        res.json(JSON.parse(cached));
        return;
      }
    } catch {
      // Fall back to database query if Redis is unavailable
    }

    await ensureAnnouncementsSchema();
    const rows = await pool.query(
      `SELECT ${ANNOUNCEMENT_COLUMNS} `
      + 'FROM GameAnnouncements '
      + 'WHERE active = 1 '
      + 'ORDER BY pinned DESC, createdAt DESC, id DESC '
      + 'LIMIT 30',
    );
    const payload = {
      announcements: rows.map(serializeAnnouncement),
    };
    try {
      await redis.set(
        ACTIVE_ANNOUNCEMENTS_CACHE_KEY,
        JSON.stringify(payload),
        { EX: ACTIVE_CACHE_TTL_SEC },
      );
    } catch {
      // Non-fatal cache write error
    }
    res.json(payload);
  } catch (err) {
    next(err);
  }
});

router.get('/announcements/admin', ensureStaff, async (req, res, next) => {
  try {
    await ensureAnnouncementsSchema();
    const rows = await pool.query(
      `SELECT ${ANNOUNCEMENT_COLUMNS} `
      + 'FROM GameAnnouncements '
      + 'ORDER BY pinned DESC, createdAt DESC, id DESC '
      + 'LIMIT 100',
    );
    res.json({
      cooldownMs: getAnnouncementCooldownMs(req.user.userlvl),
      announcements: rows.map((row) => {
        const announcement = serializeAnnouncement(row);
        return {
          ...announcement,
          canEdit: canEditAnnouncement(req.user, announcement),
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/announcements', ensureStaff, ensureSameOrigin, async (req, res, next) => {
  try {
    const validated = validateAnnouncementInput(req.body);
    failIf(!validated.ok, 400, validated.error);
    const {
      title, content, category, pinned, active, media,
    } = validated.value;
    const mediaJson = media.length > 0 ? JSON.stringify(media) : null;

    await ensureAnnouncementsSchema();
    await enforceCooldown(req.user);

    const authorId = Number(req.user.id) || null;
    const authorName = String(req.user.name || req.user.username || 'Staff').slice(0, 64);
    const authorLvl = Math.min(Number(req.user.userlvl) || 0, 255);

    let insertedId;
    try {
      const result = await pool.query(
        'INSERT INTO GameAnnouncements '
        + '(title, content, mediaJson, category, pinned, active, authorId, authorName, authorLvl) '
        + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          title, content, mediaJson, category,
          pinned ? 1 : 0, active ? 1 : 0, authorId, authorName, authorLvl,
        ],
      );
      insertedId = Number(result.insertId);
    } catch (err) {
      // nothing was published, so the user shouldn't have to wait
      await clearCooldown(req.user.id);
      throw err;
    }

    await invalidateAnnouncementsCache();
    const created = await loadAnnouncement(insertedId);
    logAnnouncement('created', req.user, created);
    res.status(201).json({
      cooldownMs: getAnnouncementCooldownMs(req.user.userlvl),
      announcement: created,
    });
  } catch (err) {
    next(err);
  }
});

router.put('/announcements/:id', ensureStaff, ensureSameOrigin, async (req, res, next) => {
  try {
    const id = parseAnnouncementId(req.params.id);
    await ensureAnnouncementsSchema();
    const existing = await loadAnnouncement(id);
    failIf(!existing, 404, 'Announcement not found.');
    failIf(
      !canEditAnnouncement(req.user, existing),
      403,
      'You cannot change announcements of a higher role.',
    );

    const body = req.body || {};
    const merged = {
      title: body.title !== undefined ? body.title : existing.title,
      content: body.content !== undefined ? body.content : existing.content,
      media: body.media !== undefined ? body.media : existing.media,
      category: body.category !== undefined ? body.category : existing.category,
      pinned: body.pinned !== undefined ? body.pinned : existing.pinned,
      active: body.active !== undefined ? body.active : existing.active,
    };

    const validated = validateAnnouncementInput(merged);
    failIf(!validated.ok, 400, validated.error);
    const {
      title, content, category, pinned, active, media,
    } = validated.value;
    const mediaJson = media.length > 0 ? JSON.stringify(media) : null;

    // Hiding an announcement is always allowed right away. Everything else
    // makes the entry popup show again for players, so it has a cooldown.
    const onlyHiding = Object.keys(body).length === 1 && body.active === false;
    if (!onlyHiding) {
      await enforceCooldown(req.user);
    }

    await pool.query(
      'UPDATE GameAnnouncements '
      + 'SET title = ?, content = ?, mediaJson = ?, category = ?, pinned = ?, active = ? '
      + 'WHERE id = ?',
      [title, content, mediaJson, category, pinned ? 1 : 0, active ? 1 : 0, id],
    );
    await invalidateAnnouncementsCache();
    const updated = await loadAnnouncement(id);
    logAnnouncement('edited', req.user, updated, existing);
    res.json({
      cooldownMs: getAnnouncementCooldownMs(req.user.userlvl),
      announcement: updated,
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/announcements/:id', ensureStaff, ensureSameOrigin, async (req, res, next) => {
  try {
    const id = parseAnnouncementId(req.params.id);
    await ensureAnnouncementsSchema();
    const existing = await loadAnnouncement(id);
    failIf(!existing, 404, 'Announcement not found.');
    failIf(
      !canEditAnnouncement(req.user, existing),
      403,
      'You cannot delete announcements of a higher role.',
    );
    await pool.query('DELETE FROM GameAnnouncements WHERE id = ?', [id]);
    await invalidateAnnouncementsCache();
    logAnnouncement('deleted', req.user, null, existing);
    res.json({ ok: true, id });
  } catch (err) {
    next(err);
  }
});

export default router;
