import test from 'node:test';
import assert from 'node:assert/strict';

import {
  hasNewlyOpenedWindow,
  hasObstructingWindow,
  getSpotifyUri,
  buildYoutubeTransportCommands,
  parseYoutubeMessageEvent,
  getDefaultQuickAccessOpen,
  computePaletteLayout,
  computeMusicDockLeft,
} from './hudVisibility.js';

test('hasNewlyOpenedWindow detects only newly opened visible windows', () => {
  const initial = hasNewlyOpenedWindow([], [
    { windowId: 1, windowType: 'CHAT', open: true, hidden: false },
  ]);
  assert.equal(initial.hasNewWindow, true);
  assert.deepEqual(initial.nextIds, [1]);

  // Same window staying open does NOT trigger again
  const steady = hasNewlyOpenedWindow(initial.nextIds, [
    { windowId: 1, windowType: 'CHAT', open: true, hidden: false },
  ]);
  assert.equal(steady.hasNewWindow, false);
  assert.deepEqual(steady.nextIds, [1]);

  // Opening a new menu window triggers hasNewWindow
  const openedMenu = hasNewlyOpenedWindow(steady.nextIds, [
    { windowId: 1, windowType: 'CHAT', open: true, hidden: false },
    { windowId: 2, windowType: 'USERAREA', open: true, hidden: false },
  ]);
  assert.equal(openedMenu.hasNewWindow, true);
  assert.deepEqual(openedMenu.nextIds, [1, 2]);

  // Hidden or closed windows are ignored
  const ignored = hasNewlyOpenedWindow(steady.nextIds, [
    { windowId: 1, windowType: 'CHAT', open: true, hidden: false },
    { windowId: 3, windowType: 'SETTINGS', open: true, hidden: true },
    { windowId: 4, windowType: 'FIRE', open: false, hidden: false },
  ]);
  assert.equal(ignored.hasNewWindow, false);
  assert.deepEqual(ignored.nextIds, [1]);
});

test('hasObstructingWindow detects fullscreen or mobile windows while ignoring hidden/closed or desktop floating windows', () => {
  assert.equal(hasObstructingWindow(null), false);
  assert.equal(hasObstructingWindow({ showWindows: true, windows: [] }), false);

  // Desktop floating window is not fullscreen
  assert.equal(
    hasObstructingWindow({
      showWindows: true,
      windows: [{ windowId: 1, open: true, hidden: false, fullscreen: false }],
    }),
    false,
  );

  // Desktop fullscreen window obstructs HUD
  assert.equal(
    hasObstructingWindow({
      showWindows: true,
      windows: [{ windowId: 1, open: true, hidden: false, fullscreen: true }],
    }),
    true,
  );

  // Mobile mode (showWindows: false): any open, visible window obstructs HUD
  assert.equal(
    hasObstructingWindow({
      showWindows: false,
      windows: [{ windowId: 2, open: true, hidden: false, fullscreen: false }],
    }),
    true,
  );

  // Hidden or closed windows never obstruct HUD
  assert.equal(
    hasObstructingWindow({
      showWindows: false,
      windows: [
        { windowId: 3, open: true, hidden: true, fullscreen: true },
        { windowId: 4, open: false, hidden: false, fullscreen: true },
      ],
    }),
    false,
  );
});

test('getSpotifyUri formats valid Spotify media descriptors', () => {
  assert.equal(
    getSpotifyUri({ provider: 'spotify', spotifyType: 'playlist', spotifyId: '37i9dQZF1DXcBWIGoYBM5M' }),
    'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M',
  );
  assert.equal(getSpotifyUri({ provider: 'youtube', videoId: 'dQw4w9WgXcQ' }), '');
});

test('buildYoutubeTransportCommands handles playlist vs single track controls', () => {
  assert.deepEqual(buildYoutubeTransportCommands('play', 'track'), [
    { event: 'command', func: 'playVideo', args: [] },
  ]);
  assert.deepEqual(buildYoutubeTransportCommands('pause', 'playlist'), [
    { event: 'command', func: 'pauseVideo', args: [] },
  ]);
  assert.deepEqual(buildYoutubeTransportCommands('next', 'playlist'), [
    { event: 'command', func: 'nextVideo', args: [] },
  ]);
  assert.deepEqual(buildYoutubeTransportCommands('prev', 'playlist'), [
    { event: 'command', func: 'previousVideo', args: [] },
  ]);
  assert.deepEqual(buildYoutubeTransportCommands('prev', 'track'), [
    { event: 'command', func: 'seekTo', args: [0, true] },
    { event: 'command', func: 'playVideo', args: [] },
  ]);
});

test('parseYoutubeMessageEvent extracts playing state and video title', () => {
  const playing = parseYoutubeMessageEvent(JSON.stringify({
    event: 'infoDelivery',
    info: { playerState: 1, videoData: { title: 'Eski Ordu Marşı' } },
  }));
  assert.deepEqual(playing, { isPlaying: true, title: 'Eski Ordu Marşı' });

  const paused = parseYoutubeMessageEvent(JSON.stringify({
    event: 'infoDelivery',
    info: { playerState: 2 },
  }));
  assert.deepEqual(paused, { isPlaying: false, title: null });

  assert.equal(parseYoutubeMessageEvent('not-json'), null);
});

test('computeMusicDockLeft positions music bar cleanly right of CoordinatesBox with hysteresis', () => {
  // Desktop positioning
  const first = computeMusicDockLeft({ coorRight: 168, viewportWidth: 1440 });
  assert.equal(first, 176);

  // Small shrink of coordinates should NOT jitter the dock left
  const minorShrink = computeMusicDockLeft({
    coorRight: 152,
    viewportWidth: 1440,
    prevLeft: first,
  });
  assert.equal(minorShrink, 176);

  // Growth past current position immediately shifts right so it never overlaps
  const grown = computeMusicDockLeft({
    coorRight: 192,
    viewportWidth: 1440,
    prevLeft: first,
  });
  assert.equal(grown, 200);

  // Mobile 390px viewport reserves room for 40px 2x2 bottom-right buttons + music dock
  const mobileLeft = computeMusicDockLeft({ coorRight: 106, viewportWidth: 390 });
  assert.equal(mobileLeft, 112);
  assert.ok(mobileLeft + 90 <= 390 - 100);

  // Narrow 360px phone keeps music dock clear of 36px bottom-right buttons
  const narrowLeft = computeMusicDockLeft({ coorRight: 94, viewportWidth: 360 });
  assert.equal(narrowLeft, 100);
  assert.ok(narrowLeft + 82 <= 360 - 89);
});

test('getDefaultQuickAccessOpen collapses left quick-access column on mobile phones only', () => {
  assert.equal(getDefaultQuickAccessOpen(360), false);
  assert.equal(getDefaultQuickAccessOpen(390), false);
  assert.equal(getDefaultQuickAccessOpen(604), false);
  assert.equal(getDefaultQuickAccessOpen(605), true);
  assert.equal(getDefaultQuickAccessOpen(1440), true);
  assert.equal(getDefaultQuickAccessOpen(undefined), true);
});

test('computePaletteLayout scales mobile swatches proportionally while preserving desktop layout', () => {
  // Tall iPhone (390x844) with 32 colors uses 26x26px swatches in 5 cols
  const iphoneLayout = computePaletteLayout({ width: 390, height: 844 }, 32, false);
  assert.equal(iphoneLayout.flexDirection, 'row');
  assert.equal(iphoneLayout.paletteCols, 5);
  assert.equal(iphoneLayout.spanSize, 26);
  assert.equal(iphoneLayout.width, 130);
  assert.equal(iphoneLayout.height, 182);

  // Narrow 360x640 phone uses 24x24px swatches clear of D-pad
  const narrowLayout = computePaletteLayout({ width: 360, height: 640 }, 32, true);
  assert.equal(narrowLayout.flexDirection, 'row');
  assert.equal(narrowLayout.paletteCols, 5);
  assert.equal(narrowLayout.spanSize, 24);
  assert.equal(narrowLayout.width, 120);
  assert.equal(narrowLayout.height, 168);

  // Short landscape phone (844x390) uses 8 columns to keep height compact
  const landscapeLayout = computePaletteLayout({ width: 844, height: 390 }, 32, false);
  assert.equal(landscapeLayout.flexDirection, 'row');
  assert.equal(landscapeLayout.paletteCols, 8);
  assert.equal(landscapeLayout.spanSize, 24);
  assert.equal(landscapeLayout.height, 96);

  // Desktop ordinary palette (1440x900) remains single vertical column at 24px
  const desktopOrdinary = computePaletteLayout({ width: 1440, height: 900 }, 32, false);
  assert.equal(desktopOrdinary.flexDirection, 'column');
  assert.equal(desktopOrdinary.paletteCols, 1);
  assert.equal(desktopOrdinary.spanSize, 24);

  // Desktop compact palette remains 5 columns at 28px
  const desktopCompact = computePaletteLayout({ width: 1440, height: 900 }, 32, true);
  assert.equal(desktopCompact.flexDirection, 'row');
  assert.equal(desktopCompact.paletteCols, 5);
  assert.equal(desktopCompact.spanSize, 28);
});

