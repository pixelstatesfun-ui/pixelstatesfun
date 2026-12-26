import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import CleanCSS from 'clean-css';
import { isDarkStyle, normalizeStyleName } from './themeStyle.js';

const stylesDir = path.resolve(process.cwd(), 'src', 'styles');

test('theme-arkeros.css is removed and theme-pixelstates.css exists', () => {
  assert.equal(
    fs.existsSync(path.join(stylesDir, 'theme-arkeros.css')),
    false,
    'theme-arkeros.css should be deleted',
  );
  assert.equal(
    fs.existsSync(path.join(stylesDir, 'theme-pixelstates.css')),
    true,
    'theme-pixelstates.css should exist',
  );
});

test('theme-pixelstates.css minifies cleanly with CleanCSS and defines navy/turquoise/gold palette and multi-cultural motifs', () => {
  const css = fs.readFileSync(path.join(stylesDir, 'theme-pixelstates.css'), 'utf8');
  const output = new CleanCSS({}).minify(css);
  assert.deepEqual(output.errors, [], 'CleanCSS should report zero errors');
  assert.ok(output.styles.length > 500, 'Minified CSS should be non-empty');
  assert.match(css, /--pixelstates-surface:\s*#0b1c3d/i);
  assert.match(css, /--ps-turq:\s*#14b5ad/i);
  assert.match(css, /--ps-gold:\s*#d9b44a/i);
  assert.match(css, /--ps-frieze-meander:/);
  assert.match(css, /--ps-frieze-slavic:/);
  assert.match(css, /--ps-tile-atlas:/);
  assert.match(css, /--ps-tile-iznik-tatar:/);
  assert.match(css, /--ps-tile-persian-star:/);
  assert.match(css, /--ps-tile-arab-bazaar:/);
});

test('theme-oriental.css exists (replacing theme-otag.css), minifies cleanly with CleanCSS, and embeds multi-layer Steppe & Silk Road motifs', () => {
  assert.equal(
    fs.existsSync(path.join(stylesDir, 'theme-otag.css')),
    false,
    'theme-otag.css should be renamed to theme-oriental.css',
  );
  const filePath = path.join(stylesDir, 'theme-oriental.css');
  assert.equal(fs.existsSync(filePath), true, 'theme-oriental.css should exist');
  const css = fs.readFileSync(filePath, 'utf8');
  const output = new CleanCSS({}).minify(css);
  assert.deepEqual(output.errors, [], 'CleanCSS should report zero errors for theme-oriental.css');
  assert.ok(output.styles.length > 500, 'Minified Oriental CSS should be non-empty');
  assert.match(css, /--pixelstates-surface:\s*#54060a/i);
  assert.match(css, /--otag-jade:\s*#32ab7d/i);
  assert.match(css, /--otag-gold:\s*#f0a424/i);
  assert.match(css, /--otag-frieze-kocboynuzu:/);
  assert.match(css, /--otag-frieze-steppe:/);
  assert.match(css, /--otag-tile-kilim:/);
  assert.match(css, /--otag-hero-tatar-iznik:/);
  assert.match(css, /--otag-tile-persian-seljuk:/);
  assert.match(css, /--otag-tile-silkroad-bazaar:/);

  const trPo = fs.readFileSync(
    path.resolve(process.cwd(), 'i18n', 'tr.po'),
    'utf8',
  );
  assert.match(trPo, /msgid "Oriental"\s*\nmsgstr "Otağ"/);
});

test('normalizeStyleName migrates removed arkeros/arkerite styles to pixelstates and otag to oriental', () => {
  const styles = {
    default: '/assets/default.css',
    pixelstates: '/assets/theme-pixelstates.css',
    oriental: '/assets/theme-oriental.css',
    'dark-round': '/assets/theme-dark-round.css',
  };

  assert.equal(normalizeStyleName('arkeros', styles), 'pixelstates');
  assert.equal(normalizeStyleName('Arkeros', styles), 'pixelstates');
  assert.equal(normalizeStyleName('arkerite', styles), 'pixelstates');
  assert.equal(normalizeStyleName('otag', styles), 'oriental');
  assert.equal(normalizeStyleName('Otağ', styles), 'oriental');
  assert.equal(normalizeStyleName('oriental', styles), 'oriental');
  assert.equal(normalizeStyleName('dark-round', styles), 'dark-round');
  assert.equal(normalizeStyleName('default', styles), 'default');
  assert.equal(normalizeStyleName('', styles), 'default');
  assert.equal(normalizeStyleName('nonexistent', styles), 'pixelstates');
});

test('all 9 stylesheets minify cleanly and enforce 55% quickaccess opacity and modern window header parity', () => {
  const allSheets = [
    'default.css',
    'theme-light-round.css',
    'theme-dark.css',
    'theme-dark-round.css',
    'theme-dark-sstraight.css',
    'theme-dark-spooky.css',
    'theme-midnight.css',
    'theme-oriental.css',
    'theme-pixelstates.css',
  ];

  for (const sheet of allSheets) {
    const css = fs.readFileSync(path.join(stylesDir, sheet), 'utf8');
    const output = new CleanCSS({}).minify(css);
    assert.deepEqual(output.errors, [], `${sheet} should minify with 0 errors`);
    assert.match(
      css,
      /\.quickaccess-buttons\s+\.quickaccess-button\.actionbuttons\s*\{[^}]*(?:0?\.55|55%)/,
      `${sheet} should set quickaccess button background opacity to 55%`,
    );
    assert.doesNotMatch(
      css,
      /\.quickaccess-buttons\s+\.quickaccess-button\.actionbuttons\s*\{[^}]*(?:0?\.4\)|40%)/,
      `${sheet} should not retain 40% quickaccess opacity`,
    );
    assert.match(
      css,
      /\.window\s*>\s*\.win-topbar/,
      `${sheet} should include modern .window > .win-topbar header rules`,
    );
  }
});

test('isDarkStyle identifies Oriental, PixelStates, Midnight, aliases, and dark-* styles as dark mode', () => {
  assert.equal(isDarkStyle('oriental'), true);
  assert.equal(isDarkStyle('otag'), true);
  assert.equal(isDarkStyle('Otağ'), true);
  assert.equal(isDarkStyle('pixelstates'), true);
  assert.equal(isDarkStyle('arkeros'), true);
  assert.equal(isDarkStyle('midnight'), true);
  assert.equal(isDarkStyle('dark'), true);
  assert.equal(isDarkStyle('dark-round'), true);
  assert.equal(isDarkStyle('dark-spooky'), true);
  assert.equal(isDarkStyle('default'), false);
  assert.equal(isDarkStyle('light-round'), false);
  assert.equal(isDarkStyle(''), false);
});

test('all 8 themes are rebased on PixelStates/Otağ chat, GUI, and unique ethnic SVG pattern architecture', () => {
  const themeSheets = [
    'theme-oriental.css',
    'theme-pixelstates.css',
    'theme-light-round.css',
    'theme-dark.css',
    'theme-dark-round.css',
    'theme-dark-sstraight.css',
    'theme-dark-spooky.css',
    'theme-midnight.css',
  ];

  const seenSvgPatterns = new Map();

  for (const sheet of themeSheets) {
    const css = fs.readFileSync(path.join(stylesDir, sheet), 'utf8');
    assert.match(css, /\.chatinput\s*\{/, `${sheet} should style .chatinput cleanly`);
    assert.match(css, /\.chatinput\s+\.chtipt\s*\{/, `${sheet} should style .chatinput .chtipt`);
    assert.match(css, /\.emoji-picker-item:hover:not\(:disabled\)\s*\{/, `${sheet} should prevent global button hover from overriding emoji items`);
    assert.match(css, /\.channeldd-category\.selected\s*\{/, `${sheet} should enforce readable contrast on selected channel categories`);
    assert.match(css, /\.chat-faction-tag\s*\{/, `${sheet} should set readable contrast for chat faction tags`);
    assert.match(css, /\.chatts\s*\{/, `${sheet} should set readable contrast for chat timestamps`);
    assert.match(css, /\.userarea-hero/, `${sheet} should style .userarea-hero with ethnic tapestry`);
    assert.match(css, /\.faction-profile-card\s*\{/, `${sheet} should style .faction-profile-card with ethnic heraldry`);
    assert.match(css, /\.inv-market-window\s*\{/, `${sheet} should style .inv-market-window with ethnic bazaar mosaic`);

    const svgMatches = [...css.matchAll(/url\("data:image\/svg\+xml,([^"]+)"\)/g)].map((m) => m[1]);
    assert.ok(svgMatches.length >= 6, `${sheet} should define at least 6 custom ethnic SVG motifs (found ${svgMatches.length})`);
    for (const svg of svgMatches) {
      assert.equal(
        seenSvgPatterns.has(svg),
        false,
        `${sheet} duplicates an ethnic SVG pattern already used in ${seenSvgPatterns.get(svg)}`,
      );
      seenSvgPatterns.set(svg, sheet);
    }
  }
});

test('#quickglobe stays strictly below #wm window manager stacking order', () => {
  const defaultCss = fs.readFileSync(path.join(stylesDir, 'default.css'), 'utf8');
  const wmMatch = defaultCss.match(/#wm\s*\{[^}]*z-index\s*:\s*(\d+)/);
  const globeMatch = defaultCss.match(/#quickglobe\s*\{[^}]*z-index\s*:\s*(\d+)/);
  assert.ok(wmMatch, 'default.css should define #wm z-index');
  assert.ok(globeMatch, 'default.css should define #quickglobe z-index');
  const wmZ = Number(wmMatch[1]);
  const globeZ = Number(globeMatch[1]);
  assert.ok(
    globeZ < wmZ,
    `#quickglobe z-index (${globeZ}) must be lower than #wm z-index (${wmZ})`,
  );
});

test('Faction Config layout prevents inline strong stacking, spans economy/music cards, and maintains readable badges across all 8 themes', () => {
  const defaultCss = fs.readFileSync(path.join(stylesDir, 'default.css'), 'utf8');
  assert.match(defaultCss, /\.faction-config-info\s*>\s*strong\s*\{/);
  assert.match(defaultCss, /\.faction-config-info\s+p\s+strong/);
  assert.match(defaultCss, /\.faction-economy-config-card\s*,\s*\.faction-music-config-card\s*\{\s*grid-column:\s*1\s*\/\s*-1/);
  assert.match(defaultCss, /\.window\s*,\s*\.win-content\s*\{\s*isolation:\s*isolate/);

  const themeSheets = [
    'theme-oriental.css',
    'theme-pixelstates.css',
    'theme-light-round.css',
    'theme-dark.css',
    'theme-dark-round.css',
    'theme-dark-sstraight.css',
    'theme-dark-spooky.css',
    'theme-midnight.css',
  ];
  for (const sheet of themeSheets) {
    const css = fs.readFileSync(path.join(stylesDir, sheet), 'utf8');
    assert.match(css, /\.faction-badge\s*\{/, `${sheet} should style .faction-badge with readable contrast`);
    assert.match(css, /\.faction-config-card-danger\s*\{/, `${sheet} should style .faction-config-card-danger`);
    assert.match(css, /\.faction-member-name-button\s*\{/, `${sheet} should reset .faction-member-name-button`);
  }
});

test('default.css mobile HUD expands buttons by +20% (40px on <=604px, 36px on <=380px)', () => {
  const defaultCss = fs.readFileSync(path.join(stylesDir, 'default.css'), 'utf8');
  assert.match(defaultCss, /@media \(max-width:604px\)\{\s*\.actionbuttons[^}]*width:40px;height:40px;min-width:40px/);
  assert.match(defaultCss, /@media \(max-width:380px\)\{\s*\.actionbuttons[^}]*width:36px;height:36px;min-width:36px/);
});
