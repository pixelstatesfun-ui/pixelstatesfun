/*
 * Shared encoding, decoding, and headline formatting for global
 * HOI4-style Faction War Declaration announcements over WebSocket.
 */

import { getCasusBelliById } from './casusBelli.js';

export const WAR_DECLARATION_PREFIX = '__WAR_DECLARED__:';

export function encodeWarDeclarationEvent(payload) {
  return `${WAR_DECLARATION_PREFIX}${JSON.stringify(payload)}`;
}

export function decodeWarDeclarationEvent(rawMessage) {
  if (typeof rawMessage !== 'string' || !rawMessage.startsWith(WAR_DECLARATION_PREFIX)) {
    return null;
  }
  try {
    const parsed = JSON.parse(rawMessage.slice(WAR_DECLARATION_PREFIX.length));
    if (!parsed || typeof parsed !== 'object' || !parsed.attacker || !parsed.defender) {
      return null;
    }
    const rawCb = parsed.casusBelli ? String(parsed.casusBelli).trim().slice(0, 64) : '';
    const cb = rawCb ? getCasusBelliById(rawCb) : null;
    return {
      id: String(parsed.id || `${parsed.attacker.id || 'a'}-${parsed.defender.id || 'd'}-${parsed.declaredAt || Date.now()}`),
      declaredAt: Number(parsed.declaredAt) || Date.now(),
      casusBelli: cb ? (cb.id === 'conquest' && rawCb && rawCb.toLowerCase() !== 'conquest' ? rawCb : cb.label) : 'Conquest',
      attacker: {
        id: Number(parsed.attacker.id) || 0,
        tag: String(parsed.attacker.tag || ''),
        name: String(parsed.attacker.name || 'Unknown Faction'),
        rank: String(parsed.attacker.rank || 'Chiefdom'),
        flagUrl: parsed.attacker.flagUrl ? String(parsed.attacker.flagUrl) : null,
        avatarId: parsed.attacker.avatarId ? String(parsed.attacker.avatarId) : null,
      },
      defender: {
        id: Number(parsed.defender.id) || 0,
        tag: String(parsed.defender.tag || ''),
        name: String(parsed.defender.name || 'Unknown Faction'),
        rank: String(parsed.defender.rank || 'Chiefdom'),
        flagUrl: parsed.defender.flagUrl ? String(parsed.defender.flagUrl) : null,
        avatarId: parsed.defender.avatarId ? String(parsed.defender.avatarId) : null,
      },
    };
  } catch {
    return null;
  }
}

export function formatWarDeclarationHeadline(payload) {
  const attackerName = String(payload?.attacker?.name || 'Unknown Faction').trim();
  const attackerRank = String(payload?.attacker?.rank || 'Chiefdom').trim();
  const defenderName = String(payload?.defender?.name || 'Unknown Faction').trim();
  const defenderRank = String(payload?.defender?.rank || 'Chiefdom').trim();
  return `${attackerName} (${attackerRank}) declared war to ${defenderName} (${defenderRank})`;
}

export function resolveWarDeclarationBehavior({
  warPopupEnabled = true,
  warSoundEnabled = true,
  mute = false,
} = {}) {
  const shouldShowPopup = warPopupEnabled !== false;
  const shouldPlaySound = !mute && warSoundEnabled !== false;
  return {
    shouldShowPopup,
    shouldPlaySound,
  };
}

