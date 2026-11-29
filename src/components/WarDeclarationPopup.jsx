/*
 * HOI4-inspired global War Declaration popup modal styled with
 * PixelStates theme variables + global sound effect playback.
 */
/* eslint-disable max-len */

import { memo } from 'preact/compat';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { t } from 'ttag';
import { shallowEqual, useSelector } from '../store/react-redux/index.js';
import { cdn } from '../utils/utag.js';
import { getUrlsFromMediaIdAndName } from '../utils/media/utils.js';
import {
  formatWarDeclarationHeadline,
  resolveWarDeclarationBehavior,
} from '../utils/warDeclaration.js';

const WAR_DECLARED_SOUND_SRC = '/audio/war-declared.mp3';

function resolveFactionEmblemUrl(faction) {
  if (!faction) return null;
  if (faction.flagUrl) {
    if (faction.flagUrl.startsWith('/') || faction.flagUrl.startsWith('http')) {
      return faction.flagUrl;
    }
    return cdn`${faction.flagUrl}`;
  }
  if (faction.avatarId) {
    if (faction.avatarId.startsWith('/') || faction.avatarId.startsWith('http')) {
      return faction.avatarId;
    }
    const [url] = getUrlsFromMediaIdAndName(faction.avatarId, 'avatar');
    return url ? cdn`${url}` : null;
  }
  return null;
}

const FlagCrest = ({ faction, side }) => {
  const emblemUrl = resolveFactionEmblemUrl(faction);
  const tagText = (faction?.tag || faction?.name?.slice(0, 3) || '???').toUpperCase();
  const factionName = faction?.name || 'Faction';
  const ariaRoleLabel = side === 'attacker'
    ? t`War declaring faction flag: ${factionName}`
    : t`Defending faction flag: ${factionName}`;

  return (
    <div
      className={`war-decl-flag-crest ${side}`}
      title={`${factionName} (${faction?.rank || 'Chiefdom'})`}
      aria-label={ariaRoleLabel}
    >
      <svg
        className="war-decl-crossed-swords"
        viewBox="0 0 148 104"
        aria-hidden="true"
      >
        <path d="M12 96 L136 8 M136 96 L12 8" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" opacity="0.72" />
        <path d="M6 88 L20 100 M142 88 L128 100" stroke="currentColor" strokeWidth="4" strokeLinecap="round" opacity="0.65" />
        <path d="M74 2 C78 9 82 12 79 18 C76 15 74 14 74 14 C74 14 72 15 69 18 C66 12 70 9 74 2 Z" fill="#d97706" opacity="0.9" />
      </svg>
      <div className="war-decl-flag-frame">
        {emblemUrl ? (
          <img
            src={emblemUrl}
            alt={factionName}
            className="war-decl-flag-img"
            loading="eager"
          />
        ) : (
          <div className="war-decl-flag-fallback">
            <span>{tagText}</span>
          </div>
        )}
      </div>
    </div>
  );
};

const WarDeclarationPopup = () => {
  const [queue, setQueue] = useState([]);
  const audioRef = useRef(null);
  const seenIdsRef = useRef(new Set());
  const seenPairsRef = useRef(new Map());
  const initializedPollRef = useRef(false);
  const [
    mute,
    audioVolume,
    alertVolume,
    warPopupEnabled,
    warSoundEnabled,
  ] = useSelector((state) => [
    Boolean(state?.gui?.mute),
    state?.gui?.audioVolume ?? 100,
    state?.gui?.alertVolume ?? 100,
    state?.gui?.warPopupEnabled ?? true,
    state?.gui?.warSoundEnabled ?? true,
  ], shallowEqual);

  const behavior = resolveWarDeclarationBehavior({
    warPopupEnabled,
    warSoundEnabled,
    mute,
  });
  const behaviorRef = useRef(behavior);

  const activeDeclaration = behavior.shouldShowPopup ? (queue[0] || null) : null;
  const remainingCount = Math.max(0, queue.length - 1);

  const playWarHorn = useCallback(() => {
    if (!behaviorRef.current.shouldPlaySound) return;
    const effectiveVol = Math.max(0, Math.min(1, (audioVolume / 100) * (alertVolume / 100)));
    if (effectiveVol <= 0) return;
    try {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      const audio = new Audio(WAR_DECLARED_SOUND_SRC);
      audio.volume = effectiveVol;
      audioRef.current = audio;
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          const retryOnGesture = () => {
            window.removeEventListener('pointerdown', retryOnGesture, true);
            window.removeEventListener('keydown', retryOnGesture, true);
            if (audioRef.current === audio && behaviorRef.current.shouldPlaySound) {
              audio.play().catch(() => {});
            }
          };
          window.addEventListener('pointerdown', retryOnGesture, true);
          window.addEventListener('keydown', retryOnGesture, true);
        });
      }
    } catch {
      // Ignore audio playback errors
    }
  }, [audioVolume, alertVolume]);

  const playWarHornRef = useRef(playWarHorn);

  useEffect(() => {
    behaviorRef.current = behavior;
  }, [behavior.shouldShowPopup, behavior.shouldPlaySound]);

  useEffect(() => {
    playWarHornRef.current = playWarHorn;
  }, [playWarHorn]);

  const enqueueDeclaration = useCallback((detail) => {
    if (!detail || !detail.attacker || !detail.defender) return;
    const id = String(detail.id || '');
    const pairKey = `${Number(detail.attacker.id) || 0}->${Number(detail.defender.id) || 0}`;
    const now = Date.now();
    const lastPairTs = seenPairsRef.current.get(pairKey) || 0;
    if ((id && seenIdsRef.current.has(id)) || (now - lastPairTs < 30000)) {
      return;
    }
    if (id) seenIdsRef.current.add(id);
    seenPairsRef.current.set(pairKey, now);

    const { shouldShowPopup, shouldPlaySound } = behaviorRef.current;
    if (shouldShowPopup) {
      setQueue((prev) => {
        if (id && prev.some((item) => item.id === id)) return prev;
        return [...prev, detail];
      });
    } else if (shouldPlaySound) {
      // Visual popup is disabled, but the player kept war declaration audio enabled.
      playWarHornRef.current();
    }
  }, []);

  useEffect(() => {
    if (!behavior.shouldShowPopup) {
      setQueue([]);
    }
  }, [behavior.shouldShowPopup]);

  useEffect(() => {
    if (!behavior.shouldPlaySound && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }, [behavior.shouldPlaySound]);

  useEffect(() => {
    const handleWarDeclared = (event) => {
      enqueueDeclaration(event?.detail);
    };
    window.addEventListener('factionwardeclared', handleWarDeclared);
    return () => {
      window.removeEventListener('factionwardeclared', handleWarDeclared);
    };
  }, [enqueueDeclaration]);

  // Reliable live polling fallback alongside instant WebSocket announcements so
  // every active player receives war popups even across WS reconnects or shards.
  useEffect(() => {
    let active = true;
    const pollRecentWars = async () => {
      if (!active || document.hidden) return;
      try {
        const res = await fetch('/api/factions/diplomacy/recent-wars', {
          credentials: 'same-origin',
        });
        if (!res.ok) return;
        const data = await res.json();
        const wars = Array.isArray(data?.wars) ? data.wars : [];
        if (!initializedPollRef.current) {
          wars.forEach((war) => {
            if (war?.id) seenIdsRef.current.add(String(war.id));
            if (war?.attacker && war?.defender) {
              const pairKey = `${Number(war.attacker.id) || 0}->${Number(war.defender.id) || 0}`;
              seenPairsRef.current.set(pairKey, war.declaredAt || Date.now());
            }
          });
          initializedPollRef.current = true;
          return;
        }
        wars
          .slice()
          .reverse()
          .forEach((war) => enqueueDeclaration(war));
      } catch {
        // Silent retry on next poll tick
      }
    };
    pollRecentWars();
    const timer = setInterval(pollRecentWars, 5000);
    const onVisibility = () => {
      if (!document.hidden) pollRecentWars();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enqueueDeclaration]);

  useEffect(() => {
    if (!activeDeclaration) return;
    playWarHorn();
  }, [activeDeclaration?.id, playWarHorn]);

  const dismissCurrent = useCallback(() => {
    setQueue((prev) => prev.slice(1));
  }, []);

  useEffect(() => {
    if (!activeDeclaration) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' || event.key === 'Enter') {
        dismissCurrent();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDeclaration, dismissCurrent]);

  if (!activeDeclaration) return null;

  const { attacker, defender } = activeDeclaration;
  const attackerName = attacker.name || 'Unknown Faction';
  const headline = formatWarDeclarationHeadline(activeDeclaration);

  return (
    <div
      className="war-decl-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="war-decl-transmission-title"
      aria-describedby="war-decl-headline"
    >
      <div className="war-decl-modal">
        <div className="war-decl-header">
          <FlagCrest faction={attacker} side="attacker" />
          <div className="war-decl-title-banner">
            <span className="war-decl-kicker">{t`WAR DECLARATION`}</span>
            <h2 id="war-decl-transmission-title">
              {t`Transmission from ${attackerName}`}
            </h2>
          </div>
          <FlagCrest faction={defender} side="defender" />
        </div>

        <div className="war-decl-body">
          <p id="war-decl-headline" className="war-decl-headline">
            {headline}
          </p>

          <div className="war-decl-belligerents">
            <div className="war-decl-side attacker">
              <span className="war-decl-side-role">{t`Aggressor`}</span>
              <strong>
                {attacker.tag ? `[${attacker.tag}] ` : ''}{attacker.name}
              </strong>
              <span className="war-decl-side-rank">{attacker.rank}</span>
            </div>
            <div className="war-decl-vs" aria-hidden="true">⚔</div>
            <div className="war-decl-side defender">
              <span className="war-decl-side-role">{t`Defender`}</span>
              <strong>
                {defender.tag ? `[${defender.tag}] ` : ''}{defender.name}
              </strong>
              <span className="war-decl-side-rank">{defender.rank}</span>
            </div>
          </div>
        </div>

        <div className="war-decl-footer">
          <button
            type="button"
            className="war-decl-ok-btn"
            onClick={dismissCurrent}
          >
            {remainingCount > 0 ? t`OK (${remainingCount} more)` : t`OK`}
          </button>
        </div>
      </div>
    </div>
  );
};

export default memo(WarDeclarationPopup);
