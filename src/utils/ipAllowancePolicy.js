/*
 * Pure policy helpers for IP allowance resolution so pixel placement never
 * stalls for 10-20s waiting on slow WHOIS or external proxy-reputation APIs.
 */

export const DEFAULT_IP_ALLOWANCE_POLICY = {
  inlineProxyCheckTimeoutMs: 3500,
  failedProxyRetryDelayMs: 60 * 1000,
  backgroundRefreshCooldownMs: 60 * 1000,
};

/**
 * Decide which parts of IP intel should block the current request inline vs
 * run asynchronously in the background.
 *
 * - WHOIS (RIR/RIPE port-43 queries) only populates metadata/admin info and
 *   never determines ban or proxy status; it must NEVER block pixel placement.
 * - When `proxyCheckLogOnly` is true, proxy verdicts never block the user,
 *   so proxy reputation checks can always run in the background.
 * - When `proxyCheckLogOnly` is false and the IP is not whitelisted, only
 *   `proxyCheck` is eligible for a bounded inline wait (never WHOIS).
 */
export function planIPIntelExecution({
  needWhois = false,
  needProxyCheck = false,
  isWhitelisted = false,
  proxyCheckLogOnly = true,
}) {
  const shouldWaitProxyInline = Boolean(
    needProxyCheck && !isWhitelisted && !proxyCheckLogOnly,
  );
  const backgroundWhois = Boolean(needWhois);
  const backgroundProxyCheck = Boolean(needProxyCheck && !shouldWaitProxyInline);

  return {
    shouldWaitProxyInline,
    backgroundWhois,
    backgroundProxyCheck,
    shouldRefreshInBackground: backgroundWhois || backgroundProxyCheck,
  };
}

/**
 * Race an inline promise against a timeout without cancelling the underlying
 * work so slow providers still finish populating the database/cache in the
 * background instead of blocking the player's first pixel for 10-20s.
 */
export async function raceWithInlineBudget(promise, timeoutMs) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return { timedOut: true, value: null };
  }

  let timerId = null;
  let settled = false;
  try {
    const result = await new Promise((resolve, reject) => {
      timerId = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve({ timedOut: true, value: null });
        }
      }, timeoutMs);
      if (typeof timerId?.unref === 'function') {
        timerId.unref();
      }
      Promise.resolve(promise).then(
        (value) => {
          if (!settled) {
            settled = true;
            clearTimeout(timerId);
            resolve({ timedOut: false, value });
          }
        },
        (error) => {
          if (!settled) {
            settled = true;
            clearTimeout(timerId);
            reject(error);
          }
        },
      );
    });
    return result;
  } finally {
    if (timerId) {
      clearTimeout(timerId);
    }
  }
}
