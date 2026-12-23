import { safeCanvasToBlob } from './browserCompat.js';

function fallbackCopyTextToClipboard(text) {
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }
  const textArea = document.createElement('textarea');
  textArea.value = String(text ?? '');
  textArea.readOnly = true;
  textArea.setAttribute('aria-hidden', 'true');

  // Avoid scrolling or triggering iOS zoom / virtual keyboard
  textArea.style.position = 'fixed';
  textArea.style.top = '0';
  textArea.style.left = '0';
  textArea.style.width = '1px';
  textArea.style.height = '1px';
  textArea.style.opacity = '0';
  textArea.style.fontSize = '16px';

  document.body.appendChild(textArea);
  try {
    textArea.focus({ preventScroll: true });
  } catch {
    textArea.focus();
  }
  textArea.select();
  try {
    textArea.setSelectionRange(0, textArea.value.length);
  } catch {
    // Ignore on older browsers
  }

  try {
    return Boolean(document.execCommand('copy'));
  } catch {
    return false;
  } finally {
    if (textArea.parentNode) {
      textArea.parentNode.removeChild(textArea);
    }
  }
}

export async function copyCanvasToClipboard(canvas) {
  if (
    !canvas
    || typeof navigator === 'undefined'
    || !navigator.clipboard
    || typeof navigator.clipboard.write !== 'function'
    || typeof ClipboardItem === 'undefined'
  ) {
    return false;
  }

  const blobPromise = safeCanvasToBlob(canvas, 'image/png').then((blob) => {
    if (!blob) {
      throw new Error('Could not encode canvas image');
    }
    return blob;
  });

  // Safari requires ClipboardItem to be constructed synchronously during the
  // user gesture using a Promise value.
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': blobPromise }),
    ]);
    return true;
  } catch {
    // Fallback for browsers where ClipboardItem only accepts a resolved Blob
    try {
      const blob = await blobPromise;
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob }),
      ]);
      return true;
    } catch (e) {
      console.log('Couldn\'t copy canvas to clipboard', e);
      return false;
    }
  }
}

async function copyTextToClipboard(text) {
  const str = String(text ?? '');
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(str);
      return true;
    } catch {
      // Fall through to execCommand fallback (e.g. Firefox/Safari permission restriction)
    }
  }
  return fallbackCopyTextToClipboard(str);
}

export default copyTextToClipboard;
