/*
 * Global Rare Chest Drop Announcement Banner.
 * Styled after a wide translucent dark-amber HUD bar with glowing orange-gold
 * rim and repeating Turkic ornamental scroll friezes along the top and bottom.
 */
/* eslint-disable max-len */

import { memo } from 'preact/compat';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { t } from 'ttag';
import { shallowEqual, useSelector } from '../store/react-redux/index.js';
import { formatChancePercent } from '../utils/inventoryAndChests.js';

const DISPLAY_DURATION_MS = 6000;
const EXIT_ANIMATION_MS = 1000;

function detectTurkishLocale() {
  const htmlLang = typeof document !== 'undefined' ? (document.documentElement?.lang || '') : '';
  const navLang = typeof navigator !== 'undefined' ? (navigator.language || '') : '';
  const ssvLang = typeof window !== 'undefined' ? (window.ssv?.lang || '') : '';
  const lang = (ssvLang || htmlLang || navLang || '').toLowerCase();
  if (lang.startsWith('tr')) return true;
  // Also check if ttag translated a known word into Turkish
  return t`Shop` === 'Mağaza' || t`Close` === 'Kapat';
}

function playRareDropChime(audioVolume, alertVolume, muted) {
  if (muted) return;
  const vol = Math.max(0, Math.min(1, (audioVolume / 100) * (alertVolume / 100))) * 0.22;
  if (vol <= 0) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [587.33, 880.0, 1174.66]; // D5 -> A5 -> D6 regal brass/chime triad
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.085);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(vol, now + idx * 0.085 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.45);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore Web Audio autoplay restrictions
  }
}

/**
 * Repeating ornamental scroll frieze SVG inspired by traditional Turkic
 * symmetrical ram's-horn (qoshqar müyiz) volutes and tulip finials.
 */
const OrnamentalFrieze = ({ position }) => {
  const patternId = `rare-drop-frieze-${position}`;
  return (
    <svg
      className={`rare-drop-frieze rare-drop-frieze-${position}`}
      width="100%"
      height="16"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id={patternId}
          width="64"
          height="16"
          patternUnits="userSpaceOnUse"
        >
          {/* Continuous baseline ribbon */}
          <rect x="0" y="13.2" width="64" height="2.4" fill="#d97706" opacity="0.92" />
          <rect x="0" y="12.2" width="64" height="1" fill="#fde68a" opacity="0.7" />
          {/* Central 3-petal tulip finial */}
          <path
            d="M32 1.2 C33.5 4.2 35.5 6.4 33.8 10.6 C35.8 8.2 38.4 6.6 40.6 7.4 C38.6 9.6 36.2 11.4 33.4 13.2 L30.6 13.2 C27.8 11.4 25.4 9.6 23.4 7.4 C25.6 6.6 28.2 8.2 30.2 10.6 C28.5 6.4 30.5 4.2 32 1.2 Z"
            fill="#fbbf24"
            stroke="#7c2d12"
            strokeWidth="0.6"
          />
          {/* Left symmetrical ram's-horn double volute scroll */}
          <path
            d="M27.5 13.2 C22.5 13.2 21.8 7.8 16.4 7.6 C12.4 7.4 10.8 10.4 13.2 11.4 C15.2 12.2 16.4 10.2 14.8 9.2 C16.6 8.2 19.6 9.8 18.8 12.2 C16.4 13.6 10.2 13.4 7.4 10.4 C5.4 8.2 6.8 4.4 11.4 4.2 C15.8 4.0 19.2 6.8 23.6 5.2 C21.2 3.2 16.2 1.6 11.0 2.0 C5.0 2.4 2.0 6.8 4.2 11.2 C5.4 13.2 7.8 13.6 10.0 13.2 Z"
            fill="#f59e0b"
            stroke="#7c2d12"
            strokeWidth="0.55"
          />
          {/* Right symmetrical ram's-horn double volute scroll */}
          <path
            d="M36.5 13.2 C41.5 13.2 42.2 7.8 47.6 7.6 C51.6 7.4 53.2 10.4 50.8 11.4 C48.8 12.2 47.6 10.2 49.2 9.2 C47.4 8.2 44.4 9.8 45.2 12.2 C47.6 13.6 53.8 13.4 56.6 10.4 C58.6 8.2 57.2 4.4 52.6 4.2 C48.2 4.0 44.8 6.8 40.4 5.2 C42.8 3.2 47.8 1.6 53.0 2.0 C59.0 2.4 62.0 6.8 59.8 11.2 C58.6 13.2 56.2 13.6 54.0 13.2 Z"
            fill="#f59e0b"
            stroke="#7c2d12"
            strokeWidth="0.55"
          />
          {/* Tile edge connector leaf */}
          <path
            d="M0 3.2 C1.8 5.8 2.4 9.4 0.8 13.2 L0 13.2 Z M64 3.2 C62.2 5.8 61.6 9.4 63.2 13.2 L64 13.2 Z"
            fill="#fbbf24"
          />
        </pattern>
      </defs>
      <rect width="100%" height="16" fill={`url(#${patternId})`} />
    </svg>
  );
};

const RareDropBanner = () => {
  const [queue, setQueue] = useState([]);
  const [closing, setClosing] = useState(false);
  const seenIdsRef = useRef(new Set());
  const initializedPollRef = useRef(false);
  const [mute, audioVolume, alertVolume] = useSelector((state) => [
    Boolean(state?.gui?.mute),
    state?.gui?.audioVolume ?? 100,
    state?.gui?.alertVolume ?? 100,
  ], shallowEqual);

  const activeDrop = queue[0] || null;

  const enqueueDrop = useCallback((detail) => {
    if (!detail || !detail.playerName || !detail.chestId) return;
    const id = String(detail.id || `${detail.playerName}-${detail.chestId}-${detail.announcedAt || Date.now()}`);
    if (seenIdsRef.current.has(id)) return;
    seenIdsRef.current.add(id);
    if (seenIdsRef.current.size > 200) {
      const oldest = seenIdsRef.current.values().next().value;
      seenIdsRef.current.delete(oldest);
    }
    setQueue((prev) => {
      if (prev.some((item) => item.id === id)) return prev;
      return [...prev, { ...detail, id }];
    });
  }, []);

  useEffect(() => {
    const onRareDrop = (event) => {
      enqueueDrop(event?.detail);
    };
    window.addEventListener('raredropannounced', onRareDrop);
    return () => {
      window.removeEventListener('raredropannounced', onRareDrop);
    };
  }, [enqueueDrop]);

  // Lightweight polling fallback alongside instant WebSocket broadcast
  useEffect(() => {
    let active = true;
    const pollRareDrops = async () => {
      if (!active || document.hidden) return;
      try {
        const res = await fetch('/api/factions/announcements/rare-drops', {
          credentials: 'same-origin',
        });
        if (!res.ok) return;
        const data = await res.json();
        const drops = Array.isArray(data?.drops) ? data.drops : [];
        if (!initializedPollRef.current) {
          drops.forEach((d) => {
            if (d?.id) seenIdsRef.current.add(String(d.id));
          });
          initializedPollRef.current = true;
          return;
        }
        drops.slice().reverse().forEach((d) => enqueueDrop(d));
      } catch {
        // Ignore transient poll errors
      }
    };
    pollRareDrops();
    const timer = window.setInterval(pollRareDrops, 8000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [enqueueDrop]);

  useEffect(() => {
    if (!activeDrop) return undefined;
    setClosing(false);
    playRareDropChime(audioVolume, alertVolume, mute);
    const hideTimer = window.setTimeout(() => {
      setClosing(true);
    }, DISPLAY_DURATION_MS - EXIT_ANIMATION_MS);
    const removeTimer = window.setTimeout(() => {
      setClosing(false);
      setQueue((prev) => prev.slice(1));
    }, DISPLAY_DURATION_MS);
    return () => {
      window.clearTimeout(hideTimer);
      window.clearTimeout(removeTimer);
    };
  }, [activeDrop?.id, audioVolume, alertVolume, mute]);

  if (!activeDrop) return null;

  const isTr = detectTurkishLocale();
  const chestName = isTr
    ? (activeDrop.chestNameTr || activeDrop.chestName)
    : (activeDrop.chestName || activeDrop.chestNameTr);
  const itemName = isTr
    ? (activeDrop.itemNameTr || activeDrop.itemName)
    : (activeDrop.itemName || activeDrop.itemNameTr);
  const chanceStr = formatChancePercent(activeDrop.chance);

  return (
    <div
      key={activeDrop.id}
      className={`rare-drop-banner-wrap${closing ? ' closing' : ''}`}
      role="status"
      aria-live="polite"
    >
      <div className="rare-drop-banner-shell">
        <OrnamentalFrieze position="top" />
        <div className="rare-drop-banner-bar">
          <div className="rare-drop-banner-content">
            <span className="rare-drop-emblem" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22">
                <path
                  d="M3 9.5L12 4l9 5.5v7.5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9.5z"
                  fill="#b45309"
                  stroke="#fde68a"
                  strokeWidth="1.5"
                />
                <path d="M3 11.5h18" stroke="#fde68a" strokeWidth="1.5" />
                <rect x="10" y="9.5" width="4" height="4.5" rx="0.8" fill="#fef3c7" stroke="#92400e" strokeWidth="1" />
              </svg>
            </span>
            <p className="rare-drop-message">
              {isTr ? (
                <>
                  <strong className="rare-drop-player">{activeDrop.playerName}</strong>
                  {', '}
                  <span className="rare-drop-chest">{chestName}&apos;dan</span>
                  {' '}
                  <span className="rare-drop-chance">%{chanceStr}</span>
                  {' '}
                  <span>ihtimalle</span>
                  {' '}
                  <strong className="rare-drop-item">{itemName}</strong>
                  {' '}
                  <span>kazandı!</span>
                </>
              ) : (
                <>
                  <strong className="rare-drop-player">{activeDrop.playerName}</strong>
                  {' '}
                  <span>won</span>
                  {' '}
                  <strong className="rare-drop-item">{itemName}</strong>
                  {' '}
                  <span>from</span>
                  {' '}
                  <span className="rare-drop-chest">{chestName}</span>
                  {' '}
                  <span className="rare-drop-chance">({chanceStr}%)</span>
                  <span>!</span>
                </>
              )}
            </p>
          </div>
        </div>
        <OrnamentalFrieze position="bottom" />
      </div>
    </div>
  );
};

export default memo(RareDropBanner);
