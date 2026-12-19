/*
 * Pure domain rules for automatic war termination after 3 consecutive days
 * (72 hours) of inactivity from both sides.
 *
 * Rules:
 * - If neither side (nor their allies) records war activity for 3 days, the war
 *   ends automatically.
 * - The side ahead in WarZoneProgress pixels wins the war; equal scores end in
 *   a stalemate (draw).
 * - No Non-Aggression Pact (NAP) is created when a war ends this way.
 */

export const WAR_INACTIVITY_DAYS = 3;
export const WAR_INACTIVITY_TIMEOUT_MS = WAR_INACTIVITY_DAYS * 24 * 60 * 60 * 1000;
export const AUTO_WAR_END_REASON_INACTIVITY = 'inactivity_3_days';

function toEpochMs(value) {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toNonNegativeInt(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

/**
 * Evaluates whether an active war should automatically end due to 3 days of
 * inactivity from both sides, and determines the leading winner (without NAP).
 */
export function evaluateWarInactivity({
  warCreatedAt,
  lastActivityAt = null,
  now = Date.now(),
  attackerPixels = 0,
  defenderPixels = 0,
  factionA = null,
  factionB = null,
  timeoutMs = WAR_INACTIVITY_TIMEOUT_MS,
} = {}) {
  const createdMs = toEpochMs(warCreatedAt);
  const activityMs = toEpochMs(lastActivityAt);
  const nowMs = toEpochMs(now) ?? Date.now();
  const safeTimeoutMs = Math.max(1000, Number(timeoutMs) || WAR_INACTIVITY_TIMEOUT_MS);

  const atkPx = toNonNegativeInt(attackerPixels);
  const defPx = toNonNegativeInt(defenderPixels);
  const fidA = Number(factionA) > 0 ? Number(factionA) : null;
  const fidB = Number(factionB) > 0 ? Number(factionB) : null;

  let outcome = 'draw';
  let winnerSide = null;
  let winnerFactionId = null;
  let loserFactionId = null;
  if (atkPx > defPx) {
    outcome = 'attacker_win';
    winnerSide = 'attacker';
    winnerFactionId = fidA;
    loserFactionId = fidB;
  } else if (defPx > atkPx) {
    outcome = 'defender_win';
    winnerSide = 'defender';
    winnerFactionId = fidB;
    loserFactionId = fidA;
  }

  if (createdMs === null) {
    return {
      shouldEnd: false,
      effectiveLastActivityMs: null,
      inactiveDurationMs: 0,
      remainingMs: safeTimeoutMs,
      outcome,
      winnerSide,
      winnerFactionId,
      loserFactionId,
      isDraw: outcome === 'draw',
      attackerPixels: atkPx,
      defenderPixels: defPx,
      createsNap: false,
    };
  }

  const effectiveLastActivityMs = activityMs !== null
    ? Math.max(createdMs, activityMs)
    : createdMs;
  const inactiveDurationMs = Math.max(0, nowMs - effectiveLastActivityMs);
  const remainingMs = Math.max(0, safeTimeoutMs - inactiveDurationMs);
  const shouldEnd = inactiveDurationMs >= safeTimeoutMs;

  return {
    shouldEnd,
    effectiveLastActivityMs,
    inactiveDurationMs,
    remainingMs,
    outcome,
    winnerSide,
    winnerFactionId,
    loserFactionId,
    isDraw: outcome === 'draw',
    attackerPixels: atkPx,
    defenderPixels: defPx,
    createsNap: false,
  };
}

/**
 * Builds the structured JSON metadata stored inside FactionDiplomacyLogs.terms
 * when a war automatically ends after 3 days of inactivity.
 */
export function buildAutoWarEndPayload({
  warLogId = null,
  evaluation,
  factionAInfo = null,
  factionBInfo = null,
} = {}) {
  const evalResult = evaluation || {};
  const atkPx = toNonNegativeInt(evalResult.attackerPixels);
  const defPx = toNonNegativeInt(evalResult.defenderPixels);
  const isDraw = Boolean(evalResult.isDraw ?? (atkPx === defPx));
  const winnerSide = isDraw ? null : (evalResult.winnerSide || null);
  const winnerFactionId = isDraw ? null : (Number(evalResult.winnerFactionId) || null);
  const loserFactionId = isDraw ? null : (Number(evalResult.loserFactionId) || null);

  let winnerName = null;
  let winnerTag = null;
  let loserName = null;
  let loserTag = null;
  if (winnerSide === 'attacker') {
    winnerName = factionAInfo?.name || factionAInfo?.title || null;
    winnerTag = factionAInfo?.tag || null;
    loserName = factionBInfo?.name || factionBInfo?.title || null;
    loserTag = factionBInfo?.tag || null;
  } else if (winnerSide === 'defender') {
    winnerName = factionBInfo?.name || factionBInfo?.title || null;
    winnerTag = factionBInfo?.tag || null;
    loserName = factionAInfo?.name || factionAInfo?.title || null;
    loserTag = factionAInfo?.tag || null;
  }

  return {
    autoEnded: true,
    reason: AUTO_WAR_END_REASON_INACTIVITY,
    inactivityDays: WAR_INACTIVITY_DAYS,
    noNap: true,
    warLogId: Number(warLogId) > 0 ? Number(warLogId) : null,
    outcome: isDraw ? 'draw' : (winnerSide === 'attacker' ? 'attacker_win' : 'defender_win'),
    isDraw,
    winnerSide,
    winnerFactionId,
    winnerTag,
    winnerName,
    loserFactionId,
    loserTag,
    loserName,
    attackerPixels: atkPx,
    defenderPixels: defPx,
    lastActivityAt: Number.isFinite(evalResult.effectiveLastActivityMs)
      ? new Date(evalResult.effectiveLastActivityMs).toISOString()
      : null,
    terms: [],
    notes: '',
  };
}

/**
 * Extracts auto-ended war metadata from a FactionDiplomacyLogs.terms payload
 * (raw JSON string or already-parsed object). Returns null for regular manual
 * peace treaties or unrelated payloads.
 */
export function parseAutoWarEndMetadata(rawTerms) {
  let obj = rawTerms;
  if (typeof obj === 'string') {
    if (!obj.trim()) return null;
    try {
      obj = JSON.parse(obj);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return null;
  }
  if (obj.autoEnded !== true) {
    return null;
  }
  const attackerPixels = toNonNegativeInt(obj.attackerPixels);
  const defenderPixels = toNonNegativeInt(obj.defenderPixels);
  const winnerSide = obj.winnerSide === 'attacker' || obj.winnerSide === 'defender'
    ? obj.winnerSide
    : null;
  const isDraw = obj.isDraw === true || !winnerSide;

  return {
    autoEnded: true,
    reason: typeof obj.reason === 'string' && obj.reason
      ? obj.reason
      : AUTO_WAR_END_REASON_INACTIVITY,
    inactivityDays: Math.max(1, Number(obj.inactivityDays) || WAR_INACTIVITY_DAYS),
    noNap: obj.noNap !== false,
    warLogId: Number(obj.warLogId) > 0 ? Number(obj.warLogId) : null,
    outcome: isDraw ? 'draw' : (winnerSide === 'attacker' ? 'attacker_win' : 'defender_win'),
    isDraw,
    winnerSide,
    winnerFactionId: !isDraw && Number(obj.winnerFactionId) > 0 ? Number(obj.winnerFactionId) : null,
    winnerTag: typeof obj.winnerTag === 'string' ? obj.winnerTag : null,
    winnerName: typeof obj.winnerName === 'string' ? obj.winnerName : null,
    loserFactionId: !isDraw && Number(obj.loserFactionId) > 0 ? Number(obj.loserFactionId) : null,
    loserTag: typeof obj.loserTag === 'string' ? obj.loserTag : null,
    loserName: typeof obj.loserName === 'string' ? obj.loserName : null,
    attackerPixels,
    defenderPixels,
    lastActivityAt: typeof obj.lastActivityAt === 'string' ? obj.lastActivityAt : null,
  };
}

export function isAutoEndedWarPayload(rawTerms) {
  return parseAutoWarEndMetadata(rawTerms) !== null;
}

/**
 * Formats remaining inactivity duration into a compact human-readable label.
 */
export function formatInactivityRemaining(remainingMs) {
  const ms = Number(remainingMs);
  if (!Number.isFinite(ms) || ms <= 0) return '0m';
  const totalMinutes = Math.ceil(ms / 60000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${Math.max(1, minutes)}m`;
}
