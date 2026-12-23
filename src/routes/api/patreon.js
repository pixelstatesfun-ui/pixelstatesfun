/*
 * Patreon OAuth 2.0 Linking & Automatic VIP Synchronization API.
 * Mounted under /api/factions via factionEconomyAndWar.js.
 *
 * - GET  /api/factions/patreon/status     (auth: linked account summary, VIP status, Patreon config)
 * - GET  /api/factions/patreon/auth/url   (auth: builds Patreon authorize URL + CSRF state/nonce cookie)
 * - GET  /api/factions/patreon/callback   (OAuth callback — exchanges code, links account, syncs VIP)
 * - GET  /api/factions/patreon/callback/  (trailing-slash alias)
 * - POST /api/factions/patreon/sync       (auth + strict Origin: refresh Patreon membership & VIP now)
 * - POST /api/factions/patreon/unlink     (auth + strict Origin: unlink Patreon & revoke Patreon VIP)
 * - POST /api/factions/patreon/webhook    (Patreon webhook with HMAC-MD5 X-Patreon-Signature check)
 */

import crypto from 'crypto';
import express from 'express';
import {
  APP_URL as CONFIG_APP_URL,
  PATREON_CAMPAIGN_ID as CONFIG_PATREON_CAMPAIGN_ID,
  PATREON_CLIENT_ID as CONFIG_PATREON_CLIENT_ID,
  PATREON_CLIENT_SECRET as CONFIG_PATREON_CLIENT_SECRET,
  PATREON_CREATOR_ACCESS_TOKEN as CONFIG_PATREON_CREATOR_ACCESS_TOKEN,
  PATREON_TIER_EMPEROR_ID as CONFIG_PATREON_TIER_EMPEROR_ID,
  PATREON_TIER_KING_ID as CONFIG_PATREON_TIER_KING_ID,
  PATREON_TIER_PRINCE_ID as CONFIG_PATREON_TIER_PRINCE_ID,
  PATREON_WEBHOOK_SECRET as CONFIG_PATREON_WEBHOOK_SECRET,
} from '../../core/config.js';
import pool from '../../data/sql/mariadb.js';
import {
  getUserVipStatusSnapshot,
  syncPatreonUserVip,
} from '../../core/economy.js';
import {
  reconcileUserVipCooldownAllCanvases,
} from '../../core/CooldownManager.js';
import {
  PATREON_CREATOR_URL,
  VIP_DONATION_TIERS,
  parsePatreonCampaignTiers,
  parsePatreonWebhookMemberPayload,
  resolvePatreonVipTier,
  verifyPatreonWebhookRequest,
} from '../../utils/patreonVipRules.js';

const router = express.Router();

const PATREON_AUTHORIZE_URL = 'https://www.patreon.com/oauth2/authorize';
const PATREON_TOKEN_URL = 'https://www.patreon.com/api/oauth2/token';
const PATREON_IDENTITY_URL = 'https://www.patreon.com/api/oauth2/v2/identity'
  + '?include=memberships.currently_entitled_tiers,memberships.campaign'
  + '&fields[user]=full_name,email'
  + '&fields[member]=patron_status,currently_entitled_amount_cents,next_charge_date,will_pay_amount_cents'
  + '&fields[tier]=title,amount_cents';

const OAUTH_STATE_COOKIE = 'patreon_oauth_state_nonce';
const OAUTH_CALLBACK_PATH = '/api/factions/patreon/callback';
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const OAUTH_STATE_MAX_ENTRIES = 1000;
const LAZY_SYNC_STALE_MS = 15 * 60 * 1000;
const SWEEPER_INTERVAL_MS = 30 * 60 * 1000;

const TIERS_CACHE_TTL_MS = 10 * 60 * 1000;
const TIERS_ERROR_BACKOFF_MS = 60 * 1000;
const PATREON_CAMPAIGNS_QUERY = 'include=tiers%2Ctiers.benefits%2Cbenefits'
  + '&fields%5Btier%5D=title%2Cdescription%2Camount_cents%2Cpublished%2Curl%2Ccurrency'
  + '&fields%5Bbenefit%5D=title%2Cdescription';

let schemaPromise = null;
let sweeperStarted = false;
let patreonTiersCache = {
  tiers: [],
  fetchedAt: 0,
  lastAttemptAt: 0,
  inFlight: null,
};

function getStateStore() {
  if (!globalThis.__pixelstatesPatreonOAuthState) {
    globalThis.__pixelstatesPatreonOAuthState = new Map();
  }
  return globalThis.__pixelstatesPatreonOAuthState;
}

function pruneStateStore(nowMs = Date.now()) {
  const store = getStateStore();
  for (const [key, entry] of store.entries()) {
    if (!entry || entry.expiresAt <= nowMs) {
      store.delete(key);
    }
  }
  while (store.size >= OAUTH_STATE_MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

function timingSafeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || !a.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function parseCookieHeader(cookieHeader) {
  const out = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i].trim();
    const eqIdx = part.indexOf('=');
    if (eqIdx > 0) {
      const k = part.slice(0, eqIdx).trim();
      const v = part.slice(eqIdx + 1).trim();
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

function getPatreonConfig() {
  const appUrlRaw = String(process.env.APP_URL || CONFIG_APP_URL || '').trim().replace(/\/+$/, '');
  const clientId = String(process.env.PATREON_CLIENT_ID || CONFIG_PATREON_CLIENT_ID || '').trim();
  const clientSecret = String(
    process.env.PATREON_CLIENT_SECRET || CONFIG_PATREON_CLIENT_SECRET || '',
  ).trim();
  const creatorAccessToken = String(
    process.env.PATREON_CREATOR_ACCESS_TOKEN || CONFIG_PATREON_CREATOR_ACCESS_TOKEN || '',
  ).trim();
  const webhookSecret = String(
    process.env.PATREON_WEBHOOK_SECRET || CONFIG_PATREON_WEBHOOK_SECRET || '',
  ).trim();
  const campaignId = String(
    process.env.PATREON_CAMPAIGN_ID || CONFIG_PATREON_CAMPAIGN_ID || '',
  ).trim();
  const princeTierId = String(
    process.env.PATREON_TIER_PRINCE_ID || CONFIG_PATREON_TIER_PRINCE_ID || '',
  ).trim();
  const kingTierId = String(
    process.env.PATREON_TIER_KING_ID || CONFIG_PATREON_TIER_KING_ID || '',
  ).trim();
  const emperorTierId = String(
    process.env.PATREON_TIER_EMPEROR_ID || CONFIG_PATREON_TIER_EMPEROR_ID || '',
  ).trim();
  const redirectUri = appUrlRaw ? `${appUrlRaw}${OAUTH_CALLBACK_PATH}` : '';

  return {
    appUrl: appUrlRaw,
    clientId,
    clientSecret,
    creatorAccessToken,
    webhookSecret,
    campaignId,
    princeTierId,
    kingTierId,
    emperorTierId,
    redirectUri,
    configured: Boolean(appUrlRaw && clientId && clientSecret),
    tiersConfigured: Boolean(creatorAccessToken),
  };
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function ensureAuth(req, res, next) {
  if (!req.user) {
    next(httpError(401, 'You must be logged in to perform this action.'));
    return;
  }
  next();
}

function ensureStrictOrigin(req, res, next) {
  const origin = req.headers?.origin;
  if (typeof origin !== 'string' || !origin.trim()) {
    next(httpError(403, 'Missing request origin.'));
    return;
  }
  try {
    const parsedOrigin = new URL(origin);
    const originHost = parsedOrigin.host.toLowerCase();
    const requestHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const { appUrl } = getPatreonConfig();
    let appHost = '';
    if (appUrl) {
      try {
        appHost = new URL(appUrl).host.toLowerCase();
      } catch {
        appHost = '';
      }
    }
    const matchesRequestHost = Boolean(requestHost && originHost === requestHost);
    const matchesAppHost = Boolean(appHost && originHost === appHost);
    if (!matchesRequestHost && !matchesAppHost) {
      next(httpError(403, 'Cross-origin request denied.'));
      return;
    }
    next();
  } catch {
    next(httpError(403, 'Invalid request origin.'));
  }
}

function ensurePatreonSchema() {
  if (schemaPromise) return schemaPromise;
  schemaPromise = (async () => {
    await pool.query(
      'CREATE TABLE IF NOT EXISTS UserPatreonLinks ('
      + 'userId int unsigned NOT NULL PRIMARY KEY,'
      + 'patreonUserId varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,'
      + 'patreonName varchar(120) NULL,'
      + 'patreonEmail varchar(191) NULL,'
      + 'accessToken text NOT NULL,'
      + 'refreshToken text NULL,'
      + 'tokenExpiresAt datetime NULL,'
      + 'patronStatus varchar(40) CHARACTER SET ascii COLLATE ascii_bin NULL,'
      + 'tierTitle varchar(120) NULL,'
      + 'resolvedVipTier tinyint unsigned NOT NULL DEFAULT 0,'
      + 'nextChargeDate varchar(64) CHARACTER SET ascii COLLATE ascii_bin NULL,'
      + 'lastSyncedAt datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,'
      + 'updatedAt timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
      + 'UNIQUE KEY uniq_patreon_user_id (patreonUserId),'
      + 'KEY idx_patreon_last_synced (lastSyncedAt)'
      + ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
    );
  })().catch((err) => {
    schemaPromise = null;
    throw err;
  });
  return schemaPromise;
}

function renderOAuthPopupHtml({ ok, error = '' }) {
  const payload = ok
    ? { type: 'OAUTH_AUTH_SUCCESS', provider: 'patreon' }
    : { type: 'OAUTH_AUTH_ERROR', provider: 'patreon', error: String(error || 'Patreon authentication failed.') };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const titleText = ok ? 'Patreon Connected' : 'Patreon Connection Failed';
  const bodyText = ok
    ? 'Patreon account connected! This window will close automatically.'
    : 'Could not complete Patreon connection. You can close this window and try again.';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${titleText}</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center;background:#111827;color:#f3f4f6;">
  <p>${bodyText}</p>
  <script>
    (function () {
      var msg = ${safeJson};
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(msg, window.location.origin);
        }
      } catch (e) {}
      try { window.close(); } catch (e) {}
    })();
  </script>
</body>
</html>`;
}

function buildStateNonceCookie(value, maxAgeSec) {
  return `${OAUTH_STATE_COOKIE}=${encodeURIComponent(value)}; HttpOnly; Secure; SameSite=None; Path=${OAUTH_CALLBACK_PATH}; Max-Age=${maxAgeSec}`;
}

async function exchangePatreonToken(paramsObj) {
  const body = new URLSearchParams(paramsObj).toString();
  const res = await fetch(PATREON_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'PixelStates-Patreon-Sync/1.0',
    },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    const err = new Error(data.error_description || data.error || `Patreon token exchange failed (${res.status})`);
    err.httpStatus = res.status;
    throw err;
  }
  return data;
}

async function fetchPatreonIdentity(accessToken) {
  const res = await fetch(PATREON_IDENTITY_URL, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'User-Agent': 'PixelStates-Patreon-Sync/1.0',
    },
  });
  if (res.status === 401 || res.status === 403) {
    const err = new Error('Patreon access token expired or revoked.');
    err.authRevoked = true;
    err.httpStatus = res.status;
    throw err;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.data) {
    const err = new Error(`Patreon identity request failed (${res.status})`);
    err.httpStatus = res.status;
    throw err;
  }
  return data;
}

async function applySyncedPatreonVip(userId, resolvedTier) {
  const syncRes = await syncPatreonUserVip(userId, resolvedTier, null);
  try {
    await reconcileUserVipCooldownAllCanvases(userId, syncRes.activeVipTier);
  } catch {
    // Non-fatal cooldown cache reconciliation
  }
  return syncRes;
}

async function refreshAndSyncPatreonLink(linkRow) {
  const config = getPatreonConfig();
  if (!config.clientId || !config.clientSecret || !linkRow) {
    return null;
  }
  const uid = Number(linkRow.userId);
  let accessToken = String(linkRow.accessToken || '');
  let refreshToken = linkRow.refreshToken ? String(linkRow.refreshToken) : null;
  let tokenExpiresAt = linkRow.tokenExpiresAt ? new Date(linkRow.tokenExpiresAt) : null;

  const needsRefresh = !accessToken
    || (tokenExpiresAt && tokenExpiresAt.getTime() <= Date.now() + 5 * 60 * 1000);

  if (needsRefresh && refreshToken) {
    try {
      const refreshed = await exchangePatreonToken({
        'grant_type': 'refresh_token',
        'refresh_token': refreshToken,
        'client_id': config.clientId,
        'client_secret': config.clientSecret,
      });
      accessToken = refreshed.access_token;
      refreshToken = refreshed.refresh_token || refreshToken;
      const expiresInSec = Number(refreshed.expires_in || 0);
      tokenExpiresAt = expiresInSec > 0 ? new Date(Date.now() + expiresInSec * 1000) : null;
    } catch (err) {
      if (err.httpStatus === 400 || err.httpStatus === 401) {
        // Token revoked by patron on Patreon -> revoke Patreon VIP
        await pool.query(
          'UPDATE UserPatreonLinks SET patronStatus = \'token_revoked\', tierTitle = NULL, '
          + 'resolvedVipTier = 0, nextChargeDate = NULL, lastSyncedAt = NOW() WHERE userId = ?',
          [uid],
        );
        await applySyncedPatreonVip(uid, 0);
        return {
          revoked: true,
          resolvedVipTier: 0,
          patronStatus: 'token_revoked',
          tierTitle: null,
        };
      }
      throw err;
    }
  }

  let identity;
  try {
    identity = await fetchPatreonIdentity(accessToken);
  } catch (err) {
    if (err.authRevoked) {
      await pool.query(
        'UPDATE UserPatreonLinks SET patronStatus = \'token_revoked\', tierTitle = NULL, '
        + 'resolvedVipTier = 0, nextChargeDate = NULL, lastSyncedAt = NOW() WHERE userId = ?',
        [uid],
      );
      await applySyncedPatreonVip(uid, 0);
      return {
        revoked: true,
        resolvedVipTier: 0,
        patronStatus: 'token_revoked',
        tierTitle: null,
      };
    }
    throw err;
  }

  const resolved = resolvePatreonVipTier(identity, config);

  await pool.query(
    'UPDATE UserPatreonLinks SET patreonName = ?, patreonEmail = ?, '
    + 'accessToken = ?, refreshToken = ?, tokenExpiresAt = ?, '
    + 'patronStatus = ?, tierTitle = ?, resolvedVipTier = ?, '
    + 'nextChargeDate = ?, lastSyncedAt = NOW() WHERE userId = ?',
    [
      resolved.patreonName || linkRow.patreonName || null,
      resolved.patreonEmail || linkRow.patreonEmail || null,
      accessToken,
      refreshToken,
      tokenExpiresAt,
      resolved.patronStatus || null,
      resolved.tierTitle || null,
      resolved.tier,
      resolved.nextChargeDate || null,
      uid,
    ],
  );

  const vipSync = await applySyncedPatreonVip(uid, resolved.tier);
  return {
    revoked: false,
    resolved,
    vipSync,
  };
}

function startPatreonExpirySweeper() {
  if (sweeperStarted) return;
  sweeperStarted = true;
  const timer = setInterval(async () => {
    const config = getPatreonConfig();
    if (!config.clientId || !config.clientSecret) return;
    try {
      await ensurePatreonSchema();
      const staleThreshold = new Date(Date.now() - SWEEPER_INTERVAL_MS);
      const rows = await pool.query(
        'SELECT userId, patreonUserId, patreonName, patreonEmail, accessToken, refreshToken, '
        + 'tokenExpiresAt, patronStatus, resolvedVipTier, lastSyncedAt '
        + 'FROM UserPatreonLinks '
        + 'WHERE lastSyncedAt < ? AND (patronStatus IS NULL OR patronStatus != \'token_revoked\') '
        + 'ORDER BY lastSyncedAt ASC LIMIT 25',
        [staleThreshold],
      );
      for (let i = 0; i < rows.length; i += 1) {
        try {
          // eslint-disable-next-line no-await-in-loop
          await refreshAndSyncPatreonLink(rows[i]);
        } catch {
          // Continue sweeping remaining patrons on transient upstream error
        }
      }
    } catch {
      // Non-fatal sweeper error
    }
  }, SWEEPER_INTERVAL_MS);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }
}

startPatreonExpirySweeper();

function serializeLinkSummary(row) {
  if (!row) return null;
  return {
    patreonUserId: String(row.patreonUserId),
    patreonName: row.patreonName || null,
    patronStatus: row.patronStatus || null,
    tierTitle: row.tierTitle || null,
    resolvedVipTier: Number(row.resolvedVipTier || 0),
    nextChargeDate: row.nextChargeDate || null,
    lastSyncedAt: row.lastSyncedAt ? new Date(row.lastSyncedAt).toISOString() : null,
  };
}

async function fetchLivePatreonTiers(config, { force = false } = {}) {
  if (!config.creatorAccessToken) {
    return {
      tiers: VIP_DONATION_TIERS,
      tiersSource: 'fallback',
      tiersConfigured: false,
      tiersUpdatedAt: null,
    };
  }

  const nowMs = Date.now();
  const cacheFresh = patreonTiersCache.tiers.length > 0
    && nowMs - patreonTiersCache.fetchedAt < TIERS_CACHE_TTL_MS;
  if (!force && cacheFresh) {
    return {
      tiers: patreonTiersCache.tiers,
      tiersSource: 'patreon',
      tiersConfigured: true,
      tiersUpdatedAt: new Date(patreonTiersCache.fetchedAt).toISOString(),
    };
  }

  const inBackoff = !force
    && patreonTiersCache.lastAttemptAt > 0
    && nowMs - patreonTiersCache.lastAttemptAt < TIERS_ERROR_BACKOFF_MS;
  if (inBackoff) {
    return {
      tiers: patreonTiersCache.tiers.length ? patreonTiersCache.tiers : VIP_DONATION_TIERS,
      tiersSource: patreonTiersCache.tiers.length ? 'patreon' : 'fallback',
      tiersConfigured: true,
      tiersUpdatedAt: patreonTiersCache.fetchedAt
        ? new Date(patreonTiersCache.fetchedAt).toISOString()
        : null,
    };
  }

  if (patreonTiersCache.inFlight) {
    return patreonTiersCache.inFlight;
  }

  patreonTiersCache.lastAttemptAt = nowMs;
  const endpoint = config.campaignId
    ? `https://www.patreon.com/api/oauth2/v2/campaigns/${encodeURIComponent(config.campaignId)}?${PATREON_CAMPAIGNS_QUERY}`
    : `https://www.patreon.com/api/oauth2/v2/campaigns?${PATREON_CAMPAIGNS_QUERY}`;

  patreonTiersCache.inFlight = (async () => {
    try {
      const resp = await fetch(endpoint, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${config.creatorAccessToken}`,
          'User-Agent': 'PixelStates-Patreon-Sync/1.0',
        },
      });
      if (!resp.ok) {
        throw new Error(`Patreon campaigns API failed (${resp.status})`);
      }
      const payload = await resp.json();
      const parsedTiers = parsePatreonCampaignTiers(payload, config);
      if (parsedTiers.length > 0) {
        patreonTiersCache.tiers = parsedTiers;
        patreonTiersCache.fetchedAt = Date.now();
        return {
          tiers: parsedTiers,
          tiersSource: 'patreon',
          tiersConfigured: true,
          tiersUpdatedAt: new Date(patreonTiersCache.fetchedAt).toISOString(),
        };
      }
    } catch (err) {
      console.error('Patreon tiers fetch error:', err?.message || err);
    } finally {
      patreonTiersCache.inFlight = null;
    }

    return {
      tiers: patreonTiersCache.tiers.length ? patreonTiersCache.tiers : VIP_DONATION_TIERS,
      tiersSource: patreonTiersCache.tiers.length ? 'patreon' : 'fallback',
      tiersConfigured: true,
      tiersUpdatedAt: patreonTiersCache.fetchedAt
        ? new Date(patreonTiersCache.fetchedAt).toISOString()
        : null,
    };
  })();

  return patreonTiersCache.inFlight;
}

router.get('/patreon/tiers', async (req, res, next) => {
  try {
    const config = getPatreonConfig();
    const wantsRefresh = req.query?.refresh === '1';
    const canForceRefresh = wantsRefresh
      && Date.now() - patreonTiersCache.lastAttemptAt >= TIERS_ERROR_BACKOFF_MS;
    const liveTiers = await fetchLivePatreonTiers(config, { force: canForceRefresh });
    res.json({
      patreonUrl: PATREON_CREATOR_URL,
      ...liveTiers,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/patreon/status', ensureAuth, async (req, res, next) => {
  try {
    await ensurePatreonSchema();
    const uid = Number(req.user.id);
    const config = getPatreonConfig();

    const [linkQueryRows, liveTiers] = await Promise.all([
      pool.query(
        'SELECT userId, patreonUserId, patreonName, patreonEmail, accessToken, refreshToken, '
        + 'tokenExpiresAt, patronStatus, tierTitle, resolvedVipTier, nextChargeDate, lastSyncedAt '
        + 'FROM UserPatreonLinks WHERE userId = ? LIMIT 1',
        [uid],
      ),
      fetchLivePatreonTiers(config),
    ]);
    let linkRow = linkQueryRows[0] || null;

    // Lazy refresh if linked account hasn't been synced in > 15 minutes
    if (linkRow && config.configured) {
      const lastSyncedMs = linkRow.lastSyncedAt ? new Date(linkRow.lastSyncedAt).getTime() : 0;
      if (Date.now() - lastSyncedMs > LAZY_SYNC_STALE_MS && linkRow.patronStatus !== 'token_revoked') {
        try {
          await refreshAndSyncPatreonLink(linkRow);
          [linkRow] = await pool.query(
            'SELECT userId, patreonUserId, patreonName, patronStatus, tierTitle, '
            + 'resolvedVipTier, nextChargeDate, lastSyncedAt '
            + 'FROM UserPatreonLinks WHERE userId = ? LIMIT 1',
            [uid],
          );
        } catch {
          // Return last known state if Patreon API is temporarily unreachable
        }
      }
    }

    const vipStatus = await getUserVipStatusSnapshot(uid);
    res.json({
      configured: config.configured,
      patreonUrl: PATREON_CREATOR_URL,
      ...liveTiers,
      linked: Boolean(linkRow),
      link: serializeLinkSummary(linkRow),
      vip: vipStatus,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/patreon/auth/url', ensureAuth, (req, res) => {
  const config = getPatreonConfig();
  if (!config.configured) {
    res.status(503).json({
      configured: false,
      error: 'Patreon OAuth is not configured on the server yet.',
    });
    return;
  }

  pruneStateStore();
  const state = crypto.randomBytes(24).toString('hex');
  const nonce = crypto.randomBytes(24).toString('hex');
  getStateStore().set(state, {
    userId: Number(req.user.id),
    nonceHash: sha256Hex(nonce),
    expiresAt: Date.now() + OAUTH_STATE_TTL_MS,
  });

  res.setHeader('Set-Cookie', buildStateNonceCookie(nonce, Math.floor(OAUTH_STATE_TTL_MS / 1000)));
  res.setHeader('Cache-Control', 'no-store');

  const params = new URLSearchParams({
    'response_type': 'code',
    'client_id': config.clientId,
    'redirect_uri': config.redirectUri,
    scope: 'identity identity.memberships',
    state,
  });

  res.json({
    url: `${PATREON_AUTHORIZE_URL}?${params.toString()}`,
  });
});

async function handlePatreonCallback(req, res) {
  res.setHeader('Set-Cookie', buildStateNonceCookie('', 0));
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader(
    'Content-Security-Policy',
    'default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'',
  );

  const sendPopup = (ok, error = '') => {
    res.status(200).type('html').send(renderOAuthPopupHtml({ ok, error }));
  };

  try {
    if (req.query?.error) {
      sendPopup(false, 'Patreon authorization was cancelled.');
      return;
    }

    const code = typeof req.query?.code === 'string' ? req.query.code.trim() : '';
    const state = typeof req.query?.state === 'string' ? req.query.state.trim() : '';
    if (!code || !state) {
      sendPopup(false, 'Missing OAuth code or state.');
      return;
    }

    pruneStateStore();
    const store = getStateStore();
    const stored = store.get(state);
    store.delete(state); // Single-use CSRF state

    const cookies = parseCookieHeader(req.headers?.cookie);
    const cookieNonce = cookies[OAUTH_STATE_COOKIE] || '';
    if (!stored || !cookieNonce || !timingSafeHexEqual(stored.nonceHash, sha256Hex(cookieNonce))) {
      sendPopup(false, 'Invalid or expired OAuth state. Please try connecting again.');
      return;
    }

    const config = getPatreonConfig();
    if (!config.configured) {
      sendPopup(false, 'Patreon OAuth is not configured on the server.');
      return;
    }

    const tokenData = await exchangePatreonToken({
      code,
      'grant_type': 'authorization_code',
      'client_id': config.clientId,
      'client_secret': config.clientSecret,
      'redirect_uri': config.redirectUri,
    });

    const identity = await fetchPatreonIdentity(tokenData.access_token);
    const resolved = resolvePatreonVipTier(identity, config);
    if (!resolved.patreonUserId) {
      sendPopup(false, 'Could not read your Patreon account identity.');
      return;
    }

    await ensurePatreonSchema();
    const uid = Number(stored.userId);

    // Prevent one Patreon subscription from being linked to multiple game accounts
    const [existingByPatreon] = await pool.query(
      'SELECT userId FROM UserPatreonLinks WHERE patreonUserId = ? LIMIT 1',
      [resolved.patreonUserId],
    );
    if (existingByPatreon && Number(existingByPatreon.userId) !== uid) {
      sendPopup(
        false,
        'This Patreon account is already linked to another PixelStates account.',
      );
      return;
    }

    const expiresInSec = Number(tokenData.expires_in || 0);
    const tokenExpiresAt = expiresInSec > 0
      ? new Date(Date.now() + expiresInSec * 1000)
      : null;

    await pool.query(
      'INSERT INTO UserPatreonLinks '
      + '(userId, patreonUserId, patreonName, patreonEmail, accessToken, refreshToken, '
      + 'tokenExpiresAt, patronStatus, tierTitle, resolvedVipTier, nextChargeDate, lastSyncedAt) '
      + 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW()) '
      + 'ON DUPLICATE KEY UPDATE '
      + 'patreonUserId = VALUES(patreonUserId), patreonName = VALUES(patreonName), '
      + 'patreonEmail = VALUES(patreonEmail), accessToken = VALUES(accessToken), '
      + 'refreshToken = VALUES(refreshToken), tokenExpiresAt = VALUES(tokenExpiresAt), '
      + 'patronStatus = VALUES(patronStatus), tierTitle = VALUES(tierTitle), '
      + 'resolvedVipTier = VALUES(resolvedVipTier), nextChargeDate = VALUES(nextChargeDate), '
      + 'lastSyncedAt = NOW()',
      [
        uid,
        resolved.patreonUserId,
        resolved.patreonName || null,
        resolved.patreonEmail || null,
        tokenData.access_token,
        tokenData.refresh_token || null,
        tokenExpiresAt,
        resolved.patronStatus || null,
        resolved.tierTitle || null,
        resolved.tier,
        resolved.nextChargeDate || null,
      ],
    );

    await applySyncedPatreonVip(uid, resolved.tier);
    sendPopup(true);
  } catch (err) {
    console.error('Patreon OAuth callback error:', err?.message || err);
    sendPopup(false, 'Failed to verify Patreon membership. Please try again.');
  }
}

router.get('/patreon/callback', handlePatreonCallback);
router.get('/patreon/callback/', handlePatreonCallback);

router.post('/patreon/sync', ensureAuth, ensureStrictOrigin, async (req, res, next) => {
  try {
    await ensurePatreonSchema();
    const uid = Number(req.user.id);
    const config = getPatreonConfig();
    if (!config.configured) {
      res.status(503).json({ error: 'Patreon integration is not configured.' });
      return;
    }

    const [linkRow] = await pool.query(
      'SELECT userId, patreonUserId, patreonName, patreonEmail, accessToken, refreshToken, '
      + 'tokenExpiresAt, patronStatus, tierTitle, resolvedVipTier, nextChargeDate, lastSyncedAt '
      + 'FROM UserPatreonLinks WHERE userId = ? LIMIT 1',
      [uid],
    );
    if (!linkRow) {
      res.status(404).json({ error: 'No Patreon account is linked yet.' });
      return;
    }

    await refreshAndSyncPatreonLink(linkRow);
    const [updatedLink] = await pool.query(
      'SELECT userId, patreonUserId, patreonName, patronStatus, tierTitle, '
      + 'resolvedVipTier, nextChargeDate, lastSyncedAt '
      + 'FROM UserPatreonLinks WHERE userId = ? LIMIT 1',
      [uid],
    );
    const vipStatus = await getUserVipStatusSnapshot(uid);
    res.json({
      success: true,
      linked: Boolean(updatedLink),
      link: serializeLinkSummary(updatedLink),
      vip: vipStatus,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/patreon/unlink', ensureAuth, ensureStrictOrigin, async (req, res, next) => {
  try {
    await ensurePatreonSchema();
    const uid = Number(req.user.id);
    await pool.query('DELETE FROM UserPatreonLinks WHERE userId = ?', [uid]);
    await applySyncedPatreonVip(uid, 0);
    const vipStatus = await getUserVipStatusSnapshot(uid);
    res.json({
      success: true,
      linked: false,
      link: null,
      vip: vipStatus,
    });
  } catch (err) {
    next(err);
  }
});

const webhookRawParser = express.raw({ type: '*/*', limit: '2mb' });

async function handlePatreonWebhook(req, res) {
  try {
    const config = getPatreonConfig();
    if (!config.webhookSecret) {
      console.warn('Patreon webhook rejected (503): PATREON_WEBHOOK_SECRET is not set.');
      res.status(503).json({ error: 'Webhook secret not configured.' });
      return;
    }

    const signature = String(req.headers['x-patreon-signature'] || '').trim();
    const eventName = String(req.headers['x-patreon-event'] || '').trim();
    const rawBody = Buffer.isBuffer(req.rawBody) || typeof req.rawBody === 'string'
      ? req.rawBody
      : (Buffer.isBuffer(req.body) || typeof req.body === 'string' ? req.body : null);
    const parsedBody = (!Buffer.isBuffer(req.body) && req.body && typeof req.body === 'object')
      ? req.body
      : null;

    const sigValid = verifyPatreonWebhookRequest({
      rawBody,
      parsedBody,
      signatureHeader: signature,
      webhookSecret: config.webhookSecret,
    });
    if (!sigValid) {
      console.warn(
        `Patreon webhook rejected (401): invalid signature (event=${eventName || 'unknown'}, `
        + `hasSignature=${Boolean(signature)}, hasRawBody=${Boolean(rawBody)}, `
        + `contentType=${req.headers['content-type'] || 'none'})`,
      );
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    let payload = parsedBody;
    if (!payload) {
      const text = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
      payload = text ? JSON.parse(text) : {};
    }

    const parsed = parsePatreonWebhookMemberPayload(payload, config);
    if (!parsed) {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }

    await ensurePatreonSchema();
    const [linkRow] = await pool.query(
      'SELECT userId FROM UserPatreonLinks WHERE patreonUserId = ? LIMIT 1',
      [parsed.patreonUserId],
    );
    if (!linkRow) {
      res.status(200).json({ ok: true, unlinked: true });
      return;
    }

    const uid = Number(linkRow.userId);
    await pool.query(
      'UPDATE UserPatreonLinks SET patronStatus = ?, tierTitle = ?, resolvedVipTier = ?, '
      + 'nextChargeDate = ?, lastSyncedAt = NOW() WHERE userId = ?',
      [
        parsed.patronStatus || null,
        parsed.tierTitle || null,
        parsed.tier,
        parsed.nextChargeDate || null,
        uid,
      ],
    );

    await applySyncedPatreonVip(uid, parsed.tier);
    res.status(200).json({ ok: true, syncedUserId: uid, tier: parsed.tier });
  } catch (err) {
    console.error('Patreon webhook error:', err?.message || err);
    res.status(500).json({ error: 'Webhook processing failed.' });
  }
}

router.post('/patreon/webhook', webhookRawParser, handlePatreonWebhook);
router.post('/patreon/webhook/', webhookRawParser, handlePatreonWebhook);

export default router;
