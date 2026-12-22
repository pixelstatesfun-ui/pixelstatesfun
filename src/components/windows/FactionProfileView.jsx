/*
 * Unified Faction Infobox component shared between Faction List (FactionBrowser)
 * and Statistics Leaderboard clicks (Faction.jsx), modeled on the cleaner Faction List profile card.
 */
/* eslint-disable max-len */

import { useState } from 'preact/hooks';
import { t } from 'ttag';
import { cdn } from '../../utils/utag.js';
import { getUrlsFromMediaIdAndName } from '../../utils/media/utils.js';
import {
  getMaxFactionTaxRateForRank,
  resolveEffectiveFactionTaxRate,
  resolveEffectiveFactionWealthTaxRate,
} from '../../utils/economyRules.js';
import {
  getCultureById,
  getCultureThemeStyle,
  getEffectiveFactionMaxTaxRate,
  getEffectiveFactionMaxWealthTaxRate,
  getGovernmentById,
  getIdeologyById,
  getLocalizedFactionRankTitle,
  getLocalizedFactionRoleTitle,
  getSubIdeologyById,
} from '../../utils/factionGovernance.js';
import FactionGovernanceEmblem from '../FactionGovernanceEmblem.jsx';
import NapDetailsModal from './NapDetailsModal.jsx';
import useLink from '../hooks/link.js';

function resolveMedia(id) {
  if (!id) return null;
  if (String(id).startsWith('/') || String(id).startsWith('http')) {
    return cdn`${id}`;
  }
  const [url] = getUrlsFromMediaIdAndName(id, 'avatar');
  return url ? cdn`${url}` : null;
}

const FactionProfileView = ({
  profile,
  onBack = null,
  backLabel = null,
  userId = null,
  myFaction = null,
  myFactions = null,
  canJoinOrApply = null,
  busy = false,
  applicationSent = false,
  onJoinOrApply = null,
  canProposeNap = false,
  onProposeNap = null,
  napsEnabled = true,
  profileNaps = [],
  canManageNaps = false,
  onNapAction = null,
  error = '',
  extraActions = null,
}) => {
  const [copied, setCopied] = useState(false);
  const [selectedNap, setSelectedNap] = useState(null);
  const link = useLink();

  if (!profile) return null;

  const isPrivate = Boolean(profile.isPrivate);
  const sameFaction = (
    (Array.isArray(myFactions)
      && myFactions.some((item) => Number(item?.id) === Number(profile.id)))
    || (myFaction && Number(myFaction.id) === Number(profile.id))
  );
  const showJoinOrApply = canJoinOrApply === null
    ? (!myFaction && !sameFaction)
    : Boolean(canJoinOrApply && !sameFaction);
  const avatarSrc = resolveMedia(profile.flag || profile.avatarId || profile.avatar);
  const bannerSrc = resolveMedia(profile.bannerId || profile.banner);
  const displayName = profile.title || profile.name;
  const tagText = profile.tag || '';

  const culture = getCultureById(profile.culture);
  const ideology = getIdeologyById(profile.ideology);
  const subIdeology = getSubIdeologyById(ideology.id, profile.subIdeology);
  const government = getGovernmentById(profile.governmentType);
  const cultureThemeStyle = getCultureThemeStyle(culture.id);
  const localizedRankTitle = getLocalizedFactionRankTitle(
    culture.id,
    profile.rankCode,
    profile.rankTitle,
  );
  const baseMaxTax = getMaxFactionTaxRateForRank(profile.rankCode, profile.memberCount);
  const effectiveMaxTax = profile.maxTaxRate ?? getEffectiveFactionMaxTaxRate({
    baseMaxTaxRate: baseMaxTax,
    ideology: ideology.id,
    governmentType: government.id,
  });
  const effectiveMaxWealthTax = profile.maxWealthTaxRate ?? getEffectiveFactionMaxWealthTaxRate({
    ideology: ideology.id,
    governmentType: government.id,
  });
  const displayedIncomeTax = government.id === 'commune'
    ? 0
    : resolveEffectiveFactionTaxRate(profile.taxRate, effectiveMaxTax);
  const displayedWealthTax = government.id === 'commune'
    ? 0
    : resolveEffectiveFactionWealthTaxRate(profile.wealthTaxRate, effectiveMaxWealthTax);

  const copyTag = async () => {
    const str = `[${tagText}]`;
    try {
      await navigator.clipboard.writeText(str);
    } catch {
      const field = document.createElement('textarea');
      field.value = str;
      document.body.appendChild(field);
      field.select();
      document.execCommand('copy');
      field.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  return (
    <section
      className="faction-browser faction-unified-infobox fc-themed-scope"
      data-faction-culture={culture.id}
      style={cultureThemeStyle}
    >
      {onBack && (
        <button type="button" className="faction-back" onClick={onBack}>
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path fill="currentColor" d="m14.5 5-7 7 7 7" />
          </svg>
          {backLabel || t`Back to list`}
        </button>
      )}

      <article className="faction-profile-card faction-unified-card fc-themed-card">
        {bannerSrc ? (
          <div
            className="faction-unified-banner"
            style={{ backgroundImage: `url("${bannerSrc}")` }}
          />
        ) : (
          <div className="faction-unified-banner fc-themed-banner-fallback" />
        )}

        <div className="faction-unified-hero">
          {avatarSrc ? (
            <img className="faction-profile-avatar large" src={avatarSrc} alt="" />
          ) : (
            <div className="faction-profile-avatar faction-profile-avatar-empty large">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 3 20 7.5v9L12 21l-8-4.5v-9L12 3Zm0 2.3L6 8.7v6.6l6 3.4 6-3.4V8.7l-6-3.4Z" />
              </svg>
            </div>
          )}

          <div className="faction-unified-identity">
            <div className="faction-unified-title-row">
              <h2>{displayName}</h2>
              {localizedRankTitle && (
                <span className="faction-badge fc-culture-rank-badge">{localizedRankTitle}</span>
              )}
            </div>
            {tagText && (
              <button
                type="button"
                className="faction-profile-tag"
                onClick={copyTag}
                title={t`Copy faction tag`}
              >
                [{tagText}] <span>{copied ? t`Copied` : t`Copy`}</span>
              </button>
            )}
            {Array.isArray(profile.alliances) && profile.alliances.length > 0 && (
              <div className="faction-unified-pacts">
                {profile.alliances.map((pact, idx) => (
                  <span key={pact.id} className="faction-unified-pact-entry">
                    {idx > 0 && <span aria-hidden="true"> · </span>}
                    <span className={`faction-badge faction-badge-${pact.allianceType || 'alliance'}`}>
                      {pact.allianceType === 'union'
                        ? t`Union`
                        : pact.allianceType === 'coalition'
                          ? t`Coalition`
                          : t`Bilateral`}
                    </span>{' '}
                    <span>{pact.name}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Unboxed Cultural, Ideological & Constitutional Identity Strip */}
        <div className="fc-governance-strip" aria-label={t`Faction Culture, Ideology, and Government`}>
          <div className="fc-governance-cell">
            <span className="fc-governance-icon" style={{ color: culture.theme.gold || culture.theme.accent }}>
              <FactionGovernanceEmblem emblemId={culture.emblemId} size={18} />
            </span>
            <div className="fc-governance-copy">
              <span className="fc-governance-label">{t`Culture`}</span>
              <strong className="fc-governance-value">{culture.name}</strong>
            </div>
          </div>

          <div className="fc-governance-cell">
            <span className="fc-governance-icon" style={{ color: ideology.accent }}>
              <FactionGovernanceEmblem emblemId={ideology.emblemId} size={18} />
            </span>
            <div className="fc-governance-copy">
              <span className="fc-governance-label">{t`Ideology`}</span>
              <strong className="fc-governance-value">
                {ideology.name}
                {subIdeology ? ` · ${subIdeology.name}` : ''}
              </strong>
            </div>
          </div>

          <div className="fc-governance-cell">
            <span className="fc-governance-icon" style={{ color: government.accent }}>
              <FactionGovernanceEmblem emblemId={government.emblemId} size={18} />
            </span>
            <div className="fc-governance-copy">
              <span className="fc-governance-label">{t`Government`}</span>
              <strong className="fc-governance-value">
                {government.name}
                {government.id === 'democracy' && profile.electionTermDays
                  ? ` (${profile.electionTermDays}d)`
                  : government.id === 'commune'
                    ? ` (${t`Tax-Free`})`
                    : ''}
              </strong>
            </div>
          </div>
        </div>

        {!isPrivate && (
          <p className="faction-profile-description">
            {profile.description || t`No description yet.`}
          </p>
        )}

        <div className="faction-unified-stats-grid">
          <div className="faction-unified-stat">
            <span className="stattext">{t`Members`}</span>
            <strong className="statvalue">{profile.memberCount ?? profile.members?.length ?? 0}</strong>
          </div>
          {Number.isFinite(Number(profile.totalPixels)) && (
            <div className="faction-unified-stat">
              <span className="stattext">{t`Total Pixels`}</span>
              <strong className="statvalue">{Number(profile.totalPixels).toLocaleString()}</strong>
            </div>
          )}
          {Number.isFinite(Number(profile.todayPixels ?? profile.dailyPixels)) && (
            <div className="faction-unified-stat">
              <span className="stattext">{t`Daily Pixels`}</span>
              <strong className="statvalue">{Number(profile.todayPixels ?? profile.dailyPixels).toLocaleString()}</strong>
            </div>
          )}
        </div>

        <div className="faction-unified-economy-grid">
          <div className="faction-unified-stat faction-unified-stat-treasury">
            <span className="stattext">{t`Faction Treasury`}</span>
            <strong className="statvalue">
              {Number(profile.treasuryBalance ?? profile.balance ?? 0).toLocaleString()} {t`coins`}
            </strong>
          </div>
          <div className="faction-unified-stat faction-unified-stat-tax">
            <span className="stattext">{t`Income Tax`}</span>
            <strong className="statvalue">
              {displayedIncomeTax}%
            </strong>
          </div>
          <div className="faction-unified-stat faction-unified-stat-tax">
            <span className="stattext">{t`Wealth Tax`}</span>
            <strong className="statvalue">
              {displayedWealthTax}%
            </strong>
          </div>
        </div>

        <div className="form-actions faction-unified-actions">
          {!isPrivate && userId && showJoinOrApply && onJoinOrApply && (
            <button
              type="button"
              disabled={busy || applicationSent}
              onClick={() => onJoinOrApply(profile)}
            >
              {applicationSent
                ? t`Application sent`
                : (profile.openJoin || profile.isPublic) ? t`Join` : t`Apply`}
            </button>
          )}
          {extraActions}
        </div>
      </article>

      {!isPrivate && (
        <section className="faction-profile-roster">
          <h3>{t`Members`}</h3>
          {profile.members?.length ? (
            <div className="faction-roster-table" role="table" aria-label={t`Faction members`}>
              <div className="faction-roster-head" role="row">
                <span role="columnheader">{t`Player`}</span>
                <span role="columnheader">{t`Role`}</span>
              </div>
              {profile.members.map((member) => (
                <button
                  key={member.id || member.uid}
                  type="button"
                  className="faction-roster-row"
                  onClick={() => link('USER', {
                    target: 'parent',
                    args: { username: member.id || member.uid },
                  })}
                  role="row"
                >
                  <span className="faction-roster-identity" role="cell">
                    {member.avatar ? (
                      <img src={resolveMedia(member.avatar)} alt="" loading="lazy" />
                    ) : (
                      <span className="faction-roster-avatar-empty" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="18" height="18">
                          <path fill="currentColor" d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9a8 8 0 0 1 16 0H4Z" />
                        </svg>
                      </span>
                    )}
                    <span className="faction-roster-name">
                      {member.memberTag && <small>[{member.memberTag}]</small>}
                      <strong>{member.name}</strong>
                    </span>
                  </span>
                  <span className={`faction-role-badge role-${member.role || 'member'}`} role="cell">
                    {getLocalizedFactionRoleTitle(culture.id, member.role)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="faction-empty">{t`No members to display.`}</p>
          )}
        </section>
      )}

      {(profileNaps.length > 0 || (myFaction && !sameFaction && onProposeNap)) && (
        <section className="faction-profile-naps">
          <div className="faction-section-title">
            <h3>{t`NAP & Treaties`}</h3>
            {napsEnabled && myFaction && !sameFaction && canManageNaps && onProposeNap && (
              <button
                type="button"
                disabled={!canProposeNap || busy}
                onClick={onProposeNap}
              >
                {t`Propose NAP`}
              </button>
            )}
          </div>
          {profileNaps.map((nap) => {
            const isOwnParty = Boolean(
              nap.isOwnFactionParty
              || sameFaction
              || (myFaction && (
                Number(nap.factionA) === Number(myFaction.id)
                || Number(nap.factionB) === Number(myFaction.id)
                || Number(nap.otherFaction?.id) === Number(myFaction.id)
              )),
            );
            const canActOnNap = isOwnParty && canManageNaps && onNapAction && (
              nap.status === 'active' || (nap.status === 'pending' && !nap.incoming)
            );
            const partnerTag = nap.otherFaction?.tag || nap.targetFactionTag || 'NAP';
            const partnerName = nap.otherFaction?.name || nap.targetFactionName || '';
            return (
              <div className="faction-nap-row" key={nap.id}>
                <button
                  type="button"
                  className="faction-nap-link-btn"
                  onClick={() => setSelectedNap(nap)}
                  title={t`View NAP content`}
                >
                  <span>
                    [{partnerTag}] {partnerName}
                  </span>
                </button>
                <div className="faction-nap-row-actions">
                  <span className={`faction-nap-status status-${nap.status}`}>
                    {nap.status === 'active' ? t`Active`
                      : nap.status === 'pending' ? t`Awaiting review`
                        : nap.status === 'broken' ? t`Terminated` : t`Rejected`}
                  </span>
                  <button
                    type="button"
                    className="faction-nap-view-btn"
                    onClick={() => setSelectedNap(nap)}
                  >
                    {t`View`}
                  </button>
                  {canActOnNap && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onNapAction(nap)}
                    >
                      {nap.status === 'pending' ? t`Cancel` : t`Request termination`}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {!isPrivate && (
        <section className="faction-profile-naps faction-profile-alliances-public">
          <div className="faction-section-title">
            <h3>{t`Unions, Coalitions & Bilateral Pacts`}</h3>
          </div>
          {Array.isArray(profile.alliances) && profile.alliances.length > 0 ? (
            <div className="faction-public-alliance-list">
              {profile.alliances.map((pact) => {
                const kindLabel = pact.allianceType === 'union'
                  ? t`Union`
                  : pact.allianceType === 'coalition'
                    ? t`Coalition`
                    : t`Bilateral Pact`;
                const isLeader = Number(pact.founderFactionId) === Number(profile.id);
                return (
                  <div className="faction-nap-row faction-public-alliance-row" key={pact.id}>
                    <span>
                      <span className={`faction-badge faction-badge-${pact.allianceType || 'alliance'}`}>
                        {kindLabel}
                      </span>{' '}
                      <strong>{pact.name}</strong>
                      {pact.tag ? ` [${pact.tag}]` : ''}
                    </span>
                    <span className="faction-nap-status status-active">
                      {isLeader ? t`Leader` : t`Member`}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="faction-empty">{t`No active unions, coalitions, or bilateral pacts.`}</p>
          )}
        </section>
      )}

      {error && <p className="faction-browser-message" role="status">{error}</p>}

      {selectedNap && (
        <NapDetailsModal
          nap={selectedNap}
          napId={selectedNap.id}
          onClose={() => setSelectedNap(null)}
        />
      )}
    </section>
  );
};

export default FactionProfileView;
