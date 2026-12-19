import crypto from 'crypto';
import {
  PATREON_CREATOR_URL,
  VIP_DONATION_TIERS,
} from './patreonConstants.js';

export { PATREON_CREATOR_URL, VIP_DONATION_TIERS };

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
