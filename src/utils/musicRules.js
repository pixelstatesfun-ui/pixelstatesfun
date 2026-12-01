/*
 * Pure YouTube & Spotify URL parsing, safe embed construction, and music
 * playback priority resolution (Union Broadcast > Faction Broadcast >
 * Personal Custom Link > Mood-Specific Playlist > Built-in Game Soundtrack).
 */

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
]);

const SPOTIFY_HOSTS = new Set([
  'open.spotify.com',
  'play.spotify.com',
]);

const YT_VIDEO_RE = /^[A-Za-z0-9_-]{11}$/;
const YT_LIST_RE = /^[A-Za-z0-9_-]{10,80}$/;
const SPOTIFY_ID_RE = /^[A-Za-z0-9]{22}$/;
const SPOTIFY_TYPES = new Set(['track', 'playlist', 'album', 'episode']);

/**
 * Strictly parses a user-provided YouTube or Spotify URL and returns a safe
 * canonical embed descriptor, or null if the URL is invalid or unsupported.
 * Never returns raw user input as an embed URL.
 */
export function parseMusicUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500) return null;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  // 1. YouTube & YouTube Music
  if (YOUTUBE_HOSTS.has(host)) {
    let videoId = null;
    let listId = parsed.searchParams.get('list');
    if (listId && !YT_LIST_RE.test(listId)) {
      listId = null;
    }

    if (host === 'youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
      if (YT_VIDEO_RE.test(seg)) videoId = seg;
    } else {
      const segments = parsed.pathname.split('/').filter(Boolean);
      const first = segments[0] || '';
      const second = segments[1] || '';

      if (first === 'watch') {
        const v = parsed.searchParams.get('v') || '';
        if (YT_VIDEO_RE.test(v)) videoId = v;
      } else if ((first === 'shorts' || first === 'embed' || first === 'live') && YT_VIDEO_RE.test(second)) {
        videoId = second;
      } else if (first === 'playlist') {
        // listId already extracted above
      }
    }

    if (videoId && listId) {
      return {
        provider: 'youtube',
        kind: 'playlist',
        videoId,
        listId,
        canonicalUrl: `https://www.youtube.com/watch?v=${videoId}&list=${listId}`,
        embedUrl: `https://www.youtube.com/embed/${videoId}?list=${listId}&autoplay=1&enablejsapi=1&loop=1&rel=0`,
      };
    }
    if (videoId) {
      return {
        provider: 'youtube',
        kind: 'track',
        videoId,
        listId: null,
        canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
        embedUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&enablejsapi=1&loop=1&playlist=${videoId}&rel=0`,
      };
    }
    if (listId) {
      return {
        provider: 'youtube',
        kind: 'playlist',
        videoId: null,
        listId,
        canonicalUrl: `https://www.youtube.com/playlist?list=${listId}`,
        embedUrl: `https://www.youtube.com/embed/videoseries?list=${listId}&autoplay=1&enablejsapi=1&loop=1&rel=0`,
      };
    }
    return null;
  }

  // 2. Spotify
  if (SPOTIFY_HOSTS.has(host)) {
    const rawSegs = parsed.pathname.split('/').filter(Boolean);
    // Strip optional locale segment like /intl-tr/ or /embed/
    let idx = 0;
    if (rawSegs[idx] && /^intl-[a-z]{2}(?:-[a-z]{2})?$/i.test(rawSegs[idx])) {
      idx += 1;
    }
    if (rawSegs[idx] === 'embed') {
      idx += 1;
    }
    const type = (rawSegs[idx] || '').toLowerCase();
    const id = rawSegs[idx + 1] || '';
    if (!SPOTIFY_TYPES.has(type) || !SPOTIFY_ID_RE.test(id)) {
      return null;
    }
    return {
      provider: 'spotify',
      kind: type === 'track' || type === 'episode' ? 'track' : 'playlist',
      spotifyType: type,
      spotifyId: id,
      canonicalUrl: `https://open.spotify.com/${type}/${id}`,
      embedUrl: `https://open.spotify.com/embed/${type}/${id}?utm_source=generator&theme=0`,
    };
  }

  return null;
}

/**
 * Resolves the single active music source so broadcasts, custom playlists,
 * and built-in game soundtracks NEVER overlap or mix.
 *
 * Priority order:
 * 1. Master mute -> silent
 * 2. Active Union Leader Broadcast (silences Faction Broadcast so they never mix!)
 *    - Played if unionMusicEnabled is true; if user disabled unionMusicEnabled,
 *      falls through (still keeping Faction Broadcast suppressed if Union is broadcasting).
 * 3. Active Faction Leader Broadcast (if no active Union broadcast & factionMusicEnabled)
 * 4. Personal Direct Custom URL (Spotify/YouTube track or playlist)
 * 5. Personal Mood Playlist for current mood ('peace' | 'war' | 'combat')
 * 6. Built-in Game Soundtrack MP3s (if musicEnabled)
 */
export function resolveActiveMusicSource({
  mute = false,
  musicEnabled = true,
  factionMusicEnabled = true,
  unionMusicEnabled = true,
  mood = 'peace',
  customMusicUrl = '',
  moodPlaylists = {},
  unionBroadcast = null,
  factionBroadcast = null,
} = {}) {
  if (mute) {
    return { mode: 'silent', reason: 'muted' };
  }

  const parsedUnion = unionBroadcast?.isPlaying ? parseMusicUrl(unionBroadcast.url) : null;
  const parsedFaction = factionBroadcast?.isPlaying ? parseMusicUrl(factionBroadcast.url) : null;

  // Union broadcast takes strict precedence over Faction broadcast so they never mix
  if (parsedUnion) {
    if (unionMusicEnabled) {
      return {
        mode: 'external',
        sourceType: 'union',
        media: parsedUnion,
        title: unionBroadcast.title || '',
        ownerName: unionBroadcast.allianceName || 'Union',
        startedBy: unionBroadcast.startedByName || '',
        updatedAt: unionBroadcast.updatedAt || null,
      };
    }
    // User opted out of Union music -> do NOT play suppressed Faction broadcast either
  } else if (parsedFaction && factionMusicEnabled) {
    return {
      mode: 'external',
      sourceType: 'faction',
      media: parsedFaction,
      title: factionBroadcast.title || '',
      ownerName: factionBroadcast.factionTag
        ? `[${factionBroadcast.factionTag}] ${factionBroadcast.factionName || ''}`.trim()
        : (factionBroadcast.factionName || 'Faction'),
      startedBy: factionBroadcast.startedByName || '',
      updatedAt: factionBroadcast.updatedAt || null,
    };
  }

  // Personal direct custom YouTube / Spotify URL
  const parsedCustom = parseMusicUrl(customMusicUrl);
  if (parsedCustom) {
    return {
      mode: 'external',
      sourceType: 'personal_custom',
      media: parsedCustom,
      title: '',
      ownerName: '',
      startedBy: '',
      updatedAt: null,
    };
  }

  // Personal mood-specific YouTube / Spotify playlist (peace / war / combat)
  const safeMood = ['peace', 'war', 'combat'].includes(mood) ? mood : 'peace';
  const moodUrl = moodPlaylists?.[safeMood] || '';
  const parsedMood = parseMusicUrl(moodUrl);
  if (parsedMood) {
    return {
      mode: 'external',
      sourceType: `personal_${safeMood}`,
      mood: safeMood,
      media: parsedMood,
      title: '',
      ownerName: '',
      startedBy: '',
      updatedAt: null,
    };
  }

  // Built-in adaptive game soundtrack MP3s
  if (musicEnabled) {
    return {
      mode: 'builtin',
      mood: safeMood,
    };
  }

  return { mode: 'silent', reason: 'disabled' };
}
