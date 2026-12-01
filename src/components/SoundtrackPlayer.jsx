/*
 * Unified Dynamic Soundtrack, Custom Spotify/YouTube Playlist, & Faction/Union
 * Broadcast Music Player + War Territory Tracker.
 *
 * Non-overlapping playback priority:
 * 1. Master Mute -> silent
 * 2. Active Union Leader Broadcast (silences Faction Broadcast so tracks never mix)
 * 3. Active Faction Leader Broadcast (respects factionMusicEnabled opt-out)
 * 4. Personal Direct Spotify/YouTube Link (from Settings -> Sound)
 * 5. Personal Mood Playlist (Peace / War / Combat from Settings -> Sound)
 * 6. Built-in Adaptive Game Soundtrack MP3s (if musicEnabled)
 */
/* eslint-disable max-len */

import {
  useCallback, useEffect, useRef, useState,
} from 'preact/hooks';
import { t } from 'ttag';
import { useSelector, shallowEqual } from '../store/react-redux/index.js';
import { api } from '../utils/utag.js';
import {
  SOUNDTRACK_PLAYLISTS,
  isPointInWarZone,
  selectSoundtrackMood,
} from '../utils/economyRules.js';
import { resolveActiveMusicSource } from '../utils/musicRules.js';
import { setWarTerritoryState } from '../ui/WarTerritoryOverlay.js';

const WAR_POLL_MS = 45_000;
const WAR_POLL_JITTER_MS = 5_000;
const BROADCAST_POLL_MS = 8_000;
const FADE_MS = 1200;

function pickRandomTrack(mood, excludeUrl = '') {
  const pool = SOUNDTRACK_PLAYLISTS[mood] || SOUNDTRACK_PLAYLISTS.peace;
  if (!pool.length) return '';
  if (pool.length === 1) return pool[0];
  const candidates = pool.filter((url) => url !== excludeUrl);
  const list = candidates.length ? candidates : pool;
  return list[Math.floor(Math.random() * list.length)];
}

function getSourceBadgeText(source) {
  switch (source.sourceType) {
    case 'union':
      return t`Union Music`;
    case 'faction':
      return t`Faction Music`;
    case 'personal_custom':
      return t`Personal Music`;
    case 'personal_peace':
      return t`Peace Playlist`;
    case 'personal_war':
      return t`War Playlist`;
    case 'personal_combat':
      return t`Combat Playlist`;
    default:
      return t`Music`;
  }
}

const SoundtrackPlayer = () => {
  const [
    isLoggedIn,
    canvasId,
    view,
    mute,
    musicEnabled,
    musicVolume,
    audioVolume,
    factionMusicEnabled,
    unionMusicEnabled,
    customMusicUrl,
    moodPlaylists,
  ] = useSelector((state) => [
    Boolean(state.user?.name),
    state.canvas?.canvasId ?? 0,
    state.canvas?.view || [0, 0],
    Boolean(state.gui?.mute),
    state.gui?.musicEnabled ?? true,
    state.gui?.musicVolume ?? 45,
    state.gui?.audioVolume ?? 100,
    state.gui?.factionMusicEnabled ?? true,
    state.gui?.unionMusicEnabled ?? true,
    state.gui?.customMusicUrl || '',
    state.gui?.moodPlaylists || {},
  ], shallowEqual);

  const [warData, setWarData] = useState({ isAtWar: false, combatZones: [] });
  const [broadcasts, setBroadcasts] = useState({
    factionBroadcast: null,
    unionBroadcast: null,
  });
  const [unlocked, setUnlocked] = useState(false);
  const [minimized, setMinimized] = useState(false);

  const audioRef = useRef(null);
  const iframeRef = useRef(null);
  const currentMoodRef = useRef(null);
  const currentTrackRef = useRef('');
  const fadeTimerRef = useRef(null);

  const effectiveVolume = mute
    ? 0
    : Math.max(0, Math.min(1, ((Number(musicVolume) || 0) / 100) * ((Number(audioVolume) || 100) / 100) * 0.65));

  const effectiveVolumeRef = useRef(effectiveVolume);
  useEffect(() => {
    effectiveVolumeRef.current = effectiveVolume;
  }, [effectiveVolume]);

  // Unlock browser audio cleanly on first user interaction
  useEffect(() => {
    const unlock = () => {
      setUnlocked(true);
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Poll war territories & active combat zones
  useEffect(() => {
    let cancelled = false;
    if (!isLoggedIn) {
      setWarData({ isAtWar: false, combatZones: [] });
      setWarTerritoryState(canvasId, { isAtWar: false, ownTemplates: [], enemyTemplates: [], combatZones: [] });
      return undefined;
    }

    const loadWarState = async () => {
      try {
        const res = await fetch(
          api`/api/factions/diplomacy/war-territories?canvasId=${encodeURIComponent(canvasId)}`,
          { credentials: 'include' },
        );
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        setWarTerritoryState(canvasId, data);
        setWarData({
          isAtWar: Boolean(data.isAtWar),
          combatZones: Array.isArray(data.combatZones) ? data.combatZones : [],
        });
      } catch {
        // Non-fatal network poll error
      }
    };

    void loadWarState();
    const pollMs = WAR_POLL_MS + Math.floor(Math.random() * WAR_POLL_JITTER_MS);
    const interval = window.setInterval(loadWarState, pollMs);
    const onWarEvent = () => { void loadWarState(); };
    window.addEventListener('factionwardeclared', onWarEvent);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener('factionwardeclared', onWarEvent);
    };
  }, [isLoggedIn, canvasId]);

  // Poll active Faction & Union Leader music broadcasts
  const loadBroadcasts = useCallback(async () => {
    if (!isLoggedIn) {
      setBroadcasts({ factionBroadcast: null, unionBroadcast: null });
      return;
    }
    try {
      const res = await fetch(api`/api/factions/music/active`, { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      setBroadcasts({
        factionBroadcast: data.factionBroadcast || null,
        unionBroadcast: data.unionBroadcast || null,
      });
    } catch {
      // Non-fatal network poll error
    }
  }, [isLoggedIn]);

  useEffect(() => {
    if (!isLoggedIn) {
      setBroadcasts({ factionBroadcast: null, unionBroadcast: null });
      return undefined;
    }
    void loadBroadcasts();
    const interval = window.setInterval(loadBroadcasts, BROADCAST_POLL_MS);
    const onUpdate = () => { void loadBroadcasts(); };
    window.addEventListener('musicbroadcastupdate', onUpdate);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('musicbroadcastupdate', onUpdate);
    };
  }, [isLoggedIn, loadBroadcasts]);

  // Determine current adaptive mood based on war status + active combat zone proximity
  const viewX = Number(view?.[0]) || 0;
  const viewY = Number(view?.[1]) || 0;
  const inActiveCombat = warData.isAtWar
    && warData.combatZones.length > 0
    && isPointInWarZone(viewX, viewY, warData.combatZones, 320);

  const mood = selectSoundtrackMood({
    isAtWar: warData.isAtWar,
    inActiveCombat,
  });

  // Resolve the single active music source so tracks never overlap
  const activeSource = resolveActiveMusicSource({
    mute,
    musicEnabled,
    factionMusicEnabled,
    unionMusicEnabled,
    mood,
    customMusicUrl,
    moodPlaylists,
    unionBroadcast: broadcasts.unionBroadcast,
    factionBroadcast: broadcasts.factionBroadcast,
  });

  const isBuiltinMode = activeSource.mode === 'builtin';
  const builtinMood = isBuiltinMode ? activeSource.mood : null;
  const builtinShouldPlay = isBuiltinMode && unlocked && effectiveVolume > 0;

  // Pause and clean up built-in MP3 whenever an external source or mute takes over
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!isBuiltinMode || effectiveVolume <= 0) {
      if (fadeTimerRef.current) {
        window.clearInterval(fadeTimerRef.current);
        fadeTimerRef.current = null;
      }
      audio.volume = 0;
      if (!audio.paused) audio.pause();
    } else {
      audio.volume = effectiveVolume;
      if (unlocked && audio.paused && currentTrackRef.current) {
        audio.play().catch(() => {});
      }
    }
  }, [isBuiltinMode, effectiveVolume, unlocked]);

  // Switch built-in MP3 tracks with smooth crossfade when mood changes
  useEffect(() => {
    if (!builtinShouldPlay || !builtinMood) return undefined;
    if (currentMoodRef.current === builtinMood && audioRef.current && !audioRef.current.paused) {
      return undefined;
    }

    const startTrackForMood = (targetMood) => {
      const nextUrl = pickRandomTrack(targetMood, currentTrackRef.current);
      if (!nextUrl) return;
      currentMoodRef.current = targetMood;
      currentTrackRef.current = nextUrl;

      const prevAudio = audioRef.current;
      const nextAudio = new Audio(nextUrl);
      nextAudio.volume = 0;
      nextAudio.preload = 'auto';
      nextAudio.onended = () => {
        if (currentMoodRef.current === targetMood && effectiveVolumeRef.current > 0) {
          startTrackForMood(targetMood);
        }
      };
      audioRef.current = nextAudio;

      nextAudio.play().then(() => {
        if (fadeTimerRef.current) window.clearInterval(fadeTimerRef.current);
        const startTs = Date.now();
        const prevStartVol = prevAudio ? prevAudio.volume : 0;
        fadeTimerRef.current = window.setInterval(() => {
          const progress = Math.min(1, (Date.now() - startTs) / FADE_MS);
          const liveTarget = effectiveVolumeRef.current;
          nextAudio.volume = Math.max(0, Math.min(1, liveTarget * progress));
          if (prevAudio) {
            prevAudio.volume = Math.max(0, prevStartVol * (1 - progress));
          }
          if (progress >= 1) {
            window.clearInterval(fadeTimerRef.current);
            fadeTimerRef.current = null;
            if (prevAudio) {
              prevAudio.pause();
              prevAudio.src = '';
            }
          }
        }, 60);
      }).catch(() => {
        // Ignore autoplay rejection until next gesture
      });
    };

    startTrackForMood(builtinMood);
    return undefined;
  }, [builtinMood, builtinShouldPlay]);

  // Sync volume to YouTube embed iframe via JS API postMessage
  const externalEmbedUrl = activeSource.mode === 'external' ? activeSource.media.embedUrl : '';
  const externalProvider = activeSource.mode === 'external' ? activeSource.media.provider : '';

  const syncYoutubeVolume = useCallback(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win || externalProvider !== 'youtube') return;
    const ytVol = Math.round(
      Math.max(0, Math.min(100, ((Number(musicVolume) || 0) * (Number(audioVolume) || 100)) / 100)),
    );
    try {
      win.postMessage(JSON.stringify({ event: 'command', func: 'setVolume', args: [ytVol] }), 'https://www.youtube.com');
      if (ytVol <= 0) {
        win.postMessage(JSON.stringify({ event: 'command', func: 'mute', args: [] }), 'https://www.youtube.com');
      } else {
        win.postMessage(JSON.stringify({ event: 'command', func: 'unMute', args: [] }), 'https://www.youtube.com');
      }
    } catch {
      // Ignore cross-origin messaging errors before iframe ready
    }
  }, [externalProvider, musicVolume, audioVolume]);

  useEffect(() => {
    syncYoutubeVolume();
  }, [syncYoutubeVolume, externalEmbedUrl]);

  useEffect(() => () => {
    if (fadeTimerRef.current) window.clearInterval(fadeTimerRef.current);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
  }, []);

  if (activeSource.mode !== 'external' || !externalEmbedUrl) {
    return null;
  }

  const badgeText = getSourceBadgeText(activeSource);
  const providerLabel = externalProvider === 'spotify' ? 'Spotify' : 'YouTube';
  const subtitleParts = [];
  if (activeSource.title) subtitleParts.push(activeSource.title);
  if (activeSource.ownerName) subtitleParts.push(activeSource.ownerName);
  if (activeSource.startedBy) subtitleParts.push(activeSource.startedBy);
  const subtitle = subtitleParts.join(' · ');

  return (
    <aside
      className={`music-dock${minimized ? ' minimized' : ''} provider-${externalProvider} source-${activeSource.sourceType}`}
      aria-label={t`Active Music Player`}
    >
      <div className="music-dock-header">
        <div className="music-dock-meta">
          <span className={`music-dock-badge source-${activeSource.sourceType}`}>
            {badgeText}
          </span>
          <span className="music-dock-provider">{providerLabel}</span>
          {subtitle && (
            <span className="music-dock-title" title={subtitle}>
              {subtitle}
            </span>
          )}
        </div>
        <button
          type="button"
          className="music-dock-toggle"
          aria-expanded={!minimized}
          aria-label={minimized ? t`Expand Music Player` : t`Minimize Music Player`}
          onClick={() => setMinimized((v) => !v)}
        >
          {minimized ? '▴' : '▾'}
        </button>
      </div>
      <div className={`music-dock-frame-wrap${minimized ? ' collapsed' : ''}`}>
        <iframe
          ref={iframeRef}
          key={externalEmbedUrl}
          title={badgeText}
          src={externalEmbedUrl}
          className={`music-dock-iframe provider-${externalProvider}`}
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
          referrerPolicy="strict-origin-when-cross-origin"
          loading="lazy"
          onLoad={() => {
            window.setTimeout(syncYoutubeVolume, 400);
          }}
        />
      </div>
    </aside>
  );
};

export default SoundtrackPlayer;
