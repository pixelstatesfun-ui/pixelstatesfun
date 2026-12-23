/*
 * Pure helpers for resilient, CSRF-safe OAuth state handling across
 * desktop browsers, www/apex host redirects, and mobile in-app WebView ->
 * Chrome Custom Tab handoffs.
 */
import crypto from 'crypto';

export const OAUTH_STATE_TTL_SECONDS = 900;
export const OAUTH_STATE_TTL_MS = OAUTH_STATE_TTL_SECONDS * 1000;
export const DEFAULT_DISCORD_LINK_PREFIX = '/_discord_link/:';

/**
 * Generates a 192-bit URL-safe and RFC 6265 cookie-name-safe OAuth state token.
 */
export function generateOAuthStateToken() {
  return crypto.randomBytes(24).toString('base64url');
}

/**
 * Detects whether the request or configured OAuth callback uses HTTPS
 * (including behind Nginx / Cloudflare reverse proxies).
 */
export function isHttpsRequest(req, redirectUri = '') {
  if (req?.secure === true) {
    return true;
  }
  const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (forwardedProto === 'https') {
    return true;
  }
  const cfVisitor = String(req?.headers?.['cf-visitor'] || '').toLowerCase();
  if (cfVisitor.includes('"https"')) {
    return true;
  }
  if (typeof redirectUri === 'string' && redirectUri.trim().toLowerCase().startsWith('https://')) {
    return true;
  }
  return false;
}

/**
 * Builds OAuth state cookie options with Lax SameSite and automatic HTTPS Secure flag.
 */
export function buildOAuthCookieOptions(req, redirectUri = '') {
  return {
    httpOnly: true,
    secure: isHttpsRequest(req, redirectUri),
    sameSite: 'lax',
    path: '/',
  };
}

function stripLeadingWww(host) {
  return String(host || '').trim().toLowerCase().replace(/^www\./, '');
}

/**
 * If a player starts OAuth on `www.example.com` while the provider redirect URI
 * is configured on `example.com` (or vice versa), returns the canonical start URL
 * on the redirect URI's host so cookies are set on the exact callback domain.
 * Returns null when hosts already match or belong to different domains.
 */
export function getCanonicalOAuthStartRedirectUrl(req, redirectUri = '') {
  if (!redirectUri || typeof redirectUri !== 'string') {
    return null;
  }
  const rawReqHost = String(
    req?.headers?.['x-forwarded-host'] || req?.headers?.host || '',
  )
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!rawReqHost) {
    return null;
  }
  let parsedTarget;
  try {
    parsedTarget = new URL(redirectUri.trim());
  } catch {
    return null;
  }
  const targetHost = parsedTarget.host.toLowerCase();
  if (!targetHost || rawReqHost === targetHost) {
    return null;
  }
  if (stripLeadingWww(rawReqHost) !== stripLeadingWww(targetHost)) {
    return null;
  }
  const originalUrl = typeof req?.originalUrl === 'string' && req.originalUrl.startsWith('/')
    && !req.originalUrl.startsWith('//')
    ? req.originalUrl
    : '/';
  return `${parsedTarget.origin}${originalUrl}`;
}

/**
 * Computes a stable SHA-256 hash of a normalized client IP string for
 * IP-binding single-use server-side OAuth state fallbacks.
 */
export function hashOAuthClientIp(ipString) {
  if (typeof ipString !== 'string') {
    return null;
  }
  const normalized = ipString.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

function timingSafeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a.length || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

export function parseOAuthStatePayload(rawPayload) {
  if (typeof rawPayload !== 'string' || !rawPayload) {
    return null;
  }
  const separator = rawPayload.indexOf(':');
  if (separator <= 0) {
    return null;
  }
  const codeVerifier = rawPayload.substring(0, separator);
  const origin = rawPayload.substring(separator + 1) || '/';
  return { codeVerifier, origin };
}

/**
 * Resolves and validates OAuth callback state from the signed browser cookie first,
 * falling back to a single-use, IP-bound server-side state record for standard login
 * flows when mobile in-app browsers (e.g., WebView -> Chrome Custom Tab) drop cookies.
 *
 * Account-linking flows (e.g., Discord link) strictly require the signed browser cookie.
 */
export function resolveOAuthCallbackState({
  abbr = '',
  cookiePayload = null,
  storedRecord = null,
  clientIp = null,
  discordLinkPrefix = DEFAULT_DISCORD_LINK_PREFIX,
  nowMs = Date.now(),
} = {}) {
  const normalizedAbbr = String(abbr || '').trim();
  if (!normalizedAbbr) {
    return { ok: false, reason: 'invalid_provider' };
  }

  // Primary path: signed browser cookie present
  if (typeof cookiePayload === 'string' && cookiePayload.length > 0) {
    const parsedCookie = parseOAuthStatePayload(cookiePayload);
    if (!parsedCookie) {
      return { ok: false, reason: 'malformed_cookie' };
    }
    if (storedRecord && storedRecord.abbr && storedRecord.abbr !== normalizedAbbr) {
      return { ok: false, reason: 'provider_mismatch' };
    }
    return {
      ok: true,
      codeVerifier: parsedCookie.codeVerifier,
      origin: parsedCookie.origin,
      usedFallback: false,
    };
  }

  // Fallback path: cookie dropped by mobile WebView -> Chrome Custom Tab or strict browser
  if (!storedRecord || typeof storedRecord !== 'object') {
    return { ok: false, reason: 'missing_state' };
  }
  if (storedRecord.abbr !== normalizedAbbr) {
    return { ok: false, reason: 'provider_mismatch' };
  }
  if (!storedRecord.codeVerifier || typeof storedRecord.codeVerifier !== 'string') {
    return { ok: false, reason: 'malformed_record' };
  }
  const expiresAt = Number(storedRecord.expiresAt || 0);
  if (!Number.isFinite(expiresAt) || expiresAt <= nowMs) {
    return { ok: false, reason: 'expired_state' };
  }
  const origin = typeof storedRecord.origin === 'string' && storedRecord.origin
    ? storedRecord.origin
    : '/';

  // Account-linking flows MUST stay strictly cookie-bound to prevent Login CSRF linking
  if (origin.startsWith(discordLinkPrefix)) {
    return { ok: false, reason: 'link_requires_cookie' };
  }

  // Require matching client IP hash to block remote Login CSRF (fail closed if IP missing)
  const callerIpHash = hashOAuthClientIp(clientIp);
  if (!storedRecord.ipHash || !callerIpHash
    || !timingSafeHexEqual(storedRecord.ipHash, callerIpHash)
  ) {
    return { ok: false, reason: 'ip_mismatch' };
  }

  return {
    ok: true,
    codeVerifier: storedRecord.codeVerifier,
    origin,
    usedFallback: true,
  };
}
