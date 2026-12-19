/*
 * Pure validation, sorting, access-control, and entry-modal visibility rules
 * for Admin-managed Game Announcements.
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

export function canManageAnnouncements(userlvl) {
  const lvl = Number(userlvl);
  return Number.isFinite(lvl) && lvl >= USERLVL.ADMIN;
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
