/*
 * Pure helpers for window lifecycle management:
 * - Resolving reusable windows without getting stuck on closed (open: false) entries
 * - Determining fallback removal strategy when CSS transitions do not fire
 */

export function resolveReuseExistingWindow(windows, windowType) {
  if (!Array.isArray(windows) || !windowType) {
    return { activeWin: null, staleClosedIds: [] };
  }
  const normalizedType = String(windowType).toUpperCase();
  let activeWin = null;
  const staleClosedIds = [];

  for (let i = 0; i < windows.length; i += 1) {
    const win = windows[i];
    if (!win || String(win.windowType || '').toUpperCase() !== normalizedType) {
      continue;
    }
    if (win.open === false) {
      staleClosedIds.push(win.windowId);
    } else if (!activeWin) {
      activeWin = win;
    } else {
      // Remove accidental duplicate active instances of a reusable window type
      staleClosedIds.push(win.windowId);
    }
  }

  return { activeWin, staleClosedIds };
}

export function dedupeRehydratedWindows(windows, positions, showWindows) {
  if (!Array.isArray(windows)) {
    return { windows: [], removedIds: [] };
  }
  const seenSingletonTypes = new Set();
  const kept = [];
  const removedIds = [];

  for (let i = 0; i < windows.length; i += 1) {
    const win = windows[i];
    if (!win || !win.windowId) continue;
    const hasPos = Boolean(positions && positions[win.windowId]);
    const isKeepable = Boolean(win.open) && hasPos && (win.fullscreen || showWindows);
    const normalizedType = String(win.windowType || '').toUpperCase();
    const isDuplicateSingleton = win.cloneable === false && seenSingletonTypes.has(normalizedType);

    if (isKeepable && !isDuplicateSingleton) {
      if (win.cloneable === false) {
        seenSingletonTypes.add(normalizedType);
      }
      kept.push(win);
    } else {
      removedIds.push(win.windowId);
    }
  }

  return { windows: kept, removedIds };
}

export function getClosedWindowCleanupMode(open, render) {
  if (open) {
    return 'none';
  }
  return render ? 'fallback' : 'immediate';
}
