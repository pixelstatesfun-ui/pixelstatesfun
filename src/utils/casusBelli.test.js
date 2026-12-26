import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CASUS_BELLI_LIST,
  DEFAULT_CASUS_BELLI_ID,
  SELECTABLE_CASUS_BELLI,
  extractCasusBelliFromTermsJson,
  formatCasusBelliRibbonTitle,
  getCasusBelliById,
  getCasusBelliWarCost,
  normalizeCasusBelli,
} from './casusBelli.js';

test('CASUS_BELLI_LIST exposes 4 selectable player CBs plus coalition', () => {
  assert.equal(DEFAULT_CASUS_BELLI_ID, 'conquest');
  assert.equal(CASUS_BELLI_LIST.length, 5);
  assert.equal(SELECTABLE_CASUS_BELLI.length, 4);
  assert.equal(SELECTABLE_CASUS_BELLI.some((cb) => cb.id === 'coalition'), false);
  assert.equal(CASUS_BELLI_LIST.some((cb) => cb.id === 'reconquest'), false);
  assert.equal(CASUS_BELLI_LIST.some((cb) => cb.id === 'retaliation'), false);
  assert.equal(CASUS_BELLI_LIST.some((cb) => cb.id === 'liberation'), false);
  const ids = new Set(CASUS_BELLI_LIST.map((cb) => cb.id));
  assert.equal(ids.size, CASUS_BELLI_LIST.length);
});

test('getCasusBelliById and normalizeCasusBelli resolve ids, labels, and aliases safely', () => {
  assert.equal(getCasusBelliById('conquest').label, 'Conquest');
  assert.equal(getCasusBelliById('Border Raid').id, 'raid');
  assert.equal(getCasusBelliById('Humiliate Rival').id, 'humiliate');
  assert.equal(getCasusBelliById('Imperial Hegemony').id, 'hegemony');
  assert.equal(getCasusBelliById('non-aggression pact').id, 'nap');
  assert.equal(getCasusBelliById('reconquest').id, 'conquest');
  assert.equal(getCasusBelliById('retaliation').id, 'conquest');
  assert.equal(getCasusBelliById('liberation').id, 'conquest');
  assert.equal(getCasusBelliById('unknown-garbage').id, 'conquest');

  assert.equal(normalizeCasusBelli('coalition').id, 'conquest');
  assert.equal(normalizeCasusBelli('coalition', { allowCoalition: true }).id, 'coalition');
  assert.equal(normalizeCasusBelli('nap').id, 'conquest');
  assert.equal(normalizeCasusBelli('humiliate').id, 'humiliate');
});

test('getCasusBelliWarCost applies CB multipliers on top of ideology cost', () => {
  assert.equal(getCasusBelliWarCost(90, null, 'conquest'), 90);
  assert.equal(getCasusBelliWarCost(90, null, 'raid'), 77);
  assert.equal(getCasusBelliWarCost(90, null, 'humiliate'), 81);
  assert.equal(getCasusBelliWarCost(90, null, 'hegemony'), 113);
});

test('formatCasusBelliRibbonTitle and extractCasusBelliFromTermsJson handle all CB shapes', () => {
  assert.equal(
    formatCasusBelliRibbonTitle('conquest', 'Ottomans', 'Byzantium'),
    'Ottomans Conquest of Byzantium',
  );
  assert.equal(
    formatCasusBelliRibbonTitle('raid', 'Golden Horde', 'Venice'),
    'Golden Horde Border Raid on Venice',
  );
  assert.equal(
    formatCasusBelliRibbonTitle('coalition', 'Alliance', 'Empire'),
    'Coalition War against Empire',
  );
  assert.equal(
    extractCasusBelliFromTermsJson(JSON.stringify({ casusBelli: 'raid' })),
    'raid',
  );
  assert.equal(extractCasusBelliFromTermsJson(JSON.stringify([{ type: 'tribute' }])), null);
  assert.equal(extractCasusBelliFromTermsJson('not-json'), null);
});
