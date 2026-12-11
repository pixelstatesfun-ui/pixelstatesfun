/*
 * Read-only Non-Aggression Pact (NAP) content viewer modal.
 * Shared by Diplomatic News and Faction Profile views so players can inspect
 * full signatories, status, effective dates, treaty clauses, and protected zones.
 */
/* eslint-disable max-len */

import { useEffect, useState } from 'preact/hooks';
import { t } from 'ttag';
import { api } from '../../utils/utag.js';
import { summarizeTreatyTerm } from '../../utils/diplomacyRules.js';

function formatDateValue(val) {
  if (!val) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString();
}

function formatDateTimeValue(val) {
  if (!val) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString();
}

function getStatusMeta(status) {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'active') return { label: t`Active`, cls: 'status-active' };
  if (normalized === 'pending') return { label: t`Awaiting review`, cls: 'status-pending' };
  if (normalized === 'broken' || normalized === 'terminated' || normalized === 'cancelled') {
    return { label: t`Terminated`, cls: 'status-broken' };
  }
  if (normalized === 'rejected') return { label: t`Rejected`, cls: 'status-rejected' };
  return { label: normalized || t`Recorded`, cls: 'status-pending' };
}

function extractTerritoryZones(territory, labelA, labelB) {
  if (!territory || typeof territory !== 'object') return [];
  const zones = [];
  const proposerZone = territory.proposerZone || territory.myTerritory || null;
  const targetZone = territory.targetZone || territory.targetTerritory || null;
  const ceaseZone = territory.ceaseActivityZone || null;

  if (proposerZone && proposerZone.x1 !== undefined) {
    zones.push({
      key: 'proposer',
      title: labelA ? `${labelA} — ${t`Protected Territory`}` : t`Proposer Protected Territory`,
      zone: proposerZone,
    });
  }
  if (targetZone && targetZone.x1 !== undefined) {
    zones.push({
      key: 'target',
      title: labelB ? `${labelB} — ${t`Protected Territory`}` : t`Counterparty Protected Territory`,
      zone: targetZone,
    });
  }
  if (ceaseZone && ceaseZone.x1 !== undefined) {
    const party = territory.ceaseActivityParty || ceaseZone.party || 'both';
    const partyLabel = party === 'proposer'
      ? (labelA || t`Proposer`)
      : party === 'target'
        ? (labelB || t`Counterparty`)
        : t`Both Factions`;
    zones.push({
      key: 'cease',
      title: `${t`Cease-Activity Zone`} (${partyLabel})`,
      zone: ceaseZone,
    });
  }
  if (!zones.length && territory.x1 !== undefined && territory.y1 !== undefined) {
    zones.push({
      key: 'primary',
      title: t`Protected Territory`,
      zone: territory,
    });
  }
  return zones;
}

function buildSignatories(details) {
  if (!details) return [];
  if (details.factionAInfo || details.factionBInfo) {
    return [details.factionAInfo, details.factionBInfo].filter(Boolean);
  }
  if (Array.isArray(details.factions) && details.factions.length > 0) {
    return details.factions;
  }
  const list = [];
  if (details.factionA || details.tagA || details.nameA) {
    list.push({
      id: details.factionA || null,
      tag: details.tagA || '',
      name: details.nameA || details.tagA || (details.factionA ? `Faction #${details.factionA}` : ''),
    });
  }
  if (details.factionB || details.tagB || details.nameB) {
    list.push({
      id: details.factionB || null,
      tag: details.tagB || '',
      name: details.nameB || details.tagB || (details.factionB ? `Faction #${details.factionB}` : ''),
    });
  }
  if (!list.length && details.otherFaction) {
    list.push(details.otherFaction);
  }
  return list;
}

function normalizeDisplayTerms(details) {
  if (!details) return [];
  const raw = Array.isArray(details.rawTerms) && details.rawTerms.length > 0
    ? details.rawTerms
    : details.terms;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (item && typeof item === 'object' && item.label && item.summary !== undefined) {
        return item;
      }
      return summarizeTreatyTerm(item);
    })
    .filter(Boolean);
}

const NapDetailsModal = ({
  nap = null,
  napId = null,
  onClose,
  onOpenFaction = null,
}) => {
  const resolvedNapId = Number(napId || nap?.napId || nap?.id || 0);
  const [details, setDetails] = useState(nap || null);
  const [loading, setLoading] = useState(resolvedNapId > 0);
  const [error, setError] = useState('');

  useEffect(() => {
    setDetails(nap || null);
    setError('');
    if (!resolvedNapId) {
      setLoading(false);
      return undefined;
    }
    let mounted = true;
    setLoading(true);
    fetch(api`/api/factions/naps/${resolvedNapId}`, { credentials: 'include' })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || t`Failed to load NAP content.`);
        return data;
      })
      .then((data) => {
        if (mounted && data?.nap) {
          setDetails((prev) => ({ ...(prev || {}), ...data.nap }));
        }
      })
      .catch((err) => {
        if (mounted) setError(err.message || t`Failed to load NAP content.`);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [nap, resolvedNapId]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const signatories = buildSignatories(details);
  const labelA = signatories[0]
    ? `${signatories[0].tag ? `[${signatories[0].tag}] ` : ''}${signatories[0].name || signatories[0].title || ''}`.trim()
    : '';
  const labelB = signatories[1]
    ? `${signatories[1].tag ? `[${signatories[1].tag}] ` : ''}${signatories[1].name || signatories[1].title || ''}`.trim()
    : '';
  const statusMeta = getStatusMeta(details?.status || details?.napStatus);
  const termsList = normalizeDisplayTerms(details);
  const territoryZones = extractTerritoryZones(details?.territory, labelA, labelB);

  const handleOpenFaction = (fac) => {
    if (!onOpenFaction || !fac) return;
    onClose?.();
    onOpenFaction(fac);
  };

  return (
    <div
      className="nap-details-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="nap-details-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nap-details-modal-title"
      >
        <div className="nap-details-header">
          <div className="nap-details-title-wrap">
            <h3 id="nap-details-modal-title">
              {t`Non-Aggression Pact`}
              {resolvedNapId > 0 ? ` #${resolvedNapId}` : ''}
            </h3>
            <span className={`faction-nap-status ${statusMeta.cls}`}>
              {statusMeta.label}
            </span>
          </div>
          <button
            type="button"
            className="nap-details-close"
            aria-label={t`Close`}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="nap-details-body">
          {loading && !details && (
            <p className="faction-empty" role="status">{t`Loading NAP details...`}</p>
          )}

          {error && (
            <p className="errormessage" role="alert">{error}</p>
          )}

          {signatories.length > 0 && (
            <div className="nap-details-section">
              <h4>{t`Signatory Factions`}</h4>
              <div className="nap-details-signatories">
                {signatories.map((fac, idx) => {
                  const text = `${fac.tag ? `[${fac.tag}] ` : ''}${fac.title || fac.name || t`Faction`}`;
                  return (
                    <span key={fac.id || `${fac.tag}-${idx}`} className="nap-details-signatory-item">
                      {idx > 0 && <span className="nap-details-vs" aria-hidden="true">↔</span>}
                      {onOpenFaction && fac.id ? (
                        <button
                          type="button"
                          className="modallink diplomatic-news-faction-link"
                          onClick={() => handleOpenFaction(fac)}
                        >
                          {text}
                        </button>
                      ) : (
                        <strong>{text}</strong>
                      )}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          <div className="nap-details-section">
            <h4>{t`Duration & Timeline`}</h4>
            <div className="nap-details-meta-grid">
              <div className="nap-details-meta-cell">
                <span className="stattext">{t`Start Date`}</span>
                <strong>{formatDateValue(details?.startDate) || t`Immediate`}</strong>
              </div>
              <div className="nap-details-meta-cell">
                <span className="stattext">{t`End Date`}</span>
                <strong>{formatDateValue(details?.endDate) || t`Indefinite`}</strong>
              </div>
              {details?.createdAt && (
                <div className="nap-details-meta-cell">
                  <span className="stattext">{t`Proposed`}</span>
                  <strong>{formatDateTimeValue(details.createdAt)}</strong>
                </div>
              )}
              {details?.decidedAt && (
                <div className="nap-details-meta-cell">
                  <span className="stattext">{t`Ratified / Decided`}</span>
                  <strong>{formatDateTimeValue(details.decidedAt)}</strong>
                </div>
              )}
            </div>
          </div>

          <div className="nap-details-section">
            <h4>{t`Treaty Clauses & Terms`}</h4>
            {termsList.length > 0 ? (
              <ul className="diplomatic-news-terms nap-details-terms-list">
                {termsList.map((term, idx) => (
                  <li key={`nap-term-${idx}`}>
                    <strong>{term.label || term.type || t`Clause`}</strong>
                    {term.summary ? `: ${term.summary}` : ''}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="faction-empty">
                {details?.summary || t`Standard mutual non-aggression terms with no extra written clauses.`}
              </p>
            )}
          </div>

          <div className="nap-details-section">
            <h4>{t`Protected Territory Zones`}</h4>
            {territoryZones.length > 0 ? (
              <div className="nap-details-zones">
                {territoryZones.map(({ key, title, zone }) => {
                  const width = Math.abs(Number(zone.x2) - Number(zone.x1)) + 1;
                  const height = Math.abs(Number(zone.y2) - Number(zone.y1)) + 1;
                  const modeLabel = zone.mode === 'polygon'
                    ? t`Polygon`
                    : zone.mode === 'freehand'
                      ? t`Freehand`
                      : zone.mode === 'template_mask'
                        ? t`Template Mask`
                        : t`Rectangle`;
                  return (
                    <div key={key} className="nap-details-zone-card">
                      <div className="nap-details-zone-title">{title}</div>
                      <div className="nap-details-zone-coords">
                        <span>{t`Canvas`} #{zone.canvasId ?? 0}</span>
                        <span aria-hidden="true">·</span>
                        <span>({zone.x1}, {zone.y1}) → ({zone.x2}, {zone.y2})</span>
                        <span aria-hidden="true">·</span>
                        <span>{width.toLocaleString()} × {height.toLocaleString()} {t`px`}</span>
                      </div>
                      <div className="nap-details-zone-sub">
                        <span>{t`Shape`}: {modeLabel}</span>
                        {Array.isArray(zone.polygon) && zone.polygon.length >= 3 && (
                          <span> · {zone.polygon.length} {t`vertices`}</span>
                        )}
                        {Number(zone.pixelCount) > 0 && (
                          <span> · {Number(zone.pixelCount).toLocaleString()} {t`masked px`}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="faction-empty">{t`No specific canvas territory coordinates attached.`}</p>
            )}
          </div>
        </div>

        <div className="nap-details-footer">
          <button type="button" onClick={onClose}>
            {t`Close`}
          </button>
        </div>
      </div>
    </div>
  );
};

export default NapDetailsModal;
