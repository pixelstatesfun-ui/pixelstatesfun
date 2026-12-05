/**
 * Pure rules for VIP cooldown stack debt parking/restoring and
 * VIP brush-size clamping when VIP tiers expire, downgrade, or renew.
 *
 * When a VIP player's tier expires (or downgrades) while their active
 * cooldown exceeds the new stack limit (cds), the excess cooldown is
 * stripped from the active timer and parked in a background debt timer
 * (which ticks down in real time). If the player re-acquires VIP before
 * that background debt expires, the remaining debt is restored back onto
 * their active cooldown (up to the new VIP stack limit), preventing
 * back-to-back VIP stack-reset exploits while keeping gameplay smooth.
 */

const VALID_BRUSH_SIZES = [1, 3, 5, 7, 9, 10, 13];
const NON_VIP_MAX_BRUSH = 5;
const KING_VIP_TIER = 2;
const KING_MAX_BRUSH = 7;
const EMPEROR_VIP_TIER = 3;

function toNonNegativeMs(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return 0;
  }
  return Math.floor(num);
}

/**
 * Clamp a requested brush size to the largest valid brush size permitted
 * for the given VIP tier (and optional 1h 13x13 brush boost).
 * Returns 1 for invalid/unrecognized sizes.
 */
export function clampBrushSizeForVip(
  brushSize,
  vipTier = 0,
  vipEnabled = true,
  hasBrush13Boost = false,
) {
  const numericSize = Number(brushSize);
  if (!Number.isInteger(numericSize) || !VALID_BRUSH_SIZES.includes(numericSize)) {
    return 1;
  }

  if (hasBrush13Boost) {
    if (numericSize === 13 || numericSize <= KING_MAX_BRUSH) {
      return numericSize;
    }
  }

  let maxAllowed = NON_VIP_MAX_BRUSH;
  if (vipEnabled) {
    if (vipTier >= EMPEROR_VIP_TIER) {
      maxAllowed = 10;
    } else if (vipTier >= KING_VIP_TIER) {
      maxAllowed = KING_MAX_BRUSH;
    }
  }

  if (numericSize <= maxAllowed) {
    return numericSize;
  }
  return maxAllowed;
}

/**
 * Compute cooldown parking when active cooldown exceeds the user's current
 * maximum stack capacity (e.g. after VIP expires or downgrades).
 *
 * Idempotent across separate user-id and IP cooldown keys:
 * - Only parks/trims if THIS user owns an overflow (`idCdMs > targetCdsMs`
 *   or already has parked `existingDebtMs > 0` while `ipCdMs > targetCdsMs`),
 *   so another non-VIP user on a shared IP can never wipe a VIP user's IP cd.
 * - Computes `totalOwed = Math.max(idCdMs + existingDebtMs, ipCdMs)` so
 *   trimming `idCd` first (e.g. during expiry sweep) and `ipCd` later
 *   (on the next draw call) never double-counts debt.
 */
export function computeCooldownParking({
  idCdMs = 0,
  ipCdMs = 0,
  existingDebtMs = 0,
  targetCdsMs = 0,
}) {
  const idCd = toNonNegativeMs(idCdMs);
  const ipCd = toNonNegativeMs(ipCdMs);
  const debt = toNonNegativeMs(existingDebtMs);
  const targetCds = toNonNegativeMs(targetCdsMs);

  if (targetCds <= 0) {
    return {
      changed: false,
      trimId: false,
      trimIp: false,
      nextCdMs: Math.max(idCd, ipCd),
      nextDebtMs: debt,
      parkedMs: 0,
    };
  }

  const idOverflow = idCd > targetCds;
  const ipOverflowOwnedByUser = debt > 0 && ipCd > targetCds;

  if (!idOverflow && !ipOverflowOwnedByUser) {
    return {
      changed: false,
      trimId: false,
      trimIp: false,
      nextCdMs: Math.max(idCd, ipCd),
      nextDebtMs: debt,
      parkedMs: 0,
    };
  }

  const effectiveTotal = Math.max(idCd + debt, ipCd);
  const nextCdMs = targetCds;
  const nextDebtMs = Math.max(0, effectiveTotal - targetCds);
  const parkedMs = Math.max(0, nextDebtMs - debt);

  return {
    changed: true,
    trimId: idOverflow,
    trimIp: ipCd > targetCds,
    nextCdMs,
    nextDebtMs,
    parkedMs,
  };
}

/**
 * Compute debt restoration when a user has active VIP (`vipTier > 0`) and
 * still has background parked debt (`existingDebtMs > 0`).
 *
 * Restores as much debt as fits inside `[currentCdMs, targetCdsMs]`, leaving
 * any remainder parked (e.g. Emperor expired -> Prince bought soon after).
 */
export function computeCooldownDebtRestore({
  idCdMs = 0,
  ipCdMs = 0,
  existingDebtMs = 0,
  targetCdsMs = 0,
}) {
  const idCd = toNonNegativeMs(idCdMs);
  const ipCd = toNonNegativeMs(ipCdMs);
  const debt = toNonNegativeMs(existingDebtMs);
  const targetCds = toNonNegativeMs(targetCdsMs);
  const currentCd = Math.max(idCd, ipCd);

  if (debt <= 0 || targetCds <= 0 || currentCd >= targetCds) {
    return {
      changed: false,
      nextCdMs: currentCd,
      nextDebtMs: debt,
      restoredMs: 0,
    };
  }

  const headroom = targetCds - currentCd;
  const restoredMs = Math.min(debt, headroom);
  const nextCdMs = currentCd + restoredMs;
  const nextDebtMs = debt - restoredMs;

  return {
    changed: restoredMs > 0,
    nextCdMs,
    nextDebtMs,
    restoredMs,
  };
}

/**
 * Reconcile a user's active cooldown keys and background VIP debt key
 * against their current VIP tier and stack capacity.
 */
export function reconcileVipCooldownState({
  vipTier = 0,
  idCdMs = 0,
  ipCdMs = 0,
  existingDebtMs = 0,
  targetCdsMs = 0,
}) {
  const tier = Number(vipTier) || 0;
  const idCd = toNonNegativeMs(idCdMs);
  const ipCd = toNonNegativeMs(ipCdMs);
  const debt = toNonNegativeMs(existingDebtMs);
  const targetCds = toNonNegativeMs(targetCdsMs);

  // First check if active cooldown exceeds current capacity (expiry or downgrade)
  const parked = computeCooldownParking({
    idCdMs: idCd,
    ipCdMs: ipCd,
    existingDebtMs: debt,
    targetCdsMs: targetCds,
  });
  if (parked.changed) {
    return {
      action: 'park',
      changed: true,
      updateId: parked.trimId,
      updateIp: parked.trimIp,
      nextCdMs: parked.nextCdMs,
      nextDebtMs: parked.nextDebtMs,
      deltaMs: parked.parkedMs,
    };
  }

  // Otherwise, if user currently holds VIP and has parked background debt, restore it
  if (tier > 0 && debt > 0) {
    const restored = computeCooldownDebtRestore({
      idCdMs: idCd,
      ipCdMs: ipCd,
      existingDebtMs: debt,
      targetCdsMs: targetCds,
    });
    if (restored.changed) {
      return {
        action: 'restore',
        changed: true,
        updateId: true,
        updateIp: true,
        nextCdMs: restored.nextCdMs,
        nextDebtMs: restored.nextDebtMs,
        deltaMs: restored.restoredMs,
      };
    }
  }

  return {
    action: 'noop',
    changed: false,
    updateId: false,
    updateIp: false,
    nextCdMs: Math.max(idCd, ipCd),
    nextDebtMs: debt,
    deltaMs: 0,
  };
}
