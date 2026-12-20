/*
 * Pure helpers governing pixel placement return handling, cooldown preservation
 * on dry-run/captcha rejections, and WebSocket disconnect retry scheduling.
 */

export const NON_COOLDOWN_BLOCK_RETCODES = new Set([
  1, // invalid canvas
  2, // x out of bounds
  3, // y out of bounds
  4, // z out of bounds
  5, // invalid color
  6, // login required
  7, // score too low
  8, // pixel protected
  10, // captcha required
  11, // proxy detected
  12, // top 10 only
  13, // overlapping request
  14, // banned
  15, // range banned
  16, // timeout
  17, // verification required
  18, // blocked
  19, // territory protected by NAP
]);

/**
 * Server-side normalization when drawByOffsets exits via errorLater or places
 * zero pixels. Ensures a captcha/auth/block dry-run never returns an inflated
 * cooldown or non-zero added cooldown.
 */
export function normalizeServerDrawResult({
  retCode = 0,
  pxlCnt = 0,
  wait = 0,
  coolDown = 0,
  errorLater = null,
}) {
  const safePxlCnt = Math.max(0, Number(pxlCnt) || 0);
  const safeWait = Math.max(0, Number(wait) || 0);
  const safeCoolDown = Math.max(0, Number(coolDown) || 0);

  if (errorLater || (safePxlCnt === 0 && NON_COOLDOWN_BLOCK_RETCODES.has(retCode))) {
    return {
      retCode: errorLater ? Number(errorLater) : retCode,
      pxlCnt: 0,
      wait: safeWait,
      coolDown: 0,
    };
  }

  return {
    retCode,
    pxlCnt: safePxlCnt,
    wait: safeWait,
    coolDown: safeCoolDown,
  };
}

/**
 * Client-side normalization for PIXEL_RETURN_OP responses before dispatching to
 * Redux / showing cooldown notifications.
 *
 * When zero pixels were placed due to captcha (retCode 10) or another non-stack
 * rejection, never display a cooldown toast and preserve the client's existing
 * cooldown timer so the player never loses stack time in the UI.
 */
export function normalizeClientPixelReturn(ret) {
  if (!ret || typeof ret !== 'object') {
    return {
      retCode: 16,
      wait: 0,
      coolDownDisplaySeconds: 0,
      pxlCnt: 0,
      preserveWait: true,
    };
  }

  const retCode = Number(ret.retCode) || 0;
  const pxlCnt = Math.max(0, Number(ret.pxlCnt) || 0);
  const wait = Math.max(0, Number(ret.wait) || 0);
  const coolDownDisplaySeconds = Math.max(
    0,
    Number(ret.coolDownDisplaySeconds) || 0,
  );

  if (pxlCnt === 0 && NON_COOLDOWN_BLOCK_RETCODES.has(retCode)) {
    return {
      ...ret,
      retCode,
      pxlCnt: 0,
      wait: 0,
      coolDownDisplaySeconds: 0,
      preserveWait: true,
    };
  }

  return {
    ...ret,
    retCode,
    pxlCnt,
    wait,
    coolDownDisplaySeconds,
    preserveWait: false,
  };
}

/**
 * Decide whether to retry a pixel request rejected with WS_CLOSED and how long
 * to wait before retrying. Gives the socket time to finish reconnecting after
 * a tab switch instead of failing immediately after 400ms.
 */
export function getWsClosedRetryPlan({
  attempts = 0,
  maxAttempts = 3,
  isSocketOpen = false,
}) {
  if (attempts >= maxAttempts) {
    return { shouldRetry: false, delayMs: 0 };
  }
  if (isSocketOpen) {
    return { shouldRetry: true, delayMs: 150 };
  }
  const delays = [1200, 2200, 3500];
  return {
    shouldRetry: true,
    delayMs: delays[Math.min(attempts, delays.length - 1)],
  };
}
