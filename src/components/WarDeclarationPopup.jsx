/*
 * HOI4-inspired global War Declaration popup modal styled with
 * PixelStates theme variables + global sound effect playback.
 */
/* eslint-disable max-len */

import { memo } from 'preact/compat';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { t } from 'ttag';
import { shallowEqual, useSelector } from '../store/react-redux/index.js';
import {
  resolveWarDeclarationBehavior,
} from '../utils/warDeclaration.js';
import {
  formatCasusBelliRibbonTitle,
  getCasusBelliById,
} from '../utils/casusBelli.js';
import HeraldicShield from './HeraldicShield.jsx';

const WAR_DECLARED_SOUND_SRC = '/audio/war-declared.mp3';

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
  const defenderName = defender.name || 'Unknown Faction';
  const cb = getCasusBelliById(activeDeclaration.casusBelli || 'conquest');
  const casusBelliLabel = activeDeclaration.casusBelli || cb.label;
  const ribbonKicker = formatCasusBelliRibbonTitle(cb.id, attackerName, defenderName);

  return (
    <div
      className="herald-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="war-decl-transmission-title"
      aria-describedby="war-decl-headline"
    >
      <div className="herald-modal is-war">
        <div className="herald-pattern-layer" aria-hidden="true" />
        <div className="herald-header">
          <HeraldicShield
            faction={defender}
            variant="war"
            side="left"
            ariaLabel={t`Defending faction flag: ${defenderName}`}
          />
          <div className="herald-ribbon is-war-ribbon">
            <span className="herald-ribbon-kicker">
              {ribbonKicker}
            </span>
            <h2 id="war-decl-transmission-title" className="herald-ribbon-title">
              {t`WAR!`}
            </h2>
          </div>
          <HeraldicShield
            faction={attacker}
            variant="war"
            side="right"
            ariaLabel={t`War declaring faction flag: ${attackerName}`}
          />
        </div>

        <div className="herald-body" id="war-decl-headline">
          <div className="herald-stacked-headline">
            <p>{t`My Basileus, the rotten swine in`}</p>
            <p className="herald-war-aggressor">{t`${attackerName} declared war`}</p>
            <p>{t`upon ${defenderName}! Prepare for battle...`}</p>
            <p className="herald-war-cb">
              {t`They cite`}{' '}
              <span className={`herald-cb-pill is-${cb.tone}`}>
                <span aria-hidden="true">{cb.icon}</span>{' '}
                <span>{casusBelliLabel}</span>
              </span>{' '}
              {t`as their Casus Belli!`}
            </p>
            <p className="herald-cb-goal">
              {t`War Goal`}: {cb.peaceGoal}
            </p>
          </div>
        </div>

        <div className="herald-footer">
          <button
            type="button"
            className="herald-btn"
            onClick={dismissCurrent}
          >
            <span>{remainingCount > 0 ? t`OK (${remainingCount} more)` : t`OK`}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default memo(WarDeclarationPopup);
