import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildOAuthCookieOptions,
  generateOAuthStateToken,
  getCanonicalOAuthStartRedirectUrl,
  hashOAuthClientIp,
  isHttpsRequest,
  parseOAuthStatePayload,
  resolveOAuthCallbackState,
} from './oauthState.js';

const BASE_NOW = Date.parse('2026-12-22T12:00:00.000Z');

test('generateOAuthStateToken produces cookie-name-safe high-entropy tokens', () => {
  const tokenA = generateOAuthStateToken();
  const tokenB = generateOAuthStateToken();
  assert.notEqual(tokenA, tokenB);
  assert.ok(tokenA.length >= 32);
  assert.match(tokenA, /^[A-Za-z0-9_-]+$/);
});

test('isHttpsRequest and buildOAuthCookieOptions detect HTTPS behind proxies and https redirect URIs', () => {
  assert.equal(isHttpsRequest({ secure: true, headers: {} }), true);
  assert.equal(
    isHttpsRequest({ secure: false, headers: { 'x-forwarded-proto': 'https, http' } }),
    true,
  );
  assert.equal(
    isHttpsRequest({ secure: false, headers: { 'cf-visitor': '{"scheme":"https"}' } }),
    true,
  );
  assert.equal(
    isHttpsRequest({ secure: false, headers: {} }, 'https://pixelstates.fun/tp/r/g'),
    true,
  );
  assert.equal(
    isHttpsRequest({ secure: false, headers: {} }, 'http://localhost:8080/tp/r/g'),
    false,
  );

  assert.deepEqual(
    buildOAuthCookieOptions(
      { secure: false, headers: { 'x-forwarded-proto': 'https' } },
      'https://pixelstates.fun/tp/r/g',
    ),
    {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
    },
  );
});

test('getCanonicalOAuthStartRedirectUrl fixes www/apex mismatch without allowing open redirects', () => {
  assert.equal(
    getCanonicalOAuthStartRedirectUrl(
      { headers: { host: 'www.pixelstates.fun' }, originalUrl: '/tp/g?o=%2F' },
      'https://pixelstates.fun/tp/r/g',
    ),
    'https://pixelstates.fun/tp/g?o=%2F',
  );

  // Already on canonical host -> no redirect needed
  assert.equal(
    getCanonicalOAuthStartRedirectUrl(
      { headers: { host: 'pixelstates.fun' }, originalUrl: '/tp/g?o=%2F' },
      'https://pixelstates.fun/tp/r/g',
    ),
    null,
  );

  // Different domain -> never redirect
  assert.equal(
    getCanonicalOAuthStartRedirectUrl(
      { headers: { host: 'evil.example' }, originalUrl: '/tp/g?o=%2F' },
      'https://pixelstates.fun/tp/r/g',
    ),
    null,
  );
});

test('parseOAuthStatePayload parses verifier and origin safely', () => {
  assert.deepEqual(
    parseOAuthStatePayload('verifier123:/canvas?x=1'),
    { codeVerifier: 'verifier123', origin: '/canvas?x=1' },
  );
  assert.deepEqual(
    parseOAuthStatePayload('verifier123:'),
    { codeVerifier: 'verifier123', origin: '/' },
  );
  assert.equal(parseOAuthStatePayload('nocolon'), null);
  assert.equal(parseOAuthStatePayload(':missingverifier'), null);
});

test('resolveOAuthCallbackState succeeds via signed cookie and via IP-bound server fallback for mobile WebView handoffs', () => {
  const ipHash = hashOAuthClientIp('198.51.100.42');
  const storedRecord = {
    abbr: 'g',
    codeVerifier: 'pkce-verifier-abc',
    origin: '/#d,10,20,0',
    ipHash,
    expiresAt: BASE_NOW + 600_000,
  };

  // Primary cookie path succeeds
  const viaCookie = resolveOAuthCallbackState({
    abbr: 'g',
    cookiePayload: 'pkce-verifier-abc:/#d,10,20,0',
    storedRecord,
    clientIp: '198.51.100.42',
    nowMs: BASE_NOW,
  });
  assert.equal(viaCookie.ok, true);
  assert.equal(viaCookie.usedFallback, false);
  assert.equal(viaCookie.codeVerifier, 'pkce-verifier-abc');

  // Mobile WebView -> Chrome Custom Tab drops cookie, same IP matches -> succeeds via fallback
  const viaFallback = resolveOAuthCallbackState({
    abbr: 'g',
    cookiePayload: null,
    storedRecord,
    clientIp: '198.51.100.42',
    nowMs: BASE_NOW + 5000,
  });
  assert.equal(viaFallback.ok, true);
  assert.equal(viaFallback.usedFallback, true);
  assert.equal(viaFallback.codeVerifier, 'pkce-verifier-abc');
  assert.equal(viaFallback.origin, '/#d,10,20,0');

  // Different IP without cookie -> blocked against Login CSRF
  const wrongIp = resolveOAuthCallbackState({
    abbr: 'g',
    cookiePayload: null,
    storedRecord,
    clientIp: '203.0.113.99',
    nowMs: BASE_NOW + 5000,
  });
  assert.equal(wrongIp.ok, false);
  assert.equal(wrongIp.reason, 'ip_mismatch');

  // Expired server record without cookie -> blocked
  const expired = resolveOAuthCallbackState({
    abbr: 'g',
    cookiePayload: null,
    storedRecord,
    clientIp: '198.51.100.42',
    nowMs: BASE_NOW + 700_000,
  });
  assert.equal(expired.ok, false);
  assert.equal(expired.reason, 'expired_state');

  // Provider mismatch -> blocked
  const wrongProvider = resolveOAuthCallbackState({
    abbr: 'd',
    cookiePayload: null,
    storedRecord,
    clientIp: '198.51.100.42',
    nowMs: BASE_NOW + 5000,
  });
  assert.equal(wrongProvider.ok, false);
  assert.equal(wrongProvider.reason, 'provider_mismatch');

  // Account-linking flow without cookie -> strictly blocked
  const linkWithoutCookie = resolveOAuthCallbackState({
    abbr: 'd',
    cookiePayload: null,
    storedRecord: {
      abbr: 'd',
      codeVerifier: 'pkce-verifier-link',
      origin: '/_discord_link/:55:%2F',
      ipHash,
      expiresAt: BASE_NOW + 600_000,
    },
    clientIp: '198.51.100.42',
    nowMs: BASE_NOW + 5000,
  });
  assert.equal(linkWithoutCookie.ok, false);
  assert.equal(linkWithoutCookie.reason, 'link_requires_cookie');

  // Missing IP binding on server record -> fail closed without cookie
  const missingIpBinding = resolveOAuthCallbackState({
    abbr: 'g',
    cookiePayload: null,
    storedRecord: {
      ...storedRecord,
      ipHash: null,
    },
    clientIp: '198.51.100.42',
    nowMs: BASE_NOW + 5000,
  });
  assert.equal(missingIpBinding.ok, false);
  assert.equal(missingIpBinding.reason, 'ip_mismatch');
});
