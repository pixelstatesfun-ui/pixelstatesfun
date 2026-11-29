import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeWarDeclarationEvent,
  encodeWarDeclarationEvent,
  formatWarDeclarationHeadline,
} from './warDeclaration.js';

test('encodeWarDeclarationEvent and decodeWarDeclarationEvent round-trip cleanly', () => {
  const sample = {
    id: 'war-12-34',
    declaredAt: 1730000000000,
    attacker: {
      id: 12,
      tag: 'EMP',
      name: 'Ottoman Empire',
      rank: 'Empire',
      flagUrl: '/api/factions/12/flag',
      avatarId: 'abc123:png',
    },
    defender: {
      id: 34,
      tag: 'FRA',
      name: 'French Republic',
      rank: 'Kingdom',
      flagUrl: null,
      avatarId: 'def456:webp',
    },
  };
  const encoded = encodeWarDeclarationEvent(sample);
  assert.equal(decodeWarDeclarationEvent('Normal admin announcement'), null);
  const decoded = decodeWarDeclarationEvent(encoded);
  assert.deepEqual(decoded, sample);
});

test('formatWarDeclarationHeadline formats exact attacker/defender rank sentence', () => {
  const headline = formatWarDeclarationHeadline({
    attacker: { name: 'The Virgin Empire', rank: 'Empire' },
    defender: { name: 'France', rank: 'Kingdom' },
  });
  assert.equal(
    headline,
    'The Virgin Empire (Empire) declared war to France (Kingdom)',
  );
});
