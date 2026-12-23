/*
 * Cross-browser and cross-device compatibility helpers for storage, forms,
 * mobile input normalization, UUID generation, DOM focus, notifications,
 * canvas/blob fallbacks, viewport sizing, and UTC date stepping.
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

/**
 * Safely construct a browser Notification without throwing TypeError on
 * Android Chrome (where `new Notification()` throws Illegal constructor) or
 * Safari (which rejects unsupported options like `vibrate`).
 */
export function safeShowNotification(
  title,
  options = {},
  NotificationCtor = globalThis.Notification,
) {
  if (!NotificationCtor || NotificationCtor.permission !== 'granted') {
    return null;
  }
  try {
    return new NotificationCtor(title, options);
  } catch {
    // Retry with minimal universally supported options (e.g. Safari)
    try {
      const minimal = {};
      if (options?.body !== undefined) {
        minimal.body = options.body;
      }
      if (options?.icon !== undefined) {
        minimal.icon = options.icon;
      }
      return new NotificationCtor(title, minimal);
    } catch {
      // Android Chrome requires ServiceWorkerRegistration.showNotification
      return null;
    }
  }
}

/**
 * Returns accurate viewport dimensions across iOS Safari, Android Chrome
 * (with dynamic address bars / on-screen keyboards), Firefox, and desktop.
 */
export function getViewportSize(
  win = globalThis.window,
  doc = globalThis.document,
) {
  const vv = win?.visualViewport;
  const vvW = Number(vv?.width);
  const vvH = Number(vv?.height);
  if (Number.isFinite(vvW) && vvW > 0 && Number.isFinite(vvH) && vvH > 0) {
    return {
      width: Math.round(vvW),
      height: Math.round(vvH),
    };
  }
  const width = Number(win?.innerWidth)
    || Number(doc?.documentElement?.clientWidth)
    || 0;
  const height = Number(win?.innerHeight)
    || Number(doc?.documentElement?.clientHeight)
    || 0;
  return {
    width: Math.round(width),
    height: Math.round(height),
  };
}

/**
 * Pure UTC YYYY-MM-DD date stepper replacing `<input type="date">.stepUp/stepDown`,
 * which throws InvalidStateError or behaves inconsistently in Safari / Firefox.
 */
export function shiftIsoDate(isoDate, deltaDays, minDate = '', maxDate = '') {
  const parse = (value) => {
    if (typeof value !== 'string') {
      return null;
    }
    const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) {
      return null;
    }
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    const ms = Date.UTC(y, m - 1, d);
    const dt = new Date(ms);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
      return null;
    }
    return ms;
  };
  const format = (ms) => {
    const dt = new Date(ms);
    const y = String(dt.getUTCFullYear()).padStart(4, '0');
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const baseMs = parse(isoDate);
  if (baseMs === null) {
    return null;
  }
  const shift = Math.trunc(Number(deltaDays) || 0);
  let targetMs = baseMs + shift * 86400 * 1000;
  const minMs = parse(minDate);
  const maxMs = parse(maxDate);
  if (minMs !== null && targetMs < minMs) {
    targetMs = minMs;
  }
  if (maxMs !== null && targetMs > maxMs) {
    targetMs = maxMs;
  }
  return format(targetMs);
}

/**
 * Decodes a data: URL to a Blob when canvas.toBlob is unsupported or returns null.
 */
function dataUrlToBlob(dataUrl, fallbackType = 'image/png') {
  const parts = String(dataUrl || '').split(',');
  if (parts.length < 2) {
    return null;
  }
  const mimeMatch = parts[0].match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : fallbackType;
  const binary = atob(parts[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Cross-browser canvas.toBlob wrapper that falls back to toDataURL when
 * canvas.toBlob is unavailable or returns null (older Safari / low-memory iOS).
 */
export function safeCanvasToBlob(canvas, type = 'image/png', quality) {
  if (!canvas) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const tryFallback = () => {
      if (typeof canvas.toDataURL !== 'function') {
        resolve(null);
        return;
      }
      try {
        const dataUrl = canvas.toDataURL(type, quality);
        resolve(dataUrlToBlob(dataUrl, type));
      } catch {
        resolve(null);
      }
    };

    if (typeof canvas.toBlob !== 'function') {
      tryFallback();
      return;
    }
    try {
      canvas.toBlob((blob) => {
        if (blob) {
          resolve(blob);
        } else {
          tryFallback();
        }
      }, type, quality);
    } catch {
      tryFallback();
    }
  });
}

/**
 * Cross-browser Blob.prototype.arrayBuffer() with FileReader fallback for
 * Safari < 14 and older WebViews.
 */
export function safeBlobToArrayBuffer(blob) {
  if (!blob) {
    return Promise.reject(new Error('Invalid blob'));
  }
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    if (typeof FileReader !== 'function') {
      reject(new Error('FileReader unavailable'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Failed to read blob'));
    reader.readAsArrayBuffer(blob);
  });
}

/**
 * Cross-browser Blob.prototype.text() with FileReader fallback for
 * Safari < 14 and older WebViews.
 */
export function safeBlobToText(blob) {
  if (!blob) {
    return Promise.reject(new Error('Invalid blob'));
  }
  if (typeof blob.text === 'function') {
    return blob.text();
  }
  return new Promise((resolve, reject) => {
    if (typeof FileReader !== 'function') {
      reject(new Error('FileReader unavailable'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read text'));
    reader.readAsText(blob);
  });
}

/**
 * Decodes a Blob/File into an HTMLImageElement without requiring createImageBitmap.
 */
function loadBlobAsImage(blob) {
  return new Promise((resolve, reject) => {
    if (typeof URL?.createObjectURL !== 'function' || typeof Image !== 'function') {
      reject(new Error('Image decoding unavailable'));
      return;
    }
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image'));
    };
    img.src = url;
  });
}

/**
 * Renders any image source (Blob, File, ImageBitmap, HTMLImageElement, HTMLCanvasElement)
 * onto a 2D canvas without relying on `bitmaprenderer` (which returns null on
 * Safari < 15 / older iOS WebViews) or `createImageBitmap`.
 */
export async function renderSourceToCanvas(canvas, source) {
  if (!canvas || !source) {
    return null;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  let drawable = source;
  let ownedBitmap = null;

  const isBlobLike = (typeof Blob !== 'undefined' && source instanceof Blob)
    || (typeof source.arrayBuffer === 'function' && typeof source.size === 'number');

  if (isBlobLike) {
    if (typeof createImageBitmap === 'function') {
      try {
        ownedBitmap = await createImageBitmap(source);
        drawable = ownedBitmap;
      } catch {
        drawable = await loadBlobAsImage(source);
      }
    } else {
      drawable = await loadBlobAsImage(source);
    }
  }

  try {
    const width = Number(drawable.naturalWidth || drawable.width || 0);
    const height = Number(drawable.naturalHeight || drawable.height || 0);
    if (!width || !height) {
      return null;
    }
    canvas.width = width;
    canvas.height = height;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(drawable, 0, 0, width, height);
    return { width, height };
  } finally {
    if (ownedBitmap && typeof ownedBitmap.close === 'function') {
      ownedBitmap.close();
    }
  }
}
