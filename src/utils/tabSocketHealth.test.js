import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WS_READY_STATE,
  DEFAULT_SOCKET_HEALTH_THRESHOLDS,
  evaluateSocketHealth,
  evaluateVisibilityResume,
  shouldReloadChunksOnOpen,
  computeReconnectDelayMs,
} from './tabSocketHealth.js';

test('evaluateSocketHealth never kills an OPEN socket while the tab is hidden', () => {
  const now = 500000;
  const result = evaluateSocketHealth({
    now,
    readyState: WS_READY_STATE.OPEN,
    isHidden: true,
    timeLastPing: now - 120000,
    timeLastSent: now - 90000,
    probeSentAt: 0,
  });

  assert.equal(result.action, 'ping');
  assert.equal(result.nextProbeSentAt, 0);
});

test('evaluateSocketHealth sends a probe instead of closing immediately after tab return', () => {
  const now = 500000;
  const firstCheck = evaluateSocketHealth({
    now,
    readyState: WS_READY_STATE.OPEN,
    isHidden: false,
    timeLastPing: now - 65000,
    timeLastSent: now - 65000,
    probeSentAt: 0,
  });

  assert.equal(firstCheck.action, 'probe');
  assert.equal(firstCheck.nextProbeSentAt, now);

  // Within grace window: do not close yet
  const duringGrace = evaluateSocketHealth({
    now: now + 3000,
    readyState: WS_READY_STATE.OPEN,
    isHidden: false,
    timeLastPing: now - 65000,
    timeLastSent: now,
    probeSentAt: firstCheck.nextProbeSentAt,
  });
  assert.equal(duringGrace.action, 'none');
  assert.equal(duringGrace.nextProbeSentAt, now);

  // If server responds before grace expires: probe clears and socket stays alive
  const afterReply = evaluateSocketHealth({
    now: now + 3500,
    readyState: WS_READY_STATE.OPEN,
    isHidden: false,
    timeLastPing: now + 3200,
    timeLastSent: now,
    probeSentAt: firstCheck.nextProbeSentAt,
  });
  assert.equal(afterReply.action, 'none');
  assert.equal(afterReply.nextProbeSentAt, 0);

  // If server never responds after grace window: close and recycle
  const afterTimeout = evaluateSocketHealth({
    now: now + DEFAULT_SOCKET_HEALTH_THRESHOLDS.probeGraceMs + 50,
    readyState: WS_READY_STATE.OPEN,
    isHidden: false,
    timeLastPing: now - 65000,
    timeLastSent: now,
    probeSentAt: firstCheck.nextProbeSentAt,
  });
  assert.equal(afterTimeout.action, 'close');
  assert.equal(afterTimeout.nextProbeSentAt, 0);
});

test('evaluateSocketHealth reconnects a socket stuck in CONNECTING when visible', () => {
  const now = 200000;
  const stuck = evaluateSocketHealth({
    now,
    readyState: WS_READY_STATE.CONNECTING,
    isHidden: false,
    timeLastConnecting: now - 15000,
  });
  assert.equal(stuck.action, 'reconnect');

  const fresh = evaluateSocketHealth({
    now,
    readyState: WS_READY_STATE.CONNECTING,
    isHidden: false,
    timeLastConnecting: now - 3000,
  });
  assert.equal(fresh.action, 'none');
});

test('evaluateVisibilityResume reconnects closed sockets and probes open sockets after backgrounding', () => {
  const now = 400000;

  const closedAfterLongHide = evaluateVisibilityResume({
    now,
    readyState: WS_READY_STATE.CLOSED,
    hiddenDurationMs: 180000,
  });
  assert.equal(closedAfterLongHide.action, 'reconnect');
  assert.equal(closedAfterLongHide.shouldResyncChunks, true);

  const openAfterShortHide = evaluateVisibilityResume({
    now,
    readyState: WS_READY_STATE.OPEN,
    timeLastPing: now - 45000,
    hiddenDurationMs: 10000,
  });
  assert.equal(openAfterShortHide.action, 'probe');
  assert.equal(openAfterShortHide.nextProbeSentAt, now);

  const openAlreadyFresh = evaluateVisibilityResume({
    now,
    readyState: WS_READY_STATE.OPEN,
    timeLastPing: now - 1000,
    hiddenDurationMs: 500,
  });
  assert.equal(openAlreadyFresh.action, 'none');
});

test('shouldReloadChunksOnOpen triggers chunk reload after long disconnect or hidden disconnect', () => {
  const now = 1000000;
  assert.equal(
    shouldReloadChunksOnOpen({
      now,
      timeLastPing: now - 200000,
      wasDisconnectedAfterHidden: true,
    }),
    true,
  );
  assert.equal(
    shouldReloadChunksOnOpen({
      now,
      timeLastPing: now - 200000,
      wasDisconnectedAfterHidden: false,
    }),
    false,
  );
  assert.equal(
    shouldReloadChunksOnOpen({
      now,
      timeLastPing: now - 20 * 60 * 1000,
      wasDisconnectedAfterHidden: false,
    }),
    true,
  );
});

test('computeReconnectDelayMs uses slow delay while hidden and fast delay when visible after stable connect', () => {
  const now = 100000;
  assert.equal(
    computeReconnectDelayMs({ now, timeLastConnecting: now - 30000, isHidden: true }),
    DEFAULT_SOCKET_HEALTH_THRESHOLDS.slowReconnectDelayMs,
  );
  assert.equal(
    computeReconnectDelayMs({ now, timeLastConnecting: now - 30000, isHidden: false }),
    DEFAULT_SOCKET_HEALTH_THRESHOLDS.fastReconnectDelayMs,
  );
  assert.equal(
    computeReconnectDelayMs({ now, timeLastConnecting: now - 2000, isHidden: false }),
    DEFAULT_SOCKET_HEALTH_THRESHOLDS.slowReconnectDelayMs,
  );
});
