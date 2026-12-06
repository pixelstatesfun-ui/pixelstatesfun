import { useCallback, useEffect, useState } from 'preact/hooks';
import { useSelector } from '../../store/react-redux/index.js';
import { t } from 'ttag';
import { api, cdn } from '../../utils/utag.js';
import { getUrlsFromMediaIdAndName } from '../../utils/media/utils.js';
import FactionProfilePanel from './FactionProfilePanel.jsx';

const PAGE_SIZE = 50;

async function requestJson(route, options = {}) {
  const response = await fetch(api`${route}`, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || t`Request failed.`);
  return result;
}

function imageUrl(id) {
  if (!id) return null;
  if (id.startsWith('/')) return cdn`${id}`;
  const [url] = getUrlsFromMediaIdAndName(id, 'avatar');
  return url ? cdn`${url}` : null;
}

function FactionAvatar({ value, large = false }) {
  const url = imageUrl(value);
  return url ? (
    <img
      className={`faction-profile-avatar${large ? ' large' : ''}`}
      src={url}
      alt=""
    />
  ) : (
    <div className={`faction-profile-avatar faction-profile-avatar-empty${large ? ' large' : ''}`}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Zm0 2.3L6 8.7v6.6l6 3.4 6-3.4V8.7l-6-3.4Z" />
      </svg>
    </div>
  );
}

const FactionBrowser = ({ initialFactionId = null, onClearInitialFaction = null }) => {
  const [factions, setFactions] = useState([]);
  const [search, setSearch] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [offset, setOffset] = useState(0);
  const [selectedFactionId, setSelectedFactionId] = useState(initialFactionId);
  const [myFaction, setMyFaction] = useState(null);
  const [submittedApplications, setSubmittedApplications] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const userId = useSelector((state) => state.user.id);

  useEffect(() => {
    if (initialFactionId) {
      setSelectedFactionId(initialFactionId);
    }
  }, [initialFactionId]);

  useEffect(() => {
    if (!userId) return;
    requestJson('/api/factions/mine')
      .then((result) => setMyFaction(result.factions?.[0] || null))
      .catch(() => setMyFaction(null));
  }, [userId]);

  const loadList = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(offset),
        search,
        open: openOnly ? 'true' : 'false',
      });
      const result = await requestJson(`/api/factions/list?${params}`);
      setFactions(result.factions || []);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  }, [offset, search, openOnly]);

  useEffect(() => {
    const timeout = setTimeout(loadList, 200);
    return () => clearTimeout(timeout);
  }, [loadList]);

  const submitApplication = useCallback(async (faction) => {
    setBusy(true);
    setError('');
    try {
      if (faction.openJoin) {
        await requestJson('/api/factions/join', {
          method: 'POST',
          body: JSON.stringify({ factionId: faction.id }),
        });
        setMyFaction(faction);
        window.dispatchEvent(new Event('factionmembershipchange'));
        setError(t`You joined the faction.`);
      } else {
        await requestJson('/api/factions/apply', {
          method: 'POST',
          body: JSON.stringify({ factionId: faction.id, message: '' }),
        });
        setSubmittedApplications((current) => ({
          ...current,
          [faction.id]: true,
        }));
        setError(t`Application submitted. The faction admins have been notified.`);
      }
    } catch (requestError) {
      setError(requestError.message);
    }
    setBusy(false);
  }, []);

  if (selectedFactionId) {
    return (
      <FactionProfilePanel
        factionId={selectedFactionId}
        backLabel={t`Back to list`}
        onBack={() => {
          setSelectedFactionId(null);
          if (onClearInitialFaction) onClearInitialFaction();
        }}
      />
    );
  }

  return (
    <section className="faction-browser">
      <div className="faction-directory-controls">
        <input
          type="search"
          value={search}
          onInput={(event) => {
            setOffset(0);
            setSearch(event.currentTarget.value);
          }}
          placeholder={t`Search by name or tag`}
          aria-label={t`Search factions`}
        />
        <label>
          <input
            type="checkbox"
            checked={openOnly}
            onChange={(event) => {
              setOffset(0);
              setOpenOnly(event.currentTarget.checked);
            }}
          />
          {t`Open only`}
        </label>
      </div>
      {error && <p className="faction-browser-message" role="alert">{error}</p>}
      <div className="faction-directory-list">
        {factions.map((faction) => (
          <article className="faction-directory-card" key={faction.id}>
            <FactionAvatar value={faction.flag} />
            <div className="faction-directory-copy">
              <button
                type="button"
                className="faction-directory-name"
                onClick={() => setSelectedFactionId(faction.id)}
              >{faction.name}</button>
              {faction.rankTitle && (
                <> <span className="faction-badge">{faction.rankTitle}</span></>
              )}
              <span className="faction-directory-tag">[{faction.tag}]</span>
              <p>{faction.isPrivate ? t`Private faction` : (faction.description || t`No description yet.`)}</p>
              <small>{t`Members`}: {faction.members}</small>
            </div>
            <div className="faction-directory-action">
              {!faction.isPrivate && userId && !myFaction && (
                <button
                  type="button"
                  disabled={busy || submittedApplications[faction.id]}
                  onClick={() => submitApplication(faction)}
                >
                  {submittedApplications[faction.id]
                    ? t`Application sent`
                    : faction.openJoin ? t`Join` : t`Apply`}
                </button>
              )}
              {faction.isPrivate && <span>{t`Private`}</span>}
            </div>
          </article>
        ))}
        {!factions.length && <p className="faction-empty">{t`No factions found.`}</p>}
      </div>
      <div className="faction-directory-pagination">
        <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
          {t`Prev`}
        </button>
        <span>{Math.floor(offset / PAGE_SIZE) + 1}</span>
        <button type="button" disabled={factions.length < PAGE_SIZE} onClick={() => setOffset(offset + PAGE_SIZE)}>
          {t`Next`}
        </button>
      </div>
    </section>
  );
};

export default FactionBrowser;
