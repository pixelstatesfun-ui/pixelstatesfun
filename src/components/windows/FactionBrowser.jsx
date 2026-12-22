import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { useSelector } from '../../store/react-redux/index.js';
import { t } from 'ttag';
import { api, cdn } from '../../utils/utag.js';
import { getUrlsFromMediaIdAndName } from '../../utils/media/utils.js';
import {
  normalizeFactionListItem,
  resolveFactionDirectoryAction,
} from '../../utils/factionDirectory.js';
import {
  getCultureById,
  getCultureThemeStyle,
  getGovernmentById,
  getIdeologyById,
  getLocalizedFactionRankTitle,
} from '../../utils/factionGovernance.js';
import FactionGovernanceEmblem from '../FactionGovernanceEmblem.jsx';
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
      loading="lazy"
    />
  ) : (
    <div
      className={`faction-profile-avatar faction-profile-avatar-empty${
        large ? ' large' : ''
      }`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24">
        <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Zm0 2.3L6 8.7v6.6l6 3.4 6-3.4V8.7l-6-3.4Z" />
      </svg>
    </div>
  );
}

const FactionBrowser = ({
  initialFactionId = null,
  onClearInitialFaction = null,
}) => {
  const [factions, setFactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [offset, setOffset] = useState(0);
  const [selectedFactionId, setSelectedFactionId] = useState(initialFactionId);
  const [myFactions, setMyFactions] = useState([]);
  const [maxFactions, setMaxFactions] = useState(1);
  const [submittedApplications, setSubmittedApplications] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const userId = useSelector((state) => state.user.id);

  useEffect(() => {
    if (initialFactionId) {
      setSelectedFactionId(initialFactionId);
    }
  }, [initialFactionId]);

  const loadMyFactions = useCallback(() => {
    if (!userId) {
      setMyFactions([]);
      setMaxFactions(1);
      return;
    }
    requestJson('/api/factions/mine')
      .then((result) => {
        setMyFactions(Array.isArray(result.factions) ? result.factions : []);
        setMaxFactions(Math.max(1, Number(result.maxFactions) || 1));
      })
      .catch(() => {
        setMyFactions([]);
        setMaxFactions(1);
      });
  }, [userId]);

  useEffect(() => {
    loadMyFactions();
  }, [loadMyFactions]);

  useEffect(() => {
    window.addEventListener('factionmembershipchange', loadMyFactions);
    return () => window.removeEventListener('factionmembershipchange', loadMyFactions);
  }, [loadMyFactions]);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(offset),
        search,
        open: openOnly ? 'true' : 'false',
      });
      const result = await requestJson(`/api/factions/list?${params}`);
      setFactions(Array.isArray(result.factions) ? result.factions : []);
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [offset, search, openOnly]);

  useEffect(() => {
    const timeout = setTimeout(loadList, 180);
    return () => clearTimeout(timeout);
  }, [loadList]);

  const normalizedFactions = useMemo(
    () => factions.map(normalizeFactionListItem).filter(Boolean),
    [factions],
  );

  const submitApplication = useCallback(async (faction) => {
    setBusy(true);
    setError('');
    try {
      if (faction.openJoin) {
        await requestJson('/api/factions/join', {
          method: 'POST',
          body: JSON.stringify({ factionId: faction.id }),
        });
        setMyFactions((current) => (
          current.some((item) => Number(item.id) === Number(faction.id))
            ? current
            : [...current, faction]
        ));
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
        setError(
          t`Application submitted. The faction admins have been notified.`,
        );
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

  const pageNumber = Math.floor(offset / PAGE_SIZE) + 1;

  return (
    <section className="faction-browser faction-directory-panel">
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
        <label className="faction-directory-filter">
          <input
            type="checkbox"
            checked={openOnly}
            onChange={(event) => {
              setOffset(0);
              setOpenOnly(event.currentTarget.checked);
            }}
          />
          <span>{t`Open only`}</span>
        </label>
      </div>

      {error ? (
        <p className="faction-browser-message" role="alert">{error}</p>
      ) : null}

      <div className="faction-directory-list">
        {normalizedFactions.map((faction) => {
          const action = resolveFactionDirectoryAction(faction, {
            userId,
            myFactions,
            maxFactions,
            submittedApplications,
          });
          const culture = getCultureById(faction.culture);
          const ideology = getIdeologyById(faction.ideology);
          const government = getGovernmentById(faction.governmentType);
          const localizedRank = getLocalizedFactionRankTitle(
            culture.id,
            faction.rankCode,
            faction.rankTitle,
          );
          return (
            <article
              className="faction-directory-card fc-directory-themed-card"
              key={faction.id}
              data-faction-culture={culture.id}
              style={getCultureThemeStyle(culture.id)}
            >
              <button
                type="button"
                className="faction-directory-main"
                onClick={() => setSelectedFactionId(faction.id)}
              >
                <FactionAvatar value={faction.flag} />
                <div className="faction-directory-copy">
                  <div className="faction-directory-headline">
                    <span className="faction-directory-name">
                      {faction.name}
                    </span>
                    {faction.tag ? (
                      <span className="faction-directory-tag">
                        [{faction.tag}]
                      </span>
                    ) : null}
                    {localizedRank ? (
                      <span className="faction-badge fc-culture-rank-badge">{localizedRank}</span>
                    ) : null}
                    {faction.openJoin ? (
                      <span className="faction-directory-status is-open">
                        {t`Open`}
                      </span>
                    ) : null}
                  </div>
                  <div className="fc-directory-governance-meta">
                    <FactionGovernanceEmblem
                      emblemId={ideology.emblemId}
                      size={13}
                      color={ideology.accent}
                    />
                    <span>{culture.name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{ideology.name}</span>
                    <span aria-hidden="true">·</span>
                    <span>{government.name}</span>
                  </div>
                  <p className="faction-directory-desc">
                    {faction.isPrivate
                      ? t`Private faction`
                      : (faction.description || t`No description yet.`)}
                  </p>
                </div>
              </button>

              <div className="faction-directory-action">
                <div className="faction-directory-members">
                  <strong>{faction.members.toLocaleString()}</strong>
                  <span>{t`Members`}</span>
                </div>

                {(action.kind === 'join' || action.kind === 'apply'
                  || action.kind === 'applied') && (
                  <button
                    type="button"
                    className={`faction-directory-cta${
                      action.kind === 'join' ? ' is-primary' : ''
                    }`}
                    disabled={busy || action.disabled}
                    onClick={() => submitApplication(faction)}
                  >
                    {action.kind === 'applied'
                      ? t`Application sent`
                      : action.kind === 'join' ? t`Join` : t`Apply`}
                  </button>
                )}

                {action.kind === 'member' ? (
                  <button
                    type="button"
                    className="faction-directory-cta is-member"
                    onClick={() => setSelectedFactionId(faction.id)}
                  >
                    {t`Your Faction`}
                  </button>
                ) : null}

                {action.kind === 'view' ? (
                  <button
                    type="button"
                    className="faction-directory-cta is-view"
                    onClick={() => setSelectedFactionId(faction.id)}
                  >
                    {t`View`}
                  </button>
                ) : null}

                {action.kind === 'private' ? (
                  <span className="faction-directory-private-label">
                    {t`Private`}
                  </span>
                ) : null}
              </div>
            </article>
          );
        })}

        {loading && !normalizedFactions.length ? (
          <p className="faction-empty" role="status">{t`Loading factions...`}</p>
        ) : null}

        {!loading && !normalizedFactions.length ? (
          <p className="faction-empty">{t`No factions found.`}</p>
        ) : null}
      </div>

      <div className="faction-directory-pagination">
        <button
          type="button"
          disabled={offset === 0}
          onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
        >
          {t`Prev`}
        </button>
        <span className="faction-directory-page">{pageNumber}</span>
        <button
          type="button"
          disabled={factions.length < PAGE_SIZE}
          onClick={() => setOffset(offset + PAGE_SIZE)}
        >
          {t`Next`}
        </button>
      </div>
    </section>
  );
};

export default FactionBrowser;
