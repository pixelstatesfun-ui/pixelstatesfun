/*
 * Pure navigation configuration for Factions vs dedicated Diplomacy windows.
 */

export const MENU_MODES = {
  FACTIONS: 'factions',
  DIPLOMACY: 'diplomacy',
};

const MODE_CONFIGS = {
  [MENU_MODES.FACTIONS]: {
    mode: MENU_MODES.FACTIONS,
    defaultPage: 'list',
    tabs: ['list', 'directory', 'news', 'diplomacy', 'stats'],
    allowedPages: ['list', 'create', 'directory', 'news', 'diplomacy', 'stats'],
    postDisbandPage: 'directory',
  },
  [MENU_MODES.DIPLOMACY]: {
    mode: MENU_MODES.DIPLOMACY,
    defaultPage: 'diplomacy',
    tabs: ['diplomacy', 'news', 'list'],
    allowedPages: ['diplomacy', 'news', 'list', 'create'],
    postDisbandPage: 'diplomacy',
  },
};

export const DIPLOMACY_SUBTABS = ['naps', 'wars', 'alliances'];

export function getMenuConfig(mode) {
  return MODE_CONFIGS[mode] || MODE_CONFIGS[MENU_MODES.FACTIONS];
}

export function resolveMenuPage(mode, requestedPage) {
  const config = getMenuConfig(mode);
  if (requestedPage && config.allowedPages.includes(requestedPage)) {
    return requestedPage;
  }
  return config.defaultPage;
}

export function getEffectiveDiplomacyTab(isDedicatedDiplomacyPage, diplomacyTab) {
  if (isDedicatedDiplomacyPage && diplomacyTab === 'news') {
    return 'naps';
  }
  return diplomacyTab || 'naps';
}

export function isDiplomacySubtabPublic(diplomacyTab) {
  return diplomacyTab === 'alliances';
}

export function shouldRenderDiplomacyHub(isDedicatedDiplomacyPage, subTab, hasFaction) {
  if (isDedicatedDiplomacyPage) {
    return true;
  }
  return Boolean(hasFaction && subTab === 'diplomacy');
}

export function getMenuHeaderKey(mode, page) {
  if (mode === MENU_MODES.DIPLOMACY) {
    return 'diplomacy';
  }
  return page === 'create' ? 'create' : 'factions';
}
