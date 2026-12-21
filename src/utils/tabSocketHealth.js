/*
 * Pure state-transition helpers for WebSocket health checking and tab-switch
 * recovery. Kept free of DOM/browser globals so every transition is unit-tested.
 */

export const WS_READY_STATE = {
  CONNECTING: 0,
  OPEN: 1,
  CLOSING: 2,
  CLOSED: 3,
};

export const DEFAULT_SOCKET_HEALTH_THRESHOLDS = {
  pingIntervalMs: 23000,
  staleSilenceMs: 25000,
  probeGraceMs: 3200,
  connectingTimeoutMs: 6000,
  closingTimeoutMs: 2500,
  pixelAckProbeMs: 4000,
  chunkResyncSilenceMs: 150000,
  longTimeoutMs: 15 * 60 * 1000,
  fastReconnectWindowMs: 7000,
  fastReconnectDelayMs: 400,
  slowReconnectDelayMs: 2500,
  hiddenResumeReconnectDelayMs: 300,
};

/**
 * Evaluate periodic WebSocket health.
 *
 * Key tab-switching behavior:
 * - While a tab is hidden, browsers throttle timers to >=60s. Never kill a
 *   socket solely because the background interval woke up late.
 * - Once visible (or after silence > staleSilenceMs), first send a probe ping
 *   and allow `probeGraceMs` for the server to reply before recycling the socket.
 * - If a socket stays stuck in CONNECTING beyond `connectingTimeoutMs` or
 *   CLOSING beyond `closingTimeoutMs`, detach and recreate it immediately.
 */
export function evaluateSocketHealth({
  now,
  readyState,
  isHidden = false,
  timeLastPing = 0,
  timeLastSent = 0,
  timeLastConnecting = 0,
  timeLastClosing = 0,
  probeSentAt = 0,
  thresholds = DEFAULT_SOCKET_HEALTH_THRESHOLDS,
}) {
  if (readyState === WS_READY_STATE.CONNECTING) {
    if (
      !isHidden
      && timeLastConnecting > 0
      && now - timeLastConnecting > thresholds.connectingTimeoutMs
    ) {
      return { action: 'reconnect', nextProbeSentAt: 0 };
    }
    return { action: 'none', nextProbeSentAt: probeSentAt };
  }

  if (readyState === WS_READY_STATE.CLOSING) {
    if (
      !isHidden
      && timeLastClosing > 0
      && now - timeLastClosing >= thresholds.closingTimeoutMs
    ) {
      return { action: 'reconnect', nextProbeSentAt: 0 };
    }
    return { action: 'none', nextProbeSentAt: 0 };
  }

  if (readyState !== WS_READY_STATE.OPEN) {
    return { action: 'none', nextProbeSentAt: 0 };
  }

  if (isHidden) {
    if (now - timeLastSent > thresholds.pingIntervalMs) {
      return { action: 'ping', nextProbeSentAt: probeSentAt };
    }
    return { action: 'none', nextProbeSentAt: probeSentAt };
  }

  const silenceMs = timeLastPing > 0 ? now - timeLastPing : 0;

  if (probeSentAt > 0) {
    if (timeLastPing >= probeSentAt) {
      // Server responded since the probe was sent; clear probe state.
      if (now - timeLastSent > thresholds.pingIntervalMs) {
        return { action: 'ping', nextProbeSentAt: 0 };
      }
      return { action: 'none', nextProbeSentAt: 0 };
    }
    if (now - probeSentAt >= thresholds.probeGraceMs) {
      return { action: 'close', nextProbeSentAt: 0 };
    }
    return { action: 'none', nextProbeSentAt: probeSentAt };
  }

  if (silenceMs > thresholds.staleSilenceMs) {
    // Do not kill immediately after returning from a throttled background tab:
    // probe the connection first and give the server a short grace window.
    return { action: 'probe', nextProbeSentAt: now };
  }

  if (now - timeLastSent > thresholds.pingIntervalMs) {
    return { action: 'ping', nextProbeSentAt: 0 };
  }

  return { action: 'none', nextProbeSentAt: 0 };
}

/**
 * Decide what SocketClient should do immediately when the tab becomes visible,
 * gains focus, or regains network connectivity (`online`).
 */
export function evaluateVisibilityResume({
  now,
  readyState,
  timeLastPing = 0,
  timeLastConnecting = 0,
  hiddenDurationMs = 0,
  probeSentAt = 0,
  thresholds = DEFAULT_SOCKET_HEALTH_THRESHOLDS,
}) {
  if (readyState === WS_READY_STATE.CLOSED || readyState === WS_READY_STATE.CLOSING) {
    return {
      action: 'reconnect',
      nextProbeSentAt: 0,
      shouldResyncChunks: hiddenDurationMs >= thresholds.chunkResyncSilenceMs,
    };
  }

  if (readyState === WS_READY_STATE.CONNECTING) {
    const connectingAge = timeLastConnecting > 0 ? now - timeLastConnecting : 0;
    if (connectingAge > thresholds.probeGraceMs) {
      return {
        action: 'reconnect',
        nextProbeSentAt: 0,
        shouldResyncChunks: hiddenDurationMs >= thresholds.chunkResyncSilenceMs,
      };
    }
    return { action: 'none', nextProbeSentAt: 0, shouldResyncChunks: false };
  }

  // If a probe is already in flight (e.g., focus fired right after visibilitychange),
  // keep waiting on the existing probe rather than clearing or duplicating it.
  if (probeSentAt > 0) {
    return {
      action: 'none',
      nextProbeSentAt: probeSentAt,
      shouldResyncChunks: false,
    };
  }

  // Socket claims to be OPEN: send an immediate ping probe if we were hidden
  // or silent long enough that the TCP connection may have gone half-open.
  const silenceMs = timeLastPing > 0 ? now - timeLastPing : 0;
  if (hiddenDurationMs >= 1500 || silenceMs >= 8000) {
    return {
      action: 'probe',
      nextProbeSentAt: now,
      shouldResyncChunks: false,
    };
  }

  return { action: 'none', nextProbeSentAt: 0, shouldResyncChunks: false };
}

/**
 * Decide whether an in-flight pixel request has waited long enough without
 * any server traffic to trigger an immediate liveness probe. Prevents silent
 * 20s timeouts on half-open NAT/ISP sockets.
 */
export function shouldProbeStalledPixelRequest({
  now,
  readyState,
  requestSentAt = 0,
  timeLastPing = 0,
  probeSentAt = 0,
  thresholds = DEFAULT_SOCKET_HEALTH_THRESHOLDS,
}) {
  if (readyState !== WS_READY_STATE.OPEN || requestSentAt <= 0 || probeSentAt > 0) {
    return false;
  }
  if (timeLastPing >= requestSentAt) {
    return false;
  }
  return now - requestSentAt >= thresholds.pixelAckProbeMs;
}

/**
 * Determine whether chunks should be reloaded after reconnecting.
 */
export function shouldReloadChunksOnOpen({
  now,
  timeLastPing = 0,
  wasDisconnectedAfterHidden = false,
  thresholds = DEFAULT_SOCKET_HEALTH_THRESHOLDS,
}) {
  if (!timeLastPing) {
    return false;
  }
  const gapMs = now - timeLastPing;
  if (gapMs > thresholds.longTimeoutMs) {
    return true;
  }
  if (wasDisconnectedAfterHidden && gapMs > thresholds.chunkResyncSilenceMs) {
    return true;
  }
  return false;
}

/**
 * Compute reconnect delay after an unexpected socket close.
 */
export function computeReconnectDelayMs({
  now,
  timeLastConnecting = 0,
  isHidden = false,
  wasDisconnectedAfterHidden = false,
  thresholds = DEFAULT_SOCKET_HEALTH_THRESHOLDS,
}) {
  if (isHidden) {
    return thresholds.slowReconnectDelayMs;
  }
  if (wasDisconnectedAfterHidden) {
    return thresholds.hiddenResumeReconnectDelayMs;
  }
  if (timeLastConnecting < now - thresholds.fastReconnectWindowMs) {
    return thresholds.fastReconnectDelayMs;
  }
  return thresholds.slowReconnectDelayMs;
}
