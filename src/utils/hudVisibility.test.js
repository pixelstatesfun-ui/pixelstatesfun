import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isAnyOverlayMenuOrWindowOpen,
  getSpotifyUri,
  buildYoutubeTransportCommands,
  parseYoutubeMessageEvent,
  computeMusicDockLeft,
} from './hudVisibility.js';

test('isAnyOverlayMenuOrWindowOpen hides HUD for menu windows but keeps it visible for floating desktop Chat', () => {
  assert.equal(
    isAnyOverlayMenuOrWindowOpen({ windows: [], showWindows: true, alertOpen: false, openMenuId: null }),
    false,
  );
  // Floating desktop Chat must NOT hide QuickAccessButtons / CurrencyMenu / SoundtrackPlayer
  assert.equal(
    isAnyOverlayMenuOrWindowOpen({
      windows: [{ windowId: 1, windowType: 'CHAT', open: true, hidden: false, fullscreen: false }],
      showWindows: true,
    }),
    false,
  );
  // Maximized Chat on desktop MUST hide HUD
  assert.equal(
    isAnyOverlayMenuOrWindowOpen({
      windows: [{ windowId: 1, windowType: 'CHAT', open: true, hidden: false, fullscreen: true }],
      showWindows: true,
    }),
    true,
  );
  // Mobile Chat (showWindows === false renders fullscreen) MUST hide HUD
  assert.equal(
    isAnyOverlayMenuOrWindowOpen({
      windows: [{ windowId: 1, windowType: 'CHAT', open: true, hidden: false, fullscreen: false }],
      showWindows: false,
    }),
    true,
  );
  // Opening a menu window alongside floating desktop Chat MUST hide HUD
  assert.equal(
    isAnyOverlayMenuOrWindowOpen({
      windows: [
        { windowId: 1, windowType: 'CHAT', open: true, hidden: false, fullscreen: false },
        { windowId: 2, windowType: 'USERAREA', open: true, hidden: false, fullscreen: false },
      ],
      showWindows: true,
    }),
    true,
  );
  // Hidden or closed windows must NOT hide HUD
  assert.equal(
    isAnyOverlayMenuOrWindowOpen({
      windows: [{ windowId: 2, windowType: 'USERAREA', open: true, hidden: true }],
      showWindows: true,
    }),
    false,
  );
  assert.equal(
    isAnyOverlayMenuOrWindowOpen({
      windows: [{ windowId: 2, windowType: 'USERAREA', open: false, hidden: false }],
      showWindows: true,
    }),
    false,
  );
});

test('isAnyOverlayMenuOrWindowOpen hides HUD when alert or main menu is open', () => {
  assert.equal(isAnyOverlayMenuOrWindowOpen({ alertOpen: true }), true);
  assert.equal(isAnyOverlayMenuOrWindowOpen({ openMenuId: 'mm' }), true);
  assert.equal(isAnyOverlayMenuOrWindowOpen({ openMenuId: 'chatctx' }), false);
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
