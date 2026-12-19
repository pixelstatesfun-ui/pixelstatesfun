/*
 * Game Announcements API.
 * Mounted under /api/factions via factionEconomyAndWar.js.
 *
 * - GET    /api/factions/announcements        (public: active announcements for game entry)
 * - GET    /api/factions/announcements/admin  (admin-only: all active & hidden announcements)
 * - POST   /api/factions/announcements        (admin-only: create announcement)
 * - PUT    /api/factions/announcements/:id    (admin-only: edit/pin/toggle active)
 * - DELETE /api/factions/announcements/:id    (admin-only: delete announcement)
 */

import express from 'express';
import pool from '../../data/sql/mariadb.js';
import redis from '../../data/redis/client.js';
import {
  canManageAnnouncements,
  validateAnnouncementInput,
} from '../../utils/announcementRules.js';

const router = express.Router();

const ACTIVE_ANNOUNCEMENTS_CACHE_KEY = 'game:announcements:active:v1';
const ACTIVE_CACHE_TTL_SEC = 15;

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

function ensureAdmin(req, res, next) {
  if (!req.user) {
    next(httpError(401, 'You must be logged in to perform this action.'));
    return;
  }
  if (!canManageAnnouncements(req.user.userlvl)) {
    next(httpError(403, 'Only administrators can manage announcements.'));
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
      + 'category varchar(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT \'general\','
      + 'pinned tinyint(1) NOT NULL DEFAULT 0,'
      + 'active tinyint(1) NOT NULL DEFAULT 1,'
      + 'authorId int unsigned DEFAULT NULL,'
      + 'authorName varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT \'\','
      + 'createdAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'updatedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'PRIMARY KEY (id),'
      + 'KEY GameAnnouncements_active_pin (active, pinned, createdAt)'
      + ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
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
    category: String(row.category || 'general'),
    pinned: Boolean(row.pinned),
    active: Boolean(row.active),
    authorId: row.authorId ? Number(row.authorId) : null,
    authorName: String(row.authorName || ''),
    createdAt: Number.isFinite(createdMs) ? createdMs : Date.now(),
    updatedAt: Number.isFinite(updatedMs) ? updatedMs : createdMs,
  };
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
      'SELECT id, title, content, category, pinned, active, authorId, authorName, createdAt, updatedAt '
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

router.get('/announcements/admin', ensureAdmin, async (req, res, next) => {
  try {
    await ensureAnnouncementsSchema();
    const rows = await pool.query(
      'SELECT id, title, content, category, pinned, active, authorId, authorName, createdAt, updatedAt '
      + 'FROM GameAnnouncements '
      + 'ORDER BY pinned DESC, createdAt DESC, id DESC '
      + 'LIMIT 100',
    );
    res.json({
      announcements: rows.map(serializeAnnouncement),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/announcements', ensureAdmin, ensureSameOrigin, async (req, res, next) => {
  try {
    const validated = validateAnnouncementInput(req.body);
    failIf(!validated.ok, 400, validated.error);
    const {
      title, content, category, pinned, active,
    } = validated.value;

    await ensureAnnouncementsSchema();
    const authorId = Number(req.user.id) || null;
    const authorName = String(req.user.name || req.user.username || 'Admin').slice(0, 64);

    const result = await pool.query(
      'INSERT INTO GameAnnouncements '
      + '(title, content, category, pinned, active, authorId, authorName) '
      + 'VALUES (?, ?, ?, ?, ?, ?, ?)',
      [title, content, category, pinned ? 1 : 0, active ? 1 : 0, authorId, authorName],
    );
    const insertedId = Number(result.insertId);
    const rows = await pool.query(
      'SELECT id, title, content, category, pinned, active, authorId, authorName, createdAt, updatedAt '
      + 'FROM GameAnnouncements WHERE id = ? LIMIT 1',
      [insertedId],
    );
    await invalidateAnnouncementsCache();
    res.status(201).json({
      announcement: rows[0] ? serializeAnnouncement(rows[0]) : null,
    });
  } catch (err) {
    next(err);
  }
});

router.put('/announcements/:id', ensureAdmin, ensureSameOrigin, async (req, res, next) => {
  try {
    const id = parseAnnouncementId(req.params.id);
    await ensureAnnouncementsSchema();
    const existingRows = await pool.query(
      'SELECT id, title, content, category, pinned, active, authorId, authorName, createdAt, updatedAt '
      + 'FROM GameAnnouncements WHERE id = ? LIMIT 1',
      [id],
    );
    failIf(!existingRows.length, 404, 'Announcement not found.');
    const existing = serializeAnnouncement(existingRows[0]);

    const merged = {
      title: req.body?.title !== undefined ? req.body.title : existing.title,
      content: req.body?.content !== undefined ? req.body.content : existing.content,
      category: req.body?.category !== undefined ? req.body.category : existing.category,
      pinned: req.body?.pinned !== undefined ? req.body.pinned : existing.pinned,
      active: req.body?.active !== undefined ? req.body.active : existing.active,
    };

    const validated = validateAnnouncementInput(merged);
    failIf(!validated.ok, 400, validated.error);
    const {
      title, content, category, pinned, active,
    } = validated.value;

    await pool.query(
      'UPDATE GameAnnouncements '
      + 'SET title = ?, content = ?, category = ?, pinned = ?, active = ? '
      + 'WHERE id = ?',
      [title, content, category, pinned ? 1 : 0, active ? 1 : 0, id],
    );
    const updatedRows = await pool.query(
      'SELECT id, title, content, category, pinned, active, authorId, authorName, createdAt, updatedAt '
      + 'FROM GameAnnouncements WHERE id = ? LIMIT 1',
      [id],
    );
    await invalidateAnnouncementsCache();
    res.json({
      announcement: updatedRows[0] ? serializeAnnouncement(updatedRows[0]) : null,
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/announcements/:id', ensureAdmin, ensureSameOrigin, async (req, res, next) => {
  try {
    const id = parseAnnouncementId(req.params.id);
    await ensureAnnouncementsSchema();
    const result = await pool.query(
      'DELETE FROM GameAnnouncements WHERE id = ?',
      [id],
    );
    failIf(!result.affectedRows, 404, 'Announcement not found.');
    await invalidateAnnouncementsCache();
    res.json({ ok: true, id });
  } catch (err) {
    next(err);
  }
});

export default router;
