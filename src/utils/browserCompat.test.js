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
  safeShowNotification,
  getViewportSize,
  shiftIsoDate,
  safeCanvasToBlob,
  safeBlobToArrayBuffer,
  safeBlobToText,
  renderSourceToCanvas,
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

test('safeShowNotification falls back on Safari option errors and suppresses Android Illegal constructor', () => {
  const received = [];
  function SafariLikeNotification(title, opts) {
    if (opts && 'vibrate' in opts) {
      throw new TypeError('vibrate unsupported');
    }
    received.push({ title, opts });
  }
  SafariLikeNotification.permission = 'granted';

  const instance = safeShowNotification(
    'Ready',
    { body: 'Done', icon: '/tile.png', vibrate: [200, 100] },
    SafariLikeNotification,
  );
  assert.ok(instance);
  assert.equal(received.length, 1);
  assert.deepEqual(received[0], { title: 'Ready', opts: { body: 'Done', icon: '/tile.png' } });

  function AndroidChromeNotification() {
    throw new TypeError('Illegal constructor');
  }
  AndroidChromeNotification.permission = 'granted';
  assert.equal(safeShowNotification('Ready', { body: 'Done' }, AndroidChromeNotification), null);

  function DeniedNotification() {
    throw new Error('Should not be called');
  }
  DeniedNotification.permission = 'denied';
  assert.equal(safeShowNotification('Ready', {}, DeniedNotification), null);
});

test('getViewportSize prefers visualViewport and falls back to innerWidth/clientWidth', () => {
  assert.deepEqual(
    getViewportSize({
      visualViewport: { width: 390.4, height: 664.8 },
      innerWidth: 390,
      innerHeight: 844,
    }),
    { width: 390, height: 665 },
  );
  assert.deepEqual(
    getViewportSize({ innerWidth: 1280, innerHeight: 720 }),
    { width: 1280, height: 720 },
  );
  assert.deepEqual(
    getViewportSize({}, { documentElement: { clientWidth: 1024, clientHeight: 768 } }),
    { width: 1024, height: 768 },
  );
});

test('shiftIsoDate steps across month/leap boundaries and clamps to min/max', () => {
  assert.equal(shiftIsoDate('2026-03-01', -1), '2026-02-28');
  assert.equal(shiftIsoDate('2024-02-28', 1), '2024-02-29');
  assert.equal(shiftIsoDate('2026-05-01', -1, '2026-05-01', '2026-05-10'), '2026-05-01');
  assert.equal(shiftIsoDate('2026-05-10', 1, '2026-05-01', '2026-05-10'), '2026-05-10');
  assert.equal(shiftIsoDate('not-a-date', 1), null);
});

test('safeCanvasToBlob falls back to toDataURL when toBlob returns null or is missing', async () => {
  const sampleDataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const fallbackCanvas = {
    toBlob(cb) {
      cb(null);
    },
    toDataURL() {
      return sampleDataUrl;
    },
  };
  const blob = await safeCanvasToBlob(fallbackCanvas, 'image/png');
  assert.ok(blob instanceof Blob);
  assert.equal(blob.type, 'image/png');
  assert.ok(blob.size > 0);
});

test('safeBlobToArrayBuffer and safeBlobToText support native Blob methods', async () => {
  const blob = new Blob(['pixelstates'], { type: 'text/plain' });
  const text = await safeBlobToText(blob);
  assert.equal(text, 'pixelstates');
  const buf = await safeBlobToArrayBuffer(blob);
  assert.equal(new TextDecoder().decode(buf), 'pixelstates');
});

test('renderSourceToCanvas draws via 2D context without bitmaprenderer', async () => {
  const drawCalls = [];
  const fakeCanvas = {
    width: 0,
    height: 0,
    getContext(type) {
      if (type !== '2d') return null;
      return {
        imageSmoothingEnabled: true,
        clearRect: () => {},
        drawImage: (...args) => drawCalls.push(args),
      };
    },
  };
  const fakeImage = { naturalWidth: 64, naturalHeight: 48 };
  const dims = await renderSourceToCanvas(fakeCanvas, fakeImage);
  assert.deepEqual(dims, { width: 64, height: 48 });
  assert.equal(fakeCanvas.width, 64);
  assert.equal(fakeCanvas.height, 48);
  assert.equal(drawCalls.length, 1);
});
