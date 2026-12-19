/*
 * Pure validation, sorting, access-control, cooldown, and entry-modal
 * visibility rules for staff-managed Game Announcements.
 */

import { USERLVL } from '../core/constants.js';

export const ANNOUNCEMENT_CATEGORIES = [
  'general',
  'update',
  'event',
  'important',
  'maintenance',
];

export const ANNOUNCEMENT_TITLE_MAX = 160;
export const ANNOUNCEMENT_CONTENT_MAX = 4000;
export const ANNOUNCEMENT_DISMISSED_STORAGE_KEY = 'pixelstates.announcements.dismissedSig';

// Roles that can publish announcements, highest first.
export const ANNOUNCEMENT_ROLES = Object.freeze({
  admin: { minLvl: USERLVL.ADMIN, label: 'Admin', cooldownSec: 5 },
  mod: { minLvl: USERLVL.MOD, label: 'Moderator', cooldownSec: 30 },
  trialmod: { minLvl: USERLVL.TRIALMOD, label: 'Trial Mod', cooldownSec: 60 },
});

/**
 * Role tier of an announcement author ('admin' | 'mod' | 'trialmod'),
 * or null if the level is not allowed to publish announcements.
 */
export function getAnnouncementRole(userlvl) {
  const lvl = Number(userlvl);
  if (!Number.isFinite(lvl)) return null;
  const match = Object.entries(ANNOUNCEMENT_ROLES)
    .find(([, role]) => lvl >= role.minLvl);
  return match ? match[0] : null;
}

export function getAnnouncementRoleLabel(role) {
  return ANNOUNCEMENT_ROLES[role]?.label || '';
}

export function canManageAnnouncements(userlvl) {
  return getAnnouncementRole(userlvl) !== null;
}

/** Minimum delay between two publishes/edits for the given user level. */
export function getAnnouncementCooldownMs(userlvl) {
  const role = getAnnouncementRole(userlvl);
  return role ? ANNOUNCEMENT_ROLES[role].cooldownSec * 1000 : 0;
}

/**
 * Admins can change everything. Everybody else can change their own
 * announcements and those written by a lower role.
 */
export function canEditAnnouncement(user, announcement) {
  if (!user || !announcement || !canManageAnnouncements(user.userlvl)) {
    return false;
  }
  const lvl = Number(user.userlvl);
  if (lvl >= USERLVL.ADMIN) return true;
  if (announcement.authorId && Number(announcement.authorId) === Number(user.id)) {
    return true;
  }
  return lvl > Number(announcement.authorLvl || 0);
}

export function normalizeAnnouncementCategory(category) {
  if (typeof category !== 'string') return 'general';
  const cleaned = category.trim().toLowerCase();
  return ANNOUNCEMENT_CATEGORIES.includes(cleaned) ? cleaned : 'general';
}

export function validateAnnouncementInput(payload) {
  if (!payload || typeof payload !== 'object') {
    return { ok: false, error: 'Invalid announcement payload.' };
  }

  const rawTitle = typeof payload.title === 'string' ? payload.title.trim() : '';
  const rawContent = typeof payload.content === 'string'
    ? payload.content.replace(/\r\n/g, '\n').trim()
    : '';

  if (!rawTitle) {
    return { ok: false, error: 'Announcement title is required.' };
  }
  if (rawTitle.length > ANNOUNCEMENT_TITLE_MAX) {
    return {
      ok: false,
      error: `Announcement title must be ${ANNOUNCEMENT_TITLE_MAX} characters or fewer.`,
    };
  }
  if (!rawContent) {
    return { ok: false, error: 'Announcement content is required.' };
  }
  if (rawContent.length > ANNOUNCEMENT_CONTENT_MAX) {
    return {
      ok: false,
      error: `Announcement content must be ${ANNOUNCEMENT_CONTENT_MAX} characters or fewer.`,
    };
  }

  const category = normalizeAnnouncementCategory(payload.category);
  const pinned = Boolean(payload.pinned);
  const active = payload.active === undefined ? true : Boolean(payload.active);

  return {
    ok: true,
    value: {
      title: rawTitle,
      content: rawContent,
      category,
      pinned,
      active,
    },
  };
}

export function sortAnnouncements(items) {
  if (!Array.isArray(items)) return [];
  return [...items].sort((a, b) => {
    const pinDiff = Number(Boolean(b?.pinned)) - Number(Boolean(a?.pinned));
    if (pinDiff !== 0) return pinDiff;
    const timeA = Number(a?.createdAt || 0);
    const timeB = Number(b?.createdAt || 0);
    if (timeB !== timeA) return timeB - timeA;
    return Number(b?.id || 0) - Number(a?.id || 0);
  });
}

export function filterActiveAnnouncements(items) {
  if (!Array.isArray(items)) return [];
  return sortAnnouncements(items.filter((item) => Boolean(item && item.active)));
}

export function computeAnnouncementsSignature(items) {
  const active = filterActiveAnnouncements(items);
  if (!active.length) return '';
  return active
    .map((item) => `${item.id}:${Number(item.updatedAt || item.createdAt || 0)}:${item.pinned ? 1 : 0}`)
    .join('|');
}

export function shouldAutoShowAnnouncements(items, dismissedSignature = '') {
  const signature = computeAnnouncementsSignature(items);
  if (!signature) return false;
  if (typeof dismissedSignature === 'string' && dismissedSignature === signature) {
    return false;
  }
  return true;
}

export function splitAnnouncementParagraphs(content) {
  if (typeof content !== 'string' || !content.trim()) return [];
  return content
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
}
