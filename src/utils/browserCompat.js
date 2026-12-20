/*
 * Cross-browser and cross-device compatibility helpers for storage, forms,
 * mobile input normalization, UUID generation, DOM focus, and notifications.
 */

const memoryStorageFallback = new Map();

export function getSafeLocalStorage(win = globalThis.window) {
  try {
    return win?.localStorage || null;
  } catch {
    return null;
  }
}

export function safeStorageGet(storage, key) {
  try {
    if (storage && typeof storage.getItem === 'function') {
      const value = storage.getItem(key);
      if (value !== null && value !== undefined) {
        return value;
      }
    }
  } catch {
    // Private browsing, blocked third-party cookies, or restricted WebView
  }
  return memoryStorageFallback.has(key) ? memoryStorageFallback.get(key) : null;
}

export function safeStorageSet(storage, key, value) {
  const stringValue = String(value);
  memoryStorageFallback.set(key, stringValue);
  try {
    if (storage && typeof storage.setItem === 'function') {
      storage.setItem(key, stringValue);
      return true;
    }
  } catch {
    // QuotaExceededError or SecurityError
  }
  return false;
}

export function safeStorageRemove(storage, key) {
  memoryStorageFallback.delete(key);
  try {
    if (storage && typeof storage.removeItem === 'function') {
      storage.removeItem(key);
      return true;
    }
  } catch {
    // Ignore storage restriction errors
  }
  return false;
}

export function clearMemoryStorageFallback() {
  memoryStorageFallback.clear();
}

/**
 * Normalize login username/email fields so mobile keyboards/autofill trailing
 * spaces or zero-width characters never break validation or login lookup.
 */
export function normalizeLoginIdentifier(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
}

/**
 * Compatible replacement for String.prototype.replaceAll (Safari < 13.1,
 * older Android WebViews).
 */
export function safeReplaceAll(str, search, replacement) {
  return String(str ?? '').split(search).join(replacement);
}

/**
 * Compatible UUID v4 / random ID generator for browsers or non-secure contexts
 * where crypto.randomUUID is unavailable (Safari < 15.4, older WebViews, HTTP).
 */
export function generateClientId(cryptoObj = globalThis.crypto) {
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    try {
      return cryptoObj.randomUUID();
    } catch {
      // Fall through to getRandomValues / Math.random
    }
  }
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    cryptoObj.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  const randomPart = () => Math.floor(Math.random() * 0x10000)
    .toString(16)
    .padStart(4, '0');
  return `${Date.now().toString(16)}-${randomPart()}-4${randomPart().slice(1)}-8${randomPart().slice(1)}-${randomPart()}${randomPart()}${randomPart()}`;
}

/**
 * Compatible form submission trigger for browsers lacking
 * HTMLFormElement.prototype.requestSubmit (Safari < 16, older iOS/WebViews).
 */
export function safeRequestSubmit(form) {
  if (!form) {
    return false;
  }
  if (typeof form.requestSubmit === 'function') {
    form.requestSubmit();
    return true;
  }
  if (typeof form.dispatchEvent === 'function' && typeof Event === 'function') {
    const submitEvent = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submitEvent);
    return true;
  }
  return false;
}

/**
 * Safely blur document.activeElement without throwing when activeElement is
 * null or an SVG/non-HTML element lacking .blur() on some browsers/WebViews.
 */
export function safeBlurActiveElement(doc = globalThis.document) {
  try {
    if (doc?.activeElement && typeof doc.activeElement.blur === 'function') {
      doc.activeElement.blur();
    }
  } catch {
    // Ignore focus/blur errors in restricted frames
  }
}

/**
 * Safely request Notification permission across callback-based Safari and
 * Promise-based modern browsers.
 */
export function safeRequestNotificationPermission(
  NotificationCtor = globalThis.Notification,
) {
  if (!NotificationCtor || typeof NotificationCtor.requestPermission !== 'function') {
    return Promise.resolve('denied');
  }
  try {
    let callbackResolved = false;
    return new Promise((resolve) => {
      const done = (result) => {
        if (!callbackResolved) {
          callbackResolved = true;
          resolve(result || 'denied');
        }
      };
      const maybePromise = NotificationCtor.requestPermission(done);
      if (maybePromise && typeof maybePromise.then === 'function') {
        maybePromise.then(done).catch(() => done('denied'));
      }
    });
  } catch {
    return Promise.resolve('denied');
  }
}
