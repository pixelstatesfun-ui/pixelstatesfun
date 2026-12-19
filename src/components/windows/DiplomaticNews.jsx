/*
 * Public Diplomatic News feed displaying wars, treaties, NAPs,
 * unions, coalitions, and bilateral pact announcements.
 * Reuses native PixelStates faction classes and theme variables.
 */
/* eslint-disable max-len */

import { useCallback, useEffect, useState } from 'preact/hooks';
import { t } from 'ttag';
import { api, cdn } from '../../utils/utag.js';
import { getUrlsFromMediaIdAndName } from '../../utils/media/utils.js';
import FactionProfilePanel from './FactionProfilePanel.jsx';
import NapDetailsModal from './NapDetailsModal.jsx';
import { resolveFactionProfileTarget } from '../../utils/factionLeaderboard.js';
import { isNapDiplomaticNewsItem } from '../../utils/diplomacyRules.js';
import { formatInactivityRemaining } from '../../utils/warInactivityRules.js';

const NEWS_CATEGORIES = [
  ['all', t`All News`],
  ['active_wars', t`Active Wars`],
  ['war', t`Wars`],
  ['treaty', t`Treaties & NAPs`],
  ['union_coalition', t`Unions & Coalitions`],
  ['bilateral', t`Bilateral Pacts`],
];

const TYPE_META = {
  'war_declared': { label: t`War Declared`, tone: 'news-tone-war' },
  'war_ended': { label: t`War Ended`, tone: 'news-tone-war' },
  'peace_signed': { label: t`Peace Treaty`, tone: 'news-tone-treaty' },
  'nap_signed': { label: t`NAP Signed`, tone: 'news-tone-treaty' },
  'nap_proposed': { label: t`NAP Proposed`, tone: 'news-tone-treaty' },
  'nap_rejected': { label: t`NAP Rejected`, tone: 'news-tone-war' },
  'nap_terminated': { label: t`NAP Terminated`, tone: 'news-tone-war' },
  'union_formed': { label: t`Union Formed`, tone: 'news-tone-union' },
  'coalition_formed': { label: t`Coalition Formed`, tone: 'news-tone-coalition' },
  'coalition_dissolved': { label: t`Coalition Dissolved`, tone: 'news-tone-war' },
  'bilateral_formed': { label: t`Bilateral Pact`, tone: 'news-tone-bilateral' },
  'pact_severed': { label: t`Pact Severed`, tone: 'news-tone-war' },
};

function resolveFlagUrl(flag) {
  if (!flag) return null;
  const raw = String(flag);
  if (raw.startsWith('/') || raw.startsWith('http')) return cdn`${raw}`;
  const [url] = getUrlsFromMediaIdAndName(raw, 'avatar');
  return url ? cdn`${url}` : null;
}

function matchesCategory(item, category) {
  if (category === 'all') return true;
  if (category === 'war') {
    return item.type === 'war_declared'
      || item.type === 'war_ended'
      || item.type === 'coalition_dissolved'
      || item.type === 'pact_severed';
  }
  if (category === 'treaty') {
    return isNapDiplomaticNewsItem(item)
      || item.type === 'peace_signed';
  }
  if (category === 'union_coalition') {
    return item.type === 'union_formed' || item.type === 'coalition_formed' || item.type === 'coalition_dissolved';
  }
  if (category === 'bilateral') {
    return item.type === 'bilateral_formed' || item.type === 'pact_severed';
  }
  return true;
}

function formatNewsTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString();
}

const SideBadge = ({ side, align, onOpenFaction }) => {
  const flagSrc = resolveFlagUrl(side?.flagUrl || side?.avatarId);
  const badgeKind = side?.type === 'union'
    ? t`Union`
    : side?.type === 'coalition'
      ? t`Coalition`
      : null;

  const canClickFaction = side?.id && side?.type === 'faction';
  return (
    <div className={`active-war-side active-war-side-${align}`}>
      <div className="active-war-flag-wrap">
        {flagSrc ? (
          <img className="active-war-flag" src={flagSrc} alt="" loading="lazy" />
        ) : (
          <div className="active-war-flag active-war-flag-fallback">
            {(side?.tag || side?.name || '?').slice(0, 3).toUpperCase()}
          </div>
        )}
      </div>
      <div className="active-war-identity">
        {badgeKind && (
          <span className={`faction-badge faction-badge-${side.type}`}>
            {badgeKind}
          </span>
        )}
        {canClickFaction ? (
          <button
            type="button"
            className="modallink active-war-name-btn"
            onClick={() => onOpenFaction(side)}
          >
            {side.tag ? `[${side.tag}] ` : ''}{side.name}
          </button>
        ) : (
          <strong className="active-war-name">
            {side?.tag ? `[${side.tag}] ` : ''}{side?.name || t`Unknown`}
          </strong>
        )}
      </div>
    </div>
  );
};

const DiplomaticNews = () => {
  const [items, setItems] = useState([]);
  const [activeWars, setActiveWars] = useState([]);
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedFaction, setSelectedFaction] = useState(null);
  const [selectedNap, setSelectedNap] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [newsRes, warsRes] = await Promise.all([
        fetch(api`/api/factions/diplomatic-news`, { credentials: 'include' }),
        fetch(api`/api/factions/diplomacy/active-wars`, { credentials: 'include' }),
      ]);
      const newsData = await newsRes.json();
      if (!newsRes.ok) {
        throw new Error(newsData.error || t`Failed to load diplomatic news.`);
      }
      setItems(Array.isArray(newsData.news) ? newsData.news : []);
      if (warsRes.ok) {
        const warsData = await warsRes.json();
        setActiveWars(Array.isArray(warsData.wars) ? warsData.wars : []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const query = search.trim().toLowerCase();
  const visibleItems = items.filter((item) => {
    if (!matchesCategory(item, category)) return false;
    if (!query) return true;
    const haystack = [
      item.headline,
      item.summary,
      ...(item.factions || []).map((f) => `${f.tag || ''} ${f.name || ''}`),
      ...(item.terms || []).map((term) => term.summary || term.description || ''),
    ].join(' ').toLowerCase();
    return haystack.includes(query);
  });

  const visibleActiveWars = activeWars.filter((war) => {
    if (!query) return true;
    const hay = [
      war.left?.name,
      war.left?.tag,
      war.right?.name,
      war.right?.tag,
    ].filter(Boolean).join(' ').toLowerCase();
    return hay.includes(query);
  });

  const openFaction = (entity) => {
    const target = resolveFactionProfileTarget(entity);
    if (!target) return;
    setSelectedFaction(target);
  };

  if (selectedFaction) {
    return (
      <FactionProfilePanel
        factionId={selectedFaction.factionId}
        factionName={selectedFaction.factionName}
        onBack={() => setSelectedFaction(null)}
        backLabel={t`Back to Diplomatic News`}
      />
    );
  }

  return (
    <section className="faction-system-section diplomatic-news">
      <div className="diplomatic-news-header">
        <div>
          <h3>{t`Diplomatic News`}</h3>
          <p className="diplomatic-news-subtitle">
            {t`Public record of war declarations, active wars, peace treaties, NAPs, unions, coalitions, and bilateral pacts.`}
          </p>
        </div>
        <button type="button" onClick={loadAll} disabled={loading}>
          {loading ? t`Refreshing...` : t`Refresh`}
        </button>
      </div>

      <div className="faction-directory-controls diplomatic-news-controls">
        <div className="faction-alliance-tabs diplomatic-news-filters" role="tablist" aria-label={t`Filter diplomatic news`}>
          {NEWS_CATEGORIES.map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={category === key ? 'selected active' : ''}
              aria-pressed={category === key}
              onClick={() => setCategory(key)}
            >
              {label}
              {key === 'active_wars' && activeWars.length > 0 ? ` (${activeWars.length})` : ''}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={search}
          placeholder={t`Search faction, pact, or headline`}
          onInput={(e) => setSearch(e.currentTarget.value)}
        />
      </div>

      {error && <p className="errormessage" role="alert">{error}</p>}

      {category === 'active_wars' ? (
        <div className="active-wars-list">
          {!loading && visibleActiveWars.length === 0 && (
            <p className="faction-empty">{t`There are no active wars right now.`}</p>
          )}
          {visibleActiveWars.map((war) => {
            const leftPct = Number(war.progress?.leftPercent ?? 50);
            const rightPct = Number(war.progress?.rightPercent ?? 50);
            const leftPxls = Number(war.progress?.leftPixels ?? 0);
            const rightPxls = Number(war.progress?.rightPixels ?? 0);
            return (
              <article key={war.id || war.warLogId} className="faction-alliance-card active-war-card">
                <div className="active-war-header-row">
                  <SideBadge side={war.left} align="left" onOpenFaction={openFaction} />
                  <div className="active-war-vs-col">
                    <span className="diplomatic-news-kind news-tone-war">{t`War Progress`}</span>
                    <time className="diplomatic-news-time">{formatNewsTime(war.createdAt)}</time>
                  </div>
                  <SideBadge side={war.right} align="right" onOpenFaction={openFaction} />
                </div>

                <div className="war-progress-wrap" aria-label={t`War Progress`}>
                  <div className="war-progress-stats">
                    <span className="war-progress-left-stat">
                      {leftPxls.toLocaleString()} {t`px`} ({leftPct}%)
                    </span>
                    <span className="war-progress-right-stat">
                      {rightPxls.toLocaleString()} {t`px`} ({rightPct}%)
                    </span>
                  </div>
                  <div className="war-progress-bar" role="progressbar" aria-valuenow={leftPct} aria-valuemin={0} aria-valuemax={100}>
                    <div
                      className="war-progress-fill-left"
                      style={{ width: `${leftPct}%` }}
                    />
                    <div
                      className="war-progress-fill-right"
                      style={{ width: `${rightPct}%` }}
                    />
                    <span className="war-progress-midline" aria-hidden="true" />
                  </div>
                  <div className="war-progress-caption">
                    {t`Counts battle-zone pixels from warring sides and their Union, Coalition, and Bilateral Pact allies.`}
                    {Number.isFinite(Number(war.inactivityRemainingMs)) && (
                      <>
                        {' '}
                        {(() => {
                          const rem = formatInactivityRemaining(war.inactivityRemainingMs);
                          return t`Auto-ends in ${rem} if both sides stay inactive (leading side wins, no NAP).`;
                        })()}
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <>
          {!loading && visibleItems.length === 0 && (
            <p className="faction-empty">{t`No diplomatic news matches this filter yet.`}</p>
          )}

          <div className="diplomatic-news-list">
            {visibleItems.map((item) => {
              const meta = TYPE_META[item.type] || { label: t`Dispatch`, tone: 'news-tone-treaty' };
              const isNapNews = isNapDiplomaticNewsItem(item);
              const openNap = () => {
                if (!isNapNews) return;
                setSelectedNap({
                  id: item.napId || null,
                  napId: item.napId || null,
                  status: item.napStatus || (item.type === 'nap_signed' ? 'active' : item.type === 'nap_rejected' ? 'rejected' : 'pending'),
                  factions: item.factions || [],
                  terms: item.terms || [],
                  rawTerms: item.rawTerms || [],
                  territory: item.territory || null,
                  startDate: item.startDate || null,
                  endDate: item.endDate || null,
                  createdAt: item.createdAt || null,
                  decidedAt: item.decidedAt || null,
                  summary: item.summary || '',
                });
              };
              const autoEnd = item.type === 'war_ended' ? item.autoWarEnd : null;
              let displayHeadline = item.headline;
              let displaySummary = item.summary;
              if (autoEnd && Array.isArray(item.factions) && item.factions.length >= 2) {
                const facA = item.factions[0];
                const facB = item.factions[1];
                const lblA = facA.tag ? `[${facA.tag}] ${facA.title || facA.name}` : (facA.title || facA.name);
                const lblB = facB.tag ? `[${facB.tag}] ${facB.title || facB.name}` : (facB.title || facB.name);
                const atkPx = Number(autoEnd.attackerPixels || 0).toLocaleString();
                const defPx = Number(autoEnd.defenderPixels || 0).toLocaleString();
                if (!autoEnd.isDraw && autoEnd.winnerSide) {
                  const winnerLabel = autoEnd.winnerSide === 'attacker' ? lblA : lblB;
                  const loserLabel = autoEnd.winnerSide === 'attacker' ? lblB : lblA;
                  displayHeadline = t`${winnerLabel} won the war against ${loserLabel}`;
                } else {
                  displayHeadline = t`War between ${lblA} and ${lblB} ended in a draw`;
                }
                displaySummary = t`Ended automatically after 3 days of inactivity (${atkPx} px vs ${defPx} px). No NAP was established.`;
              }
              return (
                <article
                  key={item.id}
                  className={`faction-alliance-card diplomatic-news-card${isNapNews ? ' diplomatic-news-card-clickable' : ''}`}
                >
                  <div className="diplomatic-news-meta">
                    <span className={`diplomatic-news-kind ${meta.tone}`}>
                      {meta.label}
                    </span>
                    <span aria-hidden="true">·</span>
                    <time className="diplomatic-news-time">
                      {formatNewsTime(item.createdAt)}
                    </time>
                    {isNapNews && (
                      <button
                        type="button"
                        className="faction-nap-view-btn diplomatic-news-nap-btn"
                        onClick={openNap}
                      >
                        {t`View NAP`}
                      </button>
                    )}
                  </div>
                  <h4 className="diplomatic-news-headline">
                    {isNapNews ? (
                      <button
                        type="button"
                        className="faction-nap-link-btn"
                        onClick={openNap}
                      >
                        {displayHeadline}
                      </button>
                    ) : displayHeadline}
                  </h4>
                  {displaySummary && (
                    <p className="diplomatic-news-summary">{displaySummary}</p>
                  )}
                  {Array.isArray(item.terms) && item.terms.length > 0 && (
                    <ul className="diplomatic-news-terms">
                      {item.terms.map((term, idx) => (
                        <li key={`${item.id}-term-${idx}`}>
                          <strong>{term.label || term.type}</strong>
                          {term.summary ? `: ${term.summary}` : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                  {Array.isArray(item.factions) && item.factions.length > 0 && (
                    <div className="diplomatic-news-factions">
                      {item.factions.map((fac) => (
                        <button
                          key={`${item.id}-fac-${fac.id || fac.name}`}
                          type="button"
                          className="modallink diplomatic-news-faction-link"
                          onClick={() => openFaction(fac)}
                        >
                          {fac.tag ? `[${fac.tag}] ` : ''}{fac.title || fac.name}
                        </button>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}

      {selectedNap && (
        <NapDetailsModal
          nap={selectedNap}
          napId={selectedNap.napId}
          onClose={() => setSelectedNap(null)}
          onOpenFaction={openFaction}
        />
      )}
    </section>
  );
};

export default DiplomaticNews;
