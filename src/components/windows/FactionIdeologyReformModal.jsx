/*
 * Once-per-lifetime Faction Ideology Reform Modal:
 * Allows a faction owner to reform their Ideology, mandatory Sub-Ideology,
 * and compatible Government Type a single time in the faction's entire lifetime.
 * Culture remains fixed.
 */
/* eslint-disable max-len */

import { useEffect, useMemo, useState } from 'preact/hooks';
import { t } from 'ttag';
import {
  DEFAULT_DEMOCRACY_TERM_DAYS,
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
  getGovernmentById,
  getIdeologyById,
  getSubIdeologyById,
} from '../../utils/factionGovernance.js';
import FactionGovernanceEmblem from '../FactionGovernanceEmblem.jsx';

const FactionIdeologyReformModal = ({
  faction,
  submitting = false,
  errorMessage = '',
  onConfirm,
  onClose,
}) => {
  const currentCulture = getCultureById(faction?.culture);
  const currentIdeology = getIdeologyById(faction?.ideology);
  const currentSubIdeology = getSubIdeologyById(currentIdeology.id, faction?.subIdeology);
  const currentGovernment = getGovernmentById(faction?.governmentType);

  const [ideologyId, setIdeologyId] = useState(currentIdeology.id);
  const [subIdeologyId, setSubIdeologyId] = useState(currentSubIdeology?.id || '');
  const [governmentType, setGovernmentType] = useState(currentGovernment.id);
  const [electionTermDays, setElectionTermDays] = useState(
    clampElectionTermDays(faction?.electionTermDays || DEFAULT_DEMOCRACY_TERM_DAYS),
  );
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    const handleKeyDown = (evt) => {
      if (evt.key === 'Escape' && !submitting) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [submitting, onClose]);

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
    () => getCultureThemeStyle(currentCulture.id),
    [currentCulture.id],
  );

  const evaluation = useMemo(() => evaluateIdeologyChangeRequest({
    currentCulture: currentCulture.id,
    currentIdeology: currentIdeology.id,
    currentSubIdeology: currentSubIdeology?.id || '',
    currentGovernmentType: currentGovernment.id,
    ideologyChangeCount: Number(faction?.ideologyChangeCount || 0),
    nextIdeology: ideologyId,
    nextSubIdeology: subIdeologyId,
    nextGovernmentType: governmentType,
    nextElectionTermDays: electionTermDays,
  }), [
    currentCulture.id,
    currentIdeology.id,
    currentSubIdeology?.id,
    currentGovernment.id,
    faction?.ideologyChangeCount,
    ideologyId,
    subIdeologyId,
    governmentType,
    electionTermDays,
  ]);

  const handleSelectIdeology = (nextId) => {
    setLocalError('');
    if (nextId !== ideologyId) {
      setIdeologyId(nextId);
      setSubIdeologyId('');
      const nextAllowed = getAllowedGovernmentsForIdeology(nextId);
      if (!nextAllowed.includes(governmentType)) {
        setGovernmentType(getDefaultGovernmentForIdeology(nextId));
      }
    }
  };

  const handleSelectSubIdeology = (nextSubId) => {
    setLocalError('');
    setSubIdeologyId(nextSubId);
  };

  const handleSelectGovernment = (nextGovId) => {
    if (!allowedGovernments.includes(nextGovId)) return;
    setLocalError('');
    setGovernmentType(nextGovId);
  };

  const handleSubmit = () => {
    setLocalError('');
    if (!selectedSubIdeology) {
      setLocalError(t`Please select a sub-ideology before confirming.`);
      return;
    }
    if (!evaluation.ok) {
      setLocalError(evaluation.error);
      return;
    }
    onConfirm?.({
      ideology: selectedIdeology.id,
      subIdeology: selectedSubIdeology.id,
      governmentType,
      electionTermDays: governmentType === 'democracy'
        ? clampElectionTermDays(electionTermDays)
        : DEFAULT_DEMOCRACY_TERM_DAYS,
    });
  };

  const displayError = errorMessage || localError;
  const isReady = Boolean(selectedSubIdeology && evaluation.ok && !submitting);

  return (
    <div className="fc-reform-overlay">
      <button
        type="button"
        className="fc-reform-backdrop"
        aria-label={t`Close dialog`}
        disabled={submitting}
        onClick={() => onClose?.()}
      />
      <div
        className="fc-reform-modal fc-wizard"
        role="dialog"
        aria-modal="true"
        aria-labelledby="fc-reform-title"
        data-faction-culture={currentCulture.id}
        style={cultureThemeStyle}
      >
        <header className="fc-reform-header">
          <div className="fc-reform-header-copy">
            <span className="fc-wizard-eyebrow">{t`One-Time Constitutional Reform`}</span>
            <h3 id="fc-reform-title">{t`Reform Faction Ideology`}</h3>
            <p>
              {t`Culture stays`}{' '}
              <strong>{currentCulture.name}</strong>.{' '}
              {t`Choose a new Ideology, mandatory Sub-Ideology, and compatible Government Type.`}
            </p>
          </div>
          <button
            type="button"
            className="fc-reform-close-btn"
            disabled={submitting}
            onClick={() => onClose?.()}
            aria-label={t`Close`}
          >
            ✕
          </button>
        </header>

        <div className="fc-reform-warning" role="note">
          <strong>{t`Permanent One-Time Action:`}</strong>{' '}
          {t`A faction may reform its ideology only once in its entire lifetime. Active tax rates will be adjusted to match the new regime's caps, and open election ballots will reset.`}
        </div>

        <div className="fc-wizard-stage fc-reform-stage">
          {/* Left Hero Portrait + Mandatory Sub-Ideology + Compatible Government */}
          <article className="fc-wizard-hero-card is-step-ideology">
            <div className="fc-wizard-portrait-frame">
              <img
                src={selectedIdeology.portraitUrl}
                alt={selectedIdeology.name}
                className="fc-wizard-portrait-img"
                style={{ objectPosition: selectedIdeology.portraitPosition || '50% 18%' }}
              />
              <div className="fc-wizard-portrait-scrim" aria-hidden="true" />
              <div className="fc-wizard-portrait-crest" style={{ borderColor: selectedIdeology.accent }}>
                <FactionGovernanceEmblem
                  emblemId={selectedIdeology.emblemId}
                  size={24}
                  color={selectedIdeology.accent}
                />
              </div>
            </div>

            <div className="fc-wizard-hero-body">
              <div className="fc-wizard-hero-heading">
                <span className="fc-wizard-eyebrow">{t`Selected Ideology`}</span>
                <h4 className="fc-wizard-system-title">{selectedIdeology.name}</h4>
                <p className="fc-wizard-system-tagline">{selectedIdeology.tagline}</p>
              </div>

              {/* Mandatory Sub-Ideology Picker */}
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
                    const isCurrentSub = selectedIdeology.id === currentIdeology.id
                      && sub.id === currentSubIdeology?.id;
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
                          {isCurrentSub ? ` · ${t`Current`}` : ''}
                        </span>
                        <span className="fc-subideology-opt-desc">{sub.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compatible Government Selector */}
              <div className="fc-wizard-detail-block fc-reform-gov-block">
                <div className="fc-subideology-header">
                  <span className="fc-wizard-meta-label">{t`Government Type`}</span>
                  <span className="fc-subideology-selected-name">
                    {selectedGovernment.name}
                  </span>
                </div>
                <div className="fc-reform-gov-row" role="radiogroup" aria-label={t`Government Type`}>
                  {FACTION_GOVERNMENTS.map((gov) => {
                    const isAllowed = allowedGovernments.includes(gov.id);
                    const isSelected = gov.id === governmentType && isAllowed;
                    return (
                      <button
                        key={gov.id}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        disabled={!isAllowed}
                        className={`fc-reform-gov-btn${isSelected ? ' is-selected' : ''}${!isAllowed ? ' is-locked' : ''}`}
                        onClick={() => handleSelectGovernment(gov.id)}
                      >
                        <FactionGovernanceEmblem
                          emblemId={gov.emblemId}
                          size={15}
                          color={isAllowed ? gov.accent : '#6b7280'}
                        />
                        <span>{gov.name}</span>
                      </button>
                    );
                  })}
                </div>

                {governmentType === 'democracy' && (
                  <div className="fc-term-config">
                    <div className="fc-term-config-head">
                      <label htmlFor="fc-reform-term-range">
                        {t`Leadership Election Term`}
                      </label>
                      <strong>{electionTermDays} {t`days`}</strong>
                    </div>
                    <input
                      id="fc-reform-term-range"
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
                      <span>{t`14d`}</span>
                      <span>{t`30d`}</span>
                      <span>{t`60d`}</span>
                    </div>
                  </div>
                )}
              </div>

              {displayError && (
                <p className="errormessage fc-wizard-error" role="alert">
                  {displayError}
                </p>
              )}

              <footer className="fc-wizard-footer">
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
                  disabled={!isReady}
                  onClick={handleSubmit}
                >
                  {submitting ? t`Reforming...` : t`Confirm Permanent Reform`}
                </button>
              </footer>
            </div>
          </article>

          {/* Right Catalog: All 6 Main Ideologies */}
          <aside className="fc-wizard-picker" aria-label={t`Choose Ideology`}>
            <div className="fc-picker-head">
              <h4>{t`Select New Ideology`}</h4>
              <span>{FACTION_IDEOLOGIES.length} {t`ideologies`}</span>
            </div>
            <div className="fc-ideology-grid">
              {FACTION_IDEOLOGIES.map((ideology) => {
                const isSelected = ideology.id === ideologyId;
                const isCurrent = ideology.id === currentIdeology.id;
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
                      <strong>
                        {ideology.name}
                        {isCurrent ? ` (${t`Current`})` : ''}
                      </strong>
                      <small>{ideology.subIdeologies.length} {t`branches`}</small>
                      <p>{(ideology.modifiers && ideology.modifiers[0]) || ideology.tagline}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default FactionIdeologyReformModal;
