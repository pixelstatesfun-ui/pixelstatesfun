/*
 * EU4-inspired Peace Agreement herald popup modal with TWO variants:
 * - Sender variant ("Go to" + "Fine!") for the faction that sent the peace offer / NAP.
 * - Global variant ("Fine!") broadcast to every other player.
 * Uses scalloped heraldic shields, olive-green ribbon banner, subtle theme ethnic pattern,
 * color-coded terms (gold/green/red), and bevelled pointed blue-steel buttons.
 */
/* eslint-disable max-len */

import { memo } from 'preact/compat';
import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import { t } from 'ttag';
import { shallowEqual, useDispatch, useSelector } from '../store/react-redux/index.js';
import { selectCanvas, setViewCoordinates } from '../store/actions/index.js';
import { openWindow } from '../store/actions/windows.js';
import {
  buildPeaceTermsSegments,
  resolvePeaceViewerRole,
} from '../utils/peaceAgreement.js';
import HeraldicShield from './HeraldicShield.jsx';

const PeaceAgreementPopup = () => {
  const dispatch = useDispatch();
  const [queue, setQueue] = useState([]);
  const seenIdsRef = useRef(new Set());
  const seenPairsRef = useRef(new Map());
  const initializedPollRef = useRef(false);

  const [warPopupEnabled, profileFactions, ownFactionId] = useSelector((state) => [
    state?.gui?.warPopupEnabled ?? true,
    state?.user?.profile?.factions,
    state?.user?.profile?.faction?.id ?? state?.user?.profile?.factionId ?? null,
  ], shallowEqual);

  const userFactionIds = useMemo(() => {
    const ids = [];
    if (Array.isArray(profileFactions)) {
      profileFactions.forEach((f) => ids.push(f));
    }
    if (ownFactionId) ids.push(ownFactionId);
    return ids;
  }, [profileFactions, ownFactionId]);

  const activeAgreement = warPopupEnabled !== false ? (queue[0] || null) : null;
  const remainingCount = Math.max(0, queue.length - 1);

  const enqueueAgreement = useCallback((detail) => {
    if (!detail || !detail.sender || !detail.target) return;
    const id = String(detail.id || '');
    const pairKey = `${Number(detail.sender.id) || 0}<->${Number(detail.target.id) || 0}`;
    const now = Date.now();
    const lastPairTs = seenPairsRef.current.get(pairKey) || 0;
    if ((id && seenIdsRef.current.has(id)) || (now - lastPairTs < 15000)) {
      return;
    }
    if (id) seenIdsRef.current.add(id);
    seenPairsRef.current.set(pairKey, now);

    if (warPopupEnabled === false) return;
    setQueue((prev) => {
      if (id && prev.some((item) => item.id === id)) return prev;
      return [...prev, detail];
    });
  }, [warPopupEnabled]);

  useEffect(() => {
    if (warPopupEnabled === false) {
      setQueue([]);
    }
  }, [warPopupEnabled]);

  useEffect(() => {
    const handlePeaceAgreed = (event) => {
      enqueueAgreement(event?.detail);
    };
    window.addEventListener('factionpeaceagreed', handlePeaceAgreed);
    return () => {
      window.removeEventListener('factionpeaceagreed', handlePeaceAgreed);
    };
  }, [enqueueAgreement]);

  useEffect(() => {
    let active = true;
    const pollRecentPeace = async () => {
      if (!active || document.hidden) return;
      try {
        const res = await fetch('/api/factions/diplomacy/recent-peace', {
          credentials: 'same-origin',
        });
        if (!res.ok) return;
        const data = await res.json();
        const items = Array.isArray(data?.peaceAgreements) ? data.peaceAgreements : [];
        if (!initializedPollRef.current) {
          items.forEach((item) => {
            if (item?.id) seenIdsRef.current.add(String(item.id));
            if (item?.sender && item?.target) {
              const pairKey = `${Number(item.sender.id) || 0}<->${Number(item.target.id) || 0}`;
              seenPairsRef.current.set(pairKey, item.endedAt || Date.now());
            }
          });
          initializedPollRef.current = true;
          return;
        }
        items
          .slice()
          .reverse()
          .forEach((item) => enqueueAgreement(item));
      } catch {
        // Silent retry on next poll tick
      }
    };
    pollRecentPeace();
    const timer = setInterval(pollRecentPeace, 5000);
    const onVisibility = () => {
      if (!document.hidden) pollRecentPeace();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enqueueAgreement]);

  const dismissCurrent = useCallback(() => {
    setQueue((prev) => prev.slice(1));
  }, []);

  const handleGoTo = useCallback(() => {
    if (!activeAgreement) return;
    if (activeAgreement.focusCoords) {
      const { canvasId, x, y } = activeAgreement.focusCoords;
      dispatch(selectCanvas(String(canvasId ?? 0)));
      dispatch(setViewCoordinates([x, y]));
    } else {
      dispatch(openWindow('DIPLOMACY', true, t`Diplomacy`));
    }
    dismissCurrent();
  }, [activeAgreement, dispatch, dismissCurrent]);

  useEffect(() => {
    if (!activeAgreement) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape' || event.key === 'Enter') {
        dismissCurrent();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeAgreement, dismissCurrent]);

  if (!activeAgreement) return null;

  const { sender, target } = activeAgreement;
  const viewerRole = resolvePeaceViewerRole(activeAgreement, userFactionIds);
  const isSenderView = viewerRole === 'sender';
  const bannerFactionName = isSenderView
    ? (target.name || 'Unknown Faction')
    : (sender.name || 'Unknown Faction');
  const senderName = sender.name || 'Unknown Faction';
  const targetName = target.name || 'Unknown Faction';
  const termSegments = buildPeaceTermsSegments(activeAgreement);

  return (
    <div
      className="herald-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="peace-herald-title"
      aria-describedby="peace-herald-body"
    >
      <div className={`herald-modal is-peace${isSenderView ? ' is-sender' : ' is-global'}`}>
        <div className="herald-pattern-layer" aria-hidden="true" />
        <div className="herald-header">
          <HeraldicShield
            faction={sender}
            variant="peace"
            side="left"
            ariaLabel={t`Peace sender faction flag: ${senderName}`}
          />
          <div className="herald-ribbon">
            <span className="herald-ribbon-kicker">{t`Herald from`}</span>
            <h2 id="peace-herald-title" className="herald-ribbon-title">
              {bannerFactionName}
            </h2>
          </div>
          <HeraldicShield
            faction={target}
            variant="peace"
            side="right"
            ariaLabel={t`Peace target faction flag: ${targetName}`}
          />
        </div>

        <div className="herald-body" id="peace-herald-body">
          {isSenderView ? (
            <div className="herald-stacked-headline">
              <p>{t`My King, ${targetName}`}</p>
              <p>{t`accepted`}</p>
              <p>{t`our generous`}</p>
              <p>{t`peace offer.`}</p>
            </div>
          ) : (
            <div className="herald-stacked-headline">
              <p>{t`My Duke, ${senderName}`}</p>
              <p>{t`accepted peace`}</p>
              <p>{t`with their former enemies`}</p>
              <p className="herald-emphasis-name">{targetName}</p>
            </div>
          )}

          <p className="herald-terms-copy">
            <strong>{isSenderView ? `${t`Terms`}: ` : `${t`on the following terms`}: `}</strong>
            {termSegments.map((seg, idx) => (
              <span key={idx} className={`herald-seg-${seg.tone}`}>
                {seg.text}
              </span>
            ))}
          </p>
        </div>

        <div className={`herald-footer${isSenderView ? ' is-dual' : ''}`}>
          {isSenderView && (
            <button
              type="button"
              className="herald-btn"
              onClick={handleGoTo}
            >
              <span>{t`Go to`}</span>
            </button>
          )}
          <button
            type="button"
            className="herald-btn"
            onClick={dismissCurrent}
          >
            <span>{remainingCount > 0 ? t`Fine! (${remainingCount} more)` : t`Fine!`}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default memo(PeaceAgreementPopup);
