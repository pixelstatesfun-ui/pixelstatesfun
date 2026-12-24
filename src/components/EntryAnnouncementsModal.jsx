/*
 * Game Entry Announcements Modal.
 * Automatically displays active staff announcements when entering the game,
 * unless the user already dismissed the current announcement set.
 */

import { useEffect, useState, useCallback, useRef } from 'preact/hooks';
import { memo } from 'preact/compat';
import { t } from 'ttag';

import { useDispatch, useSelector } from '../store/react-redux/index.js';
import { openWindow } from '../store/actions/windows.js';
import { api } from '../utils/utag.js';
import {
  ANNOUNCEMENT_DISMISSED_STORAGE_KEY,
  canManageAnnouncements,
  computeAnnouncementsSignature,
  filterActiveAnnouncements,
  shouldAutoShowAnnouncements,
} from '../utils/announcementRules.js';
import AnnouncementCard from './AnnouncementCard.jsx';

function readDismissedSignature() {
  try {
    return window.localStorage.getItem(ANNOUNCEMENT_DISMISSED_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveDismissedSignature(signature) {
  try {
    if (signature) {
      window.localStorage.setItem(ANNOUNCEMENT_DISMISSED_STORAGE_KEY, signature);
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function isAutostartBypassEnabled() {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') === '1';
  } catch {
    return false;
  }
}

function EntryAnnouncementsModal() {
  const dispatch = useDispatch();
  const userlvl = useSelector((state) => state.user.userlvl);
  const isStaff = canManageAnnouncements(userlvl);

  const [announcements, setAnnouncements] = useState([]);
  const [open, setOpen] = useState(false);
  const [isPreview, setIsPreview] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(true);
  const fetchedRef = useRef(false);

  const fetchActiveAnnouncements = useCallback(async () => {
    const res = await fetch(api`/api/factions/announcements`, {
      credentials: 'include',
    });
    if (!res.ok) return [];
    const data = await res.json();
    return filterActiveAnnouncements(data?.announcements || []);
  }, []);

  useEffect(() => {
    if (fetchedRef.current) return undefined;
    fetchedRef.current = true;
    if (isAutostartBypassEnabled()) return undefined;

    let cancelled = false;
    fetchActiveAnnouncements()
      .then((active) => {
        if (cancelled || !active.length) return;
        const dismissedSig = readDismissedSignature();
        if (shouldAutoShowAnnouncements(active, dismissedSig)) {
          setAnnouncements(active);
          setIsPreview(false);
          setDontShowAgain(true);
          setOpen(true);
        }
      })
      .catch(() => {
        // Silently ignore transient startup network failures
      });
    return () => {
      cancelled = true;
    };
  }, [fetchActiveAnnouncements]);

  useEffect(() => {
    const handlePreview = async (evt) => {
      const provided = evt?.detail?.announcements;
      if (Array.isArray(provided)) {
        const active = filterActiveAnnouncements(provided);
        setAnnouncements(active);
        setIsPreview(true);
        setOpen(true);
        return;
      }
      try {
        const active = await fetchActiveAnnouncements();
        setAnnouncements(active);
        setIsPreview(true);
        setOpen(true);
      } catch {
        // Ignore preview fetch errors
      }
    };
    window.addEventListener('pixelstates:open-announcements-preview', handlePreview);
    return () => {
      window.removeEventListener('pixelstates:open-announcements-preview', handlePreview);
    };
  }, [fetchActiveAnnouncements]);

  const handleClose = useCallback(() => {
    if (!isPreview && dontShowAgain && announcements.length > 0) {
      const sig = computeAnnouncementsSignature(announcements);
      saveDismissedSignature(sig);
    }
    setOpen(false);
    setIsPreview(false);
  }, [announcements, dontShowAgain, isPreview]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (evt) => {
      if (evt.key === 'Escape') {
        if (document.querySelector('.announcement-lightbox-backdrop')) {
          return;
        }
        evt.stopPropagation();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, handleClose]);

  const handleOpenAdminManager = useCallback(() => {
    setOpen(false);
    setIsPreview(false);
    dispatch(openWindow(
      'MODTOOLS',
      false,
      t`Announcements`,
      { activeTab: 'Announcements' },
      false,
      true,
    ));
  }, [dispatch]);

  if (!open) return null;

  return (
    <div
      className="announcements-entry-backdrop"
      role="presentation"
      onClick={(evt) => {
        if (evt.target === evt.currentTarget) {
          handleClose();
        }
      }}
    >
      <div
        className="announcements-entry-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="entry-announcements-title"
      >
        <header className="announcements-entry-header">
          <div className="announcements-entry-heading">
            <span className="announcements-entry-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                <path d="M18 8a3 3 0 0 1 0 6v2a5 5 0 0 0 0-10v2zm-3-5.2L8.9 7H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h1.2l1.6 4.4A1 1 0 0 0 7.7 22h2a1 1 0 0 0 .95-1.32L9.4 17h-.5L15 21.2a1 1 0 0 0 1.56-.83V3.63A1 1 0 0 0 15 2.8z" />
              </svg>
            </span>
            <div>
              <h2 id="entry-announcements-title">{t`Announcements`}</h2>
              {isPreview && (
                <span className="announcements-preview-tag">{t`Admin Preview`}</span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="announcements-entry-close"
            onClick={handleClose}
            aria-label={t`Close announcements`}
          >
            ✕
          </button>
        </header>

        <div className="announcements-entry-body">
          {announcements.length > 0 ? (
            announcements.map((item) => (
              <AnnouncementCard key={item.id} announcement={item} />
            ))
          ) : (
            <div className="announcements-empty-state">
              {t`There are currently no active announcements.`}
            </div>
          )}
        </div>

        <footer className="announcements-entry-footer">
          {!isPreview ? (
            <label className="announcements-dismiss-label">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(evt) => setDontShowAgain(evt.currentTarget.checked)}
              />
              <span>{t`Don't show again until next announcement`}</span>
            </label>
          ) : (
            <span className="announcements-preview-hint">
              {t`Players see active announcements automatically when entering the game.`}
            </span>
          )}

          <div className="announcements-entry-actions">
            {isStaff && (
              <button
                type="button"
                className="announcements-btn-secondary"
                onClick={handleOpenAdminManager}
              >
                {t`Manage Announcements`}
              </button>
            )}
            <button
              type="button"
              className="announcements-btn-primary"
              onClick={handleClose}
            >
              {t`Continue to Game`}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

export default memo(EntryAnnouncementsModal);
