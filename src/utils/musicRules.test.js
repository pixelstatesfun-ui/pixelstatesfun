import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VIP_SHOP_ITEMS,
  evaluateVipShopPurchase,
} from './economyRules.js';
import {
  parseMusicUrl,
  resolveActiveMusicSource,
} from './musicRules.js';

test('VIP shop items match exact coin costs, 60m (1h) duration, and no Discord requirement', () => {
  assert.equal(VIP_SHOP_ITEMS.length, 3);
  const byId = Object.fromEntries(VIP_SHOP_ITEMS.map((it) => [it.id, it]));
  assert.deepEqual(
    { tier: byId.prince_60m.tier, cost: byId.prince_60m.cost, min: byId.prince_60m.durationMinutes, discord: byId.prince_60m.requiresDiscord },
    { tier: 1, cost: 65, min: 60, discord: false },
  );
  assert.deepEqual(
    { tier: byId.king_60m.tier, cost: byId.king_60m.cost, min: byId.king_60m.durationMinutes, discord: byId.king_60m.requiresDiscord },
    { tier: 2, cost: 100, min: 60, discord: false },
  );
  assert.deepEqual(
    { tier: byId.emperor_60m.tier, cost: byId.emperor_60m.cost, min: byId.emperor_60m.durationMinutes, discord: byId.emperor_60m.requiresDiscord },
    { tier: 3, cost: 190, min: 60, discord: false },
  );
});

test('evaluateVipShopPurchase handles balance checks, 1h grants, upgrades, stacking, legacy aliases, and downgrade protection', () => {
  const now = 1_700_000_000_000;

  // Insufficient balance
  const low = evaluateVipShopPurchase({ itemId: 'prince_60m', userBalance: 64, nowMs: now });
  assert.equal(low.ok, false);

  // Fresh purchase without Discord grants 60 minutes (1 hour)
  const fresh = evaluateVipShopPurchase({ itemId: 'king_60m', userBalance: 120, nowMs: now });
  assert.equal(fresh.ok, true);
  assert.equal(fresh.newVipTier, 2);
  assert.equal(fresh.cost, 100);
  assert.equal(fresh.requiresDiscord, false);
  assert.equal(fresh.newExpiresAt.getTime(), now + 60 * 60_000);

  // Legacy item IDs from cached tabs map cleanly to 60-minute passes
  const legacy = evaluateVipShopPurchase({ itemId: 'prince_30m', userBalance: 65, nowMs: now });
  assert.equal(legacy.ok, true);
  assert.equal(legacy.newVipTier, 1);
  assert.equal(legacy.newExpiresAt.getTime(), now + 60 * 60_000);

  // Same-tier extension stacks +60m
  const existingExp = new Date(now + 15 * 60_000);
  const ext = evaluateVipShopPurchase({
    currentVipTier: 2,
    currentVipExpires: existingExp,
    itemId: 'king_60m',
    userBalance: 100,
    nowMs: now,
  });
  assert.equal(ext.ok, true);
  assert.equal(ext.extended, true);
  assert.equal(ext.newExpiresAt.getTime(), now + 75 * 60_000);

  // Lower-tier -> higher-tier upgrade allowed
  const upg = evaluateVipShopPurchase({
    currentVipTier: 1,
    currentVipExpires: existingExp,
    itemId: 'emperor_60m',
    userBalance: 190,
    nowMs: now,
  });
  assert.equal(upg.ok, true);
  assert.equal(upg.newVipTier, 3);

  // Higher active tier blocks lower-tier purchase
  const down = evaluateVipShopPurchase({
    currentVipTier: 3,
    currentVipExpires: existingExp,
    itemId: 'prince_60m',
    userBalance: 65,
    nowMs: now,
  });
  assert.equal(down.ok, false);

  // Permanent VIP blocks redundant purchase
  const perm = evaluateVipShopPurchase({
    currentVipTier: 2,
    currentVipExpires: null,
    itemId: 'king_60m',
    userBalance: 500,
    nowMs: now,
  });
  assert.equal(perm.ok, false);
});

test('parseMusicUrl accepts valid YouTube and Spotify tracks/playlists and blocks unsafe URLs', () => {
  const ytWatch = parseMusicUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(ytWatch?.provider, 'youtube');
  assert.equal(ytWatch?.kind, 'track');
  assert.equal(ytWatch?.videoId, 'dQw4w9WgXcQ');
  assert.ok(ytWatch?.embedUrl.startsWith('https://www.youtube.com/embed/dQw4w9WgXcQ?'));

  const ytShort = parseMusicUrl('https://youtu.be/dQw4w9WgXcQ?si=abc');
  assert.equal(ytShort?.videoId, 'dQw4w9WgXcQ');

  const ytList = parseMusicUrl('https://music.youtube.com/playlist?list=PL1234567890abcdef');
  assert.equal(ytList?.provider, 'youtube');
  assert.equal(ytList?.kind, 'playlist');
  assert.equal(ytList?.listId, 'PL1234567890abcdef');

  const spTrack = parseMusicUrl('https://open.spotify.com/intl-tr/track/4cOdK2wGLETKBW3PvgPWqT?si=12345');
  assert.equal(spTrack?.provider, 'spotify');
  assert.equal(spTrack?.spotifyType, 'track');
  assert.equal(spTrack?.embedUrl, 'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT?utm_source=generator&theme=0');

  const spPlaylist = parseMusicUrl('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M');
  assert.equal(spPlaylist?.provider, 'spotify');
  assert.equal(spPlaylist?.kind, 'playlist');

  // Unsafe / invalid URLs strictly rejected
  assert.equal(parseMusicUrl('javascript:alert(1)'), null);
  assert.equal(parseMusicUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(parseMusicUrl('https://evil.example.com/watch?v=dQw4w9WgXcQ'), null);
  assert.equal(parseMusicUrl('https://open.spotify.com/user/test'), null);
  assert.equal(parseMusicUrl('not a url'), null);
});

test('resolveActiveMusicSource enforces Union > Faction > Personal > Mood > Built-in priority with opt-out toggles', () => {
  const unionBc = {
    isPlaying: true,
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    allianceName: 'Iron Union',
  };
  const factionBc = {
    isPlaying: true,
    url: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M',
    factionTag: 'EMP',
    factionName: 'Empire',
  };

  // 1. Union broadcast overrides Faction broadcast so they never mix
  const both = resolveActiveMusicSource({
    unionBroadcast: unionBc,
    factionBroadcast: factionBc,
    mood: 'war',
  });
  assert.equal(both.mode, 'external');
  assert.equal(both.sourceType, 'union');

  // 2. Opting out of Union music while Union is broadcasting suppresses Faction too and falls back to mood/game music
  const optOutUnion = resolveActiveMusicSource({
    unionMusicEnabled: false,
    factionMusicEnabled: true,
    unionBroadcast: unionBc,
    factionBroadcast: factionBc,
    mood: 'combat',
  });
  assert.equal(optOutUnion.mode, 'builtin');
  assert.equal(optOutUnion.mood, 'combat');

  // 3. Faction broadcast plays when Union is NOT broadcasting
  const factionOnly = resolveActiveMusicSource({
    factionBroadcast: factionBc,
    mood: 'peace',
  });
  assert.equal(factionOnly.mode, 'external');
  assert.equal(factionOnly.sourceType, 'faction');

  // 4. Opting out of Faction music falls back to personal mood playlist
  const optOutFaction = resolveActiveMusicSource({
    factionMusicEnabled: false,
    factionBroadcast: factionBc,
    mood: 'war',
    moodPlaylists: {
      peace: 'https://open.spotify.com/playlist/37i9dQZF1DX4PP3DA4J0N8',
      war: 'https://youtu.be/dQw4w9WgXcQ',
      combat: '',
    },
  });
  assert.equal(optOutFaction.mode, 'external');
  assert.equal(optOutFaction.sourceType, 'personal_war');
  assert.equal(optOutFaction.media.videoId, 'dQw4w9WgXcQ');

  // 5. Direct personal custom URL overrides mood playlists when no broadcast
  const customDirect = resolveActiveMusicSource({
    customMusicUrl: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    mood: 'peace',
    moodPlaylists: { peace: 'https://youtu.be/dQw4w9WgXcQ' },
  });
  assert.equal(customDirect.mode, 'external');
  assert.equal(customDirect.sourceType, 'personal_custom');

  // 6. Disabling built-in game soundtrack silences default MP3s
  const disabledGame = resolveActiveMusicSource({
    musicEnabled: false,
    mood: 'peace',
  });
  assert.equal(disabledGame.mode, 'silent');

  // 7. Master mute silences everything including Union broadcast
  const muted = resolveActiveMusicSource({
    mute: true,
    unionBroadcast: unionBc,
  });
  assert.equal(muted.mode, 'silent');
});
