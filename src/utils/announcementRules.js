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
export const ANNOUNCEMENT_MAX_MEDIA = 6;
export const ANNOUNCEMENT_MEDIA_CAPTION_MAX = 160;
export const ANNOUNCEMENT_MEDIA_URL_MAX = 1024;
export const ANNOUNCEMENT_MEDIA_TYPES = ['image', 'video', 'youtube'];
export const ANNOUNCEMENT_DISMISSED_STORAGE_KEY = 'pixelstates.announcements.dismissedSig';

const SAFE_RELATIVE_MEDIA_PREFIXES = ['/m/', '/api/media/', '/assets/'];
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);
const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv|ogg)$/i;
const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|avif|bmp)$/i;
const SAFE_MEDIA_ID_RE = /^[a-zA-Z0-9:._-]{1,80}$/;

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

function hasControlOrWhitespace(str) {
  if (/\s/.test(str)) return true;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

export function isSafeAnnouncementMediaUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  const url = rawUrl.trim();
  if (!url || url.length > ANNOUNCEMENT_MEDIA_URL_MAX) return false;
  if (hasControlOrWhitespace(url)) return false;

  if (url.startsWith('/')) {
    if (url.startsWith('//') || url.includes('\\')) return false;
    if (!SAFE_RELATIVE_MEDIA_PREFIXES.some((prefix) => url.startsWith(prefix))) {
      return false;
    }
    const pathOnly = url.split(/[?#]/, 1)[0];
    if (/(^|\/)\.\.(\/|$)/.test(pathOnly) || /%2e%2e/i.test(pathOnly)) {
      return false;
    }
    return true;
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes('.') || host === 'localhost' || host.endsWith('.local')) {
    return false;
  }
  return true;
}

export function extractYouTubeVideoId(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const url = rawUrl.trim();
  if (!url || url.startsWith('/')) return null;

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  const segments = parsed.pathname.split('/').filter(Boolean);
  let candidate = '';
  if (host === 'youtu.be' || host === 'www.youtu.be') {
    candidate = segments[0] || '';
  } else if (segments[0] === 'watch') {
    candidate = parsed.searchParams.get('v') || '';
  } else if (
    (segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live')
    && segments[1]
  ) {
    candidate = segments[1];
  }

  return YOUTUBE_ID_RE.test(candidate) ? candidate : null;
}

export function inferAnnouncementMediaType(rawUrl, mimeType = '') {
  if (extractYouTubeVideoId(rawUrl)) return 'youtube';
  if (typeof mimeType === 'string') {
    const normalizedMime = mimeType.trim().toLowerCase();
    if (normalizedMime.startsWith('video/')) return 'video';
    if (normalizedMime.startsWith('image/')) return 'image';
  }
  if (typeof rawUrl === 'string') {
    const pathOnly = rawUrl.trim().split(/[?#]/, 1)[0];
    if (VIDEO_EXT_RE.test(pathOnly)) return 'video';
    if (IMAGE_EXT_RE.test(pathOnly)) return 'image';
  }
  return 'image';
}

export function normalizeAnnouncementMediaItem(raw) {
  const rawUrl = typeof raw === 'string'
    ? raw.trim()
    : (typeof raw?.url === 'string' ? raw.url.trim() : '');
  if (!isSafeAnnouncementMediaUrl(rawUrl)) return null;

  const caption = typeof raw?.caption === 'string'
    ? raw.caption.replace(/\s+/g, ' ').trim().slice(0, ANNOUNCEMENT_MEDIA_CAPTION_MAX)
    : '';
  const rawMediaId = typeof raw?.mediaId === 'string' ? raw.mediaId.trim() : '';
  const mediaId = SAFE_MEDIA_ID_RE.test(rawMediaId) ? rawMediaId : '';

  const ytId = extractYouTubeVideoId(rawUrl);
  if (ytId) {
    return {
      type: 'youtube',
      url: `https://www.youtube-nocookie.com/embed/${ytId}`,
      thumbUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      caption,
    };
  }

  const requestedType = typeof raw?.type === 'string' ? raw.type.trim().toLowerCase() : '';
  if (requestedType === 'youtube') {
    // Reject arbitrary non-YouTube URLs claiming to be YouTube embeds.
    return null;
  }

  const type = requestedType === 'image' || requestedType === 'video'
    ? requestedType
    : inferAnnouncementMediaType(rawUrl, raw?.mimeType);

  const rawThumb = typeof raw?.thumbUrl === 'string' ? raw.thumbUrl.trim() : '';
  const thumbUrl = rawThumb && isSafeAnnouncementMediaUrl(rawThumb) ? rawThumb : '';

  const item = {
    type,
    url: rawUrl,
    caption,
  };
  if (thumbUrl) item.thumbUrl = thumbUrl;
  if (mediaId) item.mediaId = mediaId;
  return item;
}

export function validateAnnouncementMediaList(rawMedia) {
  if (rawMedia === undefined || rawMedia === null) {
    return { ok: true, value: [] };
  }
  if (!Array.isArray(rawMedia)) {
    return { ok: false, error: 'Announcement media must be a list.' };
  }
  if (rawMedia.length > ANNOUNCEMENT_MAX_MEDIA) {
    return {
      ok: false,
      error: `You can attach up to ${ANNOUNCEMENT_MAX_MEDIA} media items per announcement.`,
    };
  }

  const items = [];
  const seenUrls = new Set();
  for (let i = 0; i < rawMedia.length; i += 1) {
    const entry = rawMedia[i];
    if (entry && typeof entry === 'object' && typeof entry.caption === 'string') {
      const cleanedCaption = entry.caption.replace(/\s+/g, ' ').trim();
      if (cleanedCaption.length > ANNOUNCEMENT_MEDIA_CAPTION_MAX) {
        return {
          ok: false,
          error: `Media captions must be ${ANNOUNCEMENT_MEDIA_CAPTION_MAX} characters or fewer.`,
        };
      }
    }
    const normalized = normalizeAnnouncementMediaItem(entry);
    if (!normalized) {
      return {
        ok: false,
        error: 'Each media item must be an uploaded file, an HTTPS image/video URL, or a valid YouTube link.',
      };
    }
    if (!seenUrls.has(normalized.url)) {
      seenUrls.add(normalized.url);
      items.push(normalized);
    }
  }

  return { ok: true, value: items };
}

export function parseAnnouncementMediaJson(raw) {
  let list = null;
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        list = parsed;
      }
    } catch {
      return [];
    }
  }
  if (!list) return [];

  const result = [];
  const seen = new Set();
  for (let i = 0; i < list.length && result.length < ANNOUNCEMENT_MAX_MEDIA; i += 1) {
    const normalized = normalizeAnnouncementMediaItem(list[i]);
    if (normalized && !seen.has(normalized.url)) {
      seen.add(normalized.url);
      result.push(normalized);
    }
  }
  return result;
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

  const mediaCheck = validateAnnouncementMediaList(payload.media);
  if (!mediaCheck.ok) {
    return { ok: false, error: mediaCheck.error };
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
      media: mediaCheck.value,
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
