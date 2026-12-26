import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPeaceTermsSegments,
  decodePeaceAgreementEvent,
  encodePeaceAgreementEvent,
  resolvePeaceViewerRole,
} from './peaceAgreement.js';

test('encodePeaceAgreementEvent and decodePeaceAgreementEvent round-trip cleanly', () => {
  const sample = {
    id: 'peace-42',
    endedAt: 1735000000000,
    source: 'nap',
    napId: 77,
    casusBelli: 'Non-Aggression Pact',
    notes: 'Mutual borders respected',
    terms: [
      { type: 'tribute', dailyAmount: 15, description: 'Border upkeep' },
      { type: 'abandon_territory', description: 'Northern Valley' },
    ],
    focusCoords: { canvasId: 0, x: 120, y: -45 },
    sender: {
      id: 10,
      tag: 'OTT',
      name: 'Ottomans',
      rank: 'Empire',
      flagUrl: '/api/factions/10/flag',
      avatarId: null,
    },
    target: {
      id: 20,
      tag: 'HUN',
      name: 'Hungary',
      rank: 'Kingdom',
      flagUrl: null,
      avatarId: 'abc:png',
    },
  };

  assert.equal(decodePeaceAgreementEvent('Regular announcement'), null);
  assert.equal(decodePeaceAgreementEvent('__WAR_DECLARED__:{}'), null);
  const decoded = decodePeaceAgreementEvent(encodePeaceAgreementEvent(sample));
  assert.equal(decoded.id, 'peace-42');
  assert.equal(decoded.source, 'nap');
  assert.equal(decoded.napId, 77);
  assert.deepEqual(decoded.focusCoords, { canvasId: 0, x: 120, y: -45 });
  assert.equal(decoded.sender.tag, 'OTT');
  assert.equal(decoded.target.tag, 'HUN');
  assert.equal(decoded.terms.length, 2);
});

test('resolvePeaceViewerRole returns sender only for proposing faction members', () => {
  const agreement = { sender: { id: 10 }, target: { id: 20 } };
  assert.equal(resolvePeaceViewerRole(agreement, []), 'global');
  assert.equal(resolvePeaceViewerRole(agreement, [20]), 'global');
  assert.equal(resolvePeaceViewerRole(agreement, [{ id: 99 }]), 'global');
  assert.equal(resolvePeaceViewerRole(agreement, [10]), 'sender');
  assert.equal(resolvePeaceViewerRole(agreement, [{ fid: 10 }]), 'sender');
  assert.equal(resolvePeaceViewerRole(agreement, [{ factionId: '10' }]), 'sender');
});

test('buildPeaceTermsSegments assigns gold, green, and red tones safely', () => {
  const segs = buildPeaceTermsSegments({
    source: 'peace_treaty',
    casusBelli: 'Conquest',
    sender: { name: 'Ottomans' },
    target: { name: 'Hungary' },
    terms: [
      { type: 'tribute', dailyAmount: 20 },
      { type: 'abandon_territory', description: 'Slavonia' },
      { type: 'treasury_confiscation' },
    ],
  });
  const tones = new Set(segs.map((s) => s.tone));
  assert.equal(tones.has('gold'), true);
  assert.equal(tones.has('green'), true);
  assert.equal(tones.has('red'), true);
  const fullText = segs.map((s) => s.text).join('');
  assert.equal(fullText.includes('20 coins/day'), true);
  assert.equal(fullText.includes('Slavonia'), true);
  assert.equal(fullText.includes('confiscate 50%'), true);
  assert.equal(fullText.includes('Conquest'), true);
});
