import crypto from 'crypto';
import {
  PATREON_CREATOR_URL,
  VIP_DONATION_TIERS,
} from './patreonConstants.js';

export { PATREON_CREATOR_URL, VIP_DONATION_TIERS };

const MAX_BENEFIT_LINES = 20;
const MAX_BENEFIT_LINE_LEN = 220;

const HTML_ENTITY_MAP = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': '\'',
  '&#x27;': '\'',
  '&#x2F;': '/',
  '&nbsp;': ' ',
  '&bull;': '•',
  '&mdash;': '—',
  '&ndash;': '–',
};

function decodeHtmlEntities(input) {
  return String(input || '').replace(
    /&(amp|lt|gt|quot|#39|#x27|#x2F|nbsp|bull|mdash|ndash);|&#(\d{1,5});|&#x([0-9a-fA-F]{1,4});/g,
    (match, named, dec, hex) => {
      if (named) {
        return HTML_ENTITY_MAP[match] ?? match;
      }
      const code = dec ? Number.parseInt(dec, 10) : Number.parseInt(hex, 16);
      if (!Number.isFinite(code) || code < 32 || code > 0x10FFFF) {
        return '';
      }
      try {
        return String.fromCodePoint(code);
      } catch {
        return '';
      }
    },
  );
}

/**
 * Safely converts untrusted Patreon tier HTML descriptions into plain-text
 * bullet lines with zero HTML tags preserved.
 */
export function stripHtmlToPlainLines(rawHtml) {
  if (!rawHtml || typeof rawHtml !== 'string') {
    return [];
  }
  const withBreaks = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|div|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n');

  // Remove all remaining HTML tags safely without leaving executable markup
  const tagStripped = withBreaks.replace(/<[^>]*>/g, '');
  const decoded = decodeHtmlEntities(tagStripped);

  const rawLines = decoded.split(/\r?\n/);
  const lines = [];
  const seen = new Set();

  for (let i = 0; i < rawLines.length; i += 1) {
    const cleaned = rawLines[i]
      .replace(/^[\s•·▪▸►◦●○✓✔★✦\-–—*]+/u, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_BENEFIT_LINE_LEN);
    if (cleaned) {
      const dedupeKey = cleaned.toLowerCase();
      if (!seen.has(dedupeKey)) {
        seen.add(dedupeKey);
        lines.push(cleaned);
        if (lines.length >= MAX_BENEFIT_LINES) {
          break;
        }
      }
    }
  }
  return lines;
}

export function formatPatreonPrice(amountCents, currency = 'USD') {
  const cents = Number(amountCents);
  if (!Number.isFinite(cents) || cents <= 0) {
    return '';
  }
  const dollars = cents / 100;
  const fractionDigits = Number.isInteger(dollars) ? 0 : 2;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: String(currency || 'USD').toUpperCase(),
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(dollars);
  } catch {
    return `$${dollars.toFixed(fractionDigits)}`;
  }
}

export function normalizePatreonTierJoinUrl(rawUrl, fallbackUrl = PATREON_CREATOR_URL) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return fallbackUrl;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return fallbackUrl;
  }
  if (trimmed.startsWith('/')) {
    return `https://www.patreon.com${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol === 'https:'
      && (host === 'patreon.com' || host === 'www.patreon.com')
    ) {
      return parsed.toString();
    }
  } catch {
    return fallbackUrl;
  }
  return fallbackUrl;
}

function tierLevelToKey(level) {
  if (level >= 3) return 'emperor';
  if (level === 2) return 'king';
  if (level === 1) return 'prince';
  return 'custom';
}

/**
 * Parses Patreon API v2 `/campaigns` or `/campaigns/{id}` JSON:API payload
 * (with `include=tiers,tiers.benefits,benefits`) into sanitized tier cards
 * containing live titles, prices, checkout links, and benefit bullets.
 */
export function parsePatreonCampaignTiers(payload, config = {}) {
  if (!payload || typeof payload !== 'object') {
    return [];
  }
  const rawData = Array.isArray(payload.data)
    ? payload.data
    : (payload.data ? [payload.data] : []);
  const included = Array.isArray(payload.included) ? payload.included : [];
  const includedMap = buildIncludedLookup(included);
  const targetCampaignId = normalizeTierId(config.campaignId);

  const selectedCampaignIds = new Set();
  for (let i = 0; i < rawData.length; i += 1) {
    const camp = rawData[i];
    if (camp && camp.type === 'campaign' && camp.id !== undefined) {
      const cid = normalizeTierId(camp.id);
      if (!targetCampaignId || cid === targetCampaignId) {
        selectedCampaignIds.add(cid);
      }
    }
  }

  const tierIdSet = new Set();
  if (selectedCampaignIds.size > 0) {
    for (let i = 0; i < rawData.length; i += 1) {
      const camp = rawData[i];
      if (camp && camp.type === 'campaign' && selectedCampaignIds.has(normalizeTierId(camp.id))) {
        const relTiers = camp.relationships?.tiers?.data;
        if (Array.isArray(relTiers)) {
          for (let j = 0; j < relTiers.length; j += 1) {
            if (relTiers[j]?.id !== undefined) {
              tierIdSet.add(String(relTiers[j].id));
            }
          }
        }
      }
    }
  }

  const rawTiers = included.filter((item) => {
    if (!item || item.type !== 'tier') return false;
    if (tierIdSet.size > 0 && !tierIdSet.has(String(item.id))) return false;
    return true;
  });

  const tiers = [];
  for (let i = 0; i < rawTiers.length; i += 1) {
    const tierObj = rawTiers[i];
    const attrs = tierObj.attributes || {};
    const title = String(attrs.title || '').trim();
    const amountCents = Math.max(0, Number(attrs.amount_cents || 0));
    const isPublished = attrs.published !== false;
    const isFreeTier = amountCents <= 0 || title.toLowerCase() === 'free';

    if (isPublished && !isFreeTier && title) {
      const perks = [];
      const seenPerks = new Set();
      const pushPerk = (rawText) => {
        const text = String(rawText || '').replace(/\s+/g, ' ').trim().slice(0, MAX_BENEFIT_LINE_LEN);
        if (!text) return;
        const key = text.toLowerCase();
        if (!seenPerks.has(key) && perks.length < MAX_BENEFIT_LINES) {
          seenPerks.add(key);
          perks.push(text);
        }
      };

      // 1. Structured Patreon benefits
      const benefitRefs = tierObj.relationships?.benefits?.data;
      if (Array.isArray(benefitRefs)) {
        for (let b = 0; b < benefitRefs.length; b += 1) {
          const ref = benefitRefs[b];
          const benefitObj = ref?.id !== undefined
            ? includedMap.get(`benefit:${String(ref.id)}`)
            : null;
          if (benefitObj?.attributes?.title) {
            pushPerk(decodeHtmlEntities(benefitObj.attributes.title));
          }
        }
      }

      // 2. Sanitized plain-text lines from Patreon tier description HTML
      if (attrs.description) {
        const descLines = stripHtmlToPlainLines(attrs.description);
        for (let d = 0; d < descLines.length; d += 1) {
          pushPerk(descLines[d]);
        }
      }

      const vipLevel = matchPatreonTierIdOrTitle(tierObj, config);
      tiers.push({
        id: String(tierObj.id),
        tier: vipLevel,
        key: tierLevelToKey(vipLevel),
        name: title,
        amountCents,
        priceLabel: formatPatreonPrice(amountCents, attrs.currency || 'USD'),
        url: normalizePatreonTierJoinUrl(attrs.url, PATREON_CREATOR_URL),
        perks,
        featured: vipLevel === 2,
        source: 'patreon',
      });
    }
  }

  tiers.sort((a, b) => {
    const ta = a.tier > 0 ? a.tier : 99;
    const tb = b.tier > 0 ? b.tier : 99;
    if (ta !== tb) return ta - tb;
    return a.amountCents - b.amountCents;
  });

  return tiers;
}

export function normalizeTierId(val) {
  if (val === null || val === undefined) {
    return '';
  }
  return String(val).trim();
}

export function matchPatreonTierIdOrTitle(tierRecord, config = {}) {
  if (!tierRecord || typeof tierRecord !== 'object') {
    return 0;
  }
  const id = normalizeTierId(tierRecord.id);
  const princeId = normalizeTierId(config.princeTierId);
  const kingId = normalizeTierId(config.kingTierId);
  const emperorId = normalizeTierId(config.emperorTierId);

  if (id) {
    if (emperorId && id === emperorId) return 3;
    if (kingId && id === kingId) return 2;
    if (princeId && id === princeId) return 1;
  }

  const title = String(
    tierRecord.attributes?.title || tierRecord.title || '',
  ).toLowerCase();
  if (!title) {
    return 0;
  }
  if (title.includes('emperor')) return 3;
  if (title.includes('king')) return 2;
  if (title.includes('prince')) return 1;
  return 0;
}

function buildIncludedLookup(included) {
  const map = new Map();
  if (!Array.isArray(included)) {
    return map;
  }
  for (let i = 0; i < included.length; i += 1) {
    const entry = included[i];
    if (entry && entry.type && entry.id !== undefined && entry.id !== null) {
      map.set(`${entry.type}:${String(entry.id)}`, entry);
    }
  }
  return map;
}

function resolveMemberEntitledTier(memberRecord, includedMap, config = {}) {
  const attrs = memberRecord?.attributes || {};
  const patronStatus = String(attrs.patron_status || '').trim() || null;
  const nextChargeDate = attrs.next_charge_date || null;

  if (patronStatus !== 'active_patron') {
    return {
      active: false,
      tier: 0,
      tierTitle: null,
      patronStatus,
      nextChargeDate,
    };
  }

  const entitledRefs = memberRecord?.relationships?.currently_entitled_tiers?.data;
  let bestTier = 0;
  let bestTitle = null;

  if (Array.isArray(entitledRefs)) {
    for (let i = 0; i < entitledRefs.length; i += 1) {
      const ref = entitledRefs[i];
      if (ref && ref.id !== undefined && ref.id !== null) {
        const tierObj = includedMap.get(`tier:${String(ref.id)}`) || {
          id: String(ref.id),
          attributes: {},
        };
        const matched = matchPatreonTierIdOrTitle(tierObj, config);
        if (matched > bestTier) {
          bestTier = matched;
          bestTitle = tierObj.attributes?.title || null;
        }
      }
    }
  }

  return {
    active: bestTier > 0,
    tier: bestTier,
    tierTitle: bestTitle,
    patronStatus,
    nextChargeDate,
  };
}

export function resolvePatreonVipTier(identityPayload, config = {}) {
  const userData = identityPayload?.data || null;
  const included = Array.isArray(identityPayload?.included)
    ? identityPayload.included
    : [];
  const includedMap = buildIncludedLookup(included);
  const targetCampaignId = normalizeTierId(config.campaignId);

  const patreonUserId = userData?.id ? String(userData.id) : null;
  const patreonName = userData?.attributes?.full_name
    ? String(userData.attributes.full_name).trim()
    : null;
  const patreonEmail = userData?.attributes?.email
    ? String(userData.attributes.email).trim()
    : null;

  const memberRecords = included.filter((item) => item && item.type === 'member');

  let bestResult = {
    active: false,
    tier: 0,
    tierTitle: null,
    patronStatus: null,
    nextChargeDate: null,
  };

  for (let i = 0; i < memberRecords.length; i += 1) {
    const member = memberRecords[i];
    const memberCampaignId = normalizeTierId(
      member?.relationships?.campaign?.data?.id,
    );
    const campaignMatches = !targetCampaignId || memberCampaignId === targetCampaignId;
    if (campaignMatches) {
      const evaluated = resolveMemberEntitledTier(member, includedMap, config);
      if (evaluated.tier > bestResult.tier) {
        bestResult = evaluated;
      } else if (bestResult.tier === 0 && !bestResult.patronStatus && evaluated.patronStatus) {
        bestResult = evaluated;
      }
    }
  }

  return {
    patreonUserId,
    patreonName,
    patreonEmail,
    ...bestResult,
  };
}

export function verifyPatreonWebhookSignature(rawBody, signatureHeader, webhookSecret) {
  if (!webhookSecret || !signatureHeader || typeof signatureHeader !== 'string') {
    return false;
  }
  const bodyBuf = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(typeof rawBody === 'string' ? rawBody : '', 'utf8');
  const expectedHex = crypto
    .createHmac('md5', String(webhookSecret))
    .update(bodyBuf)
    .digest('hex');
  const provided = signatureHeader.trim().toLowerCase();
  if (provided.length !== expectedHex.length) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(expectedHex, 'utf8'),
    Buffer.from(provided, 'utf8'),
  );
}

function escapeJsonStringAscii(str) {
  return JSON.stringify(str).replace(/[\u007f-\uffff]/g, (ch) => (
    `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`
  ));
}

/**
 * Serializes a JS value using Python's default json.dumps() formatting
 * (separators=(', ', ': '), optional ensure_ascii=True), which Patreon's
 * webhook dispatcher uses when computing X-Patreon-Signature.
 */
export function serializePythonJsonDumps(
  value,
  { ensureAscii = true, sortKeys = false, compact = false } = {},
) {
  const serString = (str) => (ensureAscii ? escapeJsonStringAscii(str) : JSON.stringify(str));
  const itemSep = compact ? ',' : ', ';
  const kvSep = compact ? ':' : ': ';
  const walk = (val) => {
    if (val === null) return 'null';
    const type = typeof val;
    if (type === 'boolean') return val ? 'true' : 'false';
    if (type === 'number') return Number.isFinite(val) ? String(val) : 'null';
    if (type === 'string') return serString(val);
    if (Array.isArray(val)) {
      if (val.length === 0) return '[]';
      return `[${val.map((item) => (item === undefined ? 'null' : walk(item))).join(itemSep)}]`;
    }
    if (type === 'object') {
      const keys = Object.keys(val);
      if (sortKeys) {
        keys.sort();
      }
      const parts = [];
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        const v = val[k];
        if (v !== undefined) {
          parts.push(`${serString(k)}${kvSep}${walk(v)}`);
        }
      }
      if (parts.length === 0) return '{}';
      return `{${parts.join(itemSep)}}`;
    }
    return 'null';
  };
  return walk(value);
}

/**
 * Verifies a Patreon webhook request signature.
 * Prefers the exact raw byte buffer (req.rawBody / express.raw Buffer).
 * If an upstream express.json() middleware parsed req.body without preserving
 * req.rawBody, falls back to testing canonical JSON and Python json.dumps
 * representations against the secret HMAC-MD5.
 */
export function verifyPatreonWebhookRequest({
  rawBody = null,
  parsedBody = null,
  signatureHeader = '',
  webhookSecret = '',
} = {}) {
  if (!webhookSecret || !signatureHeader || typeof signatureHeader !== 'string') {
    return false;
  }
  if (Buffer.isBuffer(rawBody) || (typeof rawBody === 'string' && rawBody.length > 0)) {
    return verifyPatreonWebhookSignature(rawBody, signatureHeader, webhookSecret);
  }
  if (parsedBody && typeof parsedBody === 'object') {
    const candidates = [
      serializePythonJsonDumps(parsedBody, { ensureAscii: true }),
      serializePythonJsonDumps(parsedBody, { ensureAscii: false }),
      serializePythonJsonDumps(parsedBody, { ensureAscii: true, sortKeys: true }),
      serializePythonJsonDumps(parsedBody, { ensureAscii: false, sortKeys: true }),
      JSON.stringify(parsedBody),
      serializePythonJsonDumps(parsedBody, { ensureAscii: false, sortKeys: true, compact: true }),
    ];
    for (let i = 0; i < candidates.length; i += 1) {
      if (verifyPatreonWebhookSignature(candidates[i], signatureHeader, webhookSecret)) {
        return true;
      }
    }
  }
  return false;
}

export function parsePatreonWebhookMemberPayload(payload, config = {}) {
  const member = payload?.data;
  if (!member || member.type !== 'member') {
    return null;
  }
  const targetCampaignId = normalizeTierId(config.campaignId);
  const memberCampaignId = normalizeTierId(
    member?.relationships?.campaign?.data?.id,
  );
  if (targetCampaignId && memberCampaignId && memberCampaignId !== targetCampaignId) {
    return null;
  }
  const patreonUserId = normalizeTierId(member?.relationships?.user?.data?.id);
  if (!patreonUserId) {
    return null;
  }
  const includedMap = buildIncludedLookup(payload?.included);
  const evaluated = resolveMemberEntitledTier(member, includedMap, config);
  return {
    patreonUserId,
    ...evaluated,
  };
}
