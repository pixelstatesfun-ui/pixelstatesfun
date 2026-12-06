/*
 * Modern, theme-native Faction Statistics leaderboard.
 * Replaces the legacy Excel-style HTML table with a podium + ranked card list
 * featuring proportional dominance bars, All-Time / Today switching,
 * Union/Coalition expandable rosters, search, and direct links into the
 * exact same Faction List profile menu (FactionProfilePanel).
 */
/* eslint-disable max-len */

import { useCallback, useEffect, useMemo, useState } from 'preact/hooks';
import { t } from 'ttag';
import { api, cdn } from '../../utils/utag.js';
import { getUrlsFromMediaIdAndName } from '../../utils/media/utils.js';
import { numberToStringFull } from '../../core/utils.js';
import {
  normalizeFactionLeaderboard,
  buildLeaderboardView,
  resolveFactionProfileTarget,
} from '../../utils/factionLeaderboard.js';
import FactionProfilePanel from './FactionProfilePanel.jsx';

function resolveEmblemUrl(avatarId) {
  if (!avatarId) return null;
  const raw = String(avatarId);
  if (raw.startsWith('/') || raw.startsWith('http')) return cdn`${raw}`;
  const [url] = getUrlsFromMediaIdAndName(raw, 'avatar');
  return url ? cdn`${url}` : null;
}

function getFallbackMonogram(entry) {
  const source = entry.tag || entry.displayName || entry.name || '?';
  return String(source).replace(/[^a-zA-Z0-9\u00C0-\u024F]/g, '').slice(0, 3).toUpperCase() || '?';
}

function getKindCaption(entry) {
  if (entry.type === 'alliance') {
    return entry.allianceType === 'union' ? t`Union` : t`Coalition`;
  }
  return entry.rankTitle || t`Faction`;
}

const EMBLEM_PIXEL_SIZES = {
  lg: 40,
  md: 36,
  sm: 34,
};

const Emblem = ({ entry, size = 'md' }) => {
  const src = resolveEmblemUrl(entry.avatarId);
  const [failedSrc, setFailedSrc] = useState(null);
  const monogram = getFallbackMonogram(entry);
  const pixelSize = EMBLEM_PIXEL_SIZES[size] || 36;
  const cls = `fstats-emblem fstats-emblem-${size}${entry.type === 'alliance' ? ' fstats-emblem-alliance' : ''}`;
  if (src && failedSrc !== src) {
    return (
      <img
        className={cls}
        src={src}
        width={pixelSize}
        height={pixelSize}
        alt=""
        loading="lazy"
        onError={() => setFailedSrc(src)}
      />
    );
  }
  return (
    <span className={`${cls} fstats-emblem-fallback`} aria-hidden="true">
      {monogram}
    </span>
  );
};

const AllianceMembersDrawer = ({ entry, onSelectMember }) => {
  const heading = entry.allianceType === 'union'
    ? t`Union Members`
    : t`Coalition Members`;
  return (
    <div className="fstats-roster">
      <div className="fstats-roster-label">{heading}</div>
      {entry.members.length > 0 ? (
        <div className="fstats-roster-list">
          {entry.members.map((member) => (
            <button
              key={`${entry.key}-m-${member.id || member.name}`}
              type="button"
              className="fstats-roster-btn"
              onClick={() => onSelectMember(member)}
            >
              {member.tag ? `[${member.tag}] ` : ''}{member.displayName || member.name}
            </button>
          ))}
        </div>
      ) : (
        <p className="fstats-roster-empty">{t`No member factions listed.`}</p>
      )}
    </div>
  );
};

const FactionStatisticsView = ({
  factionRanking = null,
  dailyFactionRanking = null,
}) => {
  const [mode, setMode] = useState('overall');
  const [kindFilter, setKindFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [apiRankings, setApiRankings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedKey, setExpandedKey] = useState(null);
  const [selectedTarget, setSelectedTarget] = useState(null);

  const loadRankings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(api`/api/factions/rankings`, { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || t`Failed to load faction rankings.`);
      }
      setApiRankings({
        overall: Array.isArray(data?.overall) ? data.overall : [],
        daily: Array.isArray(data?.daily) ? data.daily : [],
      });
    } catch (err) {
      setError(err.message || t`Failed to load faction rankings.`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRankings();
  }, [loadRankings]);

  const rawEntries = useMemo(() => {
    const apiList = mode === 'daily'
      ? apiRankings?.daily
      : apiRankings?.overall;
    const fallbackTable = mode === 'daily'
      ? (dailyFactionRanking || factionRanking)
      : factionRanking;
    return normalizeFactionLeaderboard(apiList, fallbackTable);
  }, [apiRankings, dailyFactionRanking, factionRanking, mode]);

  const view = useMemo(() => buildLeaderboardView(rawEntries, {
    mode,
    query: search,
    kindFilter,
  }), [rawEntries, mode, search, kindFilter]);

  const openProfile = useCallback((entity) => {
    const target = resolveFactionProfileTarget(entity);
    if (!target) return;
    setSelectedTarget(target);
  }, []);

  const handleEntryActivate = useCallback((entry) => {
    if (entry.type === 'alliance') {
      setExpandedKey((cur) => (cur === entry.key ? null : entry.key));
      return;
    }
    openProfile(entry);
  }, [openProfile]);

  if (selectedTarget) {
    return (
      <FactionProfilePanel
        factionId={selectedTarget.factionId}
        factionName={selectedTarget.factionName}
        onBack={() => setSelectedTarget(null)}
        backLabel={t`Back to Faction Statistics`}
      />
    );
  }

  const secondaryMetricLabel = mode === 'daily' ? t`All-Time` : t`Today`;

  return (
    <section className="fstats-panel" aria-label={t`Faction Statistics`}>
      <div className="fstats-header">
        <div className="fstats-header-copy">
          <h3 className="fstats-title">
            {mode === 'daily' ? t`Top Factions Today` : t`Top Factions by Total Pixels`}
          </h3>
          <p className="fstats-summary">
            <span>{view.totalCount.toLocaleString()} {t`ranked`}</span>
            <span aria-hidden="true">·</span>
            <span>{numberToStringFull(view.totalCombinedPixels)} {t`total pixels`}</span>
          </p>
        </div>
        <button
          type="button"
          className="fstats-refresh-btn"
          onClick={loadRankings}
          disabled={loading}
        >
          {loading ? t`Refreshing...` : t`Refresh`}
        </button>
      </div>

      <div className="fstats-toolbar">
        <div className="fstats-segmented" role="group" aria-label={t`Ranking timeframe`}>
          <button
            type="button"
            className={mode === 'overall' ? 'active' : ''}
            aria-pressed={mode === 'overall'}
            onClick={() => setMode('overall')}
          >
            {t`All-Time`}
          </button>
          <button
            type="button"
            className={mode === 'daily' ? 'active' : ''}
            aria-pressed={mode === 'daily'}
            onClick={() => setMode('daily')}
          >
            {t`Today`}
          </button>
        </div>

        <div className="fstats-segmented" role="group" aria-label={t`Filter entity type`}>
          <button
            type="button"
            className={kindFilter === 'all' ? 'active' : ''}
            aria-pressed={kindFilter === 'all'}
            onClick={() => setKindFilter('all')}
          >
            {t`All`}
          </button>
          <button
            type="button"
            className={kindFilter === 'faction' ? 'active' : ''}
            aria-pressed={kindFilter === 'faction'}
            onClick={() => setKindFilter('faction')}
          >
            {t`Factions`}
          </button>
          <button
            type="button"
            className={kindFilter === 'alliance' ? 'active' : ''}
            aria-pressed={kindFilter === 'alliance'}
            onClick={() => setKindFilter('alliance')}
          >
            {t`Unions & Coalitions`}
          </button>
        </div>

        <input
          type="search"
          className="fstats-search"
          aria-label={t`Search faction, tag, or member`}
          placeholder={t`Search faction, tag, or member...`}
          value={search}
          onInput={(e) => setSearch(e.currentTarget.value)}
        />
      </div>

      {error && view.items.length === 0 && (
        <p className="errormessage" role="alert">{error}</p>
      )}

      {loading && view.items.length === 0 && (
        <div className="fstats-loading-box" role="status">
          {t`Loading faction leaderboard...`}
        </div>
      )}

      {!loading && view.items.length === 0 && (
        <p className="fstats-empty">
          {search.trim()
            ? t`No factions match your search.`
            : t`No faction statistics available yet.`}
        </p>
      )}

      {view.podium.length > 0 && (
        <div className="fstats-podium" aria-label={t`Top 3 Factions`}>
          {view.podium.map((entry) => {
            const isAlliance = entry.type === 'alliance';
            const isExpanded = isAlliance && expandedKey === entry.key;
            const secondaryPixels = mode === 'daily' ? entry.totalPixels : entry.todayPixels;
            const medalClass = `fstats-podium-rank-${entry.displayRank}`;
            return (
              <div
                key={entry.key}
                className={`fstats-podium-card ${medalClass}${isExpanded ? ' is-expanded' : ''}`}
              >
                <button
                  type="button"
                  className="fstats-podium-trigger"
                  aria-expanded={isAlliance ? isExpanded : undefined}
                  onClick={() => handleEntryActivate(entry)}
                >
                  <div className="fstats-podium-top">
                    <span className={`fstats-rank-badge ${medalClass}`}>
                      #{entry.displayRank}
                    </span>
                    <span className="fstats-kind-caption">
                      {getKindCaption(entry)}
                      {isAlliance ? (isExpanded ? ' ▾' : ' ▸') : ''}
                    </span>
                  </div>

                  <div className="fstats-podium-identity">
                    <Emblem entry={entry} size="lg" />
                    <div className="fstats-podium-names">
                      <span
                        className="fstats-entry-name"
                        title={`${entry.tag ? `[${entry.tag}] ` : ''}${entry.displayName}`}
                      >
                        {entry.tag ? `[${entry.tag}] ` : ''}{entry.displayName}
                      </span>
                      <span className="fstats-entry-sub">
                        {isAlliance
                          ? `${entry.members.length || entry.memberCount} ${t`factions`}`
                          : (entry.memberCount > 0
                              ? `${entry.memberCount.toLocaleString()} ${t`members`}`
                              : t`View faction profile`)}
                      </span>
                    </div>
                  </div>

                  <div className="fstats-podium-metrics">
                    <div className="fstats-primary-stat">
                      {numberToStringFull(entry.activePixels)}
                      <span className="fstats-unit"> {t`px`}</span>
                    </div>
                    <div className="fstats-secondary-stat">
                      {secondaryMetricLabel}: {numberToStringFull(secondaryPixels)} {t`px`}
                    </div>
                  </div>
                </button>

                {isExpanded && (
                  <AllianceMembersDrawer entry={entry} onSelectMember={openProfile} />
                )}
              </div>
            );
          })}
        </div>
      )}

      {view.rest.length > 0 && (
        <ol className="fstats-list" start={view.podium.length > 0 ? 4 : 1}>
          {view.rest.map((entry) => {
            const isAlliance = entry.type === 'alliance';
            const isExpanded = isAlliance && expandedKey === entry.key;
            const secondaryPixels = mode === 'daily' ? entry.totalPixels : entry.todayPixels;
            return (
              <li
                key={entry.key}
                className={`fstats-row-item${isExpanded ? ' is-expanded' : ''}`}
              >
                <button
                  type="button"
                  className="fstats-row-trigger"
                  aria-expanded={isAlliance ? isExpanded : undefined}
                  onClick={() => handleEntryActivate(entry)}
                >
                  <span
                    className={`fstats-row-rank${
                      entry.displayRank <= 3 ? ` fstats-podium-rank-${entry.displayRank}` : ''
                    }`}
                  >
                    #{entry.displayRank}
                  </span>

                  <Emblem entry={entry} size="sm" />

                  <div className="fstats-row-main">
                    <div className="fstats-row-headline">
                      <span
                        className="fstats-entry-name"
                        title={`${entry.tag ? `[${entry.tag}] ` : ''}${entry.displayName}`}
                      >
                        {entry.tag ? `[${entry.tag}] ` : ''}{entry.displayName}
                      </span>
                      <span className="fstats-row-meta">
                        {getKindCaption(entry)}
                        {entry.memberCount > 0 && !isAlliance
                          ? ` · ${entry.memberCount.toLocaleString()} ${t`members`}`
                          : ''}
                        {isAlliance
                          ? ` · ${entry.members.length || entry.memberCount} ${t`factions`} ${isExpanded ? '▾' : '▸'}`
                          : ''}
                      </span>
                    </div>

                    <div className="fstats-bar-track" aria-hidden="true">
                      <div
                        className="fstats-bar-fill"
                        style={{ width: `${entry.barPercent}%` }}
                      />
                    </div>
                  </div>

                  <div className="fstats-row-numbers">
                    <span className="fstats-row-primary">
                      {numberToStringFull(entry.activePixels)} {t`px`}
                    </span>
                    <span className="fstats-row-secondary">
                      {secondaryMetricLabel}: {numberToStringFull(secondaryPixels)}
                    </span>
                  </div>
                </button>

                {isExpanded && (
                  <AllianceMembersDrawer entry={entry} onSelectMember={openProfile} />
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};

export default FactionStatisticsView;
