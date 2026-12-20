import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getSafeLocalStorage,
  safeStorageGet,
  safeStorageSet,
  safeStorageRemove,
  clearMemoryStorageFallback,
  normalizeLoginIdentifier,
  safeReplaceAll,
  generateClientId,
  safeRequestSubmit,
  safeBlurActiveElement,
  safeRequestNotificationPermission,
} from './browserCompat.js';
import { validateEMail, validateName } from './validation.js';

test('safeStorage helpers fall back to memory when localStorage throws SecurityError', () => {
  clearMemoryStorageFallback();

  const restrictedWindow = {
    get localStorage() {
      throw new Error('SecurityError: The operation is insecure.');
    },
  };
  assert.equal(getSafeLocalStorage(restrictedWindow), null);

  const throwingStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
    removeItem() {
      throw new Error('SecurityError');
    },
  };

  assert.equal(safeStorageSet(throwingStorage, 'persist:user', '{"id":1}'), false);
  assert.equal(safeStorageGet(throwingStorage, 'persist:user'), '{"id":1}');
  assert.equal(safeStorageRemove(throwingStorage, 'persist:user'), false);
  assert.equal(safeStorageGet(throwingStorage, 'persist:user'), null);
});

test('normalizeLoginIdentifier strips mobile autofill spaces and zero-width characters', () => {
  assert.equal(normalizeLoginIdentifier('  player@example.com \u200B '), 'player@example.com');
  assert.equal(normalizeLoginIdentifier('\uFEFF PixelUser \t\n'), 'PixelUser');
  assert.equal(normalizeLoginIdentifier(null), '');
});

test('validateEMail and validateName accept mobile trailing whitespace and >40 char emails', () => {
  const longEmail = 'very.long.player.account.name.2026@subdomain.pixelstates.example.com';
  assert.ok(longEmail.length > 40);
  assert.equal(validateEMail(longEmail), false);
  assert.equal(validateEMail('  player@example.com  '), false);
  assert.equal(validateName('  PixelHero  '), false);
  assert.notEqual(validateEMail('   '), false);
  assert.notEqual(validateName('   '), false);
});

test('safeReplaceAll replaces all occurrences without relying on String.prototype.replaceAll', () => {
  assert.equal(safeReplaceAll('d,10,20,30', ',', '-'), 'd-10-20-30');
  assert.equal(safeReplaceAll('ban user reason', ' ', '-'), 'ban-user-reason');
  assert.equal(safeReplaceAll(null, 'a', 'b'), '');
});

test('generateClientId works with randomUUID, getRandomValues, and fallback Math.random', () => {
  const uuidFromRandomUUID = generateClientId({
    randomUUID: () => '11111111-2222-4333-8444-555555555555',
  });
  assert.equal(uuidFromRandomUUID, '11111111-2222-4333-8444-555555555555');

  const uuidFromGetRandomValues = generateClientId({
    getRandomValues(arr) {
      arr.fill(0xab);
      return arr;
    },
  });
  assert.match(
    uuidFromGetRandomValues,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );

  const uuidFallback = generateClientId(null);
  assert.ok(uuidFallback.length > 16);
});

test('safeRequestSubmit uses requestSubmit when available and dispatches submit event on older Safari', () => {
  let calledRequestSubmit = false;
  assert.equal(
    safeRequestSubmit({
      requestSubmit() {
        calledRequestSubmit = true;
      },
    }),
    true,
  );
  assert.equal(calledRequestSubmit, true);

  let dispatchedEvent = null;
  assert.equal(
    safeRequestSubmit({
      dispatchEvent(evt) {
        dispatchedEvent = evt;
        return true;
      },
    }),
    true,
  );
  assert.equal(dispatchedEvent.type, 'submit');
  assert.equal(dispatchedEvent.bubbles, true);
  assert.equal(dispatchedEvent.cancelable, true);
});

test('safeBlurActiveElement ignores missing or non-blurrable activeElement', () => {
  let blurred = false;
  safeBlurActiveElement({ activeElement: { blur: () => { blurred = true; } } });
  assert.equal(blurred, true);

  assert.doesNotThrow(() => safeBlurActiveElement({ activeElement: null }));
  assert.doesNotThrow(() => safeBlurActiveElement({ activeElement: {} }));
  assert.doesNotThrow(() => safeBlurActiveElement(null));
});

test('safeRequestNotificationPermission handles modern Promise and legacy Safari callback APIs', async () => {
  const modernResult = await safeRequestNotificationPermission({
    requestPermission: () => Promise.resolve('granted'),
  });
  assert.equal(modernResult, 'granted');

  const legacyResult = await safeRequestNotificationPermission({
    requestPermission: (cb) => {
      cb('denied');
    },
  });
  assert.equal(legacyResult, 'denied');

  const missingResult = await safeRequestNotificationPermission(null);
  assert.equal(missingResult, 'denied');
});
