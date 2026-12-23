/* eslint-disable camelcase */
import crypto from 'crypto';
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PATREON_CREATOR_URL,
  VIP_DONATION_TIERS,
  formatPatreonPrice,
  matchPatreonTierIdOrTitle,
  normalizePatreonTierJoinUrl,
  parsePatreonCampaignTiers,
  parsePatreonWebhookMemberPayload,
  resolvePatreonVipTier,
  serializePythonJsonDumps,
  stripHtmlToPlainLines,
  verifyPatreonWebhookRequest,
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

test('verifyPatreonWebhookRequest verifies Python json.dumps payloads even when upstream express.json loses req.rawBody', () => {
  const secret = 'patreon-prod-secret';
  const payloadObj = {
    data: {
      id: 'mem-42',
      type: 'member',
      attributes: {
        full_name: 'Çağrı',
        patron_status: 'active_patron',
        currently_entitled_amount_cents: 1000,
      },
    },
    included: [],
  };

  // Exact Python json.dumps(payloadObj) output (spaces after : and , + \uXXXX ASCII escapes)
  const pythonBody = '{"data": {"id": "mem-42", "type": "member", "attributes": {"full_name": "\\u00c7a\\u011fr\\u0131", "patron_status": "active_patron", "currently_entitled_amount_cents": 1000}}, "included": []}';
  assert.equal(serializePythonJsonDumps(payloadObj, { ensureAscii: true }), pythonBody);

  const pythonSig = crypto.createHmac('md5', secret).update(pythonBody, 'utf8').digest('hex');

  // Direct rawBuffer verification succeeds
  assert.equal(
    verifyPatreonWebhookRequest({
      rawBody: Buffer.from(pythonBody, 'utf8'),
      parsedBody: null,
      signatureHeader: pythonSig,
      webhookSecret: secret,
    }),
    true,
  );

  // Parsed object fallback (when upstream express.json did not preserve req.rawBody) also succeeds
  assert.equal(
    verifyPatreonWebhookRequest({
      rawBody: null,
      parsedBody: payloadObj,
      signatureHeader: pythonSig,
      webhookSecret: secret,
    }),
    true,
  );

  // Sorted-key Python json.dumps(..., sort_keys=True) fallback also succeeds
  const sortedPythonBody = serializePythonJsonDumps(payloadObj, { ensureAscii: true, sortKeys: true });
  const sortedPythonSig = crypto.createHmac('md5', secret).update(sortedPythonBody, 'utf8').digest('hex');
  assert.equal(
    verifyPatreonWebhookRequest({
      rawBody: null,
      parsedBody: payloadObj,
      signatureHeader: sortedPythonSig,
      webhookSecret: secret,
    }),
    true,
  );

  // Wrong secret or forged signature still strictly fails
  assert.equal(
    verifyPatreonWebhookRequest({
      rawBody: null,
      parsedBody: payloadObj,
      signatureHeader: pythonSig,
      webhookSecret: 'wrong-secret',
    }),
    false,
  );
  assert.equal(
    verifyPatreonWebhookRequest({
      rawBody: null,
      parsedBody: { ...payloadObj, tampered: true },
      signatureHeader: pythonSig,
      webhookSecret: secret,
    }),
    false,
  );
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

test('stripHtmlToPlainLines removes tags/scripts, decodes entities, and deduplicates bullets', () => {
  const html = '<script>alert(1)</script><ul><li>• Faster cooldown &amp; brush</li><li><strong>Custom</strong> banner</li><li>Faster cooldown &amp; brush</li></ul><p>- Priority support<br/>Extra slot&#33;</p>';
  const lines = stripHtmlToPlainLines(html);
  assert.deepEqual(lines, [
    'Faster cooldown & brush',
    'Custom banner',
    'Priority support',
    'Extra slot!',
  ]);
  assert.deepEqual(stripHtmlToPlainLines(''), []);
});

test('formatPatreonPrice and normalizePatreonTierJoinUrl format safely and block non-Patreon URLs', () => {
  assert.equal(formatPatreonPrice(500, 'USD'), '$5');
  assert.equal(formatPatreonPrice(499, 'USD'), '$4.99');
  assert.equal(formatPatreonPrice(0, 'USD'), '');

  assert.equal(
    normalizePatreonTierJoinUrl('/join/pixelstates/checkout?rid=123'),
    'https://www.patreon.com/join/pixelstates/checkout?rid=123',
  );
  assert.equal(
    normalizePatreonTierJoinUrl('https://www.patreon.com/checkout/PixelStates?rid=456'),
    'https://www.patreon.com/checkout/PixelStates?rid=456',
  );
  assert.equal(
    normalizePatreonTierJoinUrl('javascript:alert(1)'),
    PATREON_CREATOR_URL,
  );
  assert.equal(
    normalizePatreonTierJoinUrl('https://evil.example.com/phish'),
    PATREON_CREATOR_URL,
  );
});

test('parsePatreonCampaignTiers parses live Patreon tiers, skips free/unpublished, and orders 1->2->3', () => {
  const payload = {
    data: [
      {
        id: 'camp-1',
        type: 'campaign',
        relationships: {
          tiers: {
            data: [
              { id: 't-free', type: 'tier' },
              { id: 't-draft', type: 'tier' },
              { id: 't-emp', type: 'tier' },
              { id: 't-prince', type: 'tier' },
              { id: 't-king', type: 'tier' },
            ],
          },
        },
      },
    ],
    included: [
      { id: 't-free', type: 'tier', attributes: { title: 'Free', amount_cents: 0, published: true } },
      { id: 't-draft', type: 'tier', attributes: { title: 'Secret', amount_cents: 999, published: false } },
      {
        id: 't-emp',
        type: 'tier',
        attributes: {
          title: 'EmperorVIP',
          amount_cents: 1500,
          published: true,
          url: '/checkout/PixelStates?rid=3',
          description: '<p>Emperor crown badge</p><ul><li>10x10 brush</li></ul>',
        },
        relationships: {
          benefits: { data: [{ id: 'b-1', type: 'benefit' }] },
        },
      },
      {
        id: 't-prince',
        type: 'tier',
        attributes: {
          title: 'PrinceVIP',
          amount_cents: 500,
          published: true,
          url: 'https://www.patreon.com/checkout/PixelStates?rid=1',
          description: '<p>• Prince badge in chat</p><p>• 6-minute stack</p>',
        },
      },
      {
        id: 't-king',
        type: 'tier',
        attributes: {
          title: 'KingVIP',
          amount_cents: 1000,
          published: true,
          url: 'https://www.patreon.com/checkout/PixelStates?rid=2',
          description: '<ul><li>7x7 brush</li></ul>',
        },
        relationships: {
          benefits: { data: [{ id: 'b-2', type: 'benefit' }] },
        },
      },
      { id: 'b-1', type: 'benefit', attributes: { title: 'Custom banner upload' } },
      { id: 'b-2', type: 'benefit', attributes: { title: 'King badge in chat' } },
    ],
  };

  const tiers = parsePatreonCampaignTiers(payload, { campaignId: 'camp-1' });
  assert.equal(tiers.length, 3);
  assert.deepEqual(tiers.map((t) => [t.tier, t.name, t.priceLabel]), [
    [1, 'PrinceVIP', '$5'],
    [2, 'KingVIP', '$10'],
    [3, 'EmperorVIP', '$15'],
  ]);
  assert.deepEqual(tiers[0].perks, ['Prince badge in chat', '6-minute stack']);
  assert.deepEqual(tiers[1].perks, ['King badge in chat', '7x7 brush']);
  assert.deepEqual(tiers[2].perks, ['Custom banner upload', 'Emperor crown badge', '10x10 brush']);
  assert.equal(tiers[2].url, 'https://www.patreon.com/checkout/PixelStates?rid=3');
  assert.equal(tiers[1].featured, true);
});
