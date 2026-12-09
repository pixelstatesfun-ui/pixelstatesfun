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
    }
  }

  return { activeWin, staleClosedIds };
}

export function getClosedWindowCleanupMode(open, render) {
  if (open) {
    return 'none';
  }
  return render ? 'fallback' : 'immediate';
}
