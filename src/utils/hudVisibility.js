/*
 * Pure helpers for detecting newly opened windows (used to auto-close the
 * expanded currency popover) and tape-deck music player transport/positioning.
 */

export function hasNewlyOpenedWindow(prevIds = [], windows = []) {
  const prevSet = new Set(Array.isArray(prevIds) ? prevIds : []);
  if (!Array.isArray(windows)) {
    return { hasNewWindow: false, nextIds: [] };
  }
  const nextIds = [];
  let hasNewWindow = false;
  for (let i = 0; i < windows.length; i += 1) {
    const win = windows[i];
    if (win && win.open && !win.hidden && win.windowId !== undefined) {
      nextIds.push(win.windowId);
      if (!prevSet.has(win.windowId)) {
        hasNewWindow = true;
      }
    }
  }
  return { hasNewWindow, nextIds };
}

export function hasObstructingWindow(windowsState) {
  const list = windowsState?.windows;
  if (!Array.isArray(list) || !list.length) return false;
  const showWindows = Boolean(windowsState?.showWindows);
  return list.some((win) => (
    Boolean(win && win.open && !win.hidden)
    && (Boolean(win.fullscreen) || !showWindows)
  ));
}

export function getSpotifyUri(media) {
  if (!media || media.provider !== 'spotify') return '';
  if (!media.spotifyType || !media.spotifyId) return '';
  return `spotify:${media.spotifyType}:${media.spotifyId}`;
}

export function buildYoutubeTransportCommands(action, mediaKind = 'track') {
  const isPlaylist = mediaKind === 'playlist';
  switch (action) {
    case 'play':
      return [{ event: 'command', func: 'playVideo', args: [] }];
    case 'pause':
      return [{ event: 'command', func: 'pauseVideo', args: [] }];
    case 'next':
      if (isPlaylist) {
        return [{ event: 'command', func: 'nextVideo', args: [] }];
      }
      return [
        { event: 'command', func: 'seekTo', args: [0, true] },
        { event: 'command', func: 'playVideo', args: [] },
      ];
    case 'prev':
      if (isPlaylist) {
        return [{ event: 'command', func: 'previousVideo', args: [] }];
      }
      return [
        { event: 'command', func: 'seekTo', args: [0, true] },
        { event: 'command', func: 'playVideo', args: [] },
      ];
    default:
      return [];
  }
}

export function parseYoutubeMessageEvent(rawData) {
  if (!rawData) return null;
  let data = rawData;
  if (typeof rawData === 'string') {
    if (rawData[0] !== '{') return null;
    try {
      data = JSON.parse(rawData);
    } catch {
      return null;
    }
  }
  if (!data || typeof data !== 'object') return null;

  let isPlaying = null;
  let title = null;

  if (data.event === 'infoDelivery' && data.info && typeof data.info === 'object') {
    const { playerState, videoData } = data.info;
    if (typeof playerState === 'number') {
      if (playerState === 1 || playerState === 3) {
        isPlaying = true;
      } else if (playerState === 2 || playerState === 0 || playerState === 5 || playerState === -1) {
        isPlaying = false;
      }
    }
    if (videoData && typeof videoData.title === 'string' && videoData.title.trim()) {
      title = videoData.title.trim();
    }
  } else if (data.event === 'onStateChange' && typeof data.info === 'number') {
    if (data.info === 1 || data.info === 3) {
      isPlaying = true;
    } else if (data.info === 2 || data.info === 0 || data.info === 5 || data.info === -1) {
      isPlaying = false;
    }
  }

  if (isPlaying === null && title === null) return null;
  return { isPlaying, title };
}

export function getDefaultQuickAccessOpen(viewportWidth) {
  if (typeof viewportWidth === 'number' && Number.isFinite(viewportWidth)) {
    return viewportWidth > 604;
  }
  return true;
}

export function computePaletteLayout(
  windowSize,
  numColors,
  compactPalette = false,
) {
  const windowWidth = Number(windowSize?.width) || 1280;
  const windowHeight = Number(windowSize?.height) || 800;
  const count = Math.max(0, Number(numColors) || 0);

  let flexDirection;
  let spanSize;
  let paletteCols;
  if (windowHeight <= 432 && windowWidth > 380) {
    // Short landscape phones: wide low-profile grid that stays clear of top HUD
    spanSize = 24;
    paletteCols = 8;
    flexDirection = 'row';
  } else if (windowWidth <= 380 || windowHeight <= 432) {
    // Narrow phones: proportional swatches (24x24px) in 5 columns
    spanSize = 24;
    paletteCols = 5;
    flexDirection = 'row';
  } else if (windowWidth <= 604) {
    // Standard mobile viewports: proportional swatches (26-28px) in 5 columns
    spanSize = compactPalette ? 28 : 26;
    paletteCols = 5;
    flexDirection = 'row';
  } else if (compactPalette) {
    // Desktop compact palette
    spanSize = 28;
    paletteCols = 5;
    flexDirection = 'row';
  } else {
    // Ordinary desktop palette (one or two columns)
    spanSize = 24;
    paletteCols = (windowHeight < 801) ? 2 : 1;
    flexDirection = 'column';
  }

  return {
    flexDirection,
    spanSize,
    paletteCols,
    height: Math.ceil(count / paletteCols) * spanSize,
    width: spanSize * paletteCols,
  };
}

export function computeMusicDockLeft({
  coorRight = 0,
  viewportWidth = 1280,
  prevLeft = null,
} = {}) {
  const isMobile = viewportWidth <= 604;
  const isNarrow = viewportWidth <= 380;
  const gap = isMobile ? 6 : 8;
  const fallback = isNarrow ? 100 : (isMobile ? 112 : 190);
  const minLeft = isNarrow ? 82 : (isMobile ? 92 : 148);
  // Reserve space for 2-column bottom-right palette/chat buttons (40px / 36px) + dock width
  const reserveRight = isNarrow ? 89 : (isMobile ? 100 : 144);
  const minDockWidth = isNarrow ? 82 : (isMobile ? 90 : 190);
  const maxLeft = Math.max(minLeft, Math.floor(viewportWidth - reserveRight - minDockWidth));

  const rawLeft = coorRight > 0 ? Math.ceil(coorRight + gap) : fallback;
  const clamped = Math.max(minLeft, Math.min(maxLeft, rawLeft));

  if (typeof prevLeft === 'number' && Number.isFinite(prevLeft)) {
    // Avoid jittering left/right on minor coordinate digit width changes unless needed
    if (clamped > prevLeft || prevLeft - clamped > 28) {
      return clamped;
    }
    return Math.min(prevLeft, maxLeft);
  }
  return clamped;
}
