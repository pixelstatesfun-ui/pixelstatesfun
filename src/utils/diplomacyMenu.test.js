import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MENU_MODES,
  getMenuConfig,
  resolveMenuPage,
  getEffectiveDiplomacyTab,
  getMenuHeaderKey,
} from './diplomacyMenu.js';

test('diplomacy mode exposes only Diplomatic News, Diplomacy, and My Faction tabs in order', () => {
  const config = getMenuConfig(MENU_MODES.DIPLOMACY);
  assert.deepEqual(config.tabs, ['news', 'diplomacy', 'list']);
  assert.equal(config.defaultPage, 'news');
  assert.equal(config.tabs.includes('directory'), false);
  assert.equal(config.tabs.includes('stats'), false);
});

test('factions mode preserves original four tabs and default page', () => {
  const config = getMenuConfig(MENU_MODES.FACTIONS);
  assert.deepEqual(config.tabs, ['list', 'directory', 'news', 'stats']);
  assert.equal(config.defaultPage, 'list');
  assert.equal(config.postDisbandPage, 'directory');
});

test('resolveMenuPage blocks faction directory and stats inside diplomacy menu', () => {
  assert.equal(resolveMenuPage(MENU_MODES.DIPLOMACY, undefined), 'news');
  assert.equal(resolveMenuPage(MENU_MODES.DIPLOMACY, 'news'), 'news');
  assert.equal(resolveMenuPage(MENU_MODES.DIPLOMACY, 'diplomacy'), 'diplomacy');
  assert.equal(resolveMenuPage(MENU_MODES.DIPLOMACY, 'list'), 'list');
  assert.equal(resolveMenuPage(MENU_MODES.DIPLOMACY, 'directory'), 'news');
  assert.equal(resolveMenuPage(MENU_MODES.DIPLOMACY, 'stats'), 'news');
});

test('getEffectiveDiplomacyTab avoids redundant news subtab on dedicated diplomacy tab', () => {
  assert.equal(getEffectiveDiplomacyTab(true, 'news'), 'naps');
  assert.equal(getEffectiveDiplomacyTab(true, 'wars'), 'wars');
  assert.equal(getEffectiveDiplomacyTab(true, 'alliances'), 'alliances');
  assert.equal(getEffectiveDiplomacyTab(false, 'news'), 'news');
});

test('getMenuHeaderKey always uses diplomacy heading in diplomacy mode', () => {
  assert.equal(getMenuHeaderKey(MENU_MODES.DIPLOMACY, 'news'), 'diplomacy');
  assert.equal(getMenuHeaderKey(MENU_MODES.DIPLOMACY, 'diplomacy'), 'diplomacy');
  assert.equal(getMenuHeaderKey(MENU_MODES.DIPLOMACY, 'list'), 'diplomacy');
  assert.equal(getMenuHeaderKey(MENU_MODES.DIPLOMACY, 'create'), 'diplomacy');
  assert.equal(getMenuHeaderKey(MENU_MODES.FACTIONS, 'list'), 'factions');
  assert.equal(getMenuHeaderKey(MENU_MODES.FACTIONS, 'create'), 'create');
});
