import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MENU_MODES,
  DIPLOMACY_SUBTABS,
  getMenuConfig,
  resolveMenuPage,
  getEffectiveDiplomacyTab,
  isDiplomacySubtabPublic,
  shouldRenderDiplomacyHub,
  getMenuHeaderKey,
} from './diplomacyMenu.js';

test('diplomacy mode opens Diplomacy first with Diplomatic News in the middle and My Faction last', () => {
  const config = getMenuConfig(MENU_MODES.DIPLOMACY);
  assert.deepEqual(config.tabs, ['diplomacy', 'news', 'list']);
  assert.equal(config.defaultPage, 'diplomacy');
  assert.equal(config.postDisbandPage, 'diplomacy');
  assert.equal(config.tabs.includes('directory'), false);
  assert.equal(config.tabs.includes('stats'), false);
});

test('factions mode includes diplomacy tab beside diplomatic news and keeps list default page', () => {
  const config = getMenuConfig(MENU_MODES.FACTIONS);
  assert.deepEqual(config.tabs, ['list', 'directory', 'news', 'diplomacy', 'stats']);
  assert.equal(config.defaultPage, 'list');
  assert.equal(config.postDisbandPage, 'directory');
  assert.equal(resolveMenuPage(MENU_MODES.FACTIONS, 'diplomacy'), 'diplomacy');
});

test('resolveMenuPage defaults to diplomacy and blocks faction directory and stats inside diplomacy menu', () => {
  assert.equal(resolveMenuPage(MENU_MODES.DIPLOMACY, undefined), 'diplomacy');
  assert.equal(resolveMenuPage(MENU_MODES.DIPLOMACY, 'diplomacy'), 'diplomacy');
  assert.equal(resolveMenuPage(MENU_MODES.DIPLOMACY, 'news'), 'news');
  assert.equal(resolveMenuPage(MENU_MODES.DIPLOMACY, 'list'), 'list');
  assert.equal(resolveMenuPage(MENU_MODES.DIPLOMACY, 'directory'), 'diplomacy');
  assert.equal(resolveMenuPage(MENU_MODES.DIPLOMACY, 'stats'), 'diplomacy');
});

test('getEffectiveDiplomacyTab avoids redundant news subtab on dedicated diplomacy tab', () => {
  assert.equal(getEffectiveDiplomacyTab(true, 'news'), 'naps');
  assert.equal(getEffectiveDiplomacyTab(true, 'wars'), 'wars');
  assert.equal(getEffectiveDiplomacyTab(true, 'alliances'), 'alliances');
  assert.equal(getEffectiveDiplomacyTab(false, 'news'), 'news');
});

test('alliances subtab is publicly accessible without a faction on dedicated diplomacy page', () => {
  assert.deepEqual(DIPLOMACY_SUBTABS, ['naps', 'wars', 'alliances']);
  assert.equal(isDiplomacySubtabPublic('alliances'), true);
  assert.equal(isDiplomacySubtabPublic('naps'), false);
  assert.equal(isDiplomacySubtabPublic('wars'), false);
  assert.equal(shouldRenderDiplomacyHub(true, 'home', false), true);
  assert.equal(shouldRenderDiplomacyHub(true, 'home', true), true);
  assert.equal(shouldRenderDiplomacyHub(false, 'diplomacy', true), true);
  assert.equal(shouldRenderDiplomacyHub(false, 'diplomacy', false), false);
});

test('getMenuHeaderKey always uses diplomacy heading in diplomacy mode', () => {
  assert.equal(getMenuHeaderKey(MENU_MODES.DIPLOMACY, 'news'), 'diplomacy');
  assert.equal(getMenuHeaderKey(MENU_MODES.DIPLOMACY, 'diplomacy'), 'diplomacy');
  assert.equal(getMenuHeaderKey(MENU_MODES.DIPLOMACY, 'list'), 'diplomacy');
  assert.equal(getMenuHeaderKey(MENU_MODES.DIPLOMACY, 'create'), 'diplomacy');
  assert.equal(getMenuHeaderKey(MENU_MODES.FACTIONS, 'list'), 'factions');
  assert.equal(getMenuHeaderKey(MENU_MODES.FACTIONS, 'create'), 'create');
});
