/*
 * Announcements Window (opened from Main Menu -> Announcements).
 * Everyone can read active announcements; only admins see the Manage tab.
 */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { memo } from 'preact/compat';
import { t } from 'ttag';

import { useSelector } from '../../store/react-redux/index.js';
import { api } from '../../utils/utag.js';
import {
  canManageAnnouncements,
  filterActiveAnnouncements,
} from '../../utils/announcementRules.js';
import AnnouncementCard from '../AnnouncementCard.jsx';
import AnnouncementTools from '../AnnouncementTools.jsx';

function Announcements() {
  const userlvl = useSelector((state) => state.user.userlvl);
  const isAdmin = canManageAnnouncements(userlvl);

  const [tab, setTab] = useState('view');
  const [announcements, setAnnouncements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadActive = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(api`/api/factions/announcements`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || t`Failed to load announcements.`);
      }
      setAnnouncements(filterActiveAnnouncements(data?.announcements || []));
    } catch (err) {
      setError(err?.message || t`Failed to load announcements.`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadActive();
  }, [loadActive]);

  useEffect(() => {
    if (!isAdmin && tab !== 'view') {
      setTab('view');
    }
  }, [isAdmin, tab]);

  return (
    <div className="content announcements-window">
      {isAdmin && (
        <nav className="userarea-tabs announcements-window-tabs" aria-label={t`Announcements sections`}>
          <button
            type="button"
            className={`userarea-tab${tab === 'view' ? ' active' : ''}`}
            aria-pressed={tab === 'view'}
            onClick={() => setTab('view')}
          >
            {t`Announcements`}
          </button>
          <button
            type="button"
            className={`userarea-tab${tab === 'manage' ? ' active' : ''}`}
            aria-pressed={tab === 'manage'}
            onClick={() => setTab('manage')}
          >
            {t`Manage (Admin)`}
          </button>
        </nav>
      )}

      {tab === 'manage' && isAdmin ? (
        <AnnouncementTools onChanged={loadActive} />
      ) : (
        <div className="announcements-window-feed">
          <div className="announcements-window-feed-head">
            <h3>{t`Announcements`}</h3>
            <button
              type="button"
              className="announcements-btn-secondary"
              onClick={loadActive}
              disabled={loading}
            >
              {t`Refresh`}
            </button>
          </div>

          {error && (
            <div className="announcements-alert is-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div className="announcements-empty-state">
              {t`Loading announcements...`}
            </div>
          ) : announcements.length === 0 ? (
            <div className="announcements-empty-state">
              {t`There are currently no active announcements.`}
            </div>
          ) : (
            <div className="announcements-card-list">
              {announcements.map((item) => (
                <AnnouncementCard key={item.id} announcement={item} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default memo(Announcements);
