/*
 * Shared Casus Belli catalog, coin-cost calculation, ribbon formatting,
 * and log-metadata parsing for PixelStates faction warfare.
 * Strictly tied to real PixelStates mechanics (Treasury coins, territory,
 * plunder, tribute, collectivization, pact severing, coalition peace).
 */

import { getEffectiveDiplomaticCost } from './factionGovernance.js';

export const DEFAULT_CASUS_BELLI_ID = 'conquest';

export const CASUS_BELLI_LIST = [
  {
    id: 'conquest',
    label: 'Conquest',
    icon: '⚔',
    tone: 'war',
    costMultiplier: 1.0,
    selectable: true,
    shortDesc: 'Expand borders and claim enemy territory.',
    peaceGoal: 'Territory cession or ceasefire',
  },
  {
    id: 'raid',
    label: 'Border Raid',
    icon: '💰',
    tone: 'plunder',
    costMultiplier: 0.85,
    selectable: true,
    shortDesc: 'Loot enemy coin reserves and pressure rival borders.',
    peaceGoal: 'Plunder & daily coin tribute',
  },
  {
    id: 'humiliate',
    label: 'Humiliate Rival',
    icon: '👑',
    tone: 'rival',
    costMultiplier: 0.9,
    selectable: true,
    shortDesc: 'Force a rival faction to concede defeat publicly.',
    peaceGoal: 'Surrender restrictions & tribute',
  },
  {
    id: 'hegemony',
    label: 'Imperial Hegemony',
    icon: '⚜',
    tone: 'hegemony',
    costMultiplier: 1.25,
    selectable: true,
    shortDesc: 'Assert dominance and demand harsh treasury terms.',
    peaceGoal: 'Treasury confiscation & collectivization',
  },
  {
    id: 'coalition',
    label: 'Coalition',
    icon: '⚑',
    tone: 'coalition',
    costMultiplier: 1.0,
    selectable: false,
    shortDesc: 'Joint coalition war to restrain a threatening faction.',
    peaceGoal: 'Coalition-wide peace & dissolution',
  },
];

export const SELECTABLE_CASUS_BELLI = CASUS_BELLI_LIST.filter((cb) => cb.selectable);

const SPECIAL_CASUS_BELLI = {
  nap: {
    id: 'nap',
    label: 'Non-Aggression Pact',
    icon: '🤝',
    tone: 'treaty',
    costMultiplier: 1.0,
    selectable: false,
    shortDesc: 'Ended active war via a binding Non-Aggression Pact.',
    peaceGoal: 'Mutual non-aggression',
  },
  whitePeace: {
    id: 'white_peace',
    label: 'White Peace',
    icon: '🏳',
    tone: 'treaty',
    costMultiplier: 1.0,
    selectable: false,
    shortDesc: 'Hostilities ceased with no unilateral concessions.',
    peaceGoal: 'Mutual ceasefire',
  },
};

export function getCasusBelliById(rawInput) {
  const value = String(rawInput || '').trim().toLowerCase();
  if (!value) {
    return CASUS_BELLI_LIST[0];
  }
  if (value === 'nap') return SPECIAL_CASUS_BELLI.nap;
  if (value === 'white_peace') return SPECIAL_CASUS_BELLI.whitePeace;
  const bySpecialLabel = Object.values(SPECIAL_CASUS_BELLI).find(
    (cb) => cb.label.toLowerCase() === value,
  );
  if (bySpecialLabel) return bySpecialLabel;

  const byId = CASUS_BELLI_LIST.find((cb) => cb.id === value);
  if (byId) return byId;

  const byLabel = CASUS_BELLI_LIST.find((cb) => cb.label.toLowerCase() === value);
  if (byLabel) return byLabel;

  // Map common partial aliases cleanly
  if (value.includes('raid') || value.includes('plunder')) return getCasusBelliById('raid');
  if (value.includes('humil') || value.includes('rival')) return getCasusBelliById('humiliate');
  if (value.includes('hegem') || value.includes('imperial')) return getCasusBelliById('hegemony');
  if (value.includes('coalit')) return getCasusBelliById('coalition');
  if (value.includes('non-aggression') || value === 'nap') return SPECIAL_CASUS_BELLI.nap;
  if (value.includes('white')) return SPECIAL_CASUS_BELLI.whitePeace;

  return CASUS_BELLI_LIST[0];
}

export function normalizeCasusBelli(rawInput, { allowCoalition = false } = {}) {
  const cb = getCasusBelliById(rawInput);
  if (cb.id === 'coalition' && !allowCoalition) {
    return CASUS_BELLI_LIST[0];
  }
  if (cb.id === 'nap' || cb.id === 'white_peace') {
    return CASUS_BELLI_LIST[0];
  }
  return cb;
}

export function getCasusBelliWarCost(baseCost, ideology, rawCasusBelli) {
  const ideologyAdjusted = getEffectiveDiplomaticCost(baseCost, ideology);
  const cb = getCasusBelliById(rawCasusBelli);
  const mult = Number.isFinite(cb?.costMultiplier) ? cb.costMultiplier : 1.0;
  return Math.max(1, Math.round(ideologyAdjusted * mult));
}

export function formatCasusBelliRibbonTitle(rawCasusBelli, attackerName, defenderName) {
  const cb = getCasusBelliById(rawCasusBelli);
  const atk = String(attackerName || 'Attacker').trim();
  const def = String(defenderName || 'Defender').trim();
  switch (cb.id) {
    case 'raid':
      return `${atk} Border Raid on ${def}`;
    case 'humiliate':
      return `${atk} Humiliation of ${def}`;
    case 'hegemony':
      return `${atk} Imperial War vs ${def}`;
    case 'coalition':
      return `Coalition War against ${def}`;
    default:
      return `${atk} Conquest of ${def}`;
  }
}

export function extractCasusBelliFromTermsJson(rawTerms) {
  if (!rawTerms) return null;
  let parsed = rawTerms;
  if (typeof rawTerms === 'string') {
    try {
      parsed = JSON.parse(rawTerms);
    } catch {
      return null;
    }
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const rawCb = parsed.casusBelli || parsed.casusBelliLabel || null;
    return rawCb ? String(rawCb).trim().slice(0, 64) : null;
  }
  return null;
}
