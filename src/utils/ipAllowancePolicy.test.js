import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_IP_ALLOWANCE_POLICY,
  planIPIntelExecution,
  raceWithInlineBudget,
} from './ipAllowancePolicy.js';

test('planIPIntelExecution never blocks inline on WHOIS or when proxycheck is log-only', () => {
  const logOnly = planIPIntelExecution({
    needWhois: true,
    needProxyCheck: true,
    isWhitelisted: false,
    proxyCheckLogOnly: true,
  });
  assert.deepEqual(logOnly, {
    shouldWaitProxyInline: false,
    backgroundWhois: true,
    backgroundProxyCheck: true,
    shouldRefreshInBackground: true,
  });

  const whitelisted = planIPIntelExecution({
    needWhois: true,
    needProxyCheck: true,
    isWhitelisted: true,
    proxyCheckLogOnly: false,
  });
  assert.deepEqual(whitelisted, {
    shouldWaitProxyInline: false,
    backgroundWhois: true,
    backgroundProxyCheck: true,
    shouldRefreshInBackground: true,
  });
});

test('planIPIntelExecution only waits inline for proxyCheck when enforcing and keeps WHOIS backgrounded', () => {
  const enforcing = planIPIntelExecution({
    needWhois: true,
    needProxyCheck: true,
    isWhitelisted: false,
    proxyCheckLogOnly: false,
  });
  assert.deepEqual(enforcing, {
    shouldWaitProxyInline: true,
    backgroundWhois: true,
    backgroundProxyCheck: false,
    shouldRefreshInBackground: true,
  });

  const whoisOnly = planIPIntelExecution({
    needWhois: true,
    needProxyCheck: false,
    isWhitelisted: false,
    proxyCheckLogOnly: false,
  });
  assert.deepEqual(whoisOnly, {
    shouldWaitProxyInline: false,
    backgroundWhois: true,
    backgroundProxyCheck: false,
    shouldRefreshInBackground: true,
  });
});

test('raceWithInlineBudget resolves fast results immediately and bounds slow lookups', async () => {
  const fast = await raceWithInlineBudget(Promise.resolve('ok'), 500);
  assert.deepEqual(fast, { timedOut: false, value: 'ok' });

  let backgroundCompleted = false;
  const slowPromise = new Promise((resolve) => {
    setTimeout(() => {
      backgroundCompleted = true;
      resolve('late-result');
    }, 60);
  });

  const bounded = await raceWithInlineBudget(slowPromise, 15);
  assert.deepEqual(bounded, { timedOut: true, value: null });
  assert.equal(backgroundCompleted, false);

  // Underlying promise still finishes in the background to warm DB/cache
  const lateVal = await slowPromise;
  assert.equal(lateVal, 'late-result');
  assert.equal(backgroundCompleted, true);
});

test('default IP allowance policy keeps inline VPN check within 2-4s and failure backoff >= 60s', () => {
  assert.ok(DEFAULT_IP_ALLOWANCE_POLICY.inlineProxyCheckTimeoutMs >= 2000);
  assert.ok(DEFAULT_IP_ALLOWANCE_POLICY.inlineProxyCheckTimeoutMs <= 4000);
  assert.ok(DEFAULT_IP_ALLOWANCE_POLICY.failedProxyRetryDelayMs >= 60000);
});
