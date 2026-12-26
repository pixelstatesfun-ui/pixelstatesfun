/* eslint-disable max-len */
import { useEffect, useMemo, useState } from 'preact/compat';
import { t } from 'ttag';
import FactionGovernanceEmblem from '../FactionGovernanceEmblem.jsx';
import {
  DEFAULT_DEMOCRACY_TERM_DAYS,
  FACTION_CULTURES,
  FACTION_GOVERNMENTS,
  FACTION_IDEOLOGIES,
  MAX_DEMOCRACY_TERM_DAYS,
  MIN_DEMOCRACY_TERM_DAYS,
  clampElectionTermDays,
  evaluateIdeologyChangeRequest,
  getAllowedGovernmentsForIdeology,
  getCultureById,
  getCultureThemeStyle,
  getDefaultGovernmentForIdeology,
  getDefaultSubIdeologyFor,
  getGovernmentById,
  getIdeologyById,
  getSubIdeologyById,
} from '../../utils/factionGovernance.js';

/**
 * Once-per-lifetime Faction Culture & Ideology Reform Modal.
 * Allows a faction leader to permanently change their faction's Culture,
 * Ideology, mandatory Sub-Ideology, and compatible Government Type exactly once.
 */
const FactionIdeologyReformModal = ({
  faction,
  submitting = false,
  errorMessage = '',
  onConfirm,
  onClose,
}) => {
  const currentCulture = useMemo(
    () => getCultureById(faction?.culture),
    [faction?.culture],
  );
  const currentIdeology = useMemo(
    () => getIdeologyById(faction?.ideology),
    [faction?.ideology],
  );
  const currentSubIdeology = useMemo(
    () => getSubIdeologyById(currentIdeology.id, faction?.subIdeology)
      || getDefaultSubIdeologyFor(currentIdeology.id, currentCulture.id),
    [currentIdeology.id, faction?.subIdeology, currentCulture.id],
  );
  const currentGovernment = useMemo(
    () => getGovernmentById(faction?.governmentType || currentIdeology.defaultGovernment),
    [faction?.governmentType, currentIdeology.defaultGovernment],
  );

  const [activeTab, setActiveTab] = useState('culture');
  const [cultureId, setCultureId] = useState(currentCulture.id);
  const [ideologyId, setIdeologyId] = useState(currentIdeology.id);
  const [subIdeologyId, setSubIdeologyId] = useState(currentSubIdeology.id);
  const [governmentType, setGovernmentType] = useState(currentGovernment.id);
  const [electionTermDays, setElectionTermDays] = useState(
    clampElectionTermDays(faction?.electionTermDays || DEFAULT_DEMOCRACY_TERM_DAYS),
  );
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && !submitting) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  const selectedCulture = useMemo(
    () => getCultureById(cultureId),
    [cultureId],
  );
  const selectedIdeology = useMemo(
    () => getIdeologyById(ideologyId),
    [ideologyId],
  );
  const selectedSubIdeology = useMemo(
    () => getSubIdeologyById(selectedIdeology.id, subIdeologyId),
    [selectedIdeology.id, subIdeologyId],
  );
  const allowedGovernments = useMemo(
    () => getAllowedGovernmentsForIdeology(selectedIdeology.id),
    [selectedIdeology.id],
  );
  const selectedGovernment = useMemo(
    () => getGovernmentById(governmentType),
    [governmentType],
  );

  const handleSelectCulture = (nextCultureId) => {
    setCultureId(nextCultureId);
    setLocalError('');
    if (ideologyId === 'monarchism') {
      const prevHinted = getDefaultSubIdeologyFor('monarchism', cultureId);
      if (!subIdeologyId || subIdeologyId === prevHinted.id) {
        const nextHinted = getDefaultSubIdeologyFor('monarchism', nextCultureId);
        setSubIdeologyId(nextHinted.id);
      }
    }
  };

  const handleSelectIdeology = (nextIdeologyId) => {
    setIdeologyId(nextIdeologyId);
    setLocalError('');
    const nextAllowed = getAllowedGovernmentsForIdeology(nextIdeologyId);
    if (!nextAllowed.includes(governmentType)) {
      setGovernmentType(getDefaultGovernmentForIdeology(nextIdeologyId));
    }
    const existingSub = getSubIdeologyById(nextIdeologyId, subIdeologyId);
    if (!existingSub) {
      const suggested = getDefaultSubIdeologyFor(nextIdeologyId, selectedCulture.id);
      setSubIdeologyId(suggested.id);
    }
  };

  const hasChanges = (
    selectedCulture.id !== currentCulture.id
    || selectedIdeology.id !== currentIdeology.id
    || (selectedSubIdeology?.id || '') !== currentSubIdeology.id
    || selectedGovernment.id !== currentGovernment.id
  );

  const handleConfirm = () => {
    const check = evaluateIdeologyChangeRequest({
      currentCulture: currentCulture.id,
      currentIdeology: currentIdeology.id,
      currentSubIdeology: currentSubIdeology.id,
      currentGovernmentType: currentGovernment.id,
      ideologyChangeCount: Number(faction?.ideologyChangeCount) || 0,
      nextCulture: selectedCulture.id,
      nextIdeology: selectedIdeology.id,
      nextSubIdeology: subIdeologyId,
      nextGovernmentType: governmentType,
      nextElectionTermDays: governmentType === 'democracy' ? electionTermDays : undefined,
    });
    if (!check.ok) {
      setLocalError(check.error);
      return;
    }
    setLocalError('');
    onConfirm?.({
      culture: check.value.culture,
      ideology: check.value.ideology,
      subIdeology: check.value.subIdeology,
      governmentType: check.value.governmentType,
      electionTermDays: check.value.electionTermDays,
    });
  };

  const cultureThemeStyle = useMemo(
    () => getCultureThemeStyle(selectedCulture.id),
    [selectedCulture.id],
  );
  const displayedError = localError || errorMessage;

  const showingCultureHero = activeTab === 'culture';
  const heroPortraitUrl = showingCultureHero
    ? selectedCulture.portraitUrl
    : selectedIdeology.portraitUrl;
  const heroPortraitPosition = showingCultureHero
    ? selectedCulture.portraitPosition || '50% 18%'
    : selectedIdeology.portraitPosition || '50% 18%';
  const heroEmblemId = showingCultureHero
    ? selectedCulture.emblemId
    : selectedIdeology.emblemId;
  const heroAccent = showingCultureHero
    ? (selectedCulture.theme.gold || selectedCulture.theme.accent)
    : selectedIdeology.accent;
  const heroEyebrow = showingCultureHero
    ? t`Culture Heritage`
    : t`One-Time Reform`;
  const heroTitle = showingCultureHero
    ? selectedCulture.name
    : selectedIdeology.name;
  const heroTagline = showingCultureHero
    ? selectedCulture.tagline
    : selectedIdeology.tagline;

  return (
    <div
      className="fc-reform-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t`Reform Faction Culture & Ideology`}
    >
      <div
        className="fc-reform-backdrop"
        aria-hidden="true"
        onClick={() => {
          if (!submitting) onClose?.();
        }}
      />
      <div
        className="fc-wizard fc-reform-modal"
        style={cultureThemeStyle}
        data-faction-culture={selectedCulture.id}
      >
        {/* Pinned Top Chrome: Title, Warning & Section Tabs */}
        <header className="fc-reform-top">
          <div className="fc-reform-header">
            <div className="fc-reform-header-copy">
              <span className="fc-wizard-eyebrow">{t`One-Time Constitutional Reform`}</span>
              <h3>{t`Reform Faction Culture & Ideology`}</h3>
              <p>
                {t`Current:`} <strong>{currentCulture.name}</strong> ·{' '}
                <strong>{currentIdeology.name}</strong> ({currentSubIdeology.name}) ·{' '}
                <strong>{currentGovernment.name}</strong>
              </p>
            </div>
            <button
              type="button"
              className="fc-reform-close-btn"
              aria-label={t`Close`}
              disabled={submitting}
              onClick={() => onClose?.()}
            >
              ✕
            </button>
          </div>

          <div className="fc-reform-warning" role="note">
            <strong>{t`Permanent One-Time Action:`}</strong>{' '}
            {t`Each faction can reform its culture, ideology, and government only once. Review both tabs before confirming — incompatible governments or tax caps adjust automatically.`}
          </div>

          <div className="fc-reform-tab-bar" role="tablist" aria-label={t`Reform Sections`}>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'culture'}
              className={`fc-reform-tab-btn${activeTab === 'culture' ? ' is-active' : ''}`}
              onClick={() => setActiveTab('culture')}
            >
              <FactionGovernanceEmblem
                emblemId={selectedCulture.emblemId}
                size={16}
                color={selectedCulture.theme.gold || selectedCulture.theme.accent}
              />
              <span>{t`Culture`}</span>
              <small>{selectedCulture.shortLabel || selectedCulture.name}</small>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ideology'}
              className={`fc-reform-tab-btn${activeTab === 'ideology' ? ' is-active' : ''}`}
              onClick={() => setActiveTab('ideology')}
            >
              <FactionGovernanceEmblem
                emblemId={selectedIdeology.emblemId}
                size={16}
                color={selectedIdeology.accent}
              />
              <span>{t`Ideology & Gov`}</span>
              <small>{selectedIdeology.name}</small>
            </button>
          </div>
        </header>

        {/* Scrollable Two-Column Stage (independent scroll panes on PC, unified smooth scroll on mobile) */}
        <div className="fc-reform-body">
          {/* Left Hero Preview + Sub-Ideology & Government Selection */}
          <article
            className={`fc-wizard-hero-card fc-reform-hero-card${showingCultureHero ? ' is-culture-hero' : ' is-step-ideology'}`}
          >
            <div className="fc-reform-hero-top">
              <div className="fc-wizard-portrait-frame">
                <img
                  src={heroPortraitUrl}
                  alt={heroTitle}
                  className="fc-wizard-portrait-img"
                  style={{ objectPosition: heroPortraitPosition }}
                />
                <div className="fc-wizard-portrait-scrim" aria-hidden="true" />
                <div className="fc-wizard-portrait-crest" style={{ borderColor: heroAccent }}>
                  <FactionGovernanceEmblem
                    emblemId={heroEmblemId}
                    size={22}
                    color={heroAccent}
                  />
                </div>
              </div>

              <div className="fc-wizard-hero-heading fc-reform-hero-heading">
                <span className="fc-wizard-eyebrow">{heroEyebrow}</span>
                <h3 className="fc-wizard-system-title">{heroTitle}</h3>
                <p className="fc-wizard-system-tagline">{heroTagline}</p>
              </div>
            </div>

            <div className="fc-wizard-hero-body">
              {showingCultureHero ? (
                <div className="fc-wizard-detail-block">
                  {selectedCulture.bannerUrl ? (
                    <div className="fc-culture-heritage-banner">
                      <img
                        src={selectedCulture.bannerUrl}
                        alt={`${selectedCulture.name} ${t`Heritage`}`}
                        className="fc-culture-heritage-banner-img"
                      />
                    </div>
                  ) : null}
                  <div className="fc-wizard-meta-pair">
                    <span className="fc-wizard-meta-label">{t`Tier Progression`}</span>
                    <p className="fc-wizard-meta-value">
                      {selectedCulture.ranks.chiefdom} → {selectedCulture.ranks.princedom} → {selectedCulture.ranks.kingdom} → {selectedCulture.ranks.empire}
                    </p>
                  </div>
                  <div className="fc-wizard-meta-pair">
                    <span className="fc-wizard-meta-label">{t`Leadership & Court Titles`}</span>
                    <p className="fc-wizard-meta-value">
                      {selectedCulture.roles.owner} · {selectedCulture.roles.leader} · {selectedCulture.roles.deputy} · {selectedCulture.roles.officer} · {selectedCulture.roles.member}
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  {/* Sub-Ideology selector */}
                  <div className="fc-wizard-detail-block fc-subideology-block">
                    <div className="fc-subideology-header">
                      <span className="fc-wizard-meta-label">
                        {t`Sub-Ideology`} <em className="fc-required-mark">({t`Required`})</em>
                      </span>
                      {selectedSubIdeology ? (
                        <span className="fc-subideology-selected-name">
                          {selectedSubIdeology.name}
                        </span>
                      ) : (
                        <span className="fc-subideology-prompt">{t`Select one branch`}</span>
                      )}
                    </div>

                    <div
                      className="fc-subideology-grid"
                      role="radiogroup"
                      aria-label={t`Sub-Ideology`}
                    >
                      {selectedIdeology.subIdeologies.map((sub) => {
                        const isActive = sub.id === subIdeologyId;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            role="radio"
                            aria-checked={isActive}
                            className={`fc-subideology-option${isActive ? ' is-selected' : ''}`}
                            onClick={() => {
                              setSubIdeologyId(sub.id);
                              setLocalError('');
                            }}
                          >
                            <span className="fc-subideology-option-row">
                              <span className="fc-subideology-option-name">{sub.name}</span>
                              {sub.isLiberal ? (
                                <span className="fc-subideology-tag">{t`45/d NAP`}</span>
                              ) : null}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {selectedSubIdeology?.description ? (
                      <p className="fc-subideology-desc">{selectedSubIdeology.description}</p>
                    ) : null}
                  </div>

                  {/* Compatible Government Selection */}
                  <div className="fc-wizard-detail-block fc-reform-gov-block">
                    <span className="fc-wizard-meta-label">{t`Government Type`}</span>
                    <div className="fc-reform-gov-row" role="radiogroup" aria-label={t`Government Type`}>
                      {FACTION_GOVERNMENTS.map((gov) => {
                        const isAllowed = allowedGovernments.includes(gov.id);
                        const isSelected = gov.id === governmentType;
                        return (
                          <button
                            key={gov.id}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            disabled={!isAllowed}
                            className={`fc-reform-gov-btn${isSelected ? ' is-selected' : ''}${!isAllowed ? ' is-locked' : ''}`}
                            onClick={() => {
                              if (!isAllowed) return;
                              setGovernmentType(gov.id);
                              setLocalError('');
                            }}
                          >
                            <FactionGovernanceEmblem
                              emblemId={gov.emblemId}
                              size={15}
                              color={isAllowed ? gov.accent : '#64748b'}
                            />
                            <span>{gov.name}</span>
                          </button>
                        );
                      })}
                    </div>

                    {selectedGovernment.id === 'democracy' && (
                      <div className="fc-term-config">
                        <div className="fc-term-config-head">
                          <label htmlFor="fc-reform-term-slider" className="fc-wizard-meta-label">
                            {t`Election Term Length`}
                          </label>
                          <strong>{electionTermDays} {t`days`}</strong>
                        </div>
                        <input
                          id="fc-reform-term-slider"
                          type="range"
                          min={MIN_DEMOCRACY_TERM_DAYS}
                          max={MAX_DEMOCRACY_TERM_DAYS}
                          step={1}
                          value={electionTermDays}
                          onInput={(e) => setElectionTermDays(
                            clampElectionTermDays(e.currentTarget.value),
                          )}
                          onChange={(e) => setElectionTermDays(
                            clampElectionTermDays(e.currentTarget.value),
                          )}
                        />
                        <div className="fc-term-scale">
                          <span>{MIN_DEMOCRACY_TERM_DAYS}d</span>
                          <span>30d</span>
                          <span>{MAX_DEMOCRACY_TERM_DAYS}d</span>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </article>

          {/* Right Selection Catalog */}
          <section className="fc-wizard-picker fc-reform-picker">
            {activeTab === 'culture' ? (
              <>
                <div className="fc-picker-head">
                  <h4>{t`Choose Faction Culture`}</h4>
                  <span>{FACTION_CULTURES.length} {t`cultures`}</span>
                </div>
                <div className="fc-culture-grid" role="radiogroup" aria-label={t`Faction Culture`}>
                  {FACTION_CULTURES.map((culture) => {
                    const isSelected = culture.id === selectedCulture.id;
                    const isCurrent = culture.id === currentCulture.id;
                    return (
                      <button
                        key={culture.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        className={`fc-picker-card fc-culture-card${isSelected ? ' is-selected' : ''}`}
                        style={getCultureThemeStyle(culture.id)}
                        onClick={() => handleSelectCulture(culture.id)}
                      >
                        <div className="fc-picker-thumb">
                          <img
                            src={culture.portraitUrl}
                            alt=""
                            loading="lazy"
                            style={{ objectPosition: culture.portraitPosition || '50% 18%' }}
                          />
                          <div className="fc-picker-thumb-scrim" aria-hidden="true" />
                          {isCurrent ? (
                            <span className="fc-default-tag fc-picker-thumb-tag">{t`Current`}</span>
                          ) : null}
                          <span className="fc-picker-thumb-emblem">
                            <FactionGovernanceEmblem
                              emblemId={culture.emblemId}
                              size={16}
                              color={culture.theme.gold || culture.theme.accent}
                            />
                          </span>
                        </div>
                        <div className="fc-picker-card-copy">
                          <strong>{culture.shortLabel || culture.name}</strong>
                          <small>{isCurrent ? t`Current culture` : culture.roles.owner}</small>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="fc-picker-head">
                  <h4>{t`Choose New Ideology`}</h4>
                  <span>{FACTION_IDEOLOGIES.length} {t`ideologies`}</span>
                </div>
                <div className="fc-ideology-grid" role="radiogroup" aria-label={t`Faction Ideology`}>
                  {FACTION_IDEOLOGIES.map((ideology) => {
                    const isSelected = ideology.id === selectedIdeology.id;
                    const isCurrent = ideology.id === currentIdeology.id;
                    return (
                      <button
                        key={ideology.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        className={`fc-picker-card fc-ideology-card${isSelected ? ' is-selected' : ''}`}
                        style={{ '--fc-card-accent': ideology.accent }}
                        onClick={() => handleSelectIdeology(ideology.id)}
                      >
                        <div className="fc-picker-thumb fc-picker-thumb-tall">
                          <img
                            src={ideology.portraitUrl}
                            alt=""
                            loading="lazy"
                            style={{ objectPosition: ideology.portraitPosition || '50% 18%' }}
                          />
                          <div className="fc-picker-thumb-scrim" aria-hidden="true" />
                          {isCurrent ? (
                            <span className="fc-default-tag fc-picker-thumb-tag">{t`Current`}</span>
                          ) : null}
                          <span className="fc-picker-thumb-emblem" style={{ borderColor: ideology.accent }}>
                            <FactionGovernanceEmblem
                              emblemId={ideology.emblemId}
                              size={18}
                              color={ideology.accent}
                            />
                          </span>
                        </div>
                        <div className="fc-picker-card-copy">
                          <strong>{ideology.name}</strong>
                          <small>{ideology.subIdeologies.length} {t`branches`}</small>
                          <p>{ideology.tagline}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </div>

        {/* Always-Reachable Pinned Action Footer */}
        <footer className="fc-reform-footer">
          {displayedError ? (
            <div className="fc-wizard-error fc-reform-error" role="alert">
              {displayedError}
            </div>
          ) : null}

          <div className="fc-reform-footer-bar">
            <div className="fc-reform-summary-strip">
              <span>
                {t`Selected:`} <strong>{selectedCulture.name}</strong> ·{' '}
                <strong>{selectedIdeology.name}</strong>
                {selectedSubIdeology ? ` (${selectedSubIdeology.name})` : ''} ·{' '}
                <strong>{selectedGovernment.name}</strong>
              </span>
            </div>

            <div className="fc-reform-actions">
              <button
                type="button"
                className="fc-wizard-btn-secondary"
                disabled={submitting}
                onClick={() => onClose?.()}
              >
                {t`Cancel`}
              </button>
              <button
                type="button"
                className="fc-wizard-btn-confirm"
                disabled={submitting || !hasChanges || !selectedSubIdeology}
                onClick={handleConfirm}
              >
                {submitting ? t`Applying Reform...` : t`Confirm One-Time Reform`}
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default FactionIdeologyReformModal;
