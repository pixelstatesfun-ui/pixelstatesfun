/*
 * Multi-step Faction Creation Wizard:
 * Step 1: Culture -> Step 2: Ideology + mandatory Sub-Ideology -> Step 3: Government Type
 *
 * Designed with full-bleed vertical painterly portraits reaching the top edge of the card,
 * the chosen system name directly beneath, mandatory Sub-Ideology selection directly under
 * the Ideology name, and the Continue / Confirm CTA anchored in the bottom-right.
 */
/* eslint-disable max-len */

import { useMemo, useState } from 'preact/hooks';
import { t } from 'ttag';
import {
  DEFAULT_DEMOCRACY_TERM_DAYS,
  DEFAULT_FACTION_CULTURE,
  DEFAULT_FACTION_GOVERNMENT,
  DEFAULT_FACTION_IDEOLOGY,
  FACTION_CULTURES,
  FACTION_GOVERNMENTS,
  FACTION_IDEOLOGIES,
  MAX_DEMOCRACY_TERM_DAYS,
  MIN_DEMOCRACY_TERM_DAYS,
  clampElectionTermDays,
  getAllowedGovernmentsForIdeology,
  getCultureById,
  getCultureThemeStyle,
  getDefaultGovernmentForIdeology,
  getGovernmentById,
  getIdeologyById,
  getSubIdeologyById,
} from '../../utils/factionGovernance.js';
import FactionGovernanceEmblem from '../FactionGovernanceEmblem.jsx';

const STEP_KEYS = ['culture', 'ideology', 'government'];

const FactionCreationWizard = ({
  initialSelection = null,
  onComplete,
  onCancel,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [cultureId, setCultureId] = useState(
    initialSelection?.culture || DEFAULT_FACTION_CULTURE,
  );
  const [ideologyId, setIdeologyId] = useState(
    initialSelection?.ideology || DEFAULT_FACTION_IDEOLOGY,
  );
  const [subIdeologyId, setSubIdeologyId] = useState(
    initialSelection?.subIdeology || '',
  );
  const [governmentType, setGovernmentType] = useState(
    initialSelection?.governmentType || DEFAULT_FACTION_GOVERNMENT,
  );
  const [electionTermDays, setElectionTermDays] = useState(
    clampElectionTermDays(initialSelection?.electionTermDays || DEFAULT_DEMOCRACY_TERM_DAYS),
  );
  const [validationError, setValidationError] = useState('');

  const activeStep = STEP_KEYS[stepIndex] || 'culture';
  const selectedCulture = useMemo(() => getCultureById(cultureId), [cultureId]);
  const selectedIdeology = useMemo(() => getIdeologyById(ideologyId), [ideologyId]);
  const selectedSubIdeology = useMemo(
    () => (subIdeologyId ? getSubIdeologyById(ideologyId, subIdeologyId) : null),
    [ideologyId, subIdeologyId],
  );
  const allowedGovernments = useMemo(
    () => getAllowedGovernmentsForIdeology(ideologyId),
    [ideologyId],
  );
  const selectedGovernment = useMemo(
    () => getGovernmentById(governmentType),
    [governmentType],
  );

  const cultureThemeStyle = useMemo(
    () => getCultureThemeStyle(cultureId),
    [cultureId],
  );

  const handleSelectIdeology = (nextIdeologyId) => {
    setValidationError('');
    if (nextIdeologyId !== ideologyId) {
      setIdeologyId(nextIdeologyId);
      // Sub-ideology selection is mandatory: force an explicit choice when switching ideology.
      setSubIdeologyId('');
      const defaultGov = getDefaultGovernmentForIdeology(nextIdeologyId);
      setGovernmentType(defaultGov);
    }
  };

  const handleSelectSubIdeology = (nextSubId) => {
    setValidationError('');
    setSubIdeologyId(nextSubId);
  };

  const handleSelectGovernment = (nextGovId) => {
    if (!allowedGovernments.includes(nextGovId)) return;
    setValidationError('');
    setGovernmentType(nextGovId);
  };

  const canProceed = useMemo(() => {
    if (activeStep === 'culture') return Boolean(selectedCulture);
    if (activeStep === 'ideology') return Boolean(selectedIdeology && selectedSubIdeology);
    if (activeStep === 'government') return allowedGovernments.includes(governmentType);
    return false;
  }, [activeStep, selectedCulture, selectedIdeology, selectedSubIdeology, allowedGovernments, governmentType]);

  const handleContinueOrConfirm = () => {
    setValidationError('');
    if (activeStep === 'culture') {
      setStepIndex(1);
      return;
    }
    if (activeStep === 'ideology') {
      if (!selectedSubIdeology) {
        setValidationError(t`Please select a sub-ideology before continuing.`);
        return;
      }
      if (!allowedGovernments.includes(governmentType)) {
        setGovernmentType(getDefaultGovernmentForIdeology(ideologyId));
      }
      setStepIndex(2);
      return;
    }
    if (activeStep === 'government') {
      if (!allowedGovernments.includes(governmentType)) {
        setValidationError(t`Selected government is not compatible with your ideology.`);
        return;
      }
      onComplete?.({
        culture: selectedCulture.id,
        ideology: selectedIdeology.id,
        subIdeology: selectedSubIdeology?.id || selectedIdeology.defaultSubIdeology,
        governmentType,
        electionTermDays: governmentType === 'democracy'
          ? clampElectionTermDays(electionTermDays)
          : DEFAULT_DEMOCRACY_TERM_DAYS,
      });
    }
  };

  const handleBack = () => {
    setValidationError('');
    if (stepIndex > 0) {
      setStepIndex(stepIndex - 1);
    } else if (onCancel) {
      onCancel();
    }
  };

  // Resolve active hero portrait, emblem, title, accent & subtitle for the tall showcase panel
  const heroVisual = useMemo(() => {
    if (activeStep === 'culture') {
      return {
        portraitUrl: selectedCulture.portraitUrl,
        portraitPosition: selectedCulture.portraitPosition || '50% 18%',
        emblemId: selectedCulture.emblemId,
        accent: selectedCulture.theme.gold || selectedCulture.theme.accent,
        eyebrow: t`Faction Culture`,
        title: selectedCulture.name,
        tagline: selectedCulture.tagline,
      };
    }
    if (activeStep === 'ideology') {
      return {
        portraitUrl: selectedIdeology.portraitUrl,
        portraitPosition: selectedIdeology.portraitPosition || '50% 18%',
        emblemId: selectedIdeology.emblemId,
        accent: selectedIdeology.accent,
        eyebrow: t`Faction Ideology`,
        title: selectedIdeology.name,
        tagline: selectedIdeology.tagline,
      };
    }
    return {
      portraitUrl: selectedGovernment.portraitUrl,
      portraitPosition: selectedGovernment.portraitPosition || '50% 18%',
      emblemId: selectedGovernment.emblemId,
      accent: selectedGovernment.accent,
      eyebrow: t`Government Type`,
      title: selectedGovernment.name,
      tagline: selectedGovernment.tagline,
    };
  }, [activeStep, selectedCulture, selectedIdeology, selectedGovernment]);

  return (
    <section
      className="fc-wizard"
      data-faction-culture={selectedCulture.id}
      style={cultureThemeStyle}
    >
      {/* Top Step Progress Header */}
      <header className="fc-wizard-stepper" aria-label={t`Faction creation steps`}>
        {[
          { key: 'culture', num: 1, label: t`Culture`, chosen: selectedCulture.name },
          {
            key: 'ideology',
            num: 2,
            label: t`Ideology`,
            chosen: selectedSubIdeology
              ? `${selectedIdeology.name} · ${selectedSubIdeology.name}`
              : (stepIndex >= 1 ? selectedIdeology.name : ''),
          },
          {
            key: 'government',
            num: 3,
            label: t`Government`,
            chosen: stepIndex >= 2 ? selectedGovernment.name : '',
          },
        ].map((step, idx) => {
          const isCurrent = idx === stepIndex;
          const isCompleted = idx < stepIndex;
          const canJump = idx < stepIndex;
          return (
            <button
              key={step.key}
              type="button"
              className={`fc-step-tab${isCurrent ? ' is-current' : ''}${isCompleted ? ' is-done' : ''}`}
              disabled={!canJump && !isCurrent}
              onClick={() => {
                if (canJump) {
                  setValidationError('');
                  setStepIndex(idx);
                }
              }}
            >
              <span className="fc-step-num">{step.num}</span>
              <span className="fc-step-copy">
                <strong>{step.label}</strong>
                {step.chosen ? <small>{step.chosen}</small> : null}
              </span>
            </button>
          );
        })}
      </header>

      {/* Main Two-Column Grand Strategy Layout: Tall Full-Bleed Portrait Card + Selection Catalog */}
      <div className="fc-wizard-stage">
        {/* Left/Primary Portrait Card — image reaches flush to the very top edge */}
        <article className={`fc-wizard-hero-card${activeStep === 'ideology' ? ' is-step-ideology' : ''}`}>
          <div className="fc-wizard-portrait-frame">
            <img
              src={heroVisual.portraitUrl}
              alt={heroVisual.title}
              className="fc-wizard-portrait-img"
              style={{ objectPosition: heroVisual.portraitPosition }}
            />
            <div className="fc-wizard-portrait-scrim" aria-hidden="true" />
            <div className="fc-wizard-portrait-crest" style={{ borderColor: heroVisual.accent }}>
              <FactionGovernanceEmblem
                emblemId={heroVisual.emblemId}
                size={26}
                color={heroVisual.accent}
              />
            </div>
          </div>

          <div className="fc-wizard-hero-body">
            <div className="fc-wizard-hero-heading">
              <span className="fc-wizard-eyebrow">{heroVisual.eyebrow}</span>
              <h3 className="fc-wizard-system-title">{heroVisual.title}</h3>
              <p className="fc-wizard-system-tagline">{heroVisual.tagline}</p>
            </div>

            {/* Step 1 Details: Culture Localized Ranks & Roles */}
            {activeStep === 'culture' && (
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
            )}

            {/* Step 2 Details: Mandatory Sub-Ideology Selector directly below Ideology Name */}
            {activeStep === 'ideology' && (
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
                    <span className="fc-subideology-prompt">
                      {t`Choose one branch below`}
                    </span>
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
                        onClick={() => handleSelectSubIdeology(sub.id)}
                      >
                        <span className="fc-subideology-opt-title">
                          {sub.name}
                          {sub.isLiberal ? ` · ${t`Liberal (45g NAP)`}` : ''}
                        </span>
                        <span className="fc-subideology-opt-desc">{sub.description}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="fc-wizard-perks-list">
                  <span className="fc-wizard-meta-label">{t`Ideological Doctrines`}</span>
                  <ul>
                    {(selectedIdeology.modifiers || []).map((perk) => (
                      <li key={perk}>{perk}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* Step 3 Details: Government Mechanics & Democratic Term Control */}
            {activeStep === 'government' && (
              <div className="fc-wizard-detail-block">
                <div className="fc-wizard-perks-list">
                  <span className="fc-wizard-meta-label">{t`Constitutional Rules`}</span>
                  <ul>
                    {selectedGovernment.rules.map((rule) => (
                      <li key={rule}>{rule}</li>
                    ))}
                  </ul>
                </div>

                {governmentType === 'democracy' && (
                  <div className="fc-term-config">
                    <div className="fc-term-config-head">
                      <label htmlFor="fc-election-term-range">
                        {t`Presidential / Leadership Term Length`}
                      </label>
                      <strong>{electionTermDays} {t`days`}</strong>
                    </div>
                    <input
                      id="fc-election-term-range"
                      type="range"
                      min={MIN_DEMOCRACY_TERM_DAYS}
                      max={MAX_DEMOCRACY_TERM_DAYS}
                      step="1"
                      value={electionTermDays}
                      onInput={(evt) => setElectionTermDays(
                        clampElectionTermDays(evt.currentTarget.value),
                      )}
                    />
                    <div className="fc-term-scale">
                      <span>{t`2 weeks (14d)`}</span>
                      <span>{t`1 month (30d)`}</span>
                      <span>{t`2 months (60d)`}</span>
                    </div>
                  </div>
                )}

                <div className="fc-wizard-summary-line">
                  <span>{selectedCulture.name}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedIdeology.name} ({selectedSubIdeology?.name || selectedIdeology.defaultSubIdeology})</span>
                  <span aria-hidden="true">·</span>
                  <span>{selectedGovernment.name}</span>
                </div>
              </div>
            )}

            {validationError && (
              <p className="errormessage fc-wizard-error" role="alert">
                {validationError}
              </p>
            )}

            {/* Footer with Confirm / Continue strictly anchored bottom-right */}
            <footer className="fc-wizard-footer">
              <button
                type="button"
                className="fc-wizard-btn-secondary"
                onClick={handleBack}
              >
                {stepIndex === 0 ? t`Cancel` : t`Back`}
              </button>
              <button
                type="button"
                className="fc-wizard-btn-confirm"
                disabled={!canProceed}
                onClick={handleContinueOrConfirm}
              >
                {activeStep === 'government' ? t`Confirm` : t`Continue`}
              </button>
            </footer>
          </div>
        </article>

        {/* Right/Secondary Selection Catalog */}
        <aside className="fc-wizard-picker" aria-label={heroVisual.eyebrow}>
          {activeStep === 'culture' && (
            <>
              <div className="fc-picker-head">
                <h4>{t`Select Your Culture`}</h4>
                <span>{FACTION_CULTURES.length} {t`cultures`}</span>
              </div>
              <div className="fc-culture-grid">
                {FACTION_CULTURES.map((culture) => {
                  const isSelected = culture.id === cultureId;
                  return (
                    <button
                      key={culture.id}
                      type="button"
                      className={`fc-picker-card fc-culture-card${isSelected ? ' is-selected' : ''}`}
                      style={getCultureThemeStyle(culture.id)}
                      onClick={() => {
                        setValidationError('');
                        setCultureId(culture.id);
                      }}
                    >
                      <div className="fc-picker-thumb">
                        <img
                          src={culture.portraitUrl}
                          alt=""
                          loading="lazy"
                          style={{ objectPosition: culture.portraitPosition || '50% 18%' }}
                        />
                        <div className="fc-picker-thumb-scrim" aria-hidden="true" />
                        <span className="fc-picker-thumb-emblem">
                          <FactionGovernanceEmblem
                            emblemId={culture.emblemId}
                            size={16}
                            color={culture.theme.gold || culture.theme.accent}
                          />
                        </span>
                      </div>
                      <div className="fc-picker-card-copy">
                        <strong>{culture.name}</strong>
                        <small>{culture.ranks.empire}</small>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {activeStep === 'ideology' && (
            <>
              <div className="fc-picker-head">
                <h4>{t`Select Your Ideology`}</h4>
                <span>{FACTION_IDEOLOGIES.length} {t`ideologies`}</span>
              </div>
              <div className="fc-ideology-grid">
                {FACTION_IDEOLOGIES.map((ideology) => {
                  const isSelected = ideology.id === ideologyId;
                  return (
                    <button
                      key={ideology.id}
                      type="button"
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
                        <span className="fc-picker-thumb-emblem">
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
                        <p>{(ideology.modifiers && ideology.modifiers[0]) || ideology.tagline}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {activeStep === 'government' && (
            <>
              <div className="fc-picker-head">
                <h4>{t`Select Government Type`}</h4>
                <span>{allowedGovernments.length} / {FACTION_GOVERNMENTS.length} {t`compatible`}</span>
              </div>
              <div className="fc-government-grid">
                {FACTION_GOVERNMENTS.map((gov) => {
                  const isAllowed = allowedGovernments.includes(gov.id);
                  const isSelected = gov.id === governmentType && isAllowed;
                  let lockNote = '';
                  if (!isAllowed) {
                    if (ideologyId === 'democracy') {
                      lockNote = t`Democracy ideology requires Democracy government`;
                    } else if (gov.id === 'tyranny') {
                      lockNote = t`Exclusive to Fascism`;
                    } else if (gov.id === 'commune') {
                      lockNote = t`Available to Communism & Anarchism`;
                    } else if (gov.id === 'democracy') {
                      lockNote = t`Available to Democracy & Socialism`;
                    } else {
                      lockNote = t`Incompatible with ${selectedIdeology.name}`;
                    }
                  }
                  return (
                    <button
                      key={gov.id}
                      type="button"
                      disabled={!isAllowed}
                      className={`fc-picker-card fc-gov-card${isSelected ? ' is-selected' : ''}${!isAllowed ? ' is-locked' : ''}`}
                      style={{ '--fc-card-accent': gov.accent }}
                      onClick={() => handleSelectGovernment(gov.id)}
                    >
                      <div className="fc-picker-thumb fc-picker-thumb-tall">
                        <img
                          src={gov.portraitUrl}
                          alt=""
                          loading="lazy"
                          style={{ objectPosition: gov.portraitPosition || '50% 18%' }}
                        />
                        <div className="fc-picker-thumb-scrim" aria-hidden="true" />
                        <span className="fc-picker-thumb-emblem">
                          <FactionGovernanceEmblem
                            emblemId={gov.emblemId}
                            size={18}
                            color={gov.accent}
                          />
                        </span>
                      </div>
                      <div className="fc-picker-card-copy">
                        <strong>{gov.name}</strong>
                        <p>{isAllowed ? gov.tagline : lockNote}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </aside>
      </div>
    </section>
  );
};

export default FactionCreationWizard;
