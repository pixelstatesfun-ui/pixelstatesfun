import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ACHIEVEMENT_CATALOG,
  MAX_PINNED_ACHIEVEMENTS,
  MAX_PROFILE_BIO_LENGTH,
  evaluatePlayerAchievements,
  normalizePinnedIds,
  selectShowcaseItems,
  validateProfileBio,
} from './profileAchievements.js';

test('validateProfileBio strips control chars, normalizes newlines, and enforces 300-char limit', () => {
  const ok = validateProfileBio('  Hello\r\n\r\n\r\nPixelStates!\u0007\u0000  ');
  assert.equal(ok.ok, true);
  assert.equal(ok.bio, 'Hello\n\nPixelStates!');

  const empty = validateProfileBio(null);
  assert.equal(empty.ok, true);
  assert.equal(empty.bio, '');

  const tooLong = validateProfileBio('x'.repeat(MAX_PROFILE_BIO_LENGTH + 1));
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.error, /300/);

  const badType = validateProfileBio({ bio: 'nope' });
  assert.equal(badType.ok, false);
});

test('normalizePinnedIds deduplicates, filters against allowed set, and enforces cap', () => {
  const allowed = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  const out = normalizePinnedIds(
    ['b', 'a', 'b', 'unknown', 'c', 'd', 'e', 'f', 'g'],
    allowed,
    MAX_PINNED_ACHIEVEMENTS,
  );
  assert.deepEqual(out, ['b', 'a', 'c', 'd', 'e', 'f']);

  // Numeric badge IDs work cleanly
  const badgeAllowed = new Set([1, 2, 5]);
  assert.deepEqual(normalizePinnedIds([5, 5, 99, 1], badgeAllowed, 6), [5, 1]);
});

test('evaluatePlayerAchievements computes progress, newly unlocked IDs, and keeps previously unlocked achievements', () => {
  const persisted = new Map([
    ['coins_100', '2026-01-01T00:00:00.000Z'],
  ]);
  const res = evaluatePlayerAchievements({
    totalPixels: 15000,
    dailyPixels: 500,
    coins: 20, // spent coins after unlocking coins_100
    factionCount: 1,
    ownedFactionCount: 0,
    warCount: 0,
    accountAgeDays: 45,
    vipTier: 2,
    badgeCount: 3,
  }, persisted);

  assert.equal(res.totalCount, ACHIEVEMENT_CATALOG.length);

  const byId = new Map(res.achievements.map((a) => [a.id, a]));
  assert.equal(byId.get('pixels_100').unlocked, true);
  assert.equal(byId.get('pixels_10k').unlocked, true);
  assert.equal(byId.get('pixels_100k').unlocked, false);
  assert.equal(byId.get('pixels_100k').progressPct, 15);
  // Persisted unlock stays unlocked even though current coins < 100
  assert.equal(byId.get('coins_100').unlocked, true);
  assert.equal(byId.get('coins_100').unlockedAt, '2026-01-01T00:00:00.000Z');
  // Newly unlocked does NOT include already persisted coins_100
  assert.equal(res.newlyUnlockedIds.includes('coins_100'), false);
  assert.equal(res.newlyUnlockedIds.includes('pixels_100'), true);
  assert.equal(res.newlyUnlockedIds.includes('royal_patron'), true);
  assert.equal(res.newlyUnlockedIds.includes('badge_collector'), true);
  assert.equal(res.newlyUnlockedIds.includes('veteran_30d'), true);
});

test('selectShowcaseItems preserves pinned order or falls back to rarest items', () => {
  const items = [
    { id: 'common_1', rarity: 'common' },
    { id: 'legend_1', rarity: 'legendary' },
    { id: 'rare_1', rarity: 'rare' },
  ];

  // Explicit pin order respected
  const pinned = selectShowcaseItems(items, ['rare_1', 'common_1'], 6);
  assert.deepEqual(pinned.map((x) => x.id), ['rare_1', 'common_1']);

  // Empty pins -> sorted by rarity descending
  const fallback = selectShowcaseItems(items, [], 2);
  assert.deepEqual(fallback.map((x) => x.id), ['legend_1', 'rare_1']);
});
