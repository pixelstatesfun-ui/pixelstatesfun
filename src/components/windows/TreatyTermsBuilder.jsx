/*
 * Multi-condition Treaty & NAP Terms Builder.
 * Supports ideology-aware NAP clauses (Liberal Democracy 45 coins/day tribute,
 * Communism Collectivize, Anarchism Plunder, Fascism 50% Treasury Confiscation).
 */
/* eslint-disable max-len */

import { useMemo, useRef, useState } from 'preact/hooks';
import { t } from 'ttag';
import {
  LIBERAL_DEMOCRACY_MAX_NAP_TRIBUTE,
  STANDARD_MAX_NAP_TRIBUTE,
  getAllowedNapSpecialClauses,
  getMaxNapTributePerDay,
  isLiberalDemocracy,
} from '../../utils/factionGovernance.js';

export const TREATY_TERM_TYPES = [
  { value: 'abandon_territory', label: t`Abandon territory` },
  { value: 'cease_activity', label: t`Cease activity in territory` },
  { value: 'sever_ally', label: t`Sever alliance / leave pact` },
  { value: 'tribute', label: t`Daily Tribute` },
  { value: 'surrender_restrictions', label: t`Surrender restrictions` },
  { value: 'collectivize', label: t`Collectivize (Communism)` },
  { value: 'plunder', label: t`Plunder (Anarchism)` },
  { value: 'treasury_confiscation', label: t`Treasury Confiscation (Fascism)` },
];

export const SEVER_TARGET_KINDS = [
  { value: 'union', label: t`Leave Union` },
  { value: 'coalition', label: t`Leave / Dissolve Coalition` },
  { value: 'bilateral', label: t`Break Bilateral Pact` },
];

export function formatTreatyTermSummary(term) {
  if (!term) return '';
  if (typeof term === 'string') return term;
  if (term.type === 'tribute') {
    const amt = Math.max(
      1,
      Math.min(LIBERAL_DEMOCRACY_MAX_NAP_TRIBUTE, Math.round(Number(term.dailyAmount) || 0)),
    );
    const extra = term.description ? ` — ${term.description}` : '';
    return `${amt} ${t`coins/day`}${extra}`;
  }
  if (term.type === 'collectivize') {
    const extra = term.description ? ` — ${term.description}` : '';
    return `${t`Seize 50% of opposing treasury & 50% of top 2 richest members' gold (25% Commune treasury, 75% members)`}${extra}`;
  }
  if (term.type === 'plunder') {
    const extra = term.description ? ` — ${term.description}` : '';
    return `${t`Seize 10% of every opposing member's gold, distributed among Anarchist members`}${extra}`;
  }
  if (term.type === 'treasury_confiscation') {
    const extra = term.description ? ` — ${term.description}` : '';
    return `${t`Seize 50% of the opposing faction's treasury`}${extra}`;
  }
  if (term.type === 'sever_ally') {
    const kindLabel = term.severKind === 'union'
      ? t`Leave Union`
      : term.severKind === 'coalition'
        ? (term.forcesCoalitionDissolution
            ? t`Dissolve Coalition (Target is Leader)`
            : t`Leave Coalition`)
        : t`Break Bilateral Pact`;
    const pactTitle = term.targetPactName
      || (term.targetPactId ? `#${term.targetPactId}` : (term.allyFactionId ? `#${term.allyFactionId}` : ''));
    const extra = term.description ? ` — ${term.description}` : '';
    return `${kindLabel}${pactTitle ? `: ${pactTitle}` : ''}${extra}`;
  }
  return term.description || term.restrictions || '';
}

const TreatyTermsBuilder = ({
  terms = [],
  onChange,
  targetFactionId = null,
  targetPacts = [],
  proposerIdeology = null,
  proposerSubIdeology = null,
}) => {
  const [draftType, setDraftType] = useState('abandon_territory');
  const [draftSeverKind, setDraftSeverKind] = useState('coalition');
  const [draftPactId, setDraftPactId] = useState('');
  const [draftTributeAmount, setDraftTributeAmount] = useState(10);
  const [draftText, setDraftText] = useState('');
  const termSeqRef = useRef(0);

  const maxTribute = useMemo(
    () => getMaxNapTributePerDay({
      ideology: proposerIdeology,
      subIdeology: proposerSubIdeology,
    }),
    [proposerIdeology, proposerSubIdeology],
  );
  const liberalBonusActive = useMemo(
    () => isLiberalDemocracy(proposerIdeology, proposerSubIdeology),
    [proposerIdeology, proposerSubIdeology],
  );
  const allowedSpecialClauses = useMemo(
    () => getAllowedNapSpecialClauses(proposerIdeology),
    [proposerIdeology],
  );

  const availableTermTypes = useMemo(() => {
    const base = [
      { value: 'abandon_territory', label: t`Abandon territory` },
      { value: 'cease_activity', label: t`Cease activity in territory` },
      { value: 'sever_ally', label: t`Sever alliance / leave pact` },
      {
        value: 'tribute',
        label: liberalBonusActive
          ? `${t`Daily Tribute`} (${t`max`} ${maxTribute} ${t`coins/day`} · ${t`Liberal`})`
          : `${t`Daily Tribute`} (${t`max`} ${STANDARD_MAX_NAP_TRIBUTE} ${t`coins/day`})`,
      },
      { value: 'surrender_restrictions', label: t`Surrender restrictions` },
    ];
    if (allowedSpecialClauses.includes('collectivize')) {
      base.push({
        value: 'collectivize',
        label: t`Collectivize — Seize 50% Treasury & Top 2 Players (Communism)`,
      });
    }
    if (allowedSpecialClauses.includes('plunder')) {
      base.push({
        value: 'plunder',
        label: t`Plunder — Seize 10% Gold from All Opposing Members (Anarchism)`,
      });
    }
    if (allowedSpecialClauses.includes('treasury_confiscation')) {
      base.push({
        value: 'treasury_confiscation',
        label: t`Treasury Confiscation — Seize 50% Opposing Treasury (Fascism)`,
      });
    }
    return base;
  }, [allowedSpecialClauses, liberalBonusActive, maxTribute]);

  const matchingPacts = targetPacts.filter((pact) => {
    if (draftSeverKind === 'union') return pact.allianceType === 'union';
    if (draftSeverKind === 'coalition') return pact.allianceType === 'coalition';
    return pact.allianceType === 'alliance' || pact.allianceType === 'bilateral';
  });

  const selectedPact = matchingPacts.find(
    (pact) => String(pact.id) === String(draftPactId),
  ) || null;

  const targetIsCoalitionLeader = Boolean(
    draftType === 'sever_ally'
    && draftSeverKind === 'coalition'
    && selectedPact
    && Number(selectedPact.founderFactionId || selectedPact.leaderFactionId) === Number(targetFactionId),
  );

  const isSpecialIdeologyClause = (
    draftType === 'collectivize'
    || draftType === 'plunder'
    || draftType === 'treasury_confiscation'
  );

  const alreadyHasSpecialClause = isSpecialIdeologyClause
    && terms.some((existing) => existing?.type === draftType);

  const addTerm = () => {
    if (draftType === 'tribute') {
      const clamped = Math.max(1, Math.min(maxTribute, Math.round(Number(draftTributeAmount) || 0)));
      if (clamped < 1) return;
      termSeqRef.current += 1;
      const nextTerm = {
        id: `term-${termSeqRef.current}`,
        type: 'tribute',
        dailyAmount: clamped,
        description: draftText.trim(),
      };
      onChange([...terms, nextTerm]);
      setDraftText('');
      return;
    }

    if (isSpecialIdeologyClause) {
      if (alreadyHasSpecialClause) return;
      termSeqRef.current += 1;
      const nextTerm = {
        id: `term-${termSeqRef.current}`,
        type: draftType,
        description: draftText.trim(),
      };
      onChange([...terms, nextTerm]);
      setDraftText('');
      return;
    }

    if (draftType === 'sever_ally') {
      if (!selectedPact && !draftText.trim()) return;
      termSeqRef.current += 1;
      const nextTerm = {
        id: `term-${termSeqRef.current}`,
        type: 'sever_ally',
        severKind: draftSeverKind,
        targetPactId: selectedPact ? Number(selectedPact.id) : null,
        targetPactName: selectedPact ? selectedPact.name : draftText.trim(),
        forcesCoalitionDissolution: targetIsCoalitionLeader,
        description: draftText.trim(),
      };
      onChange([...terms, nextTerm]);
      setDraftPactId('');
      setDraftText('');
      return;
    }

    if (!draftText.trim()) return;
    termSeqRef.current += 1;
    const nextTerm = {
      id: `term-${termSeqRef.current}`,
      type: draftType,
      description: draftText.trim(),
      ...(draftType === 'surrender_restrictions'
        ? { restrictions: draftText.trim() }
        : {}),
    };
    onChange([...terms, nextTerm]);
    setDraftText('');
  };

  const removeTerm = (idx) => {
    onChange(terms.filter((_, i) => i !== idx));
  };

  return (
    <div className="faction-system-section treaty-terms-builder">
      <div className="treaty-terms-builder-head">
        <strong>{t`Agreement Conditions`}</strong>
        <span className="stattext">
          {terms.length} {terms.length === 1 ? t`condition` : t`conditions`}
        </span>
      </div>

      {terms.length > 0 ? (
        <ul className="treaty-terms-list">
          {terms.map((term, idx) => {
            const typeObj = TREATY_TERM_TYPES.find((o) => o.value === term.type);
            return (
              <li key={term.id || idx} className="treaty-term-item">
                <div className="treaty-term-copy">
                  <strong>{typeObj ? typeObj.label : term.type}</strong>
                  <span aria-hidden="true">·</span>
                  <span>{formatTreatyTermSummary(term)}</span>
                  {term.forcesCoalitionDissolution && (
                    <span className="treaty-term-warning-text">
                      [{t`Forces Coalition Dissolution`}]
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="treaty-term-remove"
                  onClick={() => removeTerm(idx)}
                  aria-label={t`Remove condition`}
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="faction-empty">
          {t`Optional: add extra conditions below (e.g., cease activity, abandon territory, sever an alliance, or an ideology-specific clause). Leave empty for a standard NAP.`}
        </p>
      )}

      <div className="client-form treaty-terms-composer">
        <div className="form-group">
          <label>
            <span>{t`Condition`}</span>
            <select
              value={draftType}
              onChange={(e) => {
                setDraftType(e.currentTarget.value);
                setDraftPactId('');
              }}
            >
              {availableTermTypes.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
        </div>

        {draftType === 'sever_ally' && (
          <div className="treaty-sever-controls">
            <div className="form-group">
              <label>
                <span>{t`Pact Type to Sever`}</span>
                <select
                  value={draftSeverKind}
                  onChange={(e) => {
                    setDraftSeverKind(e.currentTarget.value);
                    setDraftPactId('');
                  }}
                >
                  {SEVER_TARGET_KINDS.map((kind) => (
                    <option key={kind.value} value={kind.value}>{kind.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="form-group">
              <label>
                <span>{t`Target Pact`}</span>
                <select
                  value={draftPactId}
                  onChange={(e) => setDraftPactId(e.currentTarget.value)}
                >
                  <option value="">
                    {matchingPacts.length
                      ? t`Select target faction's pact...`
                      : t`No matching active pacts found (specify below)`}
                  </option>
                  {matchingPacts.map((pact) => {
                    const isLeader = Number(pact.founderFactionId || pact.leaderFactionId)
                      === Number(targetFactionId);
                    return (
                      <option key={pact.id} value={pact.id}>
                        {pact.name}
                        {pact.allianceType === 'coalition' && isLeader
                          ? ` (${t`Coalition Leader — Dissolves Coalition`})`
                          : ''}
                      </option>
                    );
                  })}
                </select>
              </label>
            </div>

            {targetIsCoalitionLeader && (
              <div className="errormessage" role="note">
                <strong>{t`Coalition Leader Clause:`}</strong>{' '}
                {t`Because the target faction leads this coalition, accepting this condition will automatically dissolve the entire coalition.`}
              </div>
            )}
          </div>
        )}

        {draftType === 'tribute' && (
          <div className="form-group">
            <label>
              <span>
                {t`Daily Tribute Amount`} (1–{maxTribute} {t`coins/day`})
              </span>
              <input
                type="number"
                min="1"
                max={String(maxTribute)}
                step="1"
                value={draftTributeAmount}
                onInput={(e) => setDraftTributeAmount(
                  Math.max(1, Math.min(maxTribute, Math.round(Number(e.currentTarget.value) || 1))),
                )}
              />
            </label>
            {liberalBonusActive && (
              <small>
                {t`Liberal Democracy bonus active: daily tribute demand limit raised to 45 coins/day.`}
              </small>
            )}
          </div>
        )}

        {isSpecialIdeologyClause && (
          <div className="fc-treaty-ideology-note" role="note">
            {draftType === 'collectivize' && (
              <p>
                <strong>{t`Collectivize:`}</strong>{' '}
                {t`Upon ratification, seizes 50% of the opposing faction's treasury plus 50% of the gold held by their top 2 richest players. 25% enters your Commune treasury and 75% is distributed among your members.`}
              </p>
            )}
            {draftType === 'plunder' && (
              <p>
                <strong>{t`Plunder:`}</strong>{' '}
                {t`Upon ratification, seizes 10% of every opposing faction member's gold and distributes the entire haul among your Anarchist members.`}
              </p>
            )}
            {draftType === 'treasury_confiscation' && (
              <p>
                <strong>{t`Treasury Confiscation:`}</strong>{' '}
                {t`Upon ratification, seizes 50% of the opposing faction's treasury directly into your faction treasury.`}
              </p>
            )}
          </div>
        )}

        <div className="form-group">
          <label>
            <span>
              {draftType === 'sever_ally'
                ? t`Additional clause notes (optional if pact selected)`
                : (draftType === 'tribute' || isSpecialIdeologyClause)
                  ? t`Clause note (optional)`
                  : t`Condition details`}
            </span>
            <input
              type="text"
              value={draftText}
              placeholder={
                draftType === 'abandon_territory'
                  ? t`e.g. Withdraw from northern sector [120, -40]`
                  : draftType === 'cease_activity'
                    ? t`e.g. No pixel placement inside protected border`
                    : draftType === 'sever_ally'
                      ? t`e.g. Pact name or severance deadline`
                      : draftType === 'tribute'
                        ? t`e.g. Paid daily from loser treasury`
                        : isSpecialIdeologyClause
                          ? t`Optional proclamation or justification`
                          : t`e.g. Demilitarized zone or reparations`
              }
              onInput={(e) => setDraftText(e.currentTarget.value)}
            />
          </label>
        </div>

        <div className="form-actions">
          <button
            type="button"
            className="treaty-add-btn"
            onClick={addTerm}
            disabled={draftType === 'tribute'
              ? Number(draftTributeAmount) < 1
              : isSpecialIdeologyClause
                ? alreadyHasSpecialClause
                : draftType === 'sever_ally'
                  ? (!selectedPact && !draftText.trim())
                  : !draftText.trim()}
          >
            + {alreadyHasSpecialClause ? t`Clause Added` : t`Add Condition`}
          </button>
        </div>
      </div>
    </div>
  );
};

export default TreatyTermsBuilder;
