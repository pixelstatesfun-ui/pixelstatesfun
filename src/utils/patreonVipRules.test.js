/* eslint-disable camelcase */
import crypto from 'crypto';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PATREON_CREATOR_URL,
  VIP_DONATION_TIERS,
  matchPatreonTierIdOrTitle,
  parsePatreonWebhookMemberPayload,
  resolvePatreonVipTier,
  verifyPatreonWebhookSignature,
} from './patreonVipRules.js';

test('PATREON_CREATOR_URL and VIP_DONATION_TIERS match PixelStates configuration', () => {
  assert.equal(PATREON_CREATOR_URL, 'https://www.patreon.com/cw/PixelStates');
  assert.deepEqual(
    VIP_DONATION_TIERS.map((t) => [t.tier, t.name]),
    [[1, 'PrinceVIP'], [2, 'KingVIP'], [3, 'EmperorVIP']],
  );
});

test('matchPatreonTierIdOrTitle prioritizes exact tier IDs and falls back to title keywords', () => {
  const config = {
    princeTierId: '101',
    kingTierId: '202',
    emperorTierId: '303',
  };
  assert.equal(matchPatreonTierIdOrTitle({ id: '303', attributes: { title: 'Custom' } }, config), 3);
  assert.equal(matchPatreonTierIdOrTitle({ id: '202', attributes: { title: 'Custom' } }, config), 2);
  assert.equal(matchPatreonTierIdOrTitle({ id: '101', attributes: { title: 'Custom' } }, config), 1);

  // Title fallback when IDs are not configured
  assert.equal(matchPatreonTierIdOrTitle({ id: '999', attributes: { title: 'EmperorVIP Monthly' } }, {}), 3);
  assert.equal(matchPatreonTierIdOrTitle({ id: '998', attributes: { title: 'KingVIP' } }, {}), 2);
  assert.equal(matchPatreonTierIdOrTitle({ id: '997', attributes: { title: 'PrinceVIP Supporter' } }, {}), 1);
  assert.equal(matchPatreonTierIdOrTitle({ id: '996', attributes: { title: 'Coffee Tip' } }, {}), 0);
});

test('resolvePatreonVipTier grants matching tier for active_patron and revokes for declined/former patron', () => {
  const activeIdentity = {
    data: {
      id: 'patron-42',
      type: 'user',
      attributes: { full_name: 'Alex Pixel', email: 'alex@example.com' },
    },
    included: [
      {
        id: 'mem-1',
        type: 'member',
        attributes: {
          patron_status: 'active_patron',
          next_charge_date: '2026-08-01T00:00:00.000Z',
        },
        relationships: {
          campaign: { data: { id: 'camp-1', type: 'campaign' } },
          currently_entitled_tiers: {
            data: [
              { id: 't-prince', type: 'tier' },
              { id: 't-king', type: 'tier' },
            ],
          },
        },
      },
      { id: 't-prince', type: 'tier', attributes: { title: 'PrinceVIP' } },
      { id: 't-king', type: 'tier', attributes: { title: 'KingVIP' } },
    ],
  };

  const resolved = resolvePatreonVipTier(activeIdentity, { campaignId: 'camp-1' });
  assert.equal(resolved.patreonUserId, 'patron-42');
  assert.equal(resolved.patreonName, 'Alex Pixel');
  assert.equal(resolved.active, true);
  assert.equal(resolved.tier, 2);
  assert.equal(resolved.tierTitle, 'KingVIP');
  assert.equal(resolved.patronStatus, 'active_patron');

  // Campaign mismatch yields tier 0
  const wrongCamp = resolvePatreonVipTier(activeIdentity, { campaignId: 'other-camp' });
  assert.equal(wrongCamp.active, false);
  assert.equal(wrongCamp.tier, 0);

  // Declined or former patron yields tier 0 even if tier reference remains
  const declinedIdentity = {
    ...activeIdentity,
    included: [
      {
        ...activeIdentity.included[0],
        attributes: { patron_status: 'declined_patron', next_charge_date: null },
      },
      activeIdentity.included[1],
      activeIdentity.included[2],
    ],
  };
  const declined = resolvePatreonVipTier(declinedIdentity, { campaignId: 'camp-1' });
  assert.equal(declined.active, false);
  assert.equal(declined.tier, 0);
  assert.equal(declined.patronStatus, 'declined_patron');
});

test('verifyPatreonWebhookSignature validates HMAC-MD5 signatures in constant time', () => {
  const secret = 'super-secret-webhook-key';
  const rawBody = JSON.stringify({ data: { id: 'm1', type: 'member' } });
  const validSig = crypto.createHmac('md5', secret).update(rawBody).digest('hex');

  assert.equal(verifyPatreonWebhookSignature(rawBody, validSig, secret), true);
  assert.equal(verifyPatreonWebhookSignature(rawBody, validSig.toUpperCase(), secret), true);
  assert.equal(verifyPatreonWebhookSignature(rawBody, '0'.repeat(32), secret), false);
  assert.equal(verifyPatreonWebhookSignature(rawBody, 'short', secret), false);
  assert.equal(verifyPatreonWebhookSignature(rawBody, validSig, ''), false);
});

test('parsePatreonWebhookMemberPayload extracts user ID and active/revoked tier', () => {
  const activePayload = {
    data: {
      id: 'mem-9',
      type: 'member',
      attributes: {
        patron_status: 'active_patron',
        next_charge_date: '2026-09-01T00:00:00.000Z',
      },
      relationships: {
        user: { data: { id: 'u-777', type: 'user' } },
        campaign: { data: { id: 'camp-1', type: 'campaign' } },
        currently_entitled_tiers: { data: [{ id: 't-emp', type: 'tier' }] },
      },
    },
    included: [
      { id: 't-emp', type: 'tier', attributes: { title: 'EmperorVIP' } },
    ],
  };

  const parsed = parsePatreonWebhookMemberPayload(activePayload, { campaignId: 'camp-1' });
  assert.equal(parsed.patreonUserId, 'u-777');
  assert.equal(parsed.active, true);
  assert.equal(parsed.tier, 3);
  assert.equal(parsed.tierTitle, 'EmperorVIP');

  const cancelledPayload = {
    ...activePayload,
    data: {
      ...activePayload.data,
      attributes: { patron_status: 'former_patron', next_charge_date: null },
      relationships: {
        ...activePayload.data.relationships,
        currently_entitled_tiers: { data: [] },
      },
    },
  };
  const cancelled = parsePatreonWebhookMemberPayload(cancelledPayload, { campaignId: 'camp-1' });
  assert.equal(cancelled.patreonUserId, 'u-777');
  assert.equal(cancelled.active, false);
  assert.equal(cancelled.tier, 0);
});
