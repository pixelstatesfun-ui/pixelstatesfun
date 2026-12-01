import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeWarDeclarationEvent,
  encodeWarDeclarationEvent,
  formatWarDeclarationHeadline,
  resolveWarDeclarationBehavior,
} from './warDeclaration.js';
import guiReducer from '../store/reducers/gui.js';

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

test('resolveWarDeclarationBehavior supports independent popup and sound toggles', () => {
  assert.deepEqual(
    resolveWarDeclarationBehavior({ warPopupEnabled: true, warSoundEnabled: true, mute: false }),
    { shouldShowPopup: true, shouldPlaySound: true },
  );
  assert.deepEqual(
    resolveWarDeclarationBehavior({ warPopupEnabled: true, warSoundEnabled: false, mute: false }),
    { shouldShowPopup: true, shouldPlaySound: false },
  );
  assert.deepEqual(
    resolveWarDeclarationBehavior({ warPopupEnabled: false, warSoundEnabled: true, mute: false }),
    { shouldShowPopup: false, shouldPlaySound: true },
  );
  assert.deepEqual(
    resolveWarDeclarationBehavior({ warPopupEnabled: false, warSoundEnabled: false, mute: false }),
    { shouldShowPopup: false, shouldPlaySound: false },
  );
  assert.deepEqual(
    resolveWarDeclarationBehavior({ warPopupEnabled: true, warSoundEnabled: true, mute: true }),
    { shouldShowPopup: true, shouldPlaySound: false },
  );
});

test('gui reducer toggles warPopupEnabled and warSoundEnabled independently and defaults on rehydrate', () => {
  const initial = guiReducer(undefined, { type: '@@INIT' });
  assert.equal(initial.warPopupEnabled, true);
  assert.equal(initial.warSoundEnabled, true);

  const popupOff = guiReducer(initial, { type: 's/TGL_WAR_POPUP' });
  assert.equal(popupOff.warPopupEnabled, false);
  assert.equal(popupOff.warSoundEnabled, true);

  const bothOff = guiReducer(popupOff, { type: 's/TGL_WAR_SOUND' });
  assert.equal(bothOff.warPopupEnabled, false);
  assert.equal(bothOff.warSoundEnabled, false);

  // Legacy persisted state without the new keys should default both to true on rehydrate
  const legacyState = { ...initial };
  delete legacyState.warPopupEnabled;
  delete legacyState.warSoundEnabled;
  const rehydrated = guiReducer(legacyState, { type: 'persist/REHYDRATE', payload: legacyState });
  assert.equal(rehydrated.warPopupEnabled, true);
  assert.equal(rehydrated.warSoundEnabled, true);

  // Explicit false values must be preserved on rehydrate
  const rehydratedOff = guiReducer(bothOff, { type: 'persist/REHYDRATE', payload: bothOff });
  assert.equal(rehydratedOff.warPopupEnabled, false);
  assert.equal(rehydratedOff.warSoundEnabled, false);
});

test('gui reducer toggles showWarHalos independently and defaults to true on rehydrate', () => {
  const initial = guiReducer(undefined, { type: '@@INIT' });
  assert.equal(initial.showWarHalos, true);

  const halosOff = guiReducer(initial, { type: 's/TGL_WAR_HALOS' });
  assert.equal(halosOff.showWarHalos, false);

  const halosOn = guiReducer(halosOff, { type: 's/TGL_WAR_HALOS' });
  assert.equal(halosOn.showWarHalos, true);

  const legacy = { ...initial };
  delete legacy.showWarHalos;
  const rehydrated = guiReducer(legacy, { type: 'persist/REHYDRATE', payload: legacy });
  assert.equal(rehydrated.showWarHalos, true);

  const rehydratedOff = guiReducer(halosOff, { type: 'persist/REHYDRATE', payload: halosOff });
  assert.equal(rehydratedOff.showWarHalos, false);
});

