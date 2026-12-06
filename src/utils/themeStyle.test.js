import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import CleanCSS from 'clean-css';
import { normalizeStyleName } from './themeStyle.js';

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
