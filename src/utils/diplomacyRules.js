/*
 * Pure diplomacy, territory, news formatting, and active pixel zone rules.
 * Shared across production MariaDB routes, UI helpers, and preview server.
 */

import {
  getIntersectingTiles,
  selectTileZoomForSpan,
} from './canvasSnapshotMath.js';
import { parseAutoWarEndMetadata } from './warInactivityRules.js';

export const ALLOWED_TREATY_TERM_TYPES = new Set([
  'cease_activity',
  'withdraw_territory',
  'cede_territory',
  'abandon_territory',
  'sever_ally',
  'sever_coalition',
  'sever_bilateral',
  'join_coalition',
  'surrender_restrictions',
  'tribute',
  'collectivize',
  'plunder',
  'treasury_confiscation',
  'custom',
  'protect_area',
  'no_attack',
  'border_agreement',
]);

export const DEFAULT_STANDARD_NAP_TERM = Object.freeze({
  type: 'no_attack',
  description: 'Mutual non-aggression pact.',
});

export function normalizeAllianceType(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (value === 'alliance' || value === 'bilateral') return 'alliance';
  if (value === 'union') return 'union';
  if (value === 'coalition') return 'coalition';
  return null;
}

export function normalizeAllianceTag(raw) {
  if (raw === undefined || raw === null) return null;
  const cleaned = String(raw).trim().toUpperCase();
  if (!cleaned) return null;
  if (!/^[A-Z0-9_-]{2,5}$/.test(cleaned)) {
    return { error: 'Pact tag must be 2 to 5 uppercase letters or numbers.' };
  }
  return cleaned;
}

/**
 * Checks whether a faction can create or join an alliance of targetAllianceType.
 * Rules:
 * - Multiple Bilateral Pacts ('alliance') are always allowed, even if already
 *   in a Union, Coalition, or other Bilateral Pacts.
 * - A faction can belong to at most ONE active Union or Coalition at a time.
 * - Cannot join the same alliance twice.
 */
export function canFactionJoinOrCreateAlliance(
  existingMemberships,
  targetAllianceType,
  targetAllianceId = null,
) {
  const normalizedTarget = normalizeAllianceType(targetAllianceType);
  if (!normalizedTarget) {
    return { ok: false, status: 400, error: 'Choose a valid alliance category.' };
  }

  const list = Array.isArray(existingMemberships) ? existingMemberships : [];
  if (targetAllianceId !== null && targetAllianceId !== undefined) {
    const alreadyInThis = list.some(
      (entry) => Number(entry.allianceId ?? entry.id) === Number(targetAllianceId),
    );
    if (alreadyInThis) {
      return { ok: false, status: 409, error: 'This faction is already a member of this pact.' };
    }
  }

  if (normalizedTarget === 'alliance') {
    return { ok: true };
  }

  const hasPrimaryBloc = list.some((entry) => {
    const type = normalizeAllianceType(entry.allianceType);
    return type === 'union' || type === 'coalition';
  });
  if (hasPrimaryBloc) {
    return {
      ok: false,
      status: 409,
      error: 'This faction already belongs to a Union or Coalition. You may still form Bilateral Pacts.',
    };
  }
  return { ok: true };
}

function clampInt(val, min, max, fallback = 0) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function sanitizePolygonPoints(rawPolygon) {
  if (!Array.isArray(rawPolygon) || rawPolygon.length < 3) return null;
  const pts = [];
  const limit = Math.min(rawPolygon.length, 500);
  for (let i = 0; i < limit; i += 1) {
    const pt = rawPolygon[i];
    if (Array.isArray(pt) && pt.length >= 2) {
      const x = Number(pt[0]);
      const y = Number(pt[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        pts.push([
          clampInt(x, -5000000, 5000000, 0),
          clampInt(y, -5000000, 5000000, 0),
        ]);
      }
    }
  }
  return pts.length >= 3 ? pts : null;
}

export function sanitizeSingleTerritory(raw, fallbackCanvasId = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const canvasId = clampInt(raw.canvasId ?? fallbackCanvasId, 0, 255, 0);
  const polygon = sanitizePolygonPoints(raw.polygon);

  let x1 = raw.x1 !== undefined ? clampInt(raw.x1, -5000000, 5000000, 0) : null;
  let y1 = raw.y1 !== undefined ? clampInt(raw.y1, -5000000, 5000000, 0) : null;
  let x2 = raw.x2 !== undefined ? clampInt(raw.x2, -5000000, 5000000, 0) : null;
  let y2 = raw.y2 !== undefined ? clampInt(raw.y2, -5000000, 5000000, 0) : null;

  if (polygon && (x1 === null || y1 === null || x2 === null || y2 === null)) {
    const xs = polygon.map((p) => p[0]);
    const ys = polygon.map((p) => p[1]);
    x1 = Math.min(...xs);
    y1 = Math.min(...ys);
    x2 = Math.max(...xs);
    y2 = Math.max(...ys);
  }

  if (x1 === null || y1 === null || x2 === null || y2 === null) {
    return null;
  }

  const mode = ['polygon', 'freehand', 'rect', 'template_mask'].includes(raw.mode)
    ? raw.mode
    : (polygon ? 'polygon' : 'rect');

  const out = {
    mode,
    canvasId,
    x1: Math.min(x1, x2),
    y1: Math.min(y1, y2),
    x2: Math.max(x1, x2),
    y2: Math.max(y1, y2),
  };

  if (polygon) out.polygon = polygon;
  if (Number.isFinite(Number(raw.pixelCount)) && Number(raw.pixelCount) > 0) {
    out.pixelCount = Math.round(Number(raw.pixelCount));
  }
  if (Number.isFinite(Number(raw.templateWidth)) && Number(raw.templateWidth) > 0) {
    out.templateWidth = Math.round(Number(raw.templateWidth));
  }
  if (Number.isFinite(Number(raw.templateHeight)) && Number(raw.templateHeight) > 0) {
    out.templateHeight = Math.round(Number(raw.templateHeight));
  }
  if (raw.templateId !== undefined && raw.templateId !== null) {
    const tid = Number(raw.templateId);
    if (Number.isSafeInteger(tid) && tid > 0) out.templateId = tid;
  }
  return out;
}

export function normalizeTerritoryPayload(raw, fallbackCanvasId = 0) {
  if (!raw || typeof raw !== 'object') return null;
  if (
    raw.myTerritory
    || raw.targetTerritory
    || raw.proposerZone
    || raw.targetZone
    || raw.ceaseActivityZone
  ) {
    const proposerZone = sanitizeSingleTerritory(
      raw.proposerZone || raw.myTerritory,
      fallbackCanvasId,
    );
    const targetZone = sanitizeSingleTerritory(
      raw.targetZone || raw.targetTerritory,
      fallbackCanvasId,
    );
    const ceaseActivityZone = sanitizeSingleTerritory(
      raw.ceaseActivityZone,
      fallbackCanvasId,
    );
    if (!proposerZone && !targetZone && !ceaseActivityZone) return null;
    const rawParty = String(raw.ceaseActivityParty || raw.ceaseActivityZone?.party || 'both')
      .trim()
      .toLowerCase();
    const ceaseActivityParty = ['proposer', 'target', 'both'].includes(rawParty)
      ? rawParty
      : 'both';
    const primary = proposerZone || targetZone || ceaseActivityZone;
    return {
      canvasId: primary.canvasId,
      x1: primary.x1,
      y1: primary.y1,
      x2: primary.x2,
      y2: primary.y2,
      mode: primary.mode,
      ...(primary.polygon ? { polygon: primary.polygon } : {}),
      myTerritory: proposerZone || null,
      targetTerritory: targetZone || null,
      proposerZone: proposerZone || null,
      targetZone: targetZone || null,
      ceaseActivityZone: ceaseActivityZone
        ? { ...ceaseActivityZone, party: ceaseActivityParty }
        : null,
      ceaseActivityParty: ceaseActivityZone ? ceaseActivityParty : null,
    };
  }
  return sanitizeSingleTerritory(raw, fallbackCanvasId);
}

export function normalizeTreatyTerms(rawTerms, fallbackNotesOrOptions = '') {
  const options = (fallbackNotesOrOptions && typeof fallbackNotesOrOptions === 'object')
    ? fallbackNotesOrOptions
    : { fallbackNotes: fallbackNotesOrOptions };
  const notes = typeof options.fallbackNotes === 'string'
    ? options.fallbackNotes.trim().slice(0, 1000)
    : '';
  const maxTribute = Math.max(1, Math.min(45, Math.round(Number(options.maxTribute) || 25)));
  if (typeof rawTerms === 'string') {
    const trimmed = rawTerms.trim();
    if (!trimmed) {
      return notes ? [{ type: 'custom', description: notes }] : [];
    }
    return [{ type: 'custom', description: trimmed.slice(0, 1000) }];
  }
  if (!Array.isArray(rawTerms)) {
    return notes ? [{ type: 'custom', description: notes }] : [];
  }
  const normalized = [];
  for (const item of rawTerms.slice(0, 20)) {
    if (typeof item === 'string') {
      const text = item.trim();
      if (text) normalized.push({ type: 'custom', description: text.slice(0, 500) });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const rawType = String(item.type || 'custom').trim();
    const type = ALLOWED_TREATY_TERM_TYPES.has(rawType) ? rawType : 'custom';
    const clean = { type };
    if (typeof item.description === 'string' && item.description.trim()) {
      clean.description = item.description.trim().slice(0, 500);
    }
    if (typeof item.restrictions === 'string' && item.restrictions.trim()) {
      clean.restrictions = item.restrictions.trim().slice(0, 500);
    }
    if (item.templateId !== undefined && item.templateId !== null && item.templateId !== '') {
      const tid = Number(item.templateId);
      if (Number.isSafeInteger(tid) && tid > 0) clean.templateId = tid;
    }
    if (item.allyFactionId !== undefined && item.allyFactionId !== null && item.allyFactionId !== '') {
      const aid = Number(item.allyFactionId);
      if (Number.isSafeInteger(aid) && aid > 0) clean.allyFactionId = aid;
    }
    if (item.targetPactId !== undefined && item.targetPactId !== null && item.targetPactId !== '') {
      const pid = Number(item.targetPactId);
      if (Number.isSafeInteger(pid) && pid > 0) clean.targetPactId = pid;
    }
    if (typeof item.targetPactName === 'string' && item.targetPactName.trim()) {
      clean.targetPactName = item.targetPactName.trim().slice(0, 80);
    }
    if (item.forcesCoalitionDissolution) {
      clean.forcesCoalitionDissolution = true;
    }
    if (item.coords && typeof item.coords === 'object') {
      clean.coords = sanitizeSingleTerritory(item.coords) || undefined;
    }
    if (type === 'tribute') {
      const amt = Math.max(1, Math.min(maxTribute, Math.round(Number(item.dailyAmount ?? item.amount) || 0)));
      if (amt > 0) {
        clean.dailyAmount = amt;
        if (!clean.description) {
          clean.description = `${amt} coins/day tribute`;
        }
      }
    }
    if (type === 'collectivize' && !clean.description) {
      clean.description = 'Seize 50% of opposing treasury & 50% of top 2 richest players (25% Commune treasury, 75% to members).';
    }
    if (type === 'plunder' && !clean.description) {
      clean.description = 'Seize 10% of every opposing player’s gold and distribute equally to Anarchist members.';
    }
    if (type === 'treasury_confiscation' && !clean.description) {
      clean.description = 'Seize 50% of the opposing faction’s treasury.';
    }
    if (typeof item.severKind === 'string' && ['union', 'coalition', 'bilateral'].includes(item.severKind)) {
      clean.severKind = item.severKind;
    }
    normalized.push(clean);
  }
  if (!normalized.length && notes) {
    normalized.push({ type: 'custom', description: notes });
  }
  return normalized;
}

/**
 * Resolves NAP terms so a Non-Aggression Pact is always valid even when no
 * optional extra clauses (such as cease_activity or tribute) are added.
 */
export function resolveNapTerms(rawTerms, fallbackNotesOrOptions = '') {
  const normalized = normalizeTreatyTerms(rawTerms, fallbackNotesOrOptions);
  if (normalized.length > 0) {
    return normalized;
  }
  return [{ ...DEFAULT_STANDARD_NAP_TERM }];
}

export function summarizeTreatyTerm(term) {
  if (typeof term === 'string') return { type: 'custom', label: 'Clause', summary: term };
  if (!term || typeof term !== 'object') return null;
  const labels = new Map([
    ['cease_activity', 'Cease Activity'],
    ['withdraw_territory', 'Withdraw From Area'],
    ['abandon_territory', 'Abandon Territory'],
    ['cede_territory', 'Cede Territory'],
    ['sever_ally', 'Sever Alliance'],
    ['sever_coalition', 'Sever Coalition'],
    ['sever_bilateral', 'Sever Bilateral Pact'],
    ['join_coalition', 'Join Coalition'],
    ['surrender_restrictions', 'Surrender Restrictions'],
    ['tribute', 'Daily Tribute'],
    ['collectivize', 'Collectivize'],
    ['plunder', 'Plunder'],
    ['treasury_confiscation', 'Treasury Confiscation'],
    ['protect_area', 'Protected Territory'],
    ['no_attack', 'Non-Aggression'],
    ['border_agreement', 'Border Agreement'],
    ['custom', 'Treaty Clause'],
  ]);
  const parts = [];
  if (term.type === 'tribute' && Number(term.dailyAmount) > 0) {
    parts.push(`${Number(term.dailyAmount)} coins/day`);
  }
  if (term.targetPactName) parts.push(term.targetPactName);
  if (term.description) parts.push(term.description);
  if (term.restrictions) parts.push(term.restrictions);
  if (term.forcesCoalitionDissolution) parts.push('Forces Coalition Dissolution');
  return {
    type: term.type || 'custom',
    label: labels.get(term.type) || 'Treaty Clause',
    summary: parts.join(' — '),
  };
}

function parseJsonValue(raw, fallback = null) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function formatDiplomaticNewsItem(row) {
  const tagA = row.tagA ? `[${row.tagA}]` : '';
  const nameA = row.nameA || row.titleA || row.tagA || `Faction #${row.factionA}`;
  const tagB = row.tagB ? `[${row.tagB}]` : '';
  const nameB = row.nameB || row.titleB || row.tagB || `Faction #${row.factionB}`;
  const labelA = tagA ? `${tagA} ${nameA}` : nameA;
  const labelB = tagB ? `${tagB} ${nameB}` : nameB;

  const factions = [];
  if (row.factionA) {
    factions.push({ id: Number(row.factionA), tag: row.tagA || '', name: nameA, title: nameA });
  }
  if (row.factionB && Number(row.factionB) !== Number(row.factionA)) {
    factions.push({ id: Number(row.factionB), tag: row.tagB || '', name: nameB, title: nameB });
  }

  let parsedTerms = row.terms;
  if (typeof parsedTerms === 'string') {
    try {
      parsedTerms = JSON.parse(parsedTerms);
    } catch {
      parsedTerms = parsedTerms ? [parsedTerms] : [];
    }
  }
  let termList = [];
  let notes = '';
  if (Array.isArray(parsedTerms)) {
    termList = parsedTerms.map(summarizeTreatyTerm).filter(Boolean);
  } else if (parsedTerms && typeof parsedTerms === 'object') {
    if (Array.isArray(parsedTerms.terms)) {
      termList = parsedTerms.terms.map(summarizeTreatyTerm).filter(Boolean);
    } else if (typeof parsedTerms.terms === 'string' && parsedTerms.terms.trim()) {
      notes = parsedTerms.terms.trim();
    }
    if (typeof parsedTerms.notes === 'string' && parsedTerms.notes.trim()) {
      notes = parsedTerms.notes.trim();
    }
  }

  // Fallback to joined FactionNaps.terms when the log row itself has no terms
  const parsedNapTerms = parseJsonValue(row.napTerms, null);
  if (!termList.length && Array.isArray(parsedNapTerms)) {
    termList = parsedNapTerms.map(summarizeTreatyTerm).filter(Boolean);
  } else if (!termList.length && typeof row.napTerms === 'string' && row.napTerms.trim() && !parsedNapTerms) {
    termList = [summarizeTreatyTerm(row.napTerms.trim())].filter(Boolean);
  }

  const territory = parseJsonValue(row.napTerritory ?? row.territory, null);
  const napId = row.napId !== null && row.napId !== undefined && Number(row.napId) > 0
    ? Number(row.napId)
    : null;
  const napStatus = row.napStatus || null;
  const startDate = row.napStartDate || row.startDate || null;
  const endDate = row.napEndDate || row.endDate || null;
  const decidedAt = row.napDecidedAt || row.decidedAt || null;

  const allianceName = row.allianceName || (row.allianceId ? `Pact #${row.allianceId}` : 'Pact');
  const allianceType = normalizeAllianceType(row.allianceType) || 'alliance';

  let type = 'nap_signed';
  let headline = `${labelA} and ${labelB} diplomatic update`;
  let summary = notes || '';

  let autoWarEnd = null;

  switch (row.eventType) {
    case 'war_declared':
      type = 'war_declared';
      headline = `${labelA} declared war on ${labelB}`;
      summary = summary || 'Hostilities have officially begun between the two factions.';
      break;
    case 'peace_treaty':
    case 'peace_signed': {
      autoWarEnd = parseAutoWarEndMetadata(parsedTerms);
      if (autoWarEnd) {
        type = 'war_ended';
        const atkStr = autoWarEnd.attackerPixels.toLocaleString('en-US');
        const defStr = autoWarEnd.defenderPixels.toLocaleString('en-US');
        if (!autoWarEnd.isDraw && autoWarEnd.winnerSide) {
          const winnerLabel = autoWarEnd.winnerSide === 'attacker' ? labelA : labelB;
          const loserLabel = autoWarEnd.winnerSide === 'attacker' ? labelB : labelA;
          headline = `${winnerLabel} won the war against ${loserLabel}`;
        } else {
          headline = `War between ${labelA} and ${labelB} ended in a draw`;
        }
        summary = `Ended automatically after ${autoWarEnd.inactivityDays} days of inactivity (${atkStr} px vs ${defStr} px). No NAP was established.`;
      } else {
        type = 'peace_signed';
        headline = `${labelA} and ${labelB} signed a Peace Treaty`;
        summary = summary || 'Active war status concluded under formal treaty terms.';
      }
      break;
    }
    case 'nap_proposed':
      type = 'nap_proposed';
      headline = `${labelA} proposed a Non-Aggression Pact to ${labelB}`;
      summary = summary || 'Awaiting review and ratification.';
      break;
    case 'nap_approved':
    case 'nap_signed':
      type = 'nap_signed';
      headline = `${labelA} and ${labelB} enacted a Non-Aggression Pact`;
      summary = summary || 'Protected territory and mutual non-aggression terms are now active.';
      break;
    case 'nap_rejected':
      type = 'nap_rejected';
      headline = `${labelB} rejected a Non-Aggression Pact proposal from ${labelA}`;
      summary = summary || 'The proposed Non-Aggression Pact was declined.';
      break;
    case 'nap_terminated':
    case 'nap_cancelled':
      type = 'nap_terminated';
      headline = `Non-Aggression Pact between ${labelA} and ${labelB} ended`;
      summary = summary || 'Non-Aggression Pact is no longer active.';
      break;
    case 'alliance_created':
      if (allianceType === 'union') {
        type = 'union_formed';
        headline = `${labelA} founded the Union "${allianceName}"`;
        summary = summary || 'Long-term Union established with shared leaderboard standing and coordination.';
      } else if (allianceType === 'coalition') {
        type = 'coalition_formed';
        headline = `${labelA} formed the Coalition "${allianceName}"`;
        summary = summary || 'Focused war coalition assembled against its target.';
      } else {
        type = 'bilateral_formed';
        headline = `${labelA} created Bilateral Pact "${allianceName}"`;
        summary = summary || 'Direct two-faction bilateral pact initiated.';
      }
      break;
    case 'alliance_joined':
      type = allianceType === 'union'
        ? 'union_formed'
        : allianceType === 'coalition'
          ? 'coalition_formed'
          : 'bilateral_formed';
      headline = `${labelB} joined "${allianceName}"`;
      summary = summary || `Membership ratified alongside ${labelA}.`;
      break;
    case 'coalition_dissolved':
    case 'alliance_disbanded':
      type = allianceType === 'alliance' ? 'pact_severed' : 'coalition_dissolved';
      headline = `"${allianceName}" was dissolved`;
      summary = summary || `Formally disbanded by ${labelA}.`;
      break;
    case 'pact_severed':
    case 'alliance_left':
      type = 'pact_severed';
      headline = `${labelB} left "${allianceName}"`;
      summary = summary || 'Diplomatic pact membership ended.';
      break;
    default:
      type = 'nap_signed';
      headline = `${labelA} — ${labelB} (${row.eventType})`;
      break;
  }

  return {
    id: Number(row.id) || String(row.id),
    type,
    eventType: row.eventType || null,
    headline,
    summary,
    createdAt: row.createdAt,
    factions,
    terms: termList,
    rawTerms: Array.isArray(parsedNapTerms)
      ? parsedNapTerms
      : (Array.isArray(parsedTerms) ? parsedTerms : []),
    napId,
    napStatus,
    territory,
    startDate,
    endDate,
    decidedAt,
    autoWarEnd,
  };
}

/**
 * Returns true if a diplomatic news record represents a Non-Aggression Pact
 * (proposed, enacted/signed, rejected, terminated, or linked to a napId),
 * regardless of whether optional clauses like cease_activity were chosen.
 */
export function isNapDiplomaticNewsItem(item) {
  if (!item || typeof item !== 'object') return false;
  if (Number(item.napId) > 0) return true;
  const type = String(item.type || '').toLowerCase();
  if (type.startsWith('nap_')) {
    return true;
  }
  const eventType = String(item.eventType || '').toLowerCase();
  return eventType.startsWith('nap_');
}

/**
 * Extracts normalized visual territory zones from a NAP's territory payload
 * (supporting multi-zone proposer/target/ceaseActivity as well as legacy flat
 * rects/polygons).
 */
export function extractNapTerritoryZones(territory, labelA = '', labelB = '') {
  if (!territory || typeof territory !== 'object') return [];
  const zones = [];
  const defaultCanvasId = Number.isFinite(Number(territory.canvasId))
    ? Number(territory.canvasId)
    : 0;
  const proposerZone = territory.proposerZone || territory.myTerritory || null;
  const targetZone = territory.targetZone || territory.targetTerritory || null;
  const ceaseZone = territory.ceaseActivityZone || null;

  const hasZoneGeometry = (z) => Boolean(
    z && typeof z === 'object' && (
      (Number.isFinite(Number(z.x1)) && Number.isFinite(Number(z.y1))
        && Number.isFinite(Number(z.x2)) && Number.isFinite(Number(z.y2)))
      || (Array.isArray(z.polygon) && z.polygon.length >= 3)
    ),
  );

  const normalizeZoneObj = (z) => {
    const cid = Number.isFinite(Number(z.canvasId)) ? Number(z.canvasId) : defaultCanvasId;
    let x1 = Number(z.x1);
    let y1 = Number(z.y1);
    let x2 = Number(z.x2);
    let y2 = Number(z.y2);
    if (
      (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2))
      && Array.isArray(z.polygon) && z.polygon.length >= 3
    ) {
      const xs = z.polygon.map((p) => Number(p[0])).filter(Number.isFinite);
      const ys = z.polygon.map((p) => Number(p[1])).filter(Number.isFinite);
      x1 = Math.min(...xs);
      y1 = Math.min(...ys);
      x2 = Math.max(...xs);
      y2 = Math.max(...ys);
    }
    return {
      ...z,
      canvasId: cid,
      x1: Math.min(x1, x2),
      y1: Math.min(y1, y2),
      x2: Math.max(x1, x2),
      y2: Math.max(y1, y2),
    };
  };

  if (hasZoneGeometry(proposerZone)) {
    zones.push({
      key: 'proposer',
      kind: 'proposer',
      title: labelA || 'Proposer',
      shortLabel: labelA || 'Proposer',
      color: '#2563eb',
      fill: 'rgba(37, 99, 235, 0.30)',
      stroke: '#2563eb',
      badgeBg: '#1d4ed8',
      dashed: false,
      zone: normalizeZoneObj(proposerZone),
    });
  }
  if (hasZoneGeometry(targetZone)) {
    zones.push({
      key: 'target',
      kind: 'target',
      title: labelB || 'Counterparty',
      shortLabel: labelB || 'Counterparty',
      color: '#dc2626',
      fill: 'rgba(220, 38, 38, 0.28)',
      stroke: '#dc2626',
      badgeBg: '#b91c1c',
      dashed: false,
      zone: normalizeZoneObj(targetZone),
    });
  }
  if (hasZoneGeometry(ceaseZone)) {
    const party = territory.ceaseActivityParty || ceaseZone.party || 'both';
    zones.push({
      key: 'cease',
      kind: 'cease',
      party,
      title: 'Cease-Activity Zone',
      shortLabel: 'Cease Activity',
      color: '#d97706',
      fill: 'rgba(217, 119, 6, 0.28)',
      stroke: '#d97706',
      badgeBg: '#b45309',
      dashed: true,
      zone: normalizeZoneObj(ceaseZone),
    });
  }
  if (!zones.length && hasZoneGeometry(territory)) {
    zones.push({
      key: 'primary',
      kind: 'proposer',
      title: 'Protected Territory',
      shortLabel: 'Protected',
      color: '#2563eb',
      fill: 'rgba(37, 99, 235, 0.30)',
      stroke: '#2563eb',
      badgeBg: '#1d4ed8',
      dashed: false,
      zone: normalizeZoneObj(territory),
    });
  }
  return zones;
}

/**
 * Computes a compact, aspect-ratio-preserving map viewport and minimal WebP
 * tile list covering all NAP territory zones on a canvas.
 */
export function computeNapMapViewport(
  zones = [],
  canvasSize = 65536,
  outW = 520,
  outH = 280,
) {
  const list = Array.isArray(zones) ? zones.filter((entry) => entry?.zone) : [];
  if (!list.length) return null;

  const safeCanvasSize = Math.max(256, Number(canvasSize) || 65536);
  const half = safeCanvasSize / 2;
  const widthPx = Math.max(64, Math.round(Number(outW) || 520));
  const heightPx = Math.max(64, Math.round(Number(outH) || 280));
  const aspect = widthPx / heightPx;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const entry of list) {
    const z = entry.zone;
    if (Array.isArray(z.polygon) && z.polygon.length >= 3) {
      for (const pt of z.polygon) {
        const px = Number(pt?.[0]);
        const py = Number(pt?.[1]);
        if (Number.isFinite(px) && Number.isFinite(py)) {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
      }
    }
    if (Number.isFinite(z.x1) && Number.isFinite(z.x2)) {
      if (z.x1 < minX) minX = z.x1;
      if (z.x2 > maxX) maxX = z.x2;
    }
    if (Number.isFinite(z.y1) && Number.isFinite(z.y2)) {
      if (z.y1 < minY) minY = z.y1;
      if (z.y2 > maxY) maxY = z.y2;
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;

  const zoneW = Math.max(1, maxX - minX + 1);
  const zoneH = Math.max(1, maxY - minY + 1);
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const paddingFactor = 1.42;
  let spanW = Math.max(128, zoneW * paddingFactor, zoneH * paddingFactor * aspect);
  let spanH = spanW / aspect;

  if (spanW > safeCanvasSize) {
    spanW = safeCanvasSize;
    spanH = spanW / aspect;
  }
  if (spanH > safeCanvasSize) {
    spanH = safeCanvasSize;
    spanW = Math.min(safeCanvasSize, spanH * aspect);
  }

  let viewMinX = centerX - spanW / 2;
  let viewMinY = centerY - spanH / 2;
  if (viewMinX < -half) viewMinX = -half;
  if (viewMinX + spanW > half) viewMinX = Math.max(-half, half - spanW);
  if (viewMinY < -half) viewMinY = -half;
  if (viewMinY + spanH > half) viewMinY = Math.max(-half, half - spanH);

  const viewMaxX = viewMinX + spanW;
  const viewMaxY = viewMinY + spanH;

  const tileZoom = selectTileZoomForSpan(spanW, safeCanvasSize, widthPx);
  const tiles = getIntersectingTiles(
    viewMinX,
    viewMinY,
    viewMaxX,
    viewMaxY,
    safeCanvasSize,
    tileZoom,
  );

  return {
    outW: widthPx,
    outH: heightPx,
    canvasSize: safeCanvasSize,
    viewMinX,
    viewMinY,
    viewMaxX,
    viewMaxY,
    spanW,
    spanH,
    tileZoom,
    tiles,
  };
}

/**
 * Merges a viewed faction's public active NAPs with any NAPs involving that
 * faction from the viewer's own faction (such as pending proposals or active
 * termination countdowns) without hiding the viewed faction's third-party NAPs.
 */
export function mergeFactionProfileNaps(
  profileNaps = [],
  myFactionNaps = [],
  viewedFactionId = null,
  myFactionId = null,
) {
  const viewedId = Number(viewedFactionId) || 0;
  const viewerId = Number(myFactionId) || 0;
  const sameFaction = viewerId > 0 && viewedId > 0 && viewerId === viewedId;
  const byId = new Map();

  const isViewerParty = (nap) => {
    if (!viewerId) return false;
    if (sameFaction) return true;
    const fA = Number(nap.factionA || 0);
    const fB = Number(nap.factionB || 0);
    const otherId = Number(nap.otherFaction?.id || 0);
    return fA === viewerId || fB === viewerId || otherId === viewerId;
  };

  const normalizeEntry = (nap, fromViewerList = false) => {
    if (!nap || typeof nap !== 'object') return null;
    const id = Number(nap.id);
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    return {
      ...nap,
      id,
      isOwnFactionParty: fromViewerList || isViewerParty(nap),
    };
  };

  const publicList = Array.isArray(profileNaps) ? profileNaps : [];
  for (const nap of publicList) {
    const entry = normalizeEntry(nap, false);
    if (entry) {
      byId.set(entry.id, entry);
    }
  }

  const viewerList = Array.isArray(myFactionNaps) ? myFactionNaps : [];
  for (const nap of viewerList) {
    if (!nap || typeof nap !== 'object') continue;
    const fA = Number(nap.factionA || 0);
    const fB = Number(nap.factionB || 0);
    const otherId = Number(nap.otherFaction?.id || 0);
    const involvesViewed = sameFaction
      || (viewedId > 0 && (fA === viewedId || fB === viewedId || otherId === viewedId));
    if (!involvesViewed) continue;

    // Only include active or pending NAPs from viewer's list
    const st = String(nap.status || '').toLowerCase();
    if (st && st !== 'active' && st !== 'pending') continue;

    const existing = byId.get(Number(nap.id));
    let mergedPayload = nap;
    if (existing) {
      mergedPayload = {
        ...existing,
        ...nap,
        otherFaction: existing.otherFaction || nap.otherFaction,
        terms: (Array.isArray(nap.terms) && nap.terms.length) ? nap.terms : existing.terms,
        territory: nap.territory || existing.territory || null,
        startDate: nap.startDate || existing.startDate || null,
        endDate: nap.endDate || existing.endDate || null,
      };
    }
    const merged = normalizeEntry(mergedPayload, true);
    if (merged) {
      byId.set(merged.id, merged);
    }
  }

  const statusOrder = (st) => {
    if (st === 'active') return 0;
    if (st === 'pending') return 1;
    return 2;
  };

  return Array.from(byId.values()).sort((a, b) => {
    const diff = statusOrder(a.status) - statusOrder(b.status);
    if (diff !== 0) return diff;
    return Number(b.id) - Number(a.id);
  });
}

export function isZoneExpanded(prevBounds, nextBounds, minDelta = 16) {
  if (!prevBounds || !nextBounds) return false;
  const prevWidth = Math.max(0, (prevBounds.maxX ?? 0) - (prevBounds.minX ?? 0));
  const prevHeight = Math.max(0, (prevBounds.maxY ?? 0) - (prevBounds.minY ?? 0));
  const nextWidth = Math.max(0, (nextBounds.maxX ?? 0) - (nextBounds.minX ?? 0));
  const nextHeight = Math.max(0, (nextBounds.maxY ?? 0) - (nextBounds.minY ?? 0));

  const grewBeyond = (
    (nextBounds.minX ?? 0) < (prevBounds.minX ?? 0) - minDelta
    || (nextBounds.minY ?? 0) < (prevBounds.minY ?? 0) - minDelta
    || (nextBounds.maxX ?? 0) > (prevBounds.maxX ?? 0) + minDelta
    || (nextBounds.maxY ?? 0) > (prevBounds.maxY ?? 0) + minDelta
  );
  const areaExpanded = (
    nextWidth >= prevWidth + minDelta || nextHeight >= prevHeight + minDelta
  );
  return grewBeyond || areaExpanded;
}

/**
 * Determines whether a member of a Union member faction can draw on the
 * shared Union coordination layer based on the Union's coordinationDrawMode.
 * All Union members can ALWAYS view Union marks simultaneously regardless of
 * draw permission.
 */
export function canDrawOnUnionLayer({
  role = 'member',
  hasFactionDrawPermission = false,
  isFounderFaction = false,
  coordinationDrawMode = 'all_members',
} = {}) {
  const normalizedRole = String(role || 'member').toLowerCase();
  const isOfficerOrAbove = ['officer', 'deputy', 'leader', 'owner'].includes(normalizedRole);
  const mode = String(coordinationDrawMode || 'all_members').toLowerCase();

  if (mode === 'founders_only') {
    return Boolean(isFounderFaction && (isOfficerOrAbove || hasFactionDrawPermission));
  }
  if (mode === 'officers_only') {
    return Boolean(isOfficerOrAbove || hasFactionDrawPermission);
  }
  // Default 'all_members': every member of a Union member faction can draw.
  return true;
}

/**
 * Evaluates who can approve, reject, or cancel a pending NAP proposal.
 * Strictly enforces that ONLY the target faction (factionB) with manageNaps
 * permission can approve/enact a pending NAP—never the proposing faction (factionA).
 */
export function evaluateNapDecisionAccess({
  status,
  factionA,
  factionB,
  actorFactionId,
  hasManageNaps = false,
} = {}) {
  const isPending = status === 'pending';
  const isIncoming = Number(actorFactionId) > 0 && Number(factionB) === Number(actorFactionId);
  const isOutgoing = Number(actorFactionId) > 0 && Number(factionA) === Number(actorFactionId) && !isIncoming;

  return {
    isPending,
    isIncoming,
    isOutgoing,
    canApprove: Boolean(isPending && isIncoming && hasManageNaps),
    canReject: Boolean(isPending && isIncoming && hasManageNaps),
    canCancel: Boolean(isPending && isOutgoing && hasManageNaps),
  };
}

export const WAR_DECLARATION_COOLDOWN_MS = 60 * 60 * 1000;

/**
 * Evaluates whether a declaring faction is within its 1-hour war declaration
 * cooldown window based on its latest war_declared timestamp.
 */
export function evaluateWarDeclarationCooldown(
  lastDeclaredAt,
  now = Date.now(),
  cooldownMs = WAR_DECLARATION_COOLDOWN_MS,
) {
  if (lastDeclaredAt === null || lastDeclaredAt === undefined || lastDeclaredAt === '') {
    return {
      allowed: true,
      remainingMs: 0,
      remainingMinutes: 0,
      remainingSeconds: 0,
      retryAfterSeconds: 0,
      message: '',
    };
  }
  const lastMs = lastDeclaredAt instanceof Date
    ? lastDeclaredAt.getTime()
    : (typeof lastDeclaredAt === 'number' ? lastDeclaredAt : Date.parse(lastDeclaredAt));
  const nowMs = now instanceof Date
    ? now.getTime()
    : (typeof now === 'number' ? now : Date.parse(now));

  if (!Number.isFinite(lastMs) || !Number.isFinite(nowMs)) {
    return {
      allowed: true,
      remainingMs: 0,
      remainingMinutes: 0,
      remainingSeconds: 0,
      retryAfterSeconds: 0,
      message: '',
    };
  }

  const elapsedMs = Math.max(0, nowMs - lastMs);
  const remainingMs = Math.max(0, cooldownMs - elapsedMs);
  if (remainingMs <= 0) {
    return {
      allowed: true,
      remainingMs: 0,
      remainingMinutes: 0,
      remainingSeconds: 0,
      retryAfterSeconds: 0,
      message: '',
    };
  }

  const retryAfterSeconds = Math.ceil(remainingMs / 1000);
  const remainingMinutes = Math.floor(retryAfterSeconds / 60);
  const remainingSeconds = retryAfterSeconds % 60;
  const waitText = remainingMinutes > 0
    ? `${remainingMinutes}m ${remainingSeconds}s`
    : `${remainingSeconds}s`;

  return {
    allowed: false,
    remainingMs,
    remainingMinutes,
    remainingSeconds,
    retryAfterSeconds,
    message: `Your faction can declare war once per hour. Please wait ${waitText}.`,
  };
}

/**
 * Evaluates whether a faction is allowed to sign a separate peace treaty with
 * a coalition target.
 * - Regular coalition members CAN sign separate peace with the target.
 * - The Coalition Leader CANNOT sign separate peace while leading an active
 *   coalition with other members against that target — they must propose a
 *   Coalition-Wide Peace treaty approved by all members.
 */
export function canSignSeparatePeace({
  factionId,
  otherFactionId,
  activeCoalition = null,
  coalitionMemberCount = 1,
} = {}) {
  if (!activeCoalition) {
    return { allowed: true, reason: '' };
  }
  const fid = Number(factionId);
  const targetId = Number(otherFactionId);
  const coalTargetId = Number(activeCoalition.targetFactionId);
  const leaderId = Number(activeCoalition.founderFactionId);

  if (coalTargetId !== targetId && coalTargetId !== fid) {
    return { allowed: true, reason: '' };
  }
  // If Coalition Leader (with at least 1 other member) tries solo peace against coalition target
  // or if the Coalition target tries solo peace directly with the Coalition Leader:
  const isLeaderInvolved = fid === leaderId || targetId === leaderId;
  if (isLeaderInvolved && Number(coalitionMemberCount) > 1) {
    return {
      allowed: false,
      reason: 'The Coalition Leader cannot sign a separate peace treaty. Propose a Coalition-Wide Peace approved by all coalition members.',
    };
  }
  return { allowed: true, reason: '' };
}

/**
 * Evaluates voting status on a Coalition-Wide Peace proposal.
 * Takes effect ONLY when ALL current coalition members have accepted.
 */
export function evaluateCoalitionPeaceVotes(memberFactionIds = [], votesByFactionId = {}) {
  const uniqueMembers = [...new Set(
    (Array.isArray(memberFactionIds) ? memberFactionIds : [])
      .map((id) => Number(id))
      .filter((id) => Number.isSafeInteger(id) && id > 0),
  )];
  if (!uniqueMembers.length) {
    return { status: 'rejected', accepted: [], rejected: [], pending: [], allAccepted: false };
  }
  const accepted = [];
  const rejected = [];
  const pending = [];
  for (const memberId of uniqueMembers) {
    const v = String(votesByFactionId[memberId] || votesByFactionId[String(memberId)] || 'pending').toLowerCase();
    if (v === 'accept' || v === 'accepted') accepted.push(memberId);
    else if (v === 'reject' || v === 'rejected') rejected.push(memberId);
    else pending.push(memberId);
  }
  const allAccepted = accepted.length === uniqueMembers.length && rejected.length === 0;
  const status = allAccepted ? 'approved' : (rejected.length > 0 ? 'blocked' : 'pending');
  return { status, accepted, rejected, pending, allAccepted };
}

/**
 * Checks whether a faction is currently banned from rejoining a Union because
 * it refused a war call and that war is still active.
 */
export function isBannedFromUnionRejoin(banRecords = [], activeWarLogIds = []) {
  if (!Array.isArray(banRecords) || !banRecords.length) return false;
  const activeSet = new Set(
    (Array.isArray(activeWarLogIds) ? activeWarLogIds : []).map((id) => Number(id)),
  );
  return banRecords.some((ban) => activeSet.has(Number(ban.warLogId ?? ban)));
}

/**
 * Returns true when two faction IDs represent the same unordered pair.
 */
export function isSameFactionPair(a1, b1, a2, b2) {
  const x1 = Number(a1);
  const y1 = Number(b1);
  const x2 = Number(a2);
  const y2 = Number(b2);
  if (!Number.isSafeInteger(x1) || !Number.isSafeInteger(y1) || x1 <= 0 || y1 <= 0) {
    return false;
  }
  return (x1 === x2 && y1 === y2) || (x1 === y2 && y1 === x2);
}

/**
 * Determines whether activating a NAP between two factions must conclude an active war.
 * Works symmetrically regardless of which faction originally declared war.
 */
export function shouldEndWarOnNapActivation(latestLogEventType) {
  return String(latestLogEventType || '').trim().toLowerCase() === 'war_declared';
}

/**
 * Extracts a center point (canvasId, x, y) from a NAP territory object so the
 * sender's "Go to" button on the Peace Agreement popup can jump straight to the treaty area.
 */
export function extractPeaceFocusCoords(territory) {
  if (!territory) return null;
  let parsed = territory;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const zone = parsed.proposerZone || parsed.myTerritory || parsed.targetZone || parsed.ceaseActivityZone || parsed;
  if (!zone || typeof zone !== 'object') return null;
  const canvasId = Number(zone.canvasId ?? parsed.canvasId ?? 0) || 0;
  if (Number.isFinite(Number(zone.x1)) && Number.isFinite(Number(zone.x2))
    && Number.isFinite(Number(zone.y1)) && Number.isFinite(Number(zone.y2))) {
    return {
      canvasId,
      x: Math.round((Number(zone.x1) + Number(zone.x2)) / 2),
      y: Math.round((Number(zone.y1) + Number(zone.y2)) / 2),
    };
  }
  return null;
}

/**
 * Finds all active war pairs that are contradicted by an active, unexpired NAP.
 */
export function findActiveWarsConflictingWithNaps(activeWars = [], activeNaps = [], nowMs = Date.now()) {
  if (!Array.isArray(activeWars) || !Array.isArray(activeNaps)) return [];
  const validNaps = activeNaps.filter((nap) => {
    if (!nap || nap.status !== 'active') return false;
    if (nap.startDate && new Date(nap.startDate).getTime() > nowMs) return false;
    if (nap.endDate && new Date(nap.endDate).getTime() < nowMs) return false;
    return true;
  });
  return activeWars
    .map((war) => {
      const matchingNap = validNaps.find((nap) => isSameFactionPair(
        war.factionA, war.factionB, nap.factionA, nap.factionB,
      ));
      return matchingNap ? { war, nap: matchingNap } : null;
    })
    .filter(Boolean);
}

/**
 * Returns true if two factions share an active, currently effective NAP.
 */
export function hasActiveNapBetween(factionIdA, factionIdB, naps = [], nowMs = Date.now()) {
  const a = Number(factionIdA);
  const b = Number(factionIdB);
  if (!Number.isInteger(a) || a <= 0 || !Number.isInteger(b) || b <= 0 || a === b) {
    return false;
  }
  if (!Array.isArray(naps) || !naps.length) return false;
  return naps.some((nap) => {
    if (!nap || nap.status !== 'active') return false;
    if (nap.startDate && new Date(nap.startDate).getTime() > nowMs) return false;
    if (nap.endDate && new Date(nap.endDate).getTime() < nowMs) return false;
    return isSameFactionPair(a, b, nap.factionA, nap.factionB);
  });
}




