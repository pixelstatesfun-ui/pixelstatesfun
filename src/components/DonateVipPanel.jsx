/*
 * Donate / Support PixelStates VIP Memberships & Patreon Auto-Sync Panel.
 * Mounted inside UserArea under the "Donate" ("Bağış Yap") tab.
 */

import { useState, useEffect, useCallback, useRef } from 'preact/hooks';
import { memo } from 'preact/compat';
import { t } from 'ttag';
import { useDispatch, useSelector } from '../store/react-redux/index.js';

import { api } from '../utils/utag.js';
import { fetchMe } from '../store/actions/thunks.js';
import { PATREON_CREATOR_URL } from '../utils/patreonConstants.js';

function getVipTierLabel(tier) {
  if (tier >= 3) return 'EmperorVIP';
  if (tier === 2) return 'KingVIP';
  if (tier === 1) return 'PrinceVIP';
  return t`None`;
}

function getPatronStatusLabel(status) {
  switch (status) {
    case 'active_patron':
      return t`Active Membership`;
    case 'declined_patron':
      return t`Payment Declined`;
    case 'former_patron':
      return t`Membership Ended`;
    case 'token_revoked':
      return t`Patreon Access Revoked`;
    default:
      return t`No Active VIP Membership`;
  }
}

function formatDateShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return d.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

const DonateVipPanel = () => {
  const dispatch = useDispatch();
  const currentVipTier = useSelector((state) => Number(state.user.vipTier || 0));

  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const popupRef = useRef(null);
  const pollTimerRef = useRef(null);

  const stopPopupPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const loadPatreonStatus = useCallback(async ({ refreshMe = false } = {}) => {
    try {
      const res = await fetch(api`/api/factions/patreon/status`, {
        credentials: 'include',
      });
      if (!res.ok) {
        setLoading(false);
        return;
      }
      const data = await res.json();
      setStatus(data);
      if (refreshMe) {
        dispatch(fetchMe());
      }
    } catch {
      // Non-fatal fallback
    } finally {
      setLoading(false);
    }
  }, [dispatch]);

  useEffect(() => {
    void loadPatreonStatus();
    return () => {
      stopPopupPolling();
    };
  }, [loadPatreonStatus, stopPopupPolling]);

  useEffect(() => {
    const onMessage = (event) => {
      if (event.origin !== window.location.origin) {
        return;
      }
      if (popupRef.current && event.source && event.source !== popupRef.current) {
        return;
      }
      const msg = event.data;
      if (!msg || typeof msg !== 'object' || msg.provider !== 'patreon') {
        return;
      }
      stopPopupPolling();
      popupRef.current = null;
      setBusy(false);

      if (msg.type === 'OAUTH_AUTH_SUCCESS') {
        setError('');
        setNotice(t`Patreon account connected! Your VIP status has been synchronized.`);
        void loadPatreonStatus({ refreshMe: true });
      } else if (msg.type === 'OAUTH_AUTH_ERROR') {
        setNotice('');
        setError(msg.error || t`Patreon connection could not be completed.`);
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
    };
  }, [loadPatreonStatus, stopPopupPolling]);

  const handleConnectPatreon = useCallback(async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(api`/api/factions/patreon/auth/url`, {
        credentials: 'include',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.url) {
        setError(json.error || t`Patreon linking is not available right now.`);
        setBusy(false);
        return;
      }

      const width = 560;
      const height = 700;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
      const popup = window.open(
        json.url,
        'pixelstates_patreon_oauth',
        `width=${width},height=${height},left=${left},top=${top},noopener=no`,
      );
      if (!popup) {
        setError(t`Popup was blocked by your browser. Please allow popups and try again.`);
        setBusy(false);
        return;
      }

      popupRef.current = popup;
      stopPopupPolling();
      pollTimerRef.current = setInterval(() => {
        if (!popupRef.current || popupRef.current.closed) {
          stopPopupPolling();
          popupRef.current = null;
          setBusy(false);
          void loadPatreonStatus({ refreshMe: true });
        }
      }, 500);
    } catch {
      setError(t`Failed to start Patreon connection.`);
      setBusy(false);
    }
  }, [loadPatreonStatus, stopPopupPolling]);

  const handleSyncPatreon = useCallback(async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(api`/api/factions/patreon/sync`, {
        method: 'POST',
        credentials: 'include',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || t`Could not synchronize Patreon membership.`);
        return;
      }
      setStatus((prev) => ({
        ...(prev || {}),
        linked: json.linked,
        link: json.link,
        vip: json.vip,
      }));
      dispatch(fetchMe());
      const syncedTier = Number(json.link?.resolvedVipTier || 0);
      const tierLabel = getVipTierLabel(syncedTier);
      setNotice(
        syncedTier > 0
          ? t`Synced successfully! Active tier: ${tierLabel}`
          : t`Synced successfully. No active Patreon VIP tier found.`,
      );
    } catch {
      setError(t`Network error while syncing Patreon status.`);
    } finally {
      setBusy(false);
    }
  }, [dispatch]);

  const handleUnlinkPatreon = useCallback(async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(api`/api/factions/patreon/unlink`, {
        method: 'POST',
        credentials: 'include',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || t`Failed to disconnect Patreon account.`);
        return;
      }
      setConfirmUnlink(false);
      setStatus((prev) => ({
        ...(prev || {}),
        linked: false,
        link: null,
        vip: json.vip,
      }));
      dispatch(fetchMe());
      setNotice(t`Patreon account disconnected and Patreon VIP removed.`);
    } catch {
      setError(t`Network error while disconnecting Patreon.`);
    } finally {
      setBusy(false);
    }
  }, [dispatch]);

  const patreonUrl = status?.patreonUrl || PATREON_CREATOR_URL;
  const effectiveVipTier = Number(status?.vip?.tier ?? currentVipTier ?? 0);
  const isLinked = Boolean(status?.linked && status?.link);
  const isConfigured = status?.configured !== false;

  const tierCards = [
    {
      tier: 1,
      key: 'prince',
      name: 'PrinceVIP',
      subtitle: t`Monthly Supporter`,
      perks: [
        t`50% pixel cooldown during Void (95% outside Void)`,
        t`6-minute pixel stack capacity`,
        t`8 VIP profile banner presets`,
        t`Avatar glow effects (Silver, Gold, Aurora) & custom nickname color`,
        t`Prince badge in Chat and Profile`,
      ],
    },
    {
      tier: 2,
      key: 'king',
      name: 'KingVIP',
      subtitle: t`Popular Monthly Tier`,
      featured: true,
      perks: [
        t`45% pixel cooldown during Void (90% outside Void)`,
        t`9-minute pixel stack capacity`,
        t`Expanded brush size up to 7×7`,
        t`Higher faction member limit (up to 200 members)`,
        t`All PrinceVIP perks + King badge in Chat and Profile`,
      ],
    },
    {
      tier: 3,
      key: 'emperor',
      name: 'EmperorVIP',
      subtitle: t`Ultimate Monthly Tier`,
      perks: [
        t`40% pixel cooldown during Void (80% outside Void)`,
        t`15-minute pixel stack capacity`,
        t`Maximum VIP brush size up to 10×10`,
        t`Custom uploaded profile banner (1200×300) & 4 exclusive Emperor presets`,
        t`Custom 2-color gradient nickname, Emperor crown badge & 200-member faction cap`,
      ],
    },
  ];

  return (
    <div className="ps-donate">
      <div className="ps-donate-header">
        <div>
          <h3 className="ps-donate-title">{t`Support PixelStates`}</h3>
          <p className="ps-donate-lead">
            {t`Choose a monthly VIP membership on Patreon to unlock faster pixel cooldowns, larger brushes, and exclusive profile customization.`}
          </p>
        </div>
        <a
          className="ps-patreon-cta"
          href={patreonUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t`Open PixelStates Patreon`} ↗
        </a>
      </div>

      {/* 3 VIP Tier Cards */}
      <div className="ps-tier-grid">
        {tierCards.map((card) => {
          const isCurrent = effectiveVipTier === card.tier;
          const tierName = card.name;
          return (
            <article
              key={card.key}
              className={`ps-tier-card tier-${card.key}${
                card.featured ? ' is-featured' : ''
              }${isCurrent ? ' is-active' : ''}`}
            >
              <div className="ps-tier-head">
                <div>
                  <h4 className="ps-tier-name">{tierName}</h4>
                  <span className="ps-tier-sub">{card.subtitle}</span>
                </div>
                <span className="ps-tier-billing">{t`Monthly`}</span>
              </div>

              <ul className="ps-tier-perks">
                {card.perks.map((perk) => (
                  <li key={perk}>{perk}</li>
                ))}
              </ul>

              <div className="ps-tier-foot">
                {isCurrent ? (
                  <span className="ps-tier-current-label">
                    ✓ {t`Active on Your Account`}
                  </span>
                ) : (
                  <a
                    className={`ps-tier-select-btn tier-${card.key}`}
                    href={patreonUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t`Subscribe to ${tierName}`} ↗
                  </a>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Patreon Account Linking & Auto-Sync Card */}
      <div className="ps-patreon-sync-box">
        <div className="ps-patreon-sync-head">
          <div>
            <h4 className="ps-patreon-sync-title">{t`Patreon Account & Automatic VIP`}</h4>
            <p className="ps-patreon-sync-desc">
              {t`Link your Patreon account so your PrinceVIP, KingVIP, or EmperorVIP membership activates automatically — and automatically ends when your Patreon membership expires.`}
            </p>
          </div>
          {effectiveVipTier > 0 && (
            <div className="ps-current-vip-summary">
              <span>{t`Current VIP`}</span>
              <strong>{getVipTierLabel(effectiveVipTier)}</strong>
            </div>
          )}
        </div>

        {error && (
          <p className="ps-showcase-msg ps-showcase-msg-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="ps-showcase-msg ps-showcase-msg-ok" role="status">
            {notice}
          </p>
        )}

        {loading ? (
          <p className="ps-empty-note">{t`Checking Patreon connection...`}</p>
        ) : isLinked ? (
          <div className="ps-patreon-linked">
            <div className="ps-patreon-meta-grid">
              <div className="ps-patreon-meta-item">
                <span>{t`Patreon Account`}</span>
                <strong>{status.link.patreonName || `#${status.link.patreonUserId}`}</strong>
              </div>
              <div className="ps-patreon-meta-item">
                <span>{t`Membership Status`}</span>
                <strong>{getPatronStatusLabel(status.link.patronStatus)}</strong>
              </div>
              <div className="ps-patreon-meta-item">
                <span>{t`Detected VIP Tier`}</span>
                <strong>
                  {status.link.resolvedVipTier > 0
                    ? getVipTierLabel(status.link.resolvedVipTier)
                    : t`None`}
                </strong>
              </div>
              {status.link.nextChargeDate && (
                <div className="ps-patreon-meta-item">
                  <span>{t`Next Billing Date`}</span>
                  <strong>{formatDateShort(status.link.nextChargeDate)}</strong>
                </div>
              )}
            </div>

            <div className="ps-patreon-actions">
              <button
                type="button"
                className="ps-btn-primary"
                disabled={busy}
                onClick={handleSyncPatreon}
              >
                {busy ? t`Syncing...` : t`Sync Membership Now`}
              </button>

              {confirmUnlink ? (
                <div className="ps-confirm-inline">
                  <span>{t`Disconnect Patreon and remove Patreon VIP?`}</span>
                  <button
                    type="button"
                    className="ps-btn-danger"
                    disabled={busy}
                    onClick={handleUnlinkPatreon}
                  >
                    {t`Confirm Disconnect`}
                  </button>
                  <button
                    type="button"
                    className="ps-btn-secondary"
                    disabled={busy}
                    onClick={() => setConfirmUnlink(false)}
                  >
                    {t`Cancel`}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="ps-btn-secondary"
                  disabled={busy}
                  onClick={() => setConfirmUnlink(true)}
                >
                  {t`Disconnect Patreon`}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="ps-patreon-unlinked">
            <div className="ps-patreon-steps">
              <span>1. {t`Subscribe to PrinceVIP, KingVIP, or EmperorVIP on Patreon`}</span>
              <span>2. {t`Connect your Patreon account below to activate VIP immediately`}</span>
            </div>
            <div className="ps-patreon-actions">
              <button
                type="button"
                className="ps-btn-patreon-connect"
                disabled={busy || !isConfigured}
                onClick={handleConnectPatreon}
              >
                {busy ? t`Connecting...` : t`Connect Patreon Account`}
              </button>
              {!isConfigured && (
                <span className="ps-empty-note">
                  {t`Patreon automatic linking is awaiting server configuration.`}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default memo(DonateVipPanel);
