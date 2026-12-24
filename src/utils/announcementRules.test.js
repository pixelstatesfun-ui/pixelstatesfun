import test from 'node:test';
import assert from 'node:assert/strict';

import { USERLVL } from '../core/constants.js';
import {
  ANNOUNCEMENT_TITLE_MAX,
  ANNOUNCEMENT_CONTENT_MAX,
  ANNOUNCEMENT_MAX_MEDIA,
  ANNOUNCEMENT_MEDIA_CAPTION_MAX,
  canEditAnnouncement,
  canManageAnnouncements,
  extractYouTubeVideoId,
  getAnnouncementCooldownMs,
  getAnnouncementRole,
  getAnnouncementRoleLabel,
  inferAnnouncementMediaType,
  isSafeAnnouncementMediaUrl,
  normalizeAnnouncementCategory,
  normalizeAnnouncementMediaItem,
  parseAnnouncementMediaJson,
  validateAnnouncementInput,
  validateAnnouncementMediaList,
  sortAnnouncements,
  filterActiveAnnouncements,
  computeAnnouncementsSignature,
  shouldAutoShowAnnouncements,
  splitAnnouncementParagraphs,
} from './announcementRules.js';

test('canManageAnnouncements grants access to trial mods, mods and admins', () => {
  assert.equal(canManageAnnouncements(USERLVL.ADMIN), true);
  assert.equal(canManageAnnouncements(105), true);
  assert.equal(canManageAnnouncements(USERLVL.MOD), true);
  assert.equal(canManageAnnouncements(USERLVL.TRIALMOD), true);
  assert.equal(canManageAnnouncements(USERLVL.JANNY), false);
  assert.equal(canManageAnnouncements(USERLVL.CHATMOD), false);
  assert.equal(canManageAnnouncements(USERLVL.VERIFIED), false);
  assert.equal(canManageAnnouncements(USERLVL.ANONYM), false);
  assert.equal(canManageAnnouncements(null), false);
  assert.equal(canManageAnnouncements(undefined), false);
  assert.equal(canManageAnnouncements('invalid'), false);
});

test('getAnnouncementRole maps user levels to role tiers', () => {
  assert.equal(getAnnouncementRole(USERLVL.ADMIN), 'admin');
  assert.equal(getAnnouncementRole(USERLVL.MOD), 'mod');
  assert.equal(getAnnouncementRole(USERLVL.TRIALMOD), 'trialmod');
  assert.equal(getAnnouncementRole(USERLVL.JANNY), null);
  assert.equal(getAnnouncementRole('invalid'), null);
  assert.equal(getAnnouncementRoleLabel('trialmod'), 'Trial Mod');
});

test('cooldown is 60s for trial mods, 30s for mods and 5s for admins', () => {
  assert.equal(getAnnouncementCooldownMs(USERLVL.TRIALMOD), 60000);
  assert.equal(getAnnouncementCooldownMs(USERLVL.MOD), 30000);
  assert.equal(getAnnouncementCooldownMs(USERLVL.ADMIN), 5000);
  assert.equal(getAnnouncementCooldownMs(USERLVL.VERIFIED), 0);
});

test('canEditAnnouncement: admins edit all, others own or lower roles only', () => {
  const adminPost = { authorId: 1, authorLvl: USERLVL.ADMIN };
  const modPost = { authorId: 2, authorLvl: USERLVL.MOD };
  const trialPost = { authorId: 3, authorLvl: USERLVL.TRIALMOD };
  const admin = { id: 1, userlvl: USERLVL.ADMIN };
  const mod = { id: 2, userlvl: USERLVL.MOD };
  const trial = { id: 3, userlvl: USERLVL.TRIALMOD };

  assert.equal(canEditAnnouncement(admin, trialPost), true);
  assert.equal(canEditAnnouncement(mod, trialPost), true);
  assert.equal(canEditAnnouncement(mod, modPost), true);
  assert.equal(canEditAnnouncement(mod, adminPost), false);
  assert.equal(canEditAnnouncement(trial, trialPost), true);
  assert.equal(canEditAnnouncement(trial, modPost), false);
  assert.equal(canEditAnnouncement({ id: 9, userlvl: USERLVL.TRIALMOD }, trialPost), false);
  assert.equal(canEditAnnouncement({ id: 9, userlvl: USERLVL.VERIFIED }, trialPost), false);
  assert.equal(canEditAnnouncement(null, trialPost), false);
});

test('validateAnnouncementInput validates required fields, lengths, and category allowlist', () => {
  assert.equal(validateAnnouncementInput(null).ok, false);
  assert.equal(validateAnnouncementInput({ title: '   ', content: 'Hello' }).ok, false);
  assert.equal(validateAnnouncementInput({ title: 'Update', content: '   ' }).ok, false);

  assert.equal(
    validateAnnouncementInput({
      title: 'x'.repeat(ANNOUNCEMENT_TITLE_MAX + 1),
      content: 'Valid content',
    }).ok,
    false,
  );
  assert.equal(
    validateAnnouncementInput({
      title: 'Valid title',
      content: 'x'.repeat(ANNOUNCEMENT_CONTENT_MAX + 1),
    }).ok,
    false,
  );

  const valid = validateAnnouncementInput({
    title: '  Season 2 Launch  ',
    content: 'Line 1\r\nLine 2  ',
    category: 'EVENT',
    pinned: 1,
  });
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.value, {
    title: 'Season 2 Launch',
    content: 'Line 1\nLine 2',
    category: 'event',
    pinned: true,
    active: true,
    media: [],
  });

  // Unknown category falls back to general
  assert.equal(normalizeAnnouncementCategory('bogus'), 'general');
  const fallback = validateAnnouncementInput({
    title: 'Note',
    content: 'Body',
    category: '<script>',
    active: false,
  });
  assert.equal(fallback.ok, true);
  assert.equal(fallback.value.category, 'general');
  assert.equal(fallback.value.active, false);
});

test('sortAnnouncements and filterActiveAnnouncements prioritize pinned then newest active entries', () => {
  const items = [
    { id: 1, title: 'Old normal', active: true, pinned: false, createdAt: 1000 },
    { id: 2, title: 'Hidden pinned', active: false, pinned: true, createdAt: 5000 },
    { id: 3, title: 'New normal', active: true, pinned: false, createdAt: 3000 },
    { id: 4, title: 'Old pinned', active: true, pinned: true, createdAt: 500 },
    { id: 5, title: 'New pinned', active: true, pinned: true, createdAt: 2000 },
  ];

  assert.deepEqual(
    sortAnnouncements(items).map((x) => x.id),
    [2, 5, 4, 3, 1],
  );
  assert.deepEqual(
    filterActiveAnnouncements(items).map((x) => x.id),
    [5, 4, 3, 1],
  );
});

test('shouldAutoShowAnnouncements tracks dismissed signatures and re-shows on new/edited announcements', () => {
  assert.equal(shouldAutoShowAnnouncements([], ''), false);
  assert.equal(
    shouldAutoShowAnnouncements([{ id: 1, active: false, createdAt: 100 }], ''),
    false,
  );

  const v1 = [
    { id: 1, active: true, pinned: false, createdAt: 1000, updatedAt: 1000 },
  ];
  const sig1 = computeAnnouncementsSignature(v1);
  assert.ok(sig1.length > 0);
  assert.equal(shouldAutoShowAnnouncements(v1, ''), true);
  assert.equal(shouldAutoShowAnnouncements(v1, sig1), false);

  // Admin edits announcement -> updatedAt changes -> entry modal shows again
  const v1Edited = [
    { id: 1, active: true, pinned: false, createdAt: 1000, updatedAt: 2000 },
  ];
  assert.equal(shouldAutoShowAnnouncements(v1Edited, sig1), true);

  // Admin adds a second announcement -> entry modal shows again
  const v2 = [
    ...v1,
    { id: 2, active: true, pinned: true, createdAt: 3000, updatedAt: 3000 },
  ];
  assert.equal(shouldAutoShowAnnouncements(v2, sig1), true);
});

test('splitAnnouncementParagraphs splits paragraphs cleanly while preserving single line breaks', () => {
  assert.deepEqual(
    splitAnnouncementParagraphs('First line\nSecond line\n\nSecond paragraph\r\n\r\nThird'),
    ['First line\nSecond line', 'Second paragraph', 'Third'],
  );
  assert.deepEqual(splitAnnouncementParagraphs('   '), []);
});

test('isSafeAnnouncementMediaUrl allows local media paths and HTTPS URLs while blocking dangerous schemes and traversal', () => {
  assert.equal(isSafeAnnouncementMediaUrl('/m/Ab12Cd/banner.png'), true);
  assert.equal(isSafeAnnouncementMediaUrl('/api/media/abc123/photo'), true);
  assert.equal(isSafeAnnouncementMediaUrl('/assets/promo.webp'), true);
  assert.equal(isSafeAnnouncementMediaUrl('https://cdn.example.com/images/event.jpg'), true);

  // Dangerous schemes, insecure HTTP, protocol-relative, path traversal, and invalid paths
  assert.equal(isSafeAnnouncementMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAnnouncementMediaUrl('data:image/svg+xml,<svg onload=alert(1)>'), false);
  assert.equal(isSafeAnnouncementMediaUrl('blob:https://example.com/123'), false);
  assert.equal(isSafeAnnouncementMediaUrl('http://cdn.example.com/photo.png'), false);
  assert.equal(isSafeAnnouncementMediaUrl('//evil.example.com/img.png'), false);
  assert.equal(isSafeAnnouncementMediaUrl('/m/../../etc/passwd'), false);
  assert.equal(isSafeAnnouncementMediaUrl('/m/%2e%2e/secret.png'), false);
  assert.equal(isSafeAnnouncementMediaUrl('/other/path.png'), false);
  assert.equal(isSafeAnnouncementMediaUrl('https://user:pass@cdn.example.com/a.png'), false);
  assert.equal(isSafeAnnouncementMediaUrl('https://localhost/a.png'), false);
  assert.equal(isSafeAnnouncementMediaUrl('https://cdn.example.com/a b.png'), false);
});

test('extractYouTubeVideoId and normalizeAnnouncementMediaItem canonicalize YouTube embeds and reject spoofed iframes', () => {
  assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=42'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://youtube.com/shorts/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), 'dQw4w9WgXcQ');
  assert.equal(extractYouTubeVideoId('https://evil.example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(extractYouTubeVideoId('https://youtu.be/short'), null);

  const ytItem = normalizeAnnouncementMediaItem({
    url: 'https://youtu.be/dQw4w9WgXcQ',
    caption: '  Season   trailer  ',
  });
  assert.deepEqual(ytItem, {
    type: 'youtube',
    url: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    thumbUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    caption: 'Season trailer',
  });

  // Never allow arbitrary URL to pose as a youtube embed
  assert.equal(
    normalizeAnnouncementMediaItem({
      type: 'youtube',
      url: 'https://evil.example.com/embed/123',
    }),
    null,
  );
});

test('inferAnnouncementMediaType and validateAnnouncementMediaList enforce limits, captions, and deduplication', () => {
  assert.equal(inferAnnouncementMediaType('/m/Ab12Cd/clip.mp4'), 'video');
  assert.equal(inferAnnouncementMediaType('/m/Ab12Cd/pic.webp'), 'image');
  assert.equal(inferAnnouncementMediaType('/api/media/id1/file', 'video/webm'), 'video');
  assert.equal(inferAnnouncementMediaType('https://youtu.be/dQw4w9WgXcQ'), 'youtube');

  const valid = validateAnnouncementMediaList([
    { url: '/m/Ab12Cd/banner.png', thumbUrl: '/m/t/Ab12Cd/banner.png.webp', caption: 'New map', mediaId: 'Ab12Cd:png' },
    { url: '/m/Ab12Cd/banner.png', caption: 'Duplicate ignored' },
    { url: 'https://cdn.example.com/teaser.mp4', caption: 'Teaser clip' },
  ]);
  assert.equal(valid.ok, true);
  assert.equal(valid.value.length, 2);
  assert.equal(valid.value[0].type, 'image');
  assert.equal(valid.value[0].mediaId, 'Ab12Cd:png');
  assert.equal(valid.value[1].type, 'video');

  // Exceeds max media items
  const tooMany = Array.from({ length: ANNOUNCEMENT_MAX_MEDIA + 1 }, (_, i) => ({
    url: `https://cdn.example.com/img-${i}.png`,
  }));
  assert.equal(validateAnnouncementMediaList(tooMany).ok, false);

  // Caption too long
  assert.equal(
    validateAnnouncementMediaList([
      { url: 'https://cdn.example.com/ok.png', caption: 'a'.repeat(ANNOUNCEMENT_MEDIA_CAPTION_MAX + 1) },
    ]).ok,
    false,
  );

  // Invalid URL rejected inside validateAnnouncementInput
  assert.equal(
    validateAnnouncementInput({
      title: 'Test',
      content: 'Body',
      media: [{ url: 'javascript:alert(1)' }],
    }).ok,
    false,
  );
});

test('parseAnnouncementMediaJson safely parses stored JSON and drops malformed or unsafe items', () => {
  assert.deepEqual(parseAnnouncementMediaJson(null), []);
  assert.deepEqual(parseAnnouncementMediaJson('{not valid json'), []);
  const stored = JSON.stringify([
    { type: 'image', url: '/m/Ab12Cd/map.png', caption: 'Map' },
    { type: 'image', url: 'javascript:alert(1)', caption: 'Bad' },
    { type: 'youtube', url: 'https://evil.example.com/frame' },
  ]);
  assert.deepEqual(parseAnnouncementMediaJson(stored), [
    { type: 'image', url: '/m/Ab12Cd/map.png', caption: 'Map' },
  ]);
});
