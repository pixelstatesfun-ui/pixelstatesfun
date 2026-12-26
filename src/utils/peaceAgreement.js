/*
 * Shared encoding, decoding, sender-vs-global view resolution, and structured
 * color-coded terms formatting for EU4-style Faction Peace Agreement popups.
 */

import { getCasusBelliById } from './casusBelli.js';

export const PEACE_AGREEMENT_PREFIX = '__PEACE_AGREED__:';

export function encodePeaceAgreementEvent(payload) {
  return `${PEACE_AGREEMENT_PREFIX}${JSON.stringify(payload)}`;
}

function normalizeFactionSide(raw, fallbackName = 'Unknown Faction') {
  if (!raw || typeof raw !== 'object') {
    return {
      id: 0,
      tag: '',
      name: fallbackName,
      rank: 'Chiefdom',
      flagUrl: null,
      avatarId: null,
    };
  }
  return {
    id: Number(raw.id) || 0,
    tag: String(raw.tag || ''),
    name: String(raw.name || fallbackName),
    rank: String(raw.rank || 'Chiefdom'),
    flagUrl: raw.flagUrl ? String(raw.flagUrl) : null,
    avatarId: raw.avatarId ? String(raw.avatarId) : null,
  };
}

function sanitizeTerms(rawTerms) {
  if (!Array.isArray(rawTerms)) return [];
  return rawTerms
    .map((term) => {
      if (typeof term === 'string') {
        const clean = term.trim();
        return clean ? { type: 'note', description: clean } : null;
      }
      if (!term || typeof term !== 'object') return null;
      return {
        type: String(term.type || 'note'),
        description: term.description ? String(term.description) : '',
        dailyAmount: Number.isFinite(Number(term.dailyAmount)) ? Number(term.dailyAmount) : undefined,
        severKind: term.severKind ? String(term.severKind) : undefined,
        targetPactName: term.targetPactName ? String(term.targetPactName) : undefined,
        forcesCoalitionDissolution: Boolean(term.forcesCoalitionDissolution),
        restrictions: term.restrictions ? String(term.restrictions) : undefined,
      };
    })
    .filter(Boolean);
}

export function decodePeaceAgreementEvent(rawMessage) {
  if (typeof rawMessage !== 'string' || !rawMessage.startsWith(PEACE_AGREEMENT_PREFIX)) {
    return null;
  }
  try {
    const parsed = JSON.parse(rawMessage.slice(PEACE_AGREEMENT_PREFIX.length));
    if (!parsed || typeof parsed !== 'object' || !parsed.sender || !parsed.target) {
      return null;
    }
    const sender = normalizeFactionSide(parsed.sender);
    const target = normalizeFactionSide(parsed.target);
    const rawCoords = parsed.focusCoords;
    const focusCoords = rawCoords && Number.isFinite(Number(rawCoords.x)) && Number.isFinite(Number(rawCoords.y))
      ? {
          canvasId: Number(rawCoords.canvasId) || 0,
          x: Math.round(Number(rawCoords.x)),
          y: Math.round(Number(rawCoords.y)),
        }
      : null;

    return {
      id: String(parsed.id || `peace-${sender.id}-${target.id}-${parsed.endedAt || Date.now()}`),
      endedAt: Number(parsed.endedAt) || Date.now(),
      source: parsed.source === 'nap'
        ? 'nap'
        : parsed.source === 'coalition'
          ? 'coalition'
          : 'peace_treaty',
      napId: parsed.napId ? Number(parsed.napId) : null,
      casusBelli: parsed.casusBelli
        ? getCasusBelliById(parsed.casusBelli).label
        : (parsed.source === 'nap' ? 'Non-Aggression Pact' : 'Conquest'),
      notes: parsed.notes ? String(parsed.notes).trim().slice(0, 1000) : '',
      terms: sanitizeTerms(parsed.terms),
      focusCoords,
      sender,
      target,
    };
  } catch {
    return null;
  }
}

/**
 * Resolves whether the current viewer should see the sender-side popup
 * (with "Go to" + "Fine!") or the global herald broadcast ("Fine!").
 */
export function resolvePeaceViewerRole(peaceAgreement, userFactionIds = []) {
  const senderId = Number(peaceAgreement?.sender?.id) || 0;
  if (!senderId || !Array.isArray(userFactionIds) || userFactionIds.length === 0) {
    return 'global';
  }
  const normalizedIds = userFactionIds
    .map((entry) => {
      if (entry && typeof entry === 'object') {
        return Number(entry.id ?? entry.fid ?? entry.factionId) || 0;
      }
      return Number(entry) || 0;
    })
    .filter((id) => id > 0);
  return normalizedIds.includes(senderId) ? 'sender' : 'global';
}

/**
 * Builds structured, safe (no raw HTML) rich-text segments matching the
 * gold/green/red EU4 heraldic terms style.
 */
export function buildPeaceTermsSegments(peaceAgreement) {
  const senderName = String(peaceAgreement?.sender?.name || 'Unknown Faction').trim();
  const targetName = String(peaceAgreement?.target?.name || 'Unknown Faction').trim();
  const source = peaceAgreement?.source || 'peace_treaty';
  const terms = Array.isArray(peaceAgreement?.terms) ? peaceAgreement.terms : [];
  const notes = String(peaceAgreement?.notes || '').trim();
  const casusBelli = String(peaceAgreement?.casusBelli || '').trim();
  const segs = [];

  const push = (text, tone = 'neutral') => {
    if (!text) return;
    segs.push({ text: String(text), tone });
  };

  if (source === 'nap') {
    push(targetName, 'gold');
    push(' and ');
    push(senderName, 'gold');
    push(' have signed a binding ');
    push('Non-Aggression Pact', 'green');
    push(', bringing all active hostilities to an immediate end. ');
  } else if (source === 'coalition') {
    push('The coalition led by ');
    push(senderName, 'gold');
    push(' has concluded a ');
    push('Coalition-Wide Peace', 'green');
    push(' with ');
    push(targetName, 'gold');
    push('. ');
  }

  terms.forEach((term) => {
    if (!term || typeof term !== 'object') return;
    if (term.type === 'tribute' && Number(term.dailyAmount) > 0) {
      push(targetName, 'gold');
      push(' will pay ');
      push(`${Math.round(Number(term.dailyAmount))} coins/day`, 'gold');
      push(' in tribute to ');
      push(senderName, 'gold');
      push('. ');
      return;
    }
    if (term.type === 'collectivize') {
      push(senderName, 'gold');
      push(' will ');
      push('collectivize 50%', 'red');
      push(` of ${targetName}'s treasury and richest vaults. `);
      return;
    }
    if (term.type === 'plunder') {
      push(senderName, 'gold');
      push(' will ');
      push('plunder 10%', 'red');
      push(` of gold held by ${targetName} members. `);
      return;
    }
    if (term.type === 'treasury_confiscation') {
      push(senderName, 'gold');
      push(' will ');
      push('confiscate 50%', 'red');
      push(` of ${targetName}'s faction treasury. `);
      return;
    }
    if (term.type === 'sever_ally') {
      const targetLabel = term.targetPactName || (term.severKind === 'union' ? 'their Union' : 'their alliance');
      push(targetName, 'gold');
      push(term.forcesCoalitionDissolution ? ' will dissolve ' : ' will end ties with ');
      push(targetLabel, term.forcesCoalitionDissolution ? 'red' : 'green');
      push('. ');
      return;
    }
    if (term.type === 'abandon_territory' && term.description) {
      push(targetName, 'gold');
      push(' will cede/abandon ');
      push(term.description, 'green');
      push('. ');
      return;
    }
    if (term.type === 'cease_activity' && term.description) {
      push('Both sides pledge to cease hostilities in ');
      push(term.description, 'green');
      push('. ');
      return;
    }
    if (term.type === 'surrender_restrictions' && (term.restrictions || term.description)) {
      push('Restrictions imposed: ');
      push(term.restrictions || term.description, 'red');
      push('. ');
      return;
    }
    if (term.description) {
      push(term.description);
      push('. ');
    }
  });

  if (notes && !terms.some((term) => term.description === notes)) {
    push(notes);
    push(' ');
  }

  if (segs.length === 0) {
    push('Both ');
    push(senderName, 'gold');
    push(' and ');
    push(targetName, 'gold');
    push(' agreed to lay down arms under a ');
    push('White Peace', 'green');
    push('. ');
  }

  if (casusBelli) {
    push('With the ');
    push(casusBelli, 'gold');
    push(' Casus Belli, peace is now sealed and active war ends. ');
  } else {
    push('Peace is now sealed and active hostilities have ceased.');
  }

  return segs;
}
