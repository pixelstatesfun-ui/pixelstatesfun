import test from 'node:test';
import assert from 'node:assert/strict';

import {
  hasNewlyOpenedWindow,
  hasObstructingWindow,
  getSpotifyUri,
  buildYoutubeTransportCommands,
  parseYoutubeMessageEvent,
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

  // Mobile 390px viewport reserves room for bottom-right buttons
  const mobileLeft = computeMusicDockLeft({ coorRight: 124, viewportWidth: 390 });
  assert.equal(mobileLeft, 130);
  assert.ok(mobileLeft + 96 <= 390 - 144);
});
