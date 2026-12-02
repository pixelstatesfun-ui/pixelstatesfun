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
  useCallback, useContext, useEffect, useRef, useState,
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
import {
  buildYoutubeTransportCommands,
  computeMusicDockLeft,
  getSpotifyUri,
  isAnyOverlayMenuOrWindowOpen,
  parseYoutubeMessageEvent,
} from '../utils/hudVisibility.js';
import { setWarTerritoryState } from '../ui/WarTerritoryOverlay.js';
import MenuContext from './context/menu.js';

const WAR_POLL_MS = 30_000;
const BROADCAST_POLL_MS = 8_000;
const FADE_MS = 1200;

let spotifyApiPromise = null;

function loadSpotifyIframeApi() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'));
  }
  if (window.__pixelStatesSpotifyIframeApi) {
    return Promise.resolve(window.__pixelStatesSpotifyIframeApi);
  }
  if (spotifyApiPromise) return spotifyApiPromise;

  spotifyApiPromise = new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      spotifyApiPromise = null;
      reject(new Error('Spotify IFrame API timed out'));
    }, 8000);

    const prevHandler = window.onSpotifyIframeApiReady;
    window.onSpotifyIframeApiReady = (IFrameAPI) => {
      window.clearTimeout(timeoutId);
      window.__pixelStatesSpotifyIframeApi = IFrameAPI;
      if (typeof prevHandler === 'function') {
        try {
          prevHandler(IFrameAPI);
        } catch {
          // Ignore prior handler errors
        }
      }
      resolve(IFrameAPI);
    };

    if (!document.querySelector('script[src="https://open.spotify.com/embed/iframe-api/v1"]')) {
      const script = document.createElement('script');
      script.src = 'https://open.spotify.com/embed/iframe-api/v1';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeoutId);
        spotifyApiPromise = null;
        reject(new Error('Failed to load Spotify IFrame API'));
      };
      document.head.appendChild(script);
    }
  });

  return spotifyApiPromise;
}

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

const PrevIcon = () => (
  <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
    <rect x="2.2" y="3" width="2" height="10" rx="0.6" />
    <path d="M13.3 3.3a.7.7 0 0 0-1.08-.58L5.4 7.42a.7.7 0 0 0 0 1.16l6.82 4.7a.7.7 0 0 0 1.08-.58V3.3Z" />
  </svg>
);

const NextIcon = () => (
  <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
    <rect x="11.8" y="3" width="2" height="10" rx="0.6" />
    <path d="M2.7 3.3a.7.7 0 0 1 1.08-.58l6.82 4.7a.7.7 0 0 1 0 1.16l-6.82 4.7A.7.7 0 0 1 2.7 12.7V3.3Z" />
  </svg>
);

const PlayIcon = () => (
  <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
    <path d="M4.2 2.8a.8.8 0 0 1 1.22-.68l8.1 5.2a.8.8 0 0 1 0 1.36l-8.1 5.2A.8.8 0 0 1 4.2 13.2V2.8Z" />
  </svg>
);

const PauseIcon = () => (
  <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">
    <rect x="3.5" y="2.8" width="3.2" height="10.4" rx="0.9" />
    <rect x="9.3" y="2.8" width="3.2" height="10.4" rx="0.9" />
  </svg>
);

const SoundtrackPlayer = () => {
  const menuContext = useContext(MenuContext);
  const openMenuId = menuContext?.openMenuId || null;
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
    windows,
    showWindows,
    alertOpen,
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
    state.windows?.windows || [],
    state.windows?.showWindows ?? true,
    Boolean(state.alert?.open),
  ], shallowEqual);

  const [warData, setWarData] = useState({ isAtWar: false, combatZones: [] });
  const [broadcasts, setBroadcasts] = useState({
    factionBroadcast: null,
    unionBroadcast: null,
  });
  const [unlocked, setUnlocked] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [liveTrackTitle, setLiveTrackTitle] = useState('');
  const [spotifyFallback, setSpotifyFallback] = useState(false);
  const [dockLeft, setDockLeft] = useState(null);

  const audioRef = useRef(null);
  const iframeRef = useRef(null);
  const spotifyMountRef = useRef(null);
  const spotifyControllerRef = useRef(null);
  const spotifyTimingRef = useRef({ positionMs: 0, durationMs: 0 });
  const currentMoodRef = useRef(null);
  const currentTrackRef = useRef('');
  const fadeTimerRef = useRef(null);

  const hudHidden = isAnyOverlayMenuOrWindowOpen({
    windows,
    showWindows,
    alertOpen,
    openMenuId,
  });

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
    const interval = window.setInterval(loadWarState, WAR_POLL_MS);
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

  const externalEmbedUrl = activeSource.mode === 'external' ? activeSource.media.embedUrl : '';
  const externalProvider = activeSource.mode === 'external' ? activeSource.media.provider : '';
  const externalMediaKind = activeSource.mode === 'external' ? activeSource.media.kind : 'track';
  const spotifyUri = activeSource.mode === 'external' ? getSpotifyUri(activeSource.media) : '';

  // Reset UI playback state when the external track/playlist changes
  useEffect(() => {
    setLiveTrackTitle('');
    setSpotifyFallback(false);
    setIsPlaying(externalProvider === 'youtube');
  }, [externalEmbedUrl, externalProvider]);

  // Keep the tape-deck bar positioned cleanly to the right of CoordinatesBox
  useEffect(() => {
    if (activeSource.mode !== 'external' || !externalEmbedUrl) return undefined;

    const measure = () => {
      const coorEl = document.querySelector('.coorbox');
      const coorRight = coorEl ? coorEl.getBoundingClientRect().right : 0;
      setDockLeft((prev) => computeMusicDockLeft({
        coorRight,
        viewportWidth: window.innerWidth,
        prevLeft: prev,
      }));
    };

    measure();
    window.addEventListener('resize', measure);

    let observer = null;
    const coorEl = document.querySelector('.coorbox');
    if (coorEl && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(coorEl);
    }

    return () => {
      window.removeEventListener('resize', measure);
      if (observer) observer.disconnect();
    };
  }, [activeSource.mode, externalEmbedUrl, hudHidden]);

  // Send raw postMessage commands to the hidden YouTube iframe
  const postYoutubeMessage = useCallback((payload) => {
    const win = iframeRef.current?.contentWindow;
    if (!win || externalProvider !== 'youtube') return;
    try {
      win.postMessage(JSON.stringify(payload), 'https://www.youtube.com');
    } catch {
      // Ignore cross-origin messaging errors before iframe ready
    }
  }, [externalProvider]);

  const syncYoutubeVolume = useCallback(() => {
    if (externalProvider !== 'youtube') return;
    const ytVol = Math.round(
      Math.max(0, Math.min(100, ((Number(musicVolume) || 0) * (Number(audioVolume) || 100)) / 100)),
    );
    postYoutubeMessage({ event: 'command', func: 'setVolume', args: [ytVol] });
    if (ytVol <= 0) {
      postYoutubeMessage({ event: 'command', func: 'mute', args: [] });
    } else {
      postYoutubeMessage({ event: 'command', func: 'unMute', args: [] });
    }
  }, [externalProvider, musicVolume, audioVolume, postYoutubeMessage]);

  useEffect(() => {
    syncYoutubeVolume();
  }, [syncYoutubeVolume, externalEmbedUrl]);

  // Listen to YouTube player state & track title updates
  useEffect(() => {
    if (externalProvider !== 'youtube') return undefined;
    const onMessage = (evt) => {
      if (
        evt.origin !== 'https://www.youtube.com'
        && evt.origin !== 'https://www.youtube-nocookie.com'
      ) {
        return;
      }
      const parsed = parseYoutubeMessageEvent(evt.data);
      if (!parsed) return;
      if (parsed.isPlaying !== null) {
        setIsPlaying(parsed.isPlaying);
      }
      if (parsed.title) {
        setLiveTrackTitle(parsed.title);
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
    };
  }, [externalProvider]);

  const unlockedRef = useRef(unlocked);
  useEffect(() => {
    unlockedRef.current = unlocked;
  }, [unlocked]);

  // Initialize hidden Spotify EmbedController via Spotify IFrame API
  useEffect(() => {
    if (externalProvider !== 'spotify' || !spotifyUri || spotifyFallback) {
      if (spotifyControllerRef.current) {
        try {
          spotifyControllerRef.current.destroy();
        } catch {
          // Ignore destroy errors
        }
        spotifyControllerRef.current = null;
      }
      return undefined;
    }

    let cancelled = false;
    spotifyTimingRef.current = { positionMs: 0, durationMs: 0 };

    loadSpotifyIframeApi()
      .then((IFrameAPI) => {
        if (cancelled) return;
        const mountEl = spotifyMountRef.current;
        if (!mountEl) return;
        mountEl.innerHTML = '';
        const target = document.createElement('div');
        mountEl.appendChild(target);

        IFrameAPI.createController(
          target,
          {
            uri: spotifyUri,
            width: 200,
            height: 80,
          },
          (controller) => {
            if (cancelled) {
              try {
                controller.destroy();
              } catch {
                // Ignore destroy errors
              }
              return;
            }
            spotifyControllerRef.current = controller;
            controller.addListener('playback_update', (evt) => {
              const data = evt?.data;
              if (!data) return;
              setIsPlaying(!data.isPaused);
              spotifyTimingRef.current = {
                positionMs: Number(data.position) || 0,
                durationMs: Number(data.duration) || 0,
              };
            });
            controller.addListener('ready', () => {
              if (!cancelled && unlockedRef.current) {
                try {
                  controller.play();
                } catch {
                  // Ignore autoplay restriction until Play click
                }
              }
            });
          },
        );
      })
      .catch(() => {
        if (!cancelled) {
          setSpotifyFallback(true);
        }
      });

    return () => {
      cancelled = true;
      if (spotifyControllerRef.current) {
        try {
          spotifyControllerRef.current.destroy();
        } catch {
          // Ignore destroy errors
        }
        spotifyControllerRef.current = null;
      }
      if (spotifyMountRef.current) {
        spotifyMountRef.current.innerHTML = '';
      }
    };
  }, [externalProvider, spotifyUri, spotifyFallback]);

  useEffect(() => () => {
    if (fadeTimerRef.current) window.clearInterval(fadeTimerRef.current);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
  }, []);

  const handleTransport = useCallback((action) => {
    if (externalProvider === 'youtube') {
      const commands = buildYoutubeTransportCommands(action, externalMediaKind);
      for (let i = 0; i < commands.length; i += 1) {
        postYoutubeMessage(commands[i]);
      }
      if (action === 'play') {
        setIsPlaying(true);
        syncYoutubeVolume();
      } else if (action === 'pause') {
        setIsPlaying(false);
      } else {
        setIsPlaying(true);
      }
      return;
    }

    if (externalProvider === 'spotify') {
      const ctrl = spotifyControllerRef.current;
      if (!ctrl) return;
      try {
        if (action === 'play') {
          ctrl.play();
          setIsPlaying(true);
        } else if (action === 'pause') {
          ctrl.pause();
          setIsPlaying(false);
        } else if (action === 'prev') {
          ctrl.seek(0);
          ctrl.play();
          setIsPlaying(true);
        } else if (action === 'next') {
          const durMs = spotifyTimingRef.current.durationMs || 0;
          if (externalMediaKind === 'playlist' && durMs > 2000) {
            ctrl.seek(Math.max(0, Math.floor((durMs - 1000) / 1000)));
            ctrl.play();
          } else {
            ctrl.seek(0);
            ctrl.play();
          }
          setIsPlaying(true);
        }
      } catch {
        // Ignore transient controller errors
      }
    }
  }, [externalProvider, externalMediaKind, postYoutubeMessage, syncYoutubeVolume]);

  if (activeSource.mode !== 'external' || !externalEmbedUrl) {
    return null;
  }

  const badgeText = getSourceBadgeText(activeSource);
  const providerLabel = externalProvider === 'spotify' ? 'Spotify' : 'YouTube';
  const subtitleParts = [];
  if (liveTrackTitle) {
    subtitleParts.push(liveTrackTitle);
  } else {
    if (activeSource.title) subtitleParts.push(activeSource.title);
    if (activeSource.ownerName) subtitleParts.push(activeSource.ownerName);
    if (activeSource.startedBy) subtitleParts.push(activeSource.startedBy);
  }
  const subtitle = subtitleParts.join(' · ') || providerLabel;
  const dockStyle = dockLeft !== null ? { left: `${dockLeft}px` } : undefined;

  return (
    <>
      <div className="music-audio-host" aria-hidden="true">
        {externalProvider === 'youtube' && (
          <iframe
            ref={iframeRef}
            key={externalEmbedUrl}
            title={badgeText}
            src={externalEmbedUrl}
            width="200"
            height="112"
            allow="autoplay; clipboard-write; encrypted-media; picture-in-picture"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => {
              postYoutubeMessage({ event: 'listening', id: 1 });
              window.setTimeout(() => {
                postYoutubeMessage({ event: 'listening', id: 1 });
                syncYoutubeVolume();
              }, 450);
            }}
          />
        )}
        {externalProvider === 'spotify' && !spotifyFallback && (
          <div ref={spotifyMountRef} className="music-spotify-host" />
        )}
        {externalProvider === 'spotify' && spotifyFallback && (
          <iframe
            key={externalEmbedUrl}
            title={badgeText}
            src={externalEmbedUrl}
            width="200"
            height="80"
            allow="autoplay; clipboard-write; encrypted-media; picture-in-picture"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        )}
      </div>

      {!hudHidden && (
        <aside
          className={`music-dock minimized provider-${externalProvider} source-${activeSource.sourceType}`}
          style={dockStyle}
          aria-label={t`Active Music Player`}
        >
          <div className="music-dock-meta">
            <span className={`music-dock-badge source-${activeSource.sourceType}`}>
              {badgeText}
            </span>
            <span className="music-dock-title" title={subtitle}>
              {subtitle}
            </span>
          </div>
          <div
            className="music-dock-controls"
            role="group"
            aria-label={t`Music playback controls`}
          >
            <button
              type="button"
              className="music-dock-btn"
              aria-label={t`Previous track`}
              title={t`Previous track`}
              onClick={() => handleTransport('prev')}
            >
              <PrevIcon />
            </button>
            <button
              type="button"
              className={`music-dock-btn primary${isPlaying ? ' playing' : ''}`}
              aria-label={isPlaying ? t`Pause music` : t`Play music`}
              title={isPlaying ? t`Pause` : t`Play`}
              onClick={() => handleTransport(isPlaying ? 'pause' : 'play')}
            >
              {isPlaying ? <PauseIcon /> : <PlayIcon />}
            </button>
            <button
              type="button"
              className="music-dock-btn"
              aria-label={t`Next track`}
              title={t`Next track`}
              onClick={() => handleTransport('next')}
            >
              <NextIcon />
            </button>
          </div>
        </aside>
      )}
    </>
  );
};

export default SoundtrackPlayer;
