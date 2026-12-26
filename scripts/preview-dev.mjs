import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(__dirname, '..', 'public');
const srcDir = path.resolve(__dirname, '..', 'src');
const port = Number(process.env.PORT) || 3000;

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

const bannerlordHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Bannerlord Protection &amp; Landscape Layer</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: #0f172a;
      color: #e2e8f0;
      font-family: system-ui, -apple-system, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 16px;
      gap: 12px;
    }
    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 8px;
      width: 100%;
      max-width: 960px;
    }
    button, a.btn {
      background: #1e293b;
      color: #f8fafc;
      border: 1px solid #334155;
      border-radius: 6px;
      padding: 8px 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
    }
    button.active { background: #2563eb; border-color: #3b82f6; }
    a.btn.primary { background: #16a34a; border-color: #22c55e; }
    .stage {
      position: relative;
      width: min(92vw, 82vh);
      aspect-ratio: 1 / 1;
      border: 1px solid #334155;
      border-radius: 8px;
      overflow: hidden;
      background-color: #1e2430;
    }
    .stage.checker {
      background-image:
        linear-gradient(45deg, #2a3140 25%, transparent 25%),
        linear-gradient(-45deg, #2a3140 25%, transparent 25%),
        linear-gradient(45deg, transparent 75%, #2a3140 75%),
        linear-gradient(-45deg, transparent 75%, #2a3140 75%);
      background-size: 24px 24px;
      background-position: 0 0, 0 12px, 12px -12px, -12px 0;
    }
    .stage img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: contain;
      image-rendering: pixelated;
    }
    #baseMap { display: none; }
    .stage.combined #baseMap { display: block; }
  </style>
</head>
<body>
  <div class="bar">
    <a class="btn" href="/">← Mobile GUI Preview</a>
    <button id="btnChecker" class="active">Protection Layer (Transparent Playable)</button>
    <button id="btnCombined">Preview Over Labeled Map</button>
    <a class="btn primary" href="/assets/bannerlord_calradia_protection_landscape.png" download="bannerlord_calradia_protection_landscape.png">Download Full-Res PNG (7285×7285)</a>
  </div>
  <div id="stage" class="stage checker">
    <img id="baseMap" src="/assets/aistudio/bannerlord_calradia_labeled_8ae136ac.png" alt="Labeled Calradia Map" />
    <img src="/assets/bannerlord_calradia_protection_landscape.png" alt="Protection &amp; Landscape Layer" />
  </div>
  <script>
    const stage = document.getElementById('stage');
    const btnChecker = document.getElementById('btnChecker');
    const btnCombined = document.getElementById('btnCombined');
    btnChecker.onclick = () => {
      stage.className = 'stage checker';
      btnChecker.classList.add('active');
      btnCombined.classList.remove('active');
    };
    btnCombined.onclick = () => {
      stage.className = 'stage combined';
      btnCombined.classList.add('active');
      btnChecker.classList.remove('active');
    };
  </script>
</body>
</html>`;

const previewShellHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Mobile GUI Preview — PixelStates</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      width: 100%;
      height: 100%;
      background: #0b1120;
      color: #e2e8f0;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .toolbar {
      flex: 0 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 10px 14px;
      background: #111827;
      border-bottom: 1px solid #1f2937;
    }
    .toolbar-group {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .toolbar-sep {
      width: 1px;
      height: 20px;
      background: #334155;
      margin: 0 2px;
    }
    .btn {
      appearance: none;
      background: #1e293b;
      color: #e2e8f0;
      border: 1px solid #334155;
      border-radius: 7px;
      padding: 6px 11px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
      line-height: 1.2;
      transition: background 120ms ease, border-color 120ms ease;
    }
    .btn:hover { background: #273549; }
    .btn.active {
      background: #2563eb;
      border-color: #3b82f6;
      color: #ffffff;
    }
    .hint {
      font-size: 12px;
      color: #94a3b8;
      margin-left: 4px;
    }
    .viewport-stage {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 14px;
      overflow: auto;
    }
    .device-frame {
      box-sizing: content-box;
      position: relative;
      background: #020617;
      border: 6px solid #1e293b;
      border-radius: 26px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(148, 163, 184, 0.22);
      overflow: hidden;
      flex: 0 0 auto;
      transition: width 180ms ease, height 180ms ease, border-radius 180ms ease;
    }
    .device-frame.is-full {
      box-sizing: border-box;
      width: 100% !important;
      height: 100% !important;
      border-width: 1px;
      border-radius: 10px;
    }
    iframe {
      display: block;
      width: 100%;
      height: 100%;
      border: 0;
      background: #cae3ff;
    }
    @media (max-width: 604px) {
      .viewport-stage {
        padding: 0;
      }
      .device-frame {
        width: 100% !important;
        height: 100% !important;
        border: 0;
        border-radius: 0;
        box-shadow: none;
      }
    }
  </style>
</head>
<body>
  <header class="toolbar">
    <div class="toolbar-group" role="group" aria-label="Viewport presets">
      <a class="btn" href="/themes">← All 8 Themes Showcase</a>
      <button type="button" class="btn active" data-w="390" data-h="844">Phone 390×844 (40px)</button>
      <button type="button" class="btn" data-w="360" data-h="640">Narrow 360×640 (36px)</button>
      <button type="button" class="btn" data-w="740" data-h="380">Landscape 740×380</button>
      <button type="button" class="btn" data-full="1">Full Pane</button>
    </div>
    <span class="toolbar-sep" aria-hidden="true"></span>
    <div class="toolbar-group" role="group" aria-label="Theme and quick states">
      <select id="mobileThemeSelect" class="btn" aria-label="Select HUD Theme">
        <option value="/src/styles/theme-pixelstates.css">PixelStates (Base)</option>
        <option value="/src/styles/theme-oriental.css">Otağ / Oriental (Base)</option>
        <option value="/src/styles/theme-light-round.css">Light Round — Andalusian</option>
        <option value="/src/styles/theme-dark.css">Dark — Norse Viking</option>
        <option value="/src/styles/theme-dark-round.css">Dark Round — Japanese Wagara</option>
        <option value="/src/styles/theme-dark-sstraight.css">Dark Straight — Maya / Aztec</option>
        <option value="/src/styles/theme-dark-spooky.css">Dark Spooky — Celtic Gothic</option>
        <option value="/src/styles/theme-midnight.css">Midnight — Tuareg Amazigh</option>
        <option value="">Default CSS</option>
      </select>
      <button type="button" class="btn" id="btnToggleAll">Toggle All Panels</button>
      <a class="btn" href="/culture-reform">Culture Reform</a>
    </div>
    <span class="hint">Tap any HUD button inside the screen to test it live (+20% expanded mobile buttons).</span>
  </header>
  <main class="viewport-stage">
    <div id="deviceFrame" class="device-frame" style="width: 390px; height: min(844px, calc(100vh - 86px));">
      <iframe id="hudFrame" src="/mobile-hud-frame?theme=pixelstates" title="Interactive Mobile HUD Preview"></iframe>
    </div>
  </main>
  <script>
    const frameBox = document.getElementById('deviceFrame');
    const iframe = document.getElementById('hudFrame');
    const presetBtns = Array.from(document.querySelectorAll('[data-w],[data-full]'));
    const toggleAllBtn = document.getElementById('btnToggleAll');
    const mobileThemeSelect = document.getElementById('mobileThemeSelect');
    let allOpen = false;

    function applySize(btn) {
      presetBtns.forEach((b) => b.classList.toggle('active', b === btn));
      if (btn.dataset.full === '1') {
        frameBox.classList.add('is-full');
        return;
      }
      frameBox.classList.remove('is-full');
      const w = Number(btn.dataset.w);
      const h = Number(btn.dataset.h);
      const maxH = Math.max(360, window.innerHeight - 86);
      const maxW = Math.max(320, window.innerWidth - 28);
      frameBox.style.width = Math.min(w, maxW) + 'px';
      frameBox.style.height = Math.min(h, maxH) + 'px';
    }

    presetBtns.forEach((btn) => {
      btn.addEventListener('click', () => applySize(btn));
    });

    toggleAllBtn.addEventListener('click', () => {
      allOpen = !allOpen;
      toggleAllBtn.classList.toggle('active', allOpen);
      if (iframe.contentWindow) {
        iframe.contentWindow.postMessage({ type: 'toggle-all', open: allOpen }, '*');
      }
    });

    mobileThemeSelect.addEventListener('change', () => {
      if (iframe.contentWindow) {
        iframe.contentWindow.postMessage({ type: 'set-theme', href: mobileThemeSelect.value }, '*');
      }
    });

    window.addEventListener('resize', () => {
      const active = presetBtns.find((b) => b.classList.contains('active'));
      if (active) applySize(active);
    });
  </script>
</body>
</html>`;

const mobileHudFrameHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Mobile HUD Live Canvas</title>
  <link rel="stylesheet" href="/src/styles/default.css" />
  <link id="hudThemeLink" rel="stylesheet" href="/src/styles/theme-pixelstates.css" />
  <style>
    body {
      margin: 0;
      width: 100vw;
      height: 100vh;
      overflow: hidden;
      background-color: #9ec5e8;
      background-image:
        linear-gradient(rgba(15, 23, 42, 0.08), rgba(15, 23, 42, 0.08)),
        url('/assets/aistudio/bannerlord_calradia_labeled_8ae136ac.png');
      background-size: cover;
      background-position: center;
      user-select: none;
    }
    .preview-modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.45);
      z-index: 40;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 12px;
    }
    .preview-modal-backdrop.open {
      display: flex;
    }
    .preview-modal-window {
      position: relative;
      width: min(360px, 100%);
      max-height: 75vh;
      display: flex;
      flex-direction: column;
      background: #f8fafc;
      color: #0f172a;
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      overflow: hidden;
      box-shadow: 0 20px 45px rgba(15, 23, 42, 0.4);
    }
    .preview-modal-body {
      padding: 14px;
      font-size: 13px;
      line-height: 1.5;
    }
    .preview-modal-body p {
      margin: 0 0 8px;
    }
  </style>
</head>
<body>
  <!-- Top-left HUD -->
  <div id="menubutton" class="actionbuttons" role="button" tabindex="0" aria-label="Toggle Quick Menu" title="Quick Menu">
    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z"/></svg>
  </div>
  <button type="button" id="quickcanvas" class="actionbuttons quickaccess-button quickaccess-standalone" aria-label="Canvas Selection" title="Canvas Selection">
    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h18v18H3V3zm2 2v14h14V5H5z"/></svg>
  </button>
  <div class="currency-hud-anchor">
    <button type="button" id="currencybutton" class="actionbuttons currency-hud-btn" aria-label="Currency" title="Currency">
      <svg class="currency-coin-icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="#f59e0b" stroke="#fde68a" stroke-width="1.5"/></svg>
      <span class="currency-hud-amount">12,450</span>
    </button>
    <div id="currencyPopover" class="currency-popover" style="display:none">
      <div style="font-weight:700;margin-bottom:4px">Pixel Coins</div>
      <div style="font-size:12px;opacity:.85">Balance: 12,450 coins</div>
    </div>
  </div>

  <!-- QuickAccess column -->
  <div id="quickaccess-menu" class="quickaccess-buttons is-collapsed">
    <button type="button" id="quickuserarea" class="actionbuttons quickaccess-button" aria-label="User Area" title="User Area"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/></svg></button>
    <button type="button" id="quickfactions" class="actionbuttons quickaccess-button" aria-label="Factions" title="Factions"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3z"/></svg></button>
    <button type="button" id="quicktemplates" class="actionbuttons quickaccess-button" aria-label="Templates" title="Templates"><svg viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="16" height="6" rx="1"/><path d="M12 10v10"/></svg></button>
    <button type="button" id="quickinventorymarket" class="actionbuttons quickaccess-button" aria-label="Inventory" title="Inventory"><svg viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="6" width="16" height="14" rx="2"/></svg></button>
    <button type="button" id="quickfire" class="actionbuttons quickaccess-button" aria-label="Fire" title="Fire"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2c3 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/></svg></button>
    <button type="button" id="quicksettings" class="actionbuttons quickaccess-button" aria-label="Settings" title="Settings"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="5"/></svg></button>
    <button type="button" id="quickscreenshot" class="actionbuttons quickaccess-button" aria-label="Screenshot" title="Screenshot"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 20h14v-2H5v2zm7-18v10l4-4 1.4 1.4L12 15.8 6.6 9.4 8 8l4 4V2h0z"/></svg></button>
    <button type="button" id="quickhelp" class="actionbuttons quickaccess-button" aria-label="Help" title="Help"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="9"/></svg></button>
  </div>

  <!-- Top-right HUD -->
  <button type="button" id="quickglobe" class="actionbuttons quickaccess-button quickaccess-standalone" aria-label="Globe View" title="Globe View">
    <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="9"/></svg>
  </button>
  <button type="button" class="pixel-rank-counter has-globe" aria-label="Pixel rank" title="Pixel Rank">
    <svg viewBox="0 0 24 24" width="24" height="24"><polygon points="12,2 15,9 22,9 16,14 18,21 12,17 6,21 8,14 2,9 9,9" fill="#f59e0b"/></svg>
    <span class="pixel-rank-progress-track">
      <span class="pixel-rank-progress-fill" style="width:64%"></span>
      <span class="pixel-rank-progress-label">64% · 6.4k / 10.0k</span>
      <span class="pixel-rank-progress-mobile-label">64%</span>
    </span>
  </button>
  <div class="void-timer"><strong>01:23:45</strong><span>left for void</span></div>

  <!-- Top-center status -->
  <div class="cooldownbox show">4.2</div>
  <div id="notifyBox" class="notifybox">Copied!</div>

  <!-- Bottom-left stack -->
  <div id="coorBox" class="coorbox" role="button" tabindex="0" title="Click to copy coordinates">(-1234, -5678)</div>
  <div class="onlinebox"><span>42</span> <span>12.4k</span></div>
  <div id="pencilbutton" class="actionbuttons" role="button" tabindex="0" aria-label="Toggle Movement Controls" title="Pixel / Movement Controls">
    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25z"/></svg>
  </div>
  <div id="mvmctrls" style="display:none">
    <div class="actionbuttons" id="forwardbtn" role="button" tabindex="0">▲</div>
    <div class="actionbuttons" id="backwardbtn" role="button" tabindex="0">▼</div>
    <div class="actionbuttons" id="leftbtn" role="button" tabindex="0">◀</div>
    <div class="actionbuttons" id="rightbtn" role="button" tabindex="0">▶</div>
    <div class="actionbuttons" id="upbtn" role="button" tabindex="0">−</div>
    <div class="actionbuttons" id="downbtn" role="button" tabindex="0">+</div>
  </div>

  <!-- Bottom-center music dock -->
  <aside class="music-dock minimized provider-youtube" aria-label="Active Music Player">
    <div class="music-dock-meta"><span class="music-dock-badge">Music</span><span class="music-dock-title">Bannerlord Theme</span></div>
    <div class="music-dock-controls">
      <button type="button" class="music-dock-btn" aria-label="Previous"><svg viewBox="0 0 16 16" fill="currentColor"><rect x="2" y="3" width="2" height="10"/><path d="M13 3L5 8l8 5z"/></svg></button>
      <button type="button" id="musicPlayBtn" class="music-dock-btn primary playing" aria-label="Pause"><svg viewBox="0 0 16 16" fill="currentColor"><rect x="3.5" y="3" width="3" height="10"/><rect x="9.5" y="3" width="3" height="10"/></svg></button>
      <button type="button" class="music-dock-btn" aria-label="Next"><svg viewBox="0 0 16 16" fill="currentColor"><rect x="12" y="3" width="2" height="10"/><path d="M3 3l8 5-8 5z"/></svg></button>
    </div>
  </aside>

  <!-- Bottom-right 2x2 action cluster -->
  <div id="palselbutton" class="actionbuttons" role="button" tabindex="0" aria-label="Toggle Palette" title="Palette" style="background:#e50000;color:#fff">
    <svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="9"/></svg>
  </div>
  <div id="chatbutton" class="actionbuttons" role="button" tabindex="0" aria-label="Open Chat" title="Chat">
    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/></svg>
  </div>
  <button id="brushbutton" class="actionbuttons" type="button" aria-label="Cycle Brush Size" title="Brush Size">
    <span id="brushLabel" class="brushbutton-icon">13x13</span>
  </button>
  <button type="button" id="coordBtn" class="actionbuttons faction-coordination-button" aria-label="Faction Coordination" title="Faction Coordination">
    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25z"/></svg>
  </button>

  <!-- Expandable Faction Coordination Toolbar -->
  <div id="coordToolbar" class="faction-coordination-toolbar" style="display:none">
    <button type="button" class="faction-coordination-tool active">Draw</button>
    <button type="button" class="faction-coordination-tool">Arrow</button>
    <button type="button" class="faction-coordination-tool">Erase</button>
    <button type="button" class="faction-coordination-swatch active" style="background:#ef4444" aria-label="Red"></button>
    <button type="button" class="faction-coordination-swatch" style="background:#3b82f6" aria-label="Blue"></button>
    <button type="button" class="faction-coordination-swatch" style="background:#22c55e" aria-label="Green"></button>
    <button type="button" class="faction-coordination-swatch" style="background:#facc15" aria-label="Yellow"></button>
  </div>

  <!-- Expandable Color Palette -->
  <div id="palettebox" style="display:none"></div>

  <!-- Sample Mobile Window (shows enlarged 36px topbar buttons) -->
  <div id="sampleModal" class="preview-modal-backdrop" role="dialog" aria-modal="true" aria-label="Sample Window">
    <div class="preview-modal-window">
      <div class="win-topbar">
        <div id="sampleModalTitle" class="win-title">Canvas Selection</div>
        <button type="button" class="win-topbtn" id="closeModalBtn" aria-label="Close">✕</button>
      </div>
      <div class="preview-modal-body">
        <p>Mobile HUD buttons are expanded by +20% (40×40px on phones, 36×36px on narrow screens) with zero overlap.</p>
        <p style="opacity:.75;margin:0">Tap the ✕ button above or outside this dialog to close.</p>
      </div>
    </div>
  </div>

  <script type="module">
    import { computePaletteLayout, computeMusicDockLeft } from '/src/utils/hudVisibility.js';

    const COLORS = [
      '#ffffff','#e4e4e4','#c4c4c4','#888888','#4e4e4e','#000000','#f4b3ae','#ffa7d1',
      '#ff54b2','#ff6565','#e50000','#9a0000','#fea460','#e59500','#a06a42','#604028',
      '#f5dfb0','#fff889','#e5d900','#94e044','#02be01','#688338','#006513','#cae3ff',
      '#00d3dd','#0083c7','#0000ea','#191973','#cf6ee4','#820080','#cae3ff',
    ];
    const BRUSHES = ['1x1', '3x3', '5x5', '9x9', '13x13'];

    const menuBtn = document.getElementById('menubutton');
    const quickMenu = document.getElementById('quickaccess-menu');
    const palBtn = document.getElementById('palselbutton');
    const paletteEl = document.getElementById('palettebox');
    const pencilBtn = document.getElementById('pencilbutton');
    const mvmEl = document.getElementById('mvmctrls');
    const brushBtn = document.getElementById('brushbutton');
    const brushLabel = document.getElementById('brushLabel');
    const coordBtn = document.getElementById('coordBtn');
    const coordToolbar = document.getElementById('coordToolbar');
    const currencyBtn = document.getElementById('currencybutton');
    const currencyPopover = document.getElementById('currencyPopover');
    const coorBox = document.getElementById('coorBox');
    const notifyBox = document.getElementById('notifyBox');
    const musicPlayBtn = document.getElementById('musicPlayBtn');
    const sampleModal = document.getElementById('sampleModal');
    const sampleModalTitle = document.getElementById('sampleModalTitle');
    const closeModalBtn = document.getElementById('closeModalBtn');

    let paletteOpen = false;
    let coordOpen = false;
    let mvmOpen = false;
    let brushIdx = BRUSHES.length - 1;
    let notifyTimer = null;

    function showToast(msg) {
      notifyBox.textContent = msg;
      notifyBox.classList.add('show');
      clearTimeout(notifyTimer);
      notifyTimer = setTimeout(() => notifyBox.classList.remove('show'), 1400);
    }

    function openModal(title) {
      sampleModalTitle.textContent = title;
      sampleModal.classList.add('open');
    }

    function renderPalette() {
      if (!paletteOpen) {
        paletteEl.style.display = 'none';
        return;
      }
      const layout = computePaletteLayout(
        { width: window.innerWidth, height: window.innerHeight },
        COLORS.length,
        false,
      );
      paletteEl.style.display = 'flex';
      paletteEl.style.flexWrap = 'wrap';
      paletteEl.style.flexDirection = layout.flexDirection;
      paletteEl.style.width = layout.width + 'px';
      paletteEl.style.height = layout.height + 'px';
      paletteEl.innerHTML = '';
      for (const color of COLORS) {
        const swatch = document.createElement('span');
        swatch.style.display = 'block';
        swatch.style.width = layout.spanSize + 'px';
        swatch.style.height = layout.spanSize + 'px';
        swatch.style.backgroundColor = color;
        swatch.style.cursor = 'pointer';
        swatch.addEventListener('click', () => {
          palBtn.style.background = color;
          showToast('Selected ' + color);
        });
        paletteEl.appendChild(swatch);
      }
    }

    function syncLayout() {
      const dockEl = document.querySelector('.music-dock');
      const left = computeMusicDockLeft({
        coorRight: coorBox.getBoundingClientRect().right,
        viewportWidth: window.innerWidth,
      });
      dockEl.style.left = left + 'px';
      renderPalette();
    }

    menuBtn.addEventListener('click', () => {
      const collapsed = quickMenu.classList.toggle('is-collapsed');
      menuBtn.classList.toggle('pressed', !collapsed);
    });

    palBtn.addEventListener('click', () => {
      paletteOpen = !paletteOpen;
      if (paletteOpen && coordOpen) {
        coordOpen = false;
        coordToolbar.classList.remove('expanded');
        coordToolbar.style.display = 'none';
        coordBtn.classList.remove('active');
      }
      renderPalette();
    });

    coordBtn.addEventListener('click', () => {
      coordOpen = !coordOpen;
      if (coordOpen && paletteOpen) {
        paletteOpen = false;
        renderPalette();
      }
      coordBtn.classList.toggle('active', coordOpen);
      coordToolbar.classList.toggle('expanded', coordOpen);
      coordToolbar.style.display = coordOpen ? 'flex' : 'none';
    });

    pencilBtn.addEventListener('click', () => {
      mvmOpen = !mvmOpen;
      mvmEl.style.display = mvmOpen ? 'block' : 'none';
      mvmEl.classList.toggle('show', mvmOpen);
      pencilBtn.classList.toggle('is-lifted', mvmOpen);
      pencilBtn.classList.toggle('ppencil', mvmOpen);
      pencilBtn.classList.toggle('pressed', mvmOpen);
    });

    brushBtn.addEventListener('click', () => {
      brushIdx = (brushIdx + 1) % BRUSHES.length;
      brushLabel.textContent = BRUSHES[brushIdx];
      showToast('Brush: ' + BRUSHES[brushIdx]);
    });

    currencyBtn.addEventListener('click', () => {
      const show = currencyPopover.style.display === 'none';
      currencyPopover.style.display = show ? 'block' : 'none';
    });

    coorBox.addEventListener('click', () => showToast('Copied!'));

    musicPlayBtn.addEventListener('click', () => {
      const playing = musicPlayBtn.classList.toggle('playing');
      showToast(playing ? 'Playing music' : 'Paused');
    });

    document.getElementById('quickcanvas').addEventListener('click', () => openModal('Canvas Selection'));
    document.getElementById('chatbutton').addEventListener('click', () => openModal('Chat'));
    document.getElementById('quickglobe').addEventListener('click', () => showToast('3D Globe View'));
    document.querySelectorAll('#quickaccess-menu .quickaccess-button').forEach((btn) => {
      btn.addEventListener('click', () => openModal(btn.getAttribute('aria-label') || 'Window'));
    });

    closeModalBtn.addEventListener('click', () => sampleModal.classList.remove('open'));
    sampleModal.addEventListener('click', (e) => {
      if (e.target === sampleModal) sampleModal.classList.remove('open');
    });

    const hudThemeLink = document.getElementById('hudThemeLink');
    const urlTheme = new URLSearchParams(window.location.search).get('theme');
    if (urlTheme === 'default') {
      hudThemeLink.href = '';
    } else if (urlTheme) {
      hudThemeLink.href = '/src/styles/theme-' + urlTheme + '.css';
    }

    window.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'set-theme') {
        hudThemeLink.href = event.data.href || '';
      }
      if (event.data && event.data.type === 'toggle-all') {
        const open = Boolean(event.data.open);
        quickMenu.classList.toggle('is-collapsed', !open);
        menuBtn.classList.toggle('pressed', open);
        mvmOpen = open;
        mvmEl.style.display = open ? 'block' : 'none';
        mvmEl.classList.toggle('show', open);
        pencilBtn.classList.toggle('is-lifted', open);
        pencilBtn.classList.toggle('ppencil', open);
        pencilBtn.classList.toggle('pressed', open);
        paletteOpen = open;
        coordOpen = false;
        coordBtn.classList.remove('active');
        coordToolbar.classList.remove('expanded');
        coordToolbar.style.display = 'none';
        renderPalette();
      }
    });

    syncLayout();
    window.addEventListener('resize', syncLayout);
  </script>
</body>
</html>`;

const christmasVipHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PixelStates Christmas VIP Wholesale Bundles</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: radial-gradient(circle at top, #172554 0%, #0b1120 55%, #070b14 100%);
      color: #f1f5f9;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 20px;
      background: rgba(11, 17, 32, 0.92);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid rgba(148, 163, 184, 0.18);
    }
    .brand {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .brand h1 {
      margin: 0;
      font-size: 18px;
      font-weight: 800;
      letter-spacing: -0.01em;
      color: #fef3c7;
    }
    .brand p {
      margin: 0;
      font-size: 12.5px;
      color: #94a3b8;
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .btn {
      appearance: none;
      background: #1e293b;
      color: #f8fafc;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 7px 12px;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      transition: background 140ms ease, border-color 140ms ease, transform 100ms ease;
    }
    .btn:hover { background: #273549; border-color: #475569; }
    .btn.active {
      background: #dc2626;
      border-color: #f87171;
      color: #fff;
    }
    .btn.download {
      background: #15803d;
      border-color: #22c55e;
      color: #fff;
      flex: 1 1 auto;
    }
    .btn.download:hover { background: #16a34a; }
    .btn.secondary {
      background: #1e293b;
      border-color: #334155;
      color: #cbd5e1;
    }
    .btn.style-active {
      background: #2563eb;
      border-color: #60a5fa;
      color: #fff;
    }
    .grid {
      max-width: 1400px;
      margin: 0 auto;
      padding: 22px 20px 44px;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
      gap: 18px;
    }
    .section-heading {
      max-width: 1400px;
      margin: 22px auto 0;
      padding: 0 20px;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
    }
    .section-heading h2 {
      margin: 0;
      font-size: 16px;
      font-weight: 800;
      color: #fef3c7;
    }
    .section-heading span {
      font-size: 12px;
      color: #94a3b8;
    }
    .card {
      background: rgba(15, 23, 42, 0.88);
      border: 1px solid rgba(148, 163, 184, 0.2);
      border-radius: 14px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      box-shadow: 0 14px 32px rgba(2, 6, 23, 0.45);
      transition: transform 140ms ease, border-color 140ms ease;
    }
    .card:hover {
      transform: translateY(-2px);
      border-color: rgba(251, 191, 36, 0.55);
    }
    .thumb-wrap {
      position: relative;
      width: 100%;
      aspect-ratio: 1 / 1;
      background: #020617;
      cursor: zoom-in;
      overflow: hidden;
    }
    .thumb-wrap img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      image-rendering: pixelated;
    }
    .card-body {
      padding: 12px 14px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .card-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .card-title {
      margin: 0;
      font-size: 14px;
      font-weight: 700;
      color: #f8fafc;
    }
    .card-meta {
      font-size: 11.5px;
      color: #94a3b8;
      white-space: nowrap;
    }
    .card-actions {
      display: flex;
      gap: 8px;
    }
    .lightbox {
      position: fixed;
      inset: 0;
      z-index: 50;
      background: rgba(2, 6, 23, 0.86);
      backdrop-filter: blur(6px);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .lightbox.open { display: flex; }
    .lightbox-inner {
      max-width: min(760px, 94vw);
      max-height: 92vh;
      display: flex;
      flex-direction: column;
      gap: 10px;
      align-items: center;
    }
    .lightbox img {
      max-width: 100%;
      max-height: calc(92vh - 56px);
      border-radius: 12px;
      border: 2px solid rgba(251, 191, 36, 0.6);
      image-rendering: pixelated;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7);
    }
    .lightbox-bar {
      display: flex;
      align-items: center;
      gap: 10px;
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <h1>PixelStates Christmas VIP Bundle Thumbnails</h1>
      <p>Consistent 1024×1024 pixel art in 2 styles with exact crown counts (3+3 = 6, 2+2 = 4, 1+1 = 2).</p>
    </div>
    <div class="controls">
      <button type="button" id="btnStyleBoth" class="btn style-active">Both Styles</button>
      <button type="button" id="btnStyleScene" class="btn">Style 1: Festive Scene</button>
      <button type="button" id="btnStyleClean" class="btn">Style 2: Clean Emblem</button>
      <button type="button" id="btnModeThumb" class="btn active">Labeled</button>
      <button type="button" id="btnModeArt" class="btn">Art Only</button>
      <a class="btn secondary" href="/culture-reform">Culture Reform</a>
      <a class="btn secondary" href="/mobile-gui">Mobile GUI</a>
      <a class="btn secondary" href="/bannerlord">Bannerlord Map</a>
    </div>
  </header>

  <div id="galleryRoot"></div>

  <div id="lightbox" class="lightbox" role="dialog" aria-modal="true" aria-label="Thumbnail Full Preview">
    <div class="lightbox-inner">
      <img id="lightboxImg" src="" alt="" referrerpolicy="no-referrer" />
      <div class="lightbox-bar">
        <a id="lightboxDownload" class="btn download" href="#" download>Download Full 1024×1024 PNG</a>
        <button type="button" id="lightboxClose" class="btn">Close</button>
      </div>
    </div>
  </div>

  <script>
    const BUNDLES = [
      { slug: 'emperor_3plus3', title: '3+3 EmperorVIP Bundle', crowns: '6 Emperor Crowns' },
      { slug: 'emperor_2plus2', title: '2+2 EmperorVIP Bundle', crowns: '4 Emperor Crowns' },
      { slug: 'emperor_1plus1', title: '1+1 EmperorVIP Bundle', crowns: '2 Emperor Crowns' },
      { slug: 'emperor_king_2plus2', title: '2+2 EmperorVIP + KingVIP Bundle', crowns: '2 Emperor + 2 King' },
      { slug: 'emperor_king_1plus1', title: '1+1 EmperorVIP + KingVIP Bundle', crowns: '1 Emperor + 1 King' },
      { slug: 'king_1plus1', title: '1+1 KingVIP Bundle', crowns: '2 King Crowns' },
      { slug: 'king_prince_1plus1', title: '1+1 KingVIP + PrinceVIP Bundle', crowns: '1 King + 1 Prince' },
    ];

    const STYLE_META = [
      { key: 'scene', name: 'Style 1 — Festive Christmas Scene', desc: 'Snowy pines, aurora winter sky, holiday garland ledge, unified PixelStates globe & exact crown counts.' },
      { key: 'clean', name: 'Style 2 — Clean Emblem Card', desc: 'Minimalist dark-winter pixel grid, corner holly sprigs, tier-tinted halo & exact crown counts.' },
    ];

    let styleFilter = 'both';
    let variant = 'thumb';

    const root = document.getElementById('galleryRoot');
    const btnBoth = document.getElementById('btnStyleBoth');
    const btnScene = document.getElementById('btnStyleScene');
    const btnClean = document.getElementById('btnStyleClean');
    const btnThumb = document.getElementById('btnModeThumb');
    const btnArt = document.getElementById('btnModeArt');
    const lightbox = document.getElementById('lightbox');
    const lightboxImg = document.getElementById('lightboxImg');
    const lightboxDownload = document.getElementById('lightboxDownload');
    const lightboxClose = document.getElementById('lightboxClose');

    function imgUrl(styleKey, slug, v) {
      return '/assets/christmas_vip/' + styleKey + '_' + slug + '_' + v + '.png';
    }

    function openLightbox(styleKey, bundle) {
      const src = imgUrl(styleKey, bundle.slug, variant);
      lightboxImg.src = src;
      lightboxImg.alt = bundle.title;
      lightboxDownload.href = src;
      lightboxDownload.download = 'pixelstates_xmas_' + styleKey + '_' + bundle.slug + '_' + variant + '.png';
      lightbox.classList.add('open');
    }

    function render() {
      btnBoth.classList.toggle('style-active', styleFilter === 'both');
      btnScene.classList.toggle('style-active', styleFilter === 'scene');
      btnClean.classList.toggle('style-active', styleFilter === 'clean');
      btnThumb.classList.toggle('active', variant === 'thumb');
      btnArt.classList.toggle('active', variant === 'art');

      root.innerHTML = '';
      const activeStyles = styleFilter === 'both'
        ? STYLE_META
        : STYLE_META.filter((s) => s.key === styleFilter);

      for (const st of activeStyles) {
        const heading = document.createElement('div');
        heading.className = 'section-heading';
        heading.innerHTML = '<h2>' + st.name + '</h2><span>' + st.desc + '</span>';
        root.appendChild(heading);

        const grid = document.createElement('main');
        grid.className = 'grid';

        for (const b of BUNDLES) {
          const card = document.createElement('article');
          card.className = 'card';

          const wrap = document.createElement('div');
          wrap.className = 'thumb-wrap';
          wrap.addEventListener('click', () => openLightbox(st.key, b));

          const img = document.createElement('img');
          img.src = imgUrl(st.key, b.slug, variant);
          img.alt = b.title + ' (' + st.key + ')';
          img.loading = 'eager';
          img.referrerPolicy = 'no-referrer';
          wrap.appendChild(img);

          const body = document.createElement('div');
          body.className = 'card-body';

          const head = document.createElement('div');
          head.className = 'card-head';
          const h3 = document.createElement('h3');
          h3.className = 'card-title';
          h3.textContent = b.title;
          const meta = document.createElement('span');
          meta.className = 'card-meta';
          meta.textContent = b.crowns;
          head.append(h3, meta);

          const actions = document.createElement('div');
          actions.className = 'card-actions';

          const dlLabeled = document.createElement('a');
          dlLabeled.className = 'btn download';
          dlLabeled.href = imgUrl(st.key, b.slug, 'thumb');
          dlLabeled.download = 'pixelstates_xmas_' + st.key + '_' + b.slug + '_thumb.png';
          dlLabeled.textContent = 'Download Labeled';

          const dlArt = document.createElement('a');
          dlArt.className = 'btn secondary';
          dlArt.href = imgUrl(st.key, b.slug, 'art');
          dlArt.download = 'pixelstates_xmas_' + st.key + '_' + b.slug + '_art.png';
          dlArt.textContent = 'Art Only';

          actions.append(dlLabeled, dlArt);
          body.append(head, actions);
          card.append(wrap, body);
          grid.appendChild(card);
        }

        root.appendChild(grid);
      }
    }

    btnBoth.addEventListener('click', () => { styleFilter = 'both'; render(); });
    btnScene.addEventListener('click', () => { styleFilter = 'scene'; render(); });
    btnClean.addEventListener('click', () => { styleFilter = 'clean'; render(); });
    btnThumb.addEventListener('click', () => { variant = 'thumb'; render(); });
    btnArt.addEventListener('click', () => { variant = 'art'; render(); });
    lightboxClose.addEventListener('click', () => lightbox.classList.remove('open'));
    lightbox.addEventListener('click', (e) => {
      if (e.target === lightbox) lightbox.classList.remove('open');
    });

    render();
  </script>
</body>
</html>`;

const cultureReformHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>Faction Culture &amp; Ideology Reform — PixelStates</title>
  <link rel="stylesheet" href="/src/styles/default.css" />
  <link id="themeCss" rel="stylesheet" href="" />
  <style>
    html, body {
      margin: 0;
      width: 100%;
      min-height: 100%;
      background: #0b1120;
      color: #e2e8f0;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .preview-bg-bar {
      position: fixed;
      top: 10px;
      left: 10px;
      right: 10px;
      z-index: 1;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      border-radius: 10px;
      background: rgba(15, 23, 42, 0.92);
      border: 1px solid rgba(148, 163, 184, 0.25);
    }
    .preview-bg-bar a,
    .preview-bg-bar button {
      appearance: none;
      background: #1e293b;
      color: #e2e8f0;
      border: 1px solid #334155;
      border-radius: 7px;
      padding: 6px 11px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
    }
    .preview-bg-bar button.is-active {
      background: #2563eb;
      border-color: #60a5fa;
      color: #fff;
    }
    .preview-status-toast {
      position: fixed;
      top: 64px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 10600;
      padding: 10px 16px;
      border-radius: 10px;
      background: #065f46;
      border: 1px solid #34d399;
      color: #ecfdf5;
      font-size: 13px;
      font-weight: 600;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
      display: none;
    }
    .preview-status-toast.show { display: block; }
  </style>
</head>
<body>
  <div class="preview-bg-bar">
    <button type="button" id="btnReopen">Open Reform Modal</button>
    <button type="button" class="theme-btn is-active" data-theme="">Default CSS</button>
    <button type="button" class="theme-btn" data-theme="/src/styles/theme-light-round.css">Light Round Theme</button>
    <button type="button" class="theme-btn" data-theme="/src/styles/theme-midnight.css">Midnight Theme</button>
    <a href="/christmas-vip">Christmas VIP</a>
    <a href="/mobile-gui">Mobile GUI</a>
    <a href="/bannerlord">Bannerlord Map</a>
  </div>
  <div id="statusToast" class="preview-status-toast" role="status"></div>
  <div id="modalRoot"></div>

  <script type="module">
    import {
      DEFAULT_DEMOCRACY_TERM_DAYS,
      FACTION_CULTURES,
      FACTION_GOVERNMENTS,
      FACTION_IDEOLOGIES,
      MAX_DEMOCRACY_TERM_DAYS,
      MIN_DEMOCRACY_TERM_DAYS,
      clampElectionTermDays,
      evaluateIdeologyChangeRequest,
      getAllowedGovernmentsForIdeology,
      getCultureById,
      getCultureThemeStyle,
      getDefaultGovernmentForIdeology,
      getDefaultSubIdeologyFor,
      getGovernmentById,
      getIdeologyById,
      getSubIdeologyById,
    } from '/src/utils/factionGovernance.js';

    const EMBLEM_SVG = {
      fleur_crown: '<path d="M12 3c1.6 2.2 2.4 4.2 2.4 6.2 0 1.3-.5 2.4-1.3 3.2h3.4c.3-1.4 1.3-2.5 2.7-2.8-.1 2.2-.9 4-2.5 5H14v2.6h2.4v2H7.6v-2H10v-2.6H7.3c-1.6-1-2.4-2.8-2.5-5 1.4.3 2.4 1.4 2.7 2.8h3.4c-.8-.8-1.3-1.9-1.3-3.2C9.6 7.2 10.4 5.2 12 3Z"/><rect x="6.5" y="19.5" width="11" height="1.8" rx="0.9"/>',
      crowned_lion: '<path d="M5 8.5 7.8 11 12 6l4.2 5L19 8.5l-1.2 6.8H6.2L5 8.5Z"/><path d="M6.5 16.5h11v2.2c0 1.4-2.5 2.8-5.5 2.8s-5.5-1.4-5.5-2.8v-2.2Z"/><circle cx="12" cy="4.2" r="1.3"/>',
      apostolic_cross: '<path d="M11 3h2v3h3.2v2H13v2.5h4.5v2H13V19h2.5v2h-7v-2H11v-6.5H6.5v-2H11V8H7.8V6H11V3Z"/>',
      imperial_eagle: '<path d="M12 4.5 13.8 7h4.9l-2.6 3 2.1 2.2-4 .5L12 19.5l-2.2-6.8-4-.5 2.1-2.2-2.6-3h4.9L12 4.5Z"/>',
      double_eagle: '<path d="M8.5 5.2 10.6 7l1.4-1.8L13.4 7l2.1-1.8L17 8.4l3 .8-2.8 3.2 1.6 2.4-4.2-.2L12 20l-2.6-5.4-4.2.2 1.6-2.4L4 9.2l3-.8 1.5-3.2Z"/>',
      sol_de_mayo: '<circle cx="12" cy="12" r="4.2"/>',
      slavic_star: '<path d="M12 2.5 14.3 8l5.7.6-4.3 3.8 1.3 5.6L12 15l-5 3 1.3-5.6L4 8.6 9.7 8 12 2.5Z"/>',
      crescent_star: '<path d="M13.5 4.2a7.8 7.8 0 1 0 5.6 13.2 6.2 6.2 0 1 1-5.6-13.2Z"/>',
      ottoman_crescent: '<path d="M11.6 3.8a8.2 8.2 0 1 0 6.8 12.8 6.4 6.4 0 1 1-6.8-12.8Z"/>',
      persian_sun: '<path d="M12 4.2c3.8 0 6.8 3 6.8 6.8H5.2c0-3.8 3-6.8 6.8-6.8Z"/><path d="M4 13.5h16v2.2c0 2.5-3.6 4.5-8 4.5s-8-2-8-4.5v-2.2Z"/>',
      steppe_tamga: '<path d="M12 3.2 18.5 9.8 15.8 12.4 13.2 9.8V20.5h-2.4V9.8L8.2 12.4 5.5 9.8 12 3.2Z"/>',
      jade_dragon: '<path d="M12 3.2a8.8 8.8 0 1 0 0 17.6 8.8 8.8 0 0 0 0-17.6Zm0 3a5.8 5.8 0 1 1 0 11.6 5.8 5.8 0 0 1 0-11.6Z"/>',
      rising_mon: '<circle cx="12" cy="12" r="4.6"/><circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3.4 2.4"/>',
      dharma_chakra: '<circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.2"/>',
      sun_feather: '<path d="M12 3c3.2 2.6 5 6.3 5 10.6 0 2.1-.6 3.9-1.7 5.2L13 16.5V21h-2v-4.5l-2.3 2.3C7.6 17.5 7 15.7 7 13.6 7 9.3 8.8 5.6 12 3Z"/>',
      armenian_eternity: '<circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="2.2"/>',
      crown: '<path d="M3.5 8.5 7.5 12 12 5.5 16.5 12l4-3.5L19 17.5H5L3.5 8.5Z"/><rect x="5" y="18.8" width="14" height="2" rx="1"/>',
      olive_sun: '<path d="M12 3.2 19 7v2H5V7l7-3.8Z"/><rect x="4.5" y="18.2" width="15" height="2.2" rx="0.8"/>',
      gear_wheat: '<path d="M12 3.2 13.8 8l5.1.3-3.9 3.2 1.3 4.9L12 13.8l-4.3 2.6L9 11.5 5.1 8.3 10.2 8 12 3.2Z"/>',
      rose_gear: '<circle cx="12" cy="11.5" r="5.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="3.2 2"/><circle cx="12" cy="11.5" r="2.6"/>',
      circle_a: '<circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 5.2 17 18.2h-2.3l-1-2.8h-3.4l-1 2.8H7L12 5.2Z"/>',
      iron_bastion: '<path d="M5.5 4.5h13v9.2c0 3.7-2.8 6.4-6.5 7.5-3.7-1.1-6.5-3.8-6.5-7.5V4.5Z" fill="none" stroke="currentColor" stroke-width="2.1"/>',
    };

    function emblem(id, size, color) {
      const inner = EMBLEM_SVG[id] || EMBLEM_SVG.crown;
      return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="' + color + '" style="color:' + color + ';flex-shrink:0" aria-hidden="true">' + inner + '</svg>';
    }

    function styleStr(obj) {
      return Object.entries(obj).map(([k, v]) => k + ':' + v).join(';');
    }

    const faction = {
      culture: 'european',
      ideology: 'monarchism',
      subIdeology: 'feudal_monarchy',
      governmentType: 'monarchy',
      electionTermDays: DEFAULT_DEMOCRACY_TERM_DAYS,
      ideologyChangeCount: 0,
    };

    const state = {
      open: true,
      activeTab: 'culture',
      cultureId: faction.culture,
      ideologyId: faction.ideology,
      subIdeologyId: faction.subIdeology,
      governmentType: faction.governmentType,
      electionTermDays: faction.electionTermDays,
      error: '',
    };

    const root = document.getElementById('modalRoot');
    const toast = document.getElementById('statusToast');
    const themeLink = document.getElementById('themeCss');

    function showToast(msg) {
      toast.textContent = msg;
      toast.classList.add('show');
      setTimeout(() => toast.classList.remove('show'), 2600);
    }

    document.querySelectorAll('.theme-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.theme-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
        themeLink.href = btn.dataset.theme || '';
      });
    });

    document.getElementById('btnReopen').addEventListener('click', () => {
      state.open = true;
      render();
    });

    function render() {
      if (!state.open) {
        root.innerHTML = '';
        return;
      }
      const currentCulture = getCultureById(faction.culture);
      const currentIdeology = getIdeologyById(faction.ideology);
      const currentSubIdeology = getSubIdeologyById(currentIdeology.id, faction.subIdeology)
        || getDefaultSubIdeologyFor(currentIdeology.id, currentCulture.id);
      const currentGovernment = getGovernmentById(faction.governmentType);

      const selectedCulture = getCultureById(state.cultureId);
      const selectedIdeology = getIdeologyById(state.ideologyId);
      const selectedSubIdeology = getSubIdeologyById(selectedIdeology.id, state.subIdeologyId);
      const allowedGovernments = getAllowedGovernmentsForIdeology(selectedIdeology.id);
      const selectedGovernment = getGovernmentById(state.governmentType);

      const hasChanges = (
        selectedCulture.id !== currentCulture.id
        || selectedIdeology.id !== currentIdeology.id
        || (selectedSubIdeology?.id || '') !== currentSubIdeology.id
        || selectedGovernment.id !== currentGovernment.id
      );

      const showingCultureHero = state.activeTab === 'culture';
      const heroPortraitUrl = showingCultureHero ? selectedCulture.portraitUrl : selectedIdeology.portraitUrl;
      const heroPortraitPosition = showingCultureHero ? (selectedCulture.portraitPosition || '50% 18%') : (selectedIdeology.portraitPosition || '50% 18%');
      const heroEmblemId = showingCultureHero ? selectedCulture.emblemId : selectedIdeology.emblemId;
      const heroAccent = showingCultureHero ? (selectedCulture.theme.gold || selectedCulture.theme.accent) : selectedIdeology.accent;
      const heroEyebrow = showingCultureHero ? 'Culture Heritage' : 'One-Time Reform';
      const heroTitle = showingCultureHero ? selectedCulture.name : selectedIdeology.name;
      const heroTagline = showingCultureHero ? selectedCulture.tagline : selectedIdeology.tagline;

      const cultureCardsHtml = FACTION_CULTURES.map((culture) => {
        const isSelected = culture.id === selectedCulture.id;
        const isCurrent = culture.id === currentCulture.id;
        return '<button type="button" role="radio" aria-checked="' + isSelected + '" data-culture="' + culture.id + '" class="fc-picker-card fc-culture-card' + (isSelected ? ' is-selected' : '') + '" style="' + styleStr(getCultureThemeStyle(culture.id)) + '">'
          + '<div class="fc-picker-thumb">'
          + '<img src="' + culture.portraitUrl + '" alt="" style="object-position:' + (culture.portraitPosition || '50% 18%') + '" />'
          + '<div class="fc-picker-thumb-scrim" aria-hidden="true"></div>'
          + (isCurrent ? '<span class="fc-default-tag fc-picker-thumb-tag">Current</span>' : '')
          + '<span class="fc-picker-thumb-emblem">' + emblem(culture.emblemId, 16, culture.theme.gold || culture.theme.accent) + '</span>'
          + '</div>'
          + '<div class="fc-picker-card-copy"><strong>' + (culture.shortLabel || culture.name) + '</strong><small>' + (isCurrent ? 'Current culture' : culture.roles.owner) + '</small></div>'
          + '</button>';
      }).join('');

      const ideologyCardsHtml = FACTION_IDEOLOGIES.map((ideology) => {
        const isSelected = ideology.id === selectedIdeology.id;
        const isCurrent = ideology.id === currentIdeology.id;
        return '<button type="button" role="radio" aria-checked="' + isSelected + '" data-ideology="' + ideology.id + '" class="fc-picker-card fc-ideology-card' + (isSelected ? ' is-selected' : '') + '" style="--fc-card-accent:' + ideology.accent + '">'
          + '<div class="fc-picker-thumb fc-picker-thumb-tall">'
          + '<img src="' + ideology.portraitUrl + '" alt="" style="object-position:' + (ideology.portraitPosition || '50% 18%') + '" />'
          + '<div class="fc-picker-thumb-scrim" aria-hidden="true"></div>'
          + (isCurrent ? '<span class="fc-default-tag fc-picker-thumb-tag">Current</span>' : '')
          + '<span class="fc-picker-thumb-emblem" style="border-color:' + ideology.accent + '">' + emblem(ideology.emblemId, 18, ideology.accent) + '</span>'
          + '</div>'
          + '<div class="fc-picker-card-copy"><strong>' + ideology.name + '</strong><small>' + ideology.subIdeologies.length + ' branches</small><p>' + ideology.tagline + '</p></div>'
          + '</button>';
      }).join('');

      const subIdeologyHtml = selectedIdeology.subIdeologies.map((sub) => {
        const isActive = sub.id === state.subIdeologyId;
        return '<button type="button" role="radio" aria-checked="' + isActive + '" data-sub="' + sub.id + '" class="fc-subideology-option' + (isActive ? ' is-selected' : '') + '">'
          + '<span class="fc-subideology-option-row"><span class="fc-subideology-option-name">' + sub.name + '</span>'
          + (sub.isLiberal ? '<span class="fc-subideology-tag">45/d NAP</span>' : '')
          + '</span></button>';
      }).join('');

      const govHtml = FACTION_GOVERNMENTS.map((gov) => {
        const isAllowed = allowedGovernments.includes(gov.id);
        const isSelected = gov.id === state.governmentType;
        return '<button type="button" role="radio" aria-checked="' + isSelected + '" ' + (!isAllowed ? 'disabled ' : '') + 'data-gov="' + gov.id + '" class="fc-reform-gov-btn' + (isSelected ? ' is-selected' : '') + (!isAllowed ? ' is-locked' : '') + '">'
          + emblem(gov.emblemId, 15, isAllowed ? gov.accent : '#64748b')
          + '<span>' + gov.name + '</span></button>';
      }).join('');

      root.innerHTML = '<div class="fc-reform-overlay" role="dialog" aria-modal="true" aria-label="Reform Faction Culture & Ideology">'
        + '<div class="fc-reform-backdrop" id="backdrop" aria-hidden="true"></div>'
        + '<div class="fc-wizard fc-reform-modal" style="' + styleStr(getCultureThemeStyle(selectedCulture.id)) + '" data-faction-culture="' + selectedCulture.id + '">'
        + '<header class="fc-reform-top">'
        + '<div class="fc-reform-header">'
        + '<div class="fc-reform-header-copy"><span class="fc-wizard-eyebrow">One-Time Constitutional Reform</span><h3>Reform Faction Culture &amp; Ideology</h3>'
        + '<p>Current: <strong>' + currentCulture.name + '</strong> · <strong>' + currentIdeology.name + '</strong> (' + currentSubIdeology.name + ') · <strong>' + currentGovernment.name + '</strong></p></div>'
        + '<button type="button" id="btnClose" class="fc-reform-close-btn" aria-label="Close">✕</button>'
        + '</div>'
        + '<div class="fc-reform-warning" role="note"><strong>Permanent One-Time Action:</strong> Each faction can reform its culture, ideology, and government only once. Review both tabs before confirming — incompatible governments or tax caps adjust automatically.</div>'
        + '<div class="fc-reform-tab-bar" role="tablist" aria-label="Reform Sections">'
        + '<button type="button" role="tab" data-tab="culture" aria-selected="' + (state.activeTab === 'culture') + '" class="fc-reform-tab-btn' + (state.activeTab === 'culture' ? ' is-active' : '') + '">' + emblem(selectedCulture.emblemId, 16, selectedCulture.theme.gold || selectedCulture.theme.accent) + '<span>Culture</span><small>' + (selectedCulture.shortLabel || selectedCulture.name) + '</small></button>'
        + '<button type="button" role="tab" data-tab="ideology" aria-selected="' + (state.activeTab === 'ideology') + '" class="fc-reform-tab-btn' + (state.activeTab === 'ideology' ? ' is-active' : '') + '">' + emblem(selectedIdeology.emblemId, 16, selectedIdeology.accent) + '<span>Ideology &amp; Gov</span><small>' + selectedIdeology.name + '</small></button>'
        + '</div>'
        + '</header>'
        + '<div class="fc-reform-body">'
        + '<article class="fc-wizard-hero-card fc-reform-hero-card ' + (showingCultureHero ? 'is-culture-hero' : 'is-step-ideology') + '">'
        + '<div class="fc-reform-hero-top">'
        + '<div class="fc-wizard-portrait-frame"><img src="' + heroPortraitUrl + '" alt="' + heroTitle + '" class="fc-wizard-portrait-img" style="object-position:' + heroPortraitPosition + '" /><div class="fc-wizard-portrait-scrim" aria-hidden="true"></div><div class="fc-wizard-portrait-crest" style="border-color:' + heroAccent + '">' + emblem(heroEmblemId, 22, heroAccent) + '</div></div>'
        + '<div class="fc-wizard-hero-heading fc-reform-hero-heading"><span class="fc-wizard-eyebrow">' + heroEyebrow + '</span><h3 class="fc-wizard-system-title">' + heroTitle + '</h3><p class="fc-wizard-system-tagline">' + heroTagline + '</p></div>'
        + '</div>'
        + '<div class="fc-wizard-hero-body">'
        + (showingCultureHero
          ? '<div class="fc-wizard-detail-block">'
            + (selectedCulture.bannerUrl ? '<div class="fc-culture-heritage-banner"><img src="' + selectedCulture.bannerUrl + '" alt="' + selectedCulture.name + ' Heritage" class="fc-culture-heritage-banner-img" /></div>' : '')
            + '<div class="fc-wizard-meta-pair"><span class="fc-wizard-meta-label">Tier Progression</span><p class="fc-wizard-meta-value">' + selectedCulture.ranks.chiefdom + ' → ' + selectedCulture.ranks.princedom + ' → ' + selectedCulture.ranks.kingdom + ' → ' + selectedCulture.ranks.empire + '</p></div>'
            + '<div class="fc-wizard-meta-pair"><span class="fc-wizard-meta-label">Leadership &amp; Court Titles</span><p class="fc-wizard-meta-value">' + selectedCulture.roles.owner + ' · ' + selectedCulture.roles.leader + ' · ' + selectedCulture.roles.deputy + ' · ' + selectedCulture.roles.officer + ' · ' + selectedCulture.roles.member + '</p></div>'
            + '</div>'
          : '<div class="fc-wizard-detail-block fc-subideology-block">'
            + '<div class="fc-subideology-header"><span class="fc-wizard-meta-label">Sub-Ideology <em class="fc-required-mark">(Required)</em></span>'
            + (selectedSubIdeology ? '<span class="fc-subideology-selected-name">' + selectedSubIdeology.name + '</span>' : '<span class="fc-subideology-prompt">Select one branch</span>')
            + '</div><div class="fc-subideology-grid" role="radiogroup">' + subIdeologyHtml + '</div>'
            + (selectedSubIdeology?.description ? '<p class="fc-subideology-desc">' + selectedSubIdeology.description + '</p>' : '')
            + '</div>'
            + '<div class="fc-wizard-detail-block fc-reform-gov-block"><span class="fc-wizard-meta-label">Government Type</span><div class="fc-reform-gov-row" role="radiogroup">' + govHtml + '</div>'
            + (selectedGovernment.id === 'democracy'
              ? '<div class="fc-term-config"><div class="fc-term-config-head"><label for="fc-reform-term-slider" class="fc-wizard-meta-label">Election Term Length</label><strong>' + state.electionTermDays + ' days</strong></div>'
                + '<input id="fc-reform-term-slider" type="range" min="' + MIN_DEMOCRACY_TERM_DAYS + '" max="' + MAX_DEMOCRACY_TERM_DAYS + '" step="1" value="' + state.electionTermDays + '" />'
                + '<div class="fc-term-scale"><span>' + MIN_DEMOCRACY_TERM_DAYS + 'd</span><span>30d</span><span>' + MAX_DEMOCRACY_TERM_DAYS + 'd</span></div></div>'
              : '')
            + '</div>')
        + '</div></article>'
        + '<section class="fc-wizard-picker fc-reform-picker">'
        + (state.activeTab === 'culture'
          ? '<div class="fc-picker-head"><h4>Choose Faction Culture</h4><span>' + FACTION_CULTURES.length + ' cultures</span></div><div class="fc-culture-grid" role="radiogroup">' + cultureCardsHtml + '</div>'
          : '<div class="fc-picker-head"><h4>Choose New Ideology</h4><span>' + FACTION_IDEOLOGIES.length + ' ideologies</span></div><div class="fc-ideology-grid" role="radiogroup">' + ideologyCardsHtml + '</div>')
        + '</section>'
        + '</div>'
        + '<footer class="fc-reform-footer">'
        + (state.error ? '<div class="fc-wizard-error fc-reform-error" role="alert">' + state.error + '</div>' : '')
        + '<div class="fc-reform-footer-bar">'
        + '<div class="fc-reform-summary-strip"><span>Selected: <strong>' + selectedCulture.name + '</strong> · <strong>' + selectedIdeology.name + '</strong>' + (selectedSubIdeology ? ' (' + selectedSubIdeology.name + ')' : '') + ' · <strong>' + selectedGovernment.name + '</strong></span></div>'
        + '<div class="fc-reform-actions">'
        + '<button type="button" id="btnCancel" class="fc-wizard-btn-secondary">Cancel</button>'
        + '<button type="button" id="btnConfirm" class="fc-wizard-btn-confirm"' + (!hasChanges || !selectedSubIdeology ? ' disabled' : '') + '>Confirm One-Time Reform</button>'
        + '</div></div></footer>'
        + '</div></div>';

      root.querySelector('#backdrop')?.addEventListener('click', () => { state.open = false; render(); });
      root.querySelector('#btnClose')?.addEventListener('click', () => { state.open = false; render(); });
      root.querySelector('#btnCancel')?.addEventListener('click', () => { state.open = false; render(); });
      root.querySelectorAll('[data-tab]').forEach((el) => {
        el.addEventListener('click', () => { state.activeTab = el.dataset.tab; render(); });
      });
      root.querySelectorAll('[data-culture]').forEach((el) => {
        el.addEventListener('click', () => {
          const nextId = el.dataset.culture;
          if (state.ideologyId === 'monarchism') {
            const prevHinted = getDefaultSubIdeologyFor('monarchism', state.cultureId);
            if (!state.subIdeologyId || state.subIdeologyId === prevHinted.id) {
              state.subIdeologyId = getDefaultSubIdeologyFor('monarchism', nextId).id;
            }
          }
          state.cultureId = nextId;
          state.error = '';
          render();
        });
      });
      root.querySelectorAll('[data-ideology]').forEach((el) => {
        el.addEventListener('click', () => {
          const nextId = el.dataset.ideology;
          state.ideologyId = nextId;
          state.error = '';
          const nextAllowed = getAllowedGovernmentsForIdeology(nextId);
          if (!nextAllowed.includes(state.governmentType)) {
            state.governmentType = getDefaultGovernmentForIdeology(nextId);
          }
          if (!getSubIdeologyById(nextId, state.subIdeologyId)) {
            state.subIdeologyId = getDefaultSubIdeologyFor(nextId, state.cultureId).id;
          }
          render();
        });
      });
      root.querySelectorAll('[data-sub]').forEach((el) => {
        el.addEventListener('click', () => { state.subIdeologyId = el.dataset.sub; state.error = ''; render(); });
      });
      root.querySelectorAll('[data-gov]').forEach((el) => {
        el.addEventListener('click', () => { state.governmentType = el.dataset.gov; state.error = ''; render(); });
      });
      root.querySelector('#fc-reform-term-slider')?.addEventListener('input', (e) => {
        state.electionTermDays = clampElectionTermDays(e.target.value);
        render();
      });
      root.querySelector('#btnConfirm')?.addEventListener('click', () => {
        const check = evaluateIdeologyChangeRequest({
          currentCulture: faction.culture,
          currentIdeology: faction.ideology,
          currentSubIdeology: faction.subIdeology,
          currentGovernmentType: faction.governmentType,
          ideologyChangeCount: faction.ideologyChangeCount,
          nextCulture: state.cultureId,
          nextIdeology: state.ideologyId,
          nextSubIdeology: state.subIdeologyId,
          nextGovernmentType: state.governmentType,
          nextElectionTermDays: state.governmentType === 'democracy' ? state.electionTermDays : undefined,
        });
        if (!check.ok) {
          state.error = check.error;
          render();
          return;
        }
        showToast('Reform confirmed: ' + getCultureById(check.value.culture).name + ' · ' + getIdeologyById(check.value.ideology).name + ' · ' + getGovernmentById(check.value.governmentType).name);
      });
    }

    render();
  </script>
</body>
</html>`;

const themesShowcaseHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>PixelStates Rebased Themes &amp; Ethnic Patterns Showcase</title>
  <link rel="stylesheet" href="/src/styles/default.css" />
  <link id="activeThemeCss" rel="stylesheet" href="/src/styles/theme-pixelstates.css" />
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      min-height: 100vh;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: #0a101d;
      color: var(--pixelstates-text, #eef6ff);
    }
    .preview-toolbar {
      position: sticky;
      top: 0;
      z-index: 40;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 16px 20px;
    }
    .theme-switcher {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }
    .theme-switcher button,
    .nav-links a {
      padding: 6px 11px;
      font-size: 12px;
      cursor: pointer;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .theme-switcher button.is-active {
      outline: 2px solid currentColor;
      outline-offset: 1px;
      transform: translateY(-1px);
    }
    .nav-links {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }
    .showcase-meta {
      max-width: 1420px;
      margin: 14px auto 0;
      padding: 0 16px;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
    }
    .showcase-meta h1 {
      margin: 0;
      font-size: 20px;
      color: #f8fafc;
    }
    .showcase-meta p {
      margin: 0;
      font-size: 13px;
      color: #cbd5e1;
    }
    .showcase-grid {
      max-width: 1420px;
      margin: 14px auto 32px;
      padding: 0 16px;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
      gap: 18px;
      align-items: start;
    }
    .showcase-win {
      position: relative !important;
      width: 100% !important;
      height: auto !important;
      inset: auto !important;
      overflow: hidden;
      display: flex !important;
      flex-direction: column;
      opacity: 1 !important;
      visibility: visible !important;
      transform: none !important;
      pointer-events: auto !important;
    }
    .showcase-win > .win-topbar {
      position: relative !important;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .showcase-win > .win-topbar > .win-title {
      position: static !important;
      margin: 0;
      font-weight: 800;
      font-size: 15px;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .showcase-win > .win-topbar > .win-title::before {
      content: "";
      width: 8px;
      height: 8px;
      border-radius: 2px;
      display: inline-block;
    }
    .showcase-win > .win-topbar > .win-topbtn {
      position: static !important;
      width: 28px;
      height: 28px;
      line-height: 24px;
      padding: 0;
      font-size: 16px;
      cursor: pointer;
    }
    .showcase-body {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      background: transparent !important;
    }
    .chat-demo-area {
      position: relative;
      display: flex;
      flex-direction: column;
      overflow: visible;
    }
    .chat-demo-area .chatarea {
      list-style: none;
      margin: 0;
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 7px;
      font-size: 13px;
      line-height: 1.45;
      max-height: 290px;
      overflow-y: auto;
    }
    .chat-demo-area .chatmsg.full {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 4px 6px;
      border-radius: 6px;
      margin: 0;
    }
    .chat-demo-area .chat-demo-avatar {
      width: 28px;
      height: 28px;
      flex: 0 0 28px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 800;
      color: #fff;
      margin-top: 2px;
    }
    .chat-demo-area .msgcontent {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .chat-demo-area .chatinput {
      position: relative;
      display: flex;
      width: 100%;
    }
    .chat-demo-area .chatinput .chtipt {
      flex: 1 1 auto;
      min-width: 0;
    }
    .chat-demo-popups {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      padding: 10px 14px 14px;
      align-items: flex-start;
    }
    .chat-demo-popups .emoji-picker {
      position: static !important;
      display: block !important;
      flex: 1 1 180px;
      padding: 8px;
      border-radius: 10px;
    }
    .emoji-grid {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin-top: 6px;
    }
    .emoji-grid .emoji-picker-item {
      width: 32px;
      height: 32px;
      font-size: 17px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .hero-demo {
      padding: 20px 14px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .hero-demo .userarea-avatar {
      width: 52px;
      height: 52px;
      border-radius: 50%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 20px;
      font-weight: 800;
      flex: 0 0 auto;
    }
    .tabs-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .tabs-row button {
      padding: 6px 12px;
      font-size: 12px;
      cursor: pointer;
    }
    .stats-row {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .stats-row .userarea-stat {
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .faction-demo-card {
      padding: 26px 14px;
      border-radius: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .hud-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .hud-strip .quickaccess-buttons {
      position: static !important;
      display: flex !important;
      flex-direction: row !important;
      gap: 6px;
      max-height: none !important;
    }
    .hud-strip .actionbuttons {
      position: static !important;
      width: 40px;
      height: 40px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .hud-strip .actionbuttons svg {
      width: 20px;
      height: 20px;
    }
    .inv-demo-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
    }
    .inv-demo-grid .inv-card {
      padding: 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
  </style>
</head>
<body>
  <header class="preview-toolbar">
    <div id="themeButtons" class="theme-switcher" role="group" aria-label="Theme switcher"></div>
    <nav class="nav-links">
      <a class="inv-btn-secondary" href="/diplomacy">Diplomacy Popups &amp; NAP</a>
      <a class="inv-btn-secondary" href="/mobile-gui">Mobile GUI (+20% 40px/36px)</a>
      <a class="inv-btn-secondary" href="/culture-reform">Culture Reform</a>
      <a class="inv-btn-secondary" href="/christmas-vip">Christmas VIP</a>
    </nav>
  </header>

  <section class="showcase-meta">
    <h1 id="themeHeading">PixelStates (Base)</h1>
    <p id="themeMotifDesc">Royal Navy, Turquoise &amp; Gold — Greek Meander, Majolica, Iznik-Tatar, Persian Star &amp; Arab Bazaar.</p>
  </section>

  <main class="showcase-grid">
    <!-- 1. Chat Window (Top Channel Bar + DM Downslide + Replying) -->
    <section class="window showcase-win" id="chatWindowPreview" aria-label="Chat Window Preview">
      <div class="win-topbar">
        <div class="win-title">Chat</div>
        <button type="button" class="win-topbtn close" aria-label="Close">✕</button>
      </div>
      <div class="chat-container chat-demo-area" id="chatDemoRoot">
        <div class="chat-channelbar" id="demoChannelBar">
          <div class="chat-channelbar-tabs" role="tablist" aria-label="Chat channels">
            <button type="button" role="tab" aria-selected="true" class="chat-channel-tab active" data-cid="en">
              <span class="chat-channel-label">en</span>
            </button>
            <button type="button" role="tab" aria-selected="false" class="chat-channel-tab" data-cid="int">
              <span class="chat-channel-label">int</span>
            </button>
            <button type="button" role="tab" aria-selected="false" class="chat-channel-tab" data-cid="art">
              <span class="chat-channel-label">art</span>
            </button>
            <button type="button" role="tab" aria-selected="false" class="chat-channel-tab unread" data-cid="tr">
              <span class="chat-channel-label">tr</span>
              <span class="chat-channel-unread-dot" aria-hidden="true"></span>
            </button>
            <button type="button" role="tab" aria-selected="false" class="chat-channel-tab faction" data-cid="faction-horde" title="Faction: Golden Horde">
              <span class="chat-channel-faction-icon" aria-hidden="true">⚔</span>
              <span class="chat-channel-label">Golden Horde</span>
            </button>
          </div>
          <div class="chat-channelbar-right">
            <button type="button" class="chat-settings-btn" title="Channel settings" aria-label="Channel settings">⚙</button>
            <button type="button" class="chat-dm-toggle unread" id="demoDmToggle" aria-expanded="false" aria-haspopup="listbox" title="Direct Messages">
              <span class="chat-dm-toggle-label" id="demoDmToggleLabel">DM</span>
              <span class="chat-dm-unread-badge" id="demoDmBadge">2</span>
              <span class="chat-dm-caret" aria-hidden="true">▾</span>
            </button>
          </div>
          <div class="chat-dm-dropdown" id="demoDmDropdown" role="listbox" aria-label="Direct Messages" aria-hidden="true">
            <div class="chat-dm-dropdown-inner">
              <div class="chat-dm-section-title">Direct Messages</div>
              <button type="button" role="option" aria-selected="false" class="chat-dm-item unread" data-dm-cid="dm-aurelia" data-dm-name="Aurelia">
                <span class="chat-dm-avatar" style="background:#b45309;color:#fff">@</span>
                <span class="chat-dm-item-name">Aurelia</span>
                <span class="chat-channel-unread-dot" aria-hidden="true"></span>
              </button>
              <button type="button" role="option" aria-selected="false" class="chat-dm-item unread" data-dm-cid="dm-kagan" data-dm-name="Kagan">
                <span class="chat-dm-avatar" style="background:#0f766e;color:#fff">@</span>
                <span class="chat-dm-item-name">Kagan</span>
                <span class="chat-channel-unread-dot" aria-hidden="true"></span>
              </button>
              <button type="button" role="option" aria-selected="false" class="chat-dm-item" data-dm-cid="dm-marcus" data-dm-name="Marcus">
                <span class="chat-dm-avatar" style="background:#4338ca;color:#fff">@</span>
                <span class="chat-dm-item-name">Marcus</span>
              </button>
              <div class="chat-dm-section-title">Groups</div>
              <button type="button" role="option" aria-selected="false" class="chat-dm-item" data-dm-cid="grp-council" data-dm-name="Alliance Council">
                <span class="chat-dm-avatar" style="background:#6d28d9;color:#fff">#</span>
                <span class="chat-dm-item-name">Alliance Council</span>
              </button>
            </div>
          </div>
        </div>
        <ul class="chatarea" id="demoChatList"></ul>
        <div class="chat-reply-bar" id="demoReplyBar" style="display:none" role="status" aria-live="polite">
          <span class="chat-reply-bar-icon" aria-hidden="true">↩</span>
          <div class="chat-reply-bar-content">
            <span class="chat-reply-bar-author">Replying to <strong id="demoReplyAuthor"></strong></span>
            <span class="chat-reply-bar-snippet" id="demoReplySnippet"></span>
          </div>
          <button type="button" class="chat-reply-bar-cancel" id="demoReplyCancel" title="Cancel reply" aria-label="Cancel reply">✕</button>
        </div>
        <div class="chatinput">
          <button type="button" class="sendbtn" title="Emojis and GIFs" aria-label="Emojis and GIFs" style="width:32px">☺</button>
          <input class="chtipt" id="demoChatInput" type="text" placeholder="Chat here" autocomplete="off" />
          <div class="fileupload-input-container">
            <button type="button" class="fileupload-input-btn" aria-label="Attach file">📎</button>
          </div>
          <button type="button" class="sendbtn" id="demoChatSend" style="width:32px" aria-label="Send">‣</button>
        </div>
        <div class="chat-typing-indicator">Aurelia - is typing...</div>
      </div>
    </section>

    <!-- 2. Player Profile & User Area Window -->
    <section class="window USERAREA showcase-win" aria-label="User Area Preview">
      <div class="win-topbar">
        <div class="win-title">Player Profile &amp; HUD</div>
        <button type="button" class="win-topbtn close" aria-label="Close">✕</button>
      </div>
      <div class="showcase-body">
        <div class="userarea-hero glow-gold hero-demo">
          <div class="userarea-avatar">PS</div>
          <div class="userarea-identity">
            <div class="userarea-name" style="font-size:17px;font-weight:800">Imperator_Kaan</div>
            <div class="modaldesc" style="font-size:12px">Rank #4 · Emperor VIP · 142,850 Pixels</div>
          </div>
        </div>
        <div class="tabs-row userarea-tabs">
          <button type="button" class="active">Overview</button>
          <button type="button">Badges</button>
          <button type="button">Customize</button>
          <button type="button">Settings</button>
        </div>
        <div class="stats-row">
          <div class="userarea-stat">
            <span class="modaldesc" style="font-size:11px">Total Pixels</span>
            <strong class="statvalue" style="font-size:16px">142,850</strong>
          </div>
          <div class="userarea-stat">
            <span class="modaldesc" style="font-size:11px">Daily Rank</span>
            <strong class="statvalue" style="font-size:16px">#4</strong>
          </div>
          <div class="userarea-stat">
            <span class="modaldesc" style="font-size:11px">Treasury</span>
            <strong class="inv-wallet-coins" style="font-size:16px">12,450</strong>
          </div>
        </div>
        <div class="userarea-panel" style="padding:12px">
          <div style="font-size:12px;font-weight:700;margin-bottom:8px">Quick-Access &amp; Action Buttons (55% Glass Opacity)</div>
          <div class="hud-strip">
            <div class="quickaccess-buttons">
              <button type="button" class="actionbuttons quickaccess-button" aria-label="Profile"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/></svg></button>
              <button type="button" class="actionbuttons quickaccess-button" aria-label="Factions"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L4 5v6c0 5 3.4 9.7 8 11 4.6-1.3 8-6 8-11V5l-8-3z"/></svg></button>
              <button type="button" class="actionbuttons quickaccess-button" aria-label="Bazaar"><svg viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="6" width="16" height="14" rx="2"/></svg></button>
              <button type="button" class="actionbuttons quickaccess-button" aria-label="Settings"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="5"/></svg></button>
            </div>
            <button type="button" class="faction-btn primary" style="padding:8px 14px;font-size:12px">Primary CTA</button>
            <button type="button" class="inv-btn-secondary" style="padding:8px 12px;font-size:12px">Secondary</button>
            <button type="button" class="faction-btn danger" style="padding:8px 12px;font-size:12px">Danger</button>
          </div>
        </div>
      </div>
    </section>

    <!-- 3. Faction Heraldry, Leaderboard & Bazaar Window -->
    <section class="window showcase-win" aria-label="Faction & Bazaar Preview">
      <div class="win-topbar">
        <div class="win-title">Faction Heraldry &amp; Bazaar</div>
        <button type="button" class="win-topbtn close" aria-label="Close">✕</button>
      </div>
      <div class="showcase-body">
        <div class="faction-profile-card faction-demo-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <h3 style="margin:0;font-size:16px">Golden Horde Confederation</h3>
            <span class="faction-badge" style="padding:2px 8px;border-radius:6px;border:1px solid;font-size:11px;font-weight:700">Sovereign</span>
          </div>
          <div class="modaldesc" style="font-size:12px">48 Members · 824,900 Pixels Placed · Leader: <button type="button" class="faction-member-name-button">Kagan</button></div>
          <div class="fstats-bar-track" style="height:8px;border-radius:4px;overflow:hidden">
            <div class="fstats-bar-fill" style="width:76%;height:100%"></div>
          </div>
        </div>
        <div class="inv-market-window" style="padding:12px;border-radius:10px;border:1px solid var(--pixelstates-border)">
          <div class="inv-market-header" style="display:flex;justify-content:space-between;align-items:center;padding-bottom:8px;margin-bottom:10px;border-bottom:1px solid">
            <strong style="font-size:13px">Imperial Bazaar &amp; Treasury</strong>
            <span class="inv-wallet-coins" style="font-weight:800;font-size:13px">12,450 Coins</span>
          </div>
          <div class="inv-demo-grid">
            <div class="inv-card">
              <strong style="font-size:13px">Royal Chest</strong>
              <span class="modaldesc" style="font-size:11px">2x Pixel Boost + Crest</span>
              <button type="button" class="inv-btn-primary" style="padding:6px 10px;font-size:12px">Open</button>
            </div>
            <div class="inv-card inv-chest-reveal">
              <strong class="inv-reveal-reward" style="font-size:13px">+500 Bonus Coins</strong>
              <span class="modaldesc" style="font-size:11px">Daily Tribute Claimed</span>
              <button type="button" class="inv-btn-secondary" style="padding:6px 10px;font-size:12px">Inspect</button>
            </div>
          </div>
        </div>
        <div class="faction-config-card faction-config-card-danger" style="padding:10px 12px;border-radius:10px;border:1px solid;display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div class="faction-config-info">
            <strong style="font-size:13px">Danger Zone Policy</strong>
            <div class="modaldesc" style="font-size:11.5px">Disbanding transfers territory back to neutral.</div>
          </div>
          <button type="button" class="faction-btn danger" style="padding:6px 11px;font-size:12px">Disband</button>
        </div>
      </div>
    </section>
  </main>

  <script>
    const THEMES = [
      { id: 'pixelstates', label: 'PixelStates (Base)', desc: 'Royal Navy, Turquoise & Gold — Greek Meander, Majolica, Iznik-Tatar, Persian Star & Arab Bazaar.' },
      { id: 'oriental', label: 'Otağ / Oriental (Base)', desc: 'Velvet Crimson, Jade & Amber-Gold — Koçboynuzu, Steppe Diamond, Anatolian Kilim, Seljuk & Silk Road.' },
      { id: 'light-round', label: 'Light Round', desc: 'Warm Parchment, Terracotta & Cobalt — Andalusian Azulejo, Mediterranean Laurel, Alhambra & Zellige.' },
      { id: 'dark', label: 'Dark', desc: 'Slate Obsidian, Glacier-Sky & Rune-Silver — Viking Borre Interlace, Runic Band, Valknut & Vegvisir.' },
      { id: 'dark-round', label: 'Dark Round', desc: 'Indigo-Charcoal, Mist-Azure & Kinpaku Gold — Japanese Seigaiha Waves, Sayagata, Asanoha, Kumiko & Shippo.' },
      { id: 'dark-sstraight', label: 'Dark Straight', desc: 'Sharp Volcanic Obsidian, Sun-Copper & Jade — Maya/Aztec Xicalcoliuhqui Fret, Pyramid Band & Sun-Stone.' },
      { id: 'dark-spooky', label: 'Dark Spooky', desc: 'Crimson Crypt, Ember-Pumpkin & Antique Brass — Carpathian Gothic Trefoil, Celtic Knot, Rose-Window & Triquetra.' },
      { id: 'midnight', label: 'Midnight', desc: 'Void-Black, Electric Cyan & Desert Silver — Berber Amazigh Yaz, Tuareg Agadez Cross & Saharan Astral.' },
    ];

    const linkEl = document.getElementById('activeThemeCss');
    const btnsEl = document.getElementById('themeButtons');
    const headingEl = document.getElementById('themeHeading');
    const descEl = document.getElementById('themeMotifDesc');

    function selectTheme(id) {
      const theme = THEMES.find((t) => t.id === id) || THEMES[0];
      linkEl.href = '/src/styles/theme-' + theme.id + '.css';
      headingEl.textContent = theme.label;
      descEl.textContent = theme.desc;
      document.body.style.background = theme.id === 'light-round' ? '#e7d7c1' : '#0a101d';
      headingEl.style.color = theme.id === 'light-round' ? '#3a2417' : '#f8fafc';
      descEl.style.color = theme.id === 'light-round' ? '#5e493b' : '#cbd5e1';
      btnsEl.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.theme === theme.id);
      });
    }

    for (const t of THEMES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.theme = t.id;
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        const u = new URL(window.location.href);
        u.searchParams.set('theme', t.id);
        window.history.replaceState({}, '', u.toString());
        selectTheme(t.id);
      });
      btnsEl.appendChild(btn);
    }

    const initialTheme = new URLSearchParams(window.location.search).get('theme') || 'pixelstates';
    selectTheme(initialTheme);

    // Interactive Chat Demo (Top Channel Bar, DM Downslide, Replying & Jump Highlight)
    const demoChannelsData = {
      en: [
        { id: 101, author: 'Kagan', tag: 'OTAG', avatar: 'KG', color: '#0f766e', ts: '14:22', text: 'Welcome to the fast top channel bar! Click ↩ on any message to reply.' },
        { id: 102, author: 'Aurelia', tag: 'EMPIRE', avatar: 'AU', color: '#b45309', ts: '14:23', reply: { msgId: 101, author: 'Kagan', snippet: 'Welcome to the fast top channel bar! Click ↩…' }, text: 'Switching between en, int, art, language, and faction is instant now!' },
        { id: 103, author: 'Kagan', tag: 'OTAG', avatar: 'KG', color: '#0f766e', ts: '14:25', text: '> Defending the northern border at (-120, 480)' },
      ],
      int: [
        { id: 201, author: 'Sora', tag: 'EAST', avatar: 'SO', color: '#2563eb', ts: '14:18', text: 'International alliance check-in! Anyone painting the Pacific canvas?' },
      ],
      art: [
        { id: 301, author: 'Vela', tag: 'ART', avatar: 'VE', color: '#9333ea', ts: '14:15', text: 'New dithered cathedral template uploaded — check palette shading.' },
      ],
      tr: [
        { id: 401, author: 'Alparslan', tag: 'OTAG', avatar: 'AL', color: '#be123c', ts: '14:20', text: 'Selamlar! Yeni üst kanal çubuğu ve yanıtlama çok hızlı olmuş.' },
      ],
      'faction-horde': [
        { id: 501, author: 'Kagan', tag: 'OTAG', avatar: 'KG', color: '#0f766e', ts: '14:21', text: 'Rally at Sector 4 in 5 minutes — keep repairs steady.' },
      ],
      'dm-aurelia': [
        { id: 601, author: 'Aurelia', tag: 'EMPIRE', avatar: 'AU', color: '#b45309', ts: '14:24', text: 'Hey! Ready to sign the mutual defense treaty in Diplomacy?' },
      ],
      'dm-kagan': [
        { id: 602, author: 'Kagan', tag: 'OTAG', avatar: 'KG', color: '#0f766e', ts: '14:19', text: 'Sent you the updated border coordinates.' },
      ],
      'dm-marcus': [
        { id: 603, author: 'Marcus', tag: 'ROME', avatar: 'MA', color: '#4338ca', ts: '13:55', text: 'Thanks for helping finish the eagle banner!' },
      ],
      'grp-council': [
        { id: 701, author: 'Aurelia', tag: 'EMPIRE', avatar: 'AU', color: '#b45309', ts: '14:10', text: 'Council vote closes tonight at 20:00 UTC.' },
      ],
    };

    let activeDemoCid = 'en';
    let demoReplyTarget = null;
    let demoNextMsgId = 900;
    let demoHighlightTimer = null;

    const chatListEl = document.getElementById('demoChatList');
    const dmToggleEl = document.getElementById('demoDmToggle');
    const dmToggleLabelEl = document.getElementById('demoDmToggleLabel');
    const dmDropdownEl = document.getElementById('demoDmDropdown');
    const dmBadgeEl = document.getElementById('demoDmBadge');
    const replyBarEl = document.getElementById('demoReplyBar');
    const replyAuthorEl = document.getElementById('demoReplyAuthor');
    const replySnippetEl = document.getElementById('demoReplySnippet');
    const replyCancelEl = document.getElementById('demoReplyCancel');
    const chatInputEl = document.getElementById('demoChatInput');
    const chatSendEl = document.getElementById('demoChatSend');

    function setDmOpen(open) {
      dmToggleEl.classList.toggle('open', open);
      dmToggleEl.setAttribute('aria-expanded', String(open));
      dmDropdownEl.classList.toggle('open', open);
      dmDropdownEl.setAttribute('aria-hidden', String(!open));
    }

    function setReplyTarget(target) {
      demoReplyTarget = target;
      if (target) {
        replyBarEl.style.display = 'flex';
        replyAuthorEl.textContent = target.author;
        replySnippetEl.textContent = target.snippet;
        chatInputEl.placeholder = 'Reply to ' + target.author + '...';
        chatInputEl.focus();
      } else {
        replyBarEl.style.display = 'none';
        chatInputEl.placeholder = 'Chat here';
      }
    }

    function jumpToDemoMsg(msgId) {
      const targetEl = chatListEl.querySelector('[data-msg-id="' + msgId + '"]');
      if (!targetEl) return;
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      chatListEl.querySelectorAll('.chatmsg-reply-highlight').forEach((n) => n.classList.remove('chatmsg-reply-highlight'));
      void targetEl.offsetWidth;
      targetEl.classList.add('chatmsg-reply-highlight');
      clearTimeout(demoHighlightTimer);
      demoHighlightTimer = setTimeout(() => targetEl.classList.remove('chatmsg-reply-highlight'), 1600);
    }

    function renderDemoMessages() {
      const msgs = demoChannelsData[activeDemoCid] || [];
      chatListEl.innerHTML = '';
      for (const m of msgs) {
        const li = document.createElement('li');
        li.className = 'chatmsg full' + (m.reply ? ' has-reply' : '');
        li.dataset.msgId = String(m.id);

        const av = document.createElement('div');
        av.className = 'chat-demo-avatar';
        av.style.background = m.color;
        av.textContent = m.avatar;
        li.appendChild(av);

        const content = document.createElement('div');
        content.className = 'msgcontent';

        if (m.reply) {
          const q = document.createElement('button');
          q.type = 'button';
          q.className = 'chatmsg-reply-quote clickable' + (m.reply.author === 'Imperator_Kaan' ? ' reply-to-self' : '');
          q.innerHTML = '<span class="chatmsg-reply-quote-icon" aria-hidden="true">↩</span>'
            + '<span class="chatmsg-reply-quote-author"></span>'
            + '<span class="chatmsg-reply-quote-snippet"></span>';
          q.querySelector('.chatmsg-reply-quote-author').textContent = m.reply.author;
          q.querySelector('.chatmsg-reply-quote-snippet').textContent = m.reply.snippet;
          q.addEventListener('click', () => jumpToDemoMsg(m.reply.msgId));
          content.appendChild(q);
        }

        const header = document.createElement('div');
        header.className = 'msgheader';
        const userSpan = document.createElement('span');
        userSpan.className = 'msguser';
        userSpan.innerHTML = '<span class="chat-faction-tag">[' + m.tag + ']</span> <span class="chatname"></span>: ';
        userSpan.querySelector('.chatname').textContent = m.author;
        header.appendChild(userSpan);

        const tsSpan = document.createElement('span');
        tsSpan.className = 'chatts';
        tsSpan.textContent = m.ts;
        header.appendChild(tsSpan);

        const rBtn = document.createElement('button');
        rBtn.type = 'button';
        rBtn.className = 'chatmsg-reply-btn';
        rBtn.title = 'Reply';
        rBtn.setAttribute('aria-label', 'Reply ' + m.author);
        rBtn.textContent = '↩';
        rBtn.addEventListener('click', () => {
          setReplyTarget({
            msgId: m.id,
            author: m.author,
            snippet: m.text.length > 42 ? m.text.slice(0, 41) + '…' : m.text,
          });
        });
        header.appendChild(rBtn);
        content.appendChild(header);

        const body = document.createElement('div');
        body.className = 'msg' + (m.text.startsWith('>') ? ' greentext' : '');
        body.textContent = m.text;
        content.appendChild(body);

        li.appendChild(content);
        chatListEl.appendChild(li);
      }
      chatListEl.scrollTop = chatListEl.scrollHeight;
    }

    function selectDemoChannel(cid, dmName) {
      activeDemoCid = cid;
      setReplyTarget(null);
      setDmOpen(false);
      document.querySelectorAll('#demoChannelBar .chat-channel-tab').forEach((tab) => {
        const isAct = tab.dataset.cid === cid;
        tab.classList.toggle('active', isAct);
        tab.setAttribute('aria-selected', String(isAct));
        if (isAct) {
          tab.classList.remove('unread');
          tab.querySelector('.chat-channel-unread-dot')?.remove();
        }
      });
      let remainingUnread = 0;
      document.querySelectorAll('#demoDmDropdown .chat-dm-item').forEach((item) => {
        const isAct = item.dataset.dmCid === cid;
        item.classList.toggle('active', isAct);
        item.setAttribute('aria-selected', String(isAct));
        if (isAct) {
          item.classList.remove('unread');
          item.querySelector('.chat-channel-unread-dot')?.remove();
        }
        if (item.classList.contains('unread')) remainingUnread += 1;
      });
      if (dmName) {
        dmToggleEl.classList.add('active');
        dmToggleLabelEl.textContent = dmName;
      } else {
        dmToggleEl.classList.remove('active');
        dmToggleLabelEl.textContent = 'DM';
      }
      if (remainingUnread > 0) {
        dmBadgeEl.style.display = 'inline-flex';
        dmBadgeEl.textContent = String(remainingUnread);
      } else {
        dmBadgeEl.style.display = 'none';
        dmToggleEl.classList.remove('unread');
      }
      renderDemoMessages();
    }

    document.querySelectorAll('#demoChannelBar .chat-channel-tab').forEach((tab) => {
      tab.addEventListener('click', () => selectDemoChannel(tab.dataset.cid, null));
    });

    dmToggleEl.addEventListener('click', (evt) => {
      evt.stopPropagation();
      setDmOpen(!dmDropdownEl.classList.contains('open'));
    });

    document.querySelectorAll('#demoDmDropdown .chat-dm-item').forEach((item) => {
      item.addEventListener('click', () => selectDemoChannel(item.dataset.dmCid, item.dataset.dmName));
    });

    document.addEventListener('click', (evt) => {
      if (!document.getElementById('demoChannelBar').contains(evt.target)) {
        setDmOpen(false);
      }
    });

    replyCancelEl.addEventListener('click', () => setReplyTarget(null));

    function sendDemoMessage() {
      const val = chatInputEl.value.trim();
      if (!val) return;
      const list = demoChannelsData[activeDemoCid] || (demoChannelsData[activeDemoCid] = []);
      demoNextMsgId += 1;
      list.push({
        id: demoNextMsgId,
        author: 'Imperator_Kaan',
        tag: 'OTAG',
        avatar: 'IK',
        color: '#0e7490',
        ts: '14:26',
        reply: demoReplyTarget ? { ...demoReplyTarget } : undefined,
        text: val,
      });
      chatInputEl.value = '';
      setReplyTarget(null);
      renderDemoMessages();
    }

    chatSendEl.addEventListener('click', sendDemoMessage);
    chatInputEl.addEventListener('keydown', (evt) => {
      if (evt.key === 'Enter') {
        evt.preventDefault();
        sendDemoMessage();
      } else if (evt.key === 'Escape' && demoReplyTarget) {
        evt.preventDefault();
        setReplyTarget(null);
      }
    });

    renderDemoMessages();
  </script>
</body>
</html>`;

const diplomacyPreviewHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>Diplomacy Popups, NAP &amp; Territory Map — PixelStates</title>
  <link rel="stylesheet" href="/src/styles/default.css" />
  <link id="diploThemeCss" rel="stylesheet" href="/src/styles/theme-pixelstates.css" />
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      min-height: 100%;
      background: #0a101d;
      color: #e2e8f0;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    .diplo-toolbar {
      position: sticky;
      top: 0;
      z-index: 50;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 10px 14px;
      background: rgba(11, 17, 32, 0.94);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid rgba(148, 163, 184, 0.2);
    }
    .diplo-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    .diplo-btn {
      appearance: none;
      background: #1e293b;
      color: #e2e8f0;
      border: 1px solid #334155;
      border-radius: 7px;
      padding: 6px 11px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      text-decoration: none;
      line-height: 1.2;
    }
    .diplo-btn.active {
      background: #2563eb;
      border-color: #60a5fa;
      color: #fff;
    }
    .diplo-main {
      max-width: 1180px;
      margin: 0 auto;
      padding: 18px 14px 48px;
      display: flex;
      flex-direction: column;
      gap: 22px;
    }
    .diplo-section-label {
      margin: 0 0 8px;
      font-size: 12px;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #94a3b8;
    }
    .diplo-popup-stage {
      display: flex;
      justify-content: center;
      padding: 20px 10px;
      border-radius: 14px;
      background: radial-gradient(circle at center, rgba(30, 41, 59, 0.7), rgba(6, 7, 9, 0.92));
      border: 1px solid rgba(148, 163, 184, 0.16);
    }
    .diplo-nap-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 360px), 1fr));
      gap: 16px;
      align-items: start;
    }
    .diplo-panel {
      padding: 16px;
      border-radius: 12px;
      background: var(--pixelstates-surface, #111827);
      border: 1px solid var(--pixelstates-border, #334155);
      color: var(--pixelstates-text, #f8fafc);
    }
    .diplo-canvas-mock {
      display: block;
      width: 100%;
      height: auto;
      aspect-ratio: 560 / 320;
      border-radius: 6px;
      background:
        linear-gradient(rgba(15, 23, 42, 0.15), rgba(15, 23, 42, 0.15)),
        url('/assets/aistudio/bannerlord_calradia_labeled_8ae136ac.png') center/cover no-repeat;
    }
    .diplo-zoom-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-bottom: 8px;
    }
    .diplo-zoom-row button {
      min-height: 32px;
      padding: 4px 10px;
      border-radius: 6px;
      border: 1px solid var(--pixelstates-border, #475569);
      background: var(--pixelstates-raised, #1e293b);
      color: var(--pixelstates-text, #f8fafc);
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
    }
    .diplo-statusbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 8px;
      font-size: 12px;
      color: var(--pixelstates-muted, #94a3b8);
    }
  </style>
</head>
<body>
  <header class="diplo-toolbar">
    <div class="diplo-group" role="tablist" aria-label="Popup mode">
      <a class="diplo-btn" href="/">← Themes</a>
      <button type="button" class="diplo-btn active" data-mode="peace-sender">Peace (Sender)</button>
      <button type="button" class="diplo-btn" data-mode="peace-global">Peace (Global)</button>
      <button type="button" class="diplo-btn" data-mode="war">War Declaration</button>
      <button type="button" class="diplo-btn" data-mode="nap">NAP &amp; Map UX</button>
    </div>
    <div class="diplo-group">
      <select id="diploThemeSelect" class="diplo-btn" aria-label="Select Theme">
        <option value="pixelstates">PixelStates (Persian Star)</option>
        <option value="oriental">Otağ / Oriental (Seljuk)</option>
        <option value="light-round">Light Round (Zellige)</option>
        <option value="dark">Dark (Vegvisir)</option>
        <option value="dark-round">Dark Round (Asanoha)</option>
        <option value="dark-spooky">Dark Spooky (Triquetra)</option>
        <option value="dark-sstraight">Dark Straight (Quetzal)</option>
        <option value="midnight">Midnight (Agadez)</option>
      </select>
    </div>
  </header>

  <main class="diplo-main">
    <section id="popupStageSection">
      <p class="diplo-section-label" id="popupStageLabel">Peace Agreement Popup — Sender Variant</p>
      <div class="diplo-popup-stage" id="popupStage"></div>
      <div id="cbPickerPreviewPanel" class="diplo-panel" style="display:none;margin-top:16px">
        <div class="cb-picker-fieldset">
          <p class="cb-picker-legend">Choose Casus Belli (War Justification) — click to preview live popup &amp; cost</p>
          <div id="cbPickerPreviewGrid" class="cb-picker-grid" role="radiogroup" aria-label="Casus Belli"></div>
        </div>
      </div>
    </section>

    <section id="napStageSection" style="display:none">
      <p class="diplo-section-label">Upgraded NAP Cards, Duration Presets &amp; Territory Map UX</p>
      <div class="diplo-nap-grid">
        <div style="display:flex;flex-direction:column;gap:14px">
          <div class="nap-card">
            <div class="nap-card-head">
              <div class="nap-card-identity">
                <div class="nap-card-avatar-fallback">OTT</div>
                <div class="nap-card-name-wrap">
                  <div class="nap-card-name">Ottoman Sultanate</div>
                  <div class="nap-card-id">Treaty #42 · Ended active war</div>
                </div>
              </div>
              <div class="nap-card-status-stack">
                <span class="nap-status-badge is-active">● Active NAP</span>
                <span class="nap-term-note">Ends in 30 days</span>
              </div>
            </div>
            <div class="nap-meta-grid">
              <div class="nap-meta-cell">
                <span class="nap-meta-label">Protected Zone</span>
                <span class="nap-meta-coords">Canvas #0 · (120, -45) → (420, 210)</span>
              </div>
              <div class="nap-meta-cell">
                <span class="nap-meta-label">Treaty Window</span>
                <span>2026-12-26 → 2027-01-25</span>
              </div>
              <div class="nap-meta-cell">
                <span class="nap-meta-label">Terms</span>
                <span class="nap-meta-muted">Ceasefire + mutual non-aggression</span>
              </div>
            </div>
            <div class="nap-card-actions">
              <button type="button" class="inv-btn-secondary nap-action-btn">View Map</button>
              <button type="button" class="faction-btn danger nap-action-btn">Cancel NAP</button>
            </div>
          </div>

          <div class="nap-card">
            <div class="nap-card-head">
              <div class="nap-card-identity">
                <div class="nap-card-avatar-fallback" style="background:#b45309">BYZ</div>
                <div class="nap-card-name-wrap">
                  <div class="nap-card-name">Byzantine Empire</div>
                  <div class="nap-card-id">Treaty #43 · Incoming request</div>
                </div>
              </div>
              <div class="nap-card-status-stack">
                <span class="nap-status-badge is-incoming">● Awaiting Approval</span>
                <span class="nap-term-note">Ends active war if accepted</span>
              </div>
            </div>
            <div class="nap-meta-grid">
              <div class="nap-meta-cell">
                <span class="nap-meta-label">Protected Zone</span>
                <span class="nap-meta-coords">Canvas #0 · Polygon (6 pts)</span>
              </div>
              <div class="nap-meta-cell">
                <span class="nap-meta-label">Duration</span>
                <span>14 days · 250 coin tribute</span>
              </div>
            </div>
            <div class="nap-card-actions">
              <button type="button" class="faction-btn danger nap-action-btn">Reject</button>
              <button type="button" class="faction-btn primary nap-action-btn">Approve &amp; End War</button>
            </div>
          </div>

          <div class="diplo-panel">
            <div class="nap-date-row" style="margin-bottom:10px">
              <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:700">
                Start Date
                <input type="date" value="2026-12-26" style="min-height:36px;padding:4px 8px;border-radius:6px;border:1px solid var(--pixelstates-border,#475569);background:var(--pixelstates-raised,#1e293b);color:inherit" />
              </label>
              <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:700">
                End Date
                <input type="date" value="2027-01-25" style="min-height:36px;padding:4px 8px;border-radius:6px;border:1px solid var(--pixelstates-border,#475569);background:var(--pixelstates-raised,#1e293b);color:inherit" />
              </label>
            </div>
            <div class="nap-duration-presets">
              <button type="button" class="nap-preset-btn">+7d</button>
              <button type="button" class="nap-preset-btn">+14d</button>
              <button type="button" class="nap-preset-btn">+30d</button>
              <button type="button" class="nap-preset-btn">+90d</button>
            </div>
          </div>
        </div>

        <div class="diplo-panel">
          <div class="territory-step-head">
            <span class="territory-step-badge">1</span>
            <strong>Choose which zone to edit</strong>
            <button type="button" class="territory-coords-toggle">Canvas #0 · Jump</button>
          </div>
          <div class="territory-zone-picker">
            <button type="button" class="nap-preset-btn territory-zone-btn" style="border-color:var(--pixelstates-accent,#38bdf8)">Your Faction Zone</button>
            <button type="button" class="nap-preset-btn territory-zone-btn">Partner Zone</button>
            <button type="button" class="nap-preset-btn territory-zone-btn">Buffer Zone</button>
          </div>
          <div class="territory-step-head">
            <span class="territory-step-badge">2</span>
            <strong>Pick a tool &amp; mark on map</strong>
          </div>
          <div class="territory-tool-bar">
            <button type="button" class="active"><span>✋</span><span>Pan Map</span></button>
            <button type="button"><span>▭</span><span>Rectangle</span></button>
            <button type="button"><span>⬠</span><span>Polygon Click</span></button>
            <button type="button"><span>✎</span><span>Freehand Lasso</span></button>
            <button type="button"><span>▦</span><span>Template</span></button>
          </div>
          <div class="diplo-zoom-row">
            <button type="button">+</button>
            <button type="button">−</button>
            <button type="button">Fit</button>
            <button type="button" class="territory-autoprotect-chip">Auto-Protect OTT</button>
          </div>
          <div class="territory-canvas-stage">
            <div class="diplo-canvas-mock"></div>
            <div class="territory-mode-chip">Drag to pan · Pinch or +/- to zoom</div>
            <div class="territory-floating-poly-bar">
              <button type="button" class="territory-poly-finish">Finish Shape (4)</button>
              <button type="button" class="territory-poly-undo">Undo</button>
            </div>
          </div>
          <div class="diplo-statusbar">
            <span>Zoom: 100%</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="territory-clear-btn">Clear Active</button>
              <button type="button" class="territory-clear-btn">Reset All</button>
            </div>
          </div>
        </div>
      </div>
    </section>
  </main>

  <script type="module">
    import {
      CASUS_BELLI_LIST,
      SELECTABLE_CASUS_BELLI,
      formatCasusBelliRibbonTitle,
      getCasusBelliById,
      getCasusBelliWarCost,
    } from '/src/utils/casusBelli.js';

    const OUTER_PATH = 'M50 3 C57 3 62 9 67 12 C73 15 80 14 85 18 C89 22 88 28 92 31 C96 34 96 42 94 49 C92 61 88 73 79 82 C70 91 58 96 50 99 C42 96 30 91 21 82 C12 73 8 61 6 49 C4 42 4 34 8 31 C12 28 11 22 15 18 C20 14 27 15 33 12 C38 9 43 3 50 3 Z';
    const INNER_PATH = 'M50 11 C55 11 59 16 64 19 C69 21 75 20 79 23 C82 26 81 31 84 34 C87 37 87 43 86 49 C84 59 80 69 73 77 C66 84 57 88 50 91 C43 88 34 84 27 77 C20 69 16 59 14 49 C13 43 13 37 16 34 C19 31 18 26 21 23 C25 20 31 21 36 19 C41 16 45 11 50 11 Z';

    const FLAGS = {
      ottoman: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 82"><rect width="80" height="82" fill="#9e1b1b"/><circle cx="38" cy="41" r="21" fill="#e5b832"/><circle cx="44" cy="41" r="16.5" fill="#9e1b1b"/></svg>'),
      dulkadir: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 82"><rect width="80" height="82" fill="#ecebe4"/><rect y="28" width="80" height="26" fill="#2e6f3d"/><path d="M12 41 H68 M22 33 V49 M36 33 V49 M52 33 V49 M62 35 V47" stroke="#d8f3dc" stroke-width="3" fill="none"/></svg>'),
      byzantium: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 82"><rect width="80" height="82" fill="#8b181d"/><path d="M34 0 H46 V34 H80 V46 H46 V82 H34 V46 H0 V34 H34 Z" fill="#d9a528"/><text x="17" y="26" text-anchor="middle" fill="#f3d27a" font-size="18" font-weight="900" font-family="Georgia">B</text><text x="63" y="26" text-anchor="middle" fill="#f3d27a" font-size="18" font-weight="900" font-family="Georgia">B</text><text x="17" y="67" text-anchor="middle" fill="#f3d27a" font-size="18" font-weight="900" font-family="Georgia">B</text><text x="63" y="67" text-anchor="middle" fill="#f3d27a" font-size="18" font-weight="900" font-family="Georgia">B</text></svg>'),
      hungary: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 82"><rect width="40" height="82" fill="#b91c1c"/><rect y="10" width="40" height="10" fill="#f8fafc"/><rect y="30" width="40" height="10" fill="#f8fafc"/><rect y="50" width="40" height="10" fill="#f8fafc"/><rect y="70" width="40" height="10" fill="#f8fafc"/><rect x="40" width="40" height="82" fill="#991b1b"/><rect x="40" y="56" width="40" height="26" fill="#166534"/><path d="M58 18 H62 V58 H58 Z M49 28 H71 V32 H49 Z M47 40 H73 V44 H47 Z" fill="#f8fafc"/></svg>'),
    };

    function shieldSvg(id, flagUrl, variant, side) {
      return '<div class="herald-shield is-' + variant + ' is-' + side + '">'
        + '<svg class="herald-shield-svg" viewBox="0 0 100 104" aria-hidden="true">'
        + '<defs>'
        + '<clipPath id="clip-' + id + '"><path d="' + INNER_PATH + '" /></clipPath>'
        + '<linearGradient id="metal-' + id + '" x1="0%" y1="0%" x2="100%" y2="100%">'
        + '<stop offset="0%" stop-color="#f5de9a" /><stop offset="28%" stop-color="#c79b44" />'
        + '<stop offset="56%" stop-color="#8a6321" /><stop offset="82%" stop-color="#e2be68" />'
        + '<stop offset="100%" stop-color="#5d4112" /></linearGradient>'
        + '<linearGradient id="sheen-' + id + '" x1="15%" y1="0%" x2="85%" y2="100%">'
        + '<stop offset="0%" stop-color="rgba(255,248,220,0.42)" /><stop offset="32%" stop-color="rgba(255,255,255,0.06)" />'
        + '<stop offset="72%" stop-color="rgba(0,0,0,0.18)" /><stop offset="100%" stop-color="rgba(0,0,0,0.52)" /></linearGradient>'
        + '<radialGradient id="shade-' + id + '" cx="35%" cy="28%" r="72%">'
        + '<stop offset="0%" stop-color="rgba(255,255,255,0.18)" /><stop offset="65%" stop-color="rgba(0,0,0,0)" />'
        + '<stop offset="100%" stop-color="rgba(0,0,0,0.46)" /></radialGradient>'
        + '</defs>'
        + '<path d="' + OUTER_PATH + '" fill="#1b1408" transform="translate(0 2.5)" opacity="0.72" />'
        + '<path d="' + OUTER_PATH + '" fill="url(#metal-' + id + ')" stroke="#2b1e0a" stroke-width="1.6" />'
        + '<path d="M42 10 Q50 3 58 10" fill="none" stroke="#fff0be" stroke-width="1.6" stroke-linecap="round" opacity="0.82" />'
        + '<path d="' + INNER_PATH + '" fill="#111111" stroke="#3b290d" stroke-width="2.2" />'
        + '<g clip-path="url(#clip-' + id + ')">'
        + '<image href="' + flagUrl + '" x="10" y="10" width="80" height="82" preserveAspectRatio="xMidYMid slice" />'
        + '<rect x="10" y="10" width="80" height="82" fill="url(#shade-' + id + ')" />'
        + '<rect x="10" y="10" width="80" height="82" fill="url(#sheen-' + id + ')" />'
        + '<path d="M10 34 C32 22 68 42 90 28 L90 39 C68 53 32 33 10 45 Z" fill="rgba(255,255,255,0.09)" />'
        + '</g>'
        + '<path d="' + INNER_PATH + '" fill="none" stroke="rgba(255,232,165,0.65)" stroke-width="1" />'
        + '<circle cx="50" cy="6.8" r="1.4" fill="#fff2c4" opacity="0.85" />'
        + '<circle cx="17.5" cy="21" r="1.15" fill="#fff2c4" opacity="0.7" />'
        + '<circle cx="82.5" cy="21" r="1.15" fill="#fff2c4" opacity="0.7" />'
        + '<circle cx="50" cy="95" r="1.2" fill="#e8c876" opacity="0.75" />'
        + '</svg></div>';
    }

    const popupStage = document.getElementById('popupStage');
    const popupLabel = document.getElementById('popupStageLabel');
    const popupSection = document.getElementById('popupStageSection');
    const napSection = document.getElementById('napStageSection');
    const cbPanel = document.getElementById('cbPickerPreviewPanel');
    const cbGrid = document.getElementById('cbPickerPreviewGrid');
    const modeBtns = Array.from(document.querySelectorAll('[data-mode]'));
    const themeSelect = document.getElementById('diploThemeSelect');
    const themeLink = document.getElementById('diploThemeCss');
    let selectedCbId = 'conquest';

    function renderCbGrid() {
      cbGrid.innerHTML = '';
      for (const cb of CASUS_BELLI_LIST) {
        const cost = getCasusBelliWarCost(90, null, cb.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', String(selectedCbId === cb.id));
        btn.className = 'cb-card is-' + cb.tone + (selectedCbId === cb.id ? ' is-selected' : '');
        btn.innerHTML = '<span class="cb-card-head"><span class="cb-card-title"><span aria-hidden="true">' + cb.icon + '</span> '
          + cb.label + '</span><span class="cb-card-cost">' + cost + 'c</span></span>'
          + '<span class="cb-card-desc">' + cb.shortDesc + '</span>'
          + '<span class="cb-card-goal">Goal: ' + cb.peaceGoal + '</span>';
        btn.addEventListener('click', () => {
          selectedCbId = cb.id;
          renderCbGrid();
          renderMode('war');
        });
        cbGrid.appendChild(btn);
      }
    }

    function renderMode(mode) {
      modeBtns.forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
      if (mode === 'nap') {
        popupSection.style.display = 'none';
        napSection.style.display = 'block';
        cbPanel.style.display = 'none';
        return;
      }
      popupSection.style.display = 'block';
      napSection.style.display = 'none';
      cbPanel.style.display = mode === 'war' ? 'block' : 'none';

      if (mode === 'peace-sender') {
        popupLabel.textContent = 'Peace Agreement Popup — Sender Variant (Go to + Fine!)';
        popupStage.innerHTML = '<div class="herald-modal is-peace is-sender">'
          + '<div class="herald-pattern-layer" aria-hidden="true"></div>'
          + '<div class="herald-header">'
          + shieldSvg('ps-l', FLAGS.ottoman, 'peace', 'left')
          + '<div class="herald-ribbon"><span class="herald-ribbon-kicker">Herald from</span><h2 class="herald-ribbon-title">Dulkadir</h2></div>'
          + shieldSvg('ps-r', FLAGS.dulkadir, 'peace', 'right')
          + '</div>'
          + '<div class="herald-body">'
          + '<div class="herald-stacked-headline"><p>My King, Dulkadir</p><p>accepted</p><p>our generous</p><p>peace offer.</p></div>'
          + '<p class="herald-terms-copy"><strong>Terms: </strong>'
          + '<span class="herald-seg-gold">Dulkadir</span>'
          + '<span class="herald-seg-neutral"> and </span>'
          + '<span class="herald-seg-gold">Ottomans</span>'
          + '<span class="herald-seg-neutral"> have signed a binding </span>'
          + '<span class="herald-seg-green">Non-Aggression Pact</span>'
          + '<span class="herald-seg-neutral">, bringing all active hostilities to an immediate end. </span>'
          + '<span class="herald-seg-gold">Dulkadir</span>'
          + '<span class="herald-seg-neutral"> will pay </span>'
          + '<span class="herald-seg-gold">55 coins/day</span>'
          + '<span class="herald-seg-neutral"> in tribute to </span>'
          + '<span class="herald-seg-gold">Ottomans</span>'
          + '<span class="herald-seg-neutral">. With the </span>'
          + '<span class="herald-seg-gold">Non-Aggression Pact</span>'
          + '<span class="herald-seg-neutral"> Casus Belli, peace is now sealed and active war ends.</span></p></div>'
          + '<div class="herald-footer is-dual">'
          + '<button type="button" class="herald-btn"><span>Go to</span></button>'
          + '<button type="button" class="herald-btn"><span>Fine!</span></button>'
          + '</div></div>';
      } else if (mode === 'peace-global') {
        popupLabel.textContent = 'Peace Agreement Popup — Global Variant (Fine!)';
        popupStage.innerHTML = '<div class="herald-modal is-peace is-global">'
          + '<div class="herald-pattern-layer" aria-hidden="true"></div>'
          + '<div class="herald-header">'
          + shieldSvg('pg-l', FLAGS.ottoman, 'peace', 'left')
          + '<div class="herald-ribbon"><span class="herald-ribbon-kicker">Herald from</span><h2 class="herald-ribbon-title">Ottomans</h2></div>'
          + shieldSvg('pg-r', FLAGS.hungary, 'peace', 'right')
          + '</div>'
          + '<div class="herald-body">'
          + '<div class="herald-stacked-headline"><p>My Duke, Ottomans</p><p>accepted peace</p><p>with their former enemies</p><p class="herald-emphasis-name">Hungary</p></div>'
          + '<p class="herald-terms-copy"><strong>on the following terms: </strong>'
          + '<span class="herald-seg-gold">Ottomans</span>'
          + '<span class="herald-seg-neutral"> will </span>'
          + '<span class="herald-seg-red">plunder 10%</span>'
          + '<span class="herald-seg-neutral"> of gold held by Hungary members. </span>'
          + '<span class="herald-seg-gold">Hungary</span>'
          + '<span class="herald-seg-neutral"> will cede/abandon </span>'
          + '<span class="herald-seg-green">Danube Frontier (Canvas #0)</span>'
          + '<span class="herald-seg-neutral">. With the </span>'
          + '<span class="herald-seg-gold">Border Raid</span>'
          + '<span class="herald-seg-neutral"> Casus Belli, peace is now sealed and active war ends.</span></p></div>'
          + '<div class="herald-footer">'
          + '<button type="button" class="herald-btn"><span>Fine!</span></button>'
          + '</div></div>';
      } else {
        const cb = getCasusBelliById(selectedCbId);
        const kicker = formatCasusBelliRibbonTitle(cb.id, 'Ottomans', 'Byzantium');
        const cost = getCasusBelliWarCost(90, null, cb.id);
        popupLabel.textContent = 'War Declaration Popup — ' + cb.label + ' (' + cost + ' Coins)';
        popupStage.innerHTML = '<div class="herald-modal is-war">'
          + '<div class="herald-pattern-layer" aria-hidden="true"></div>'
          + '<div class="herald-header">'
          + shieldSvg('w-l', FLAGS.byzantium, 'war', 'left')
          + '<div class="herald-ribbon is-war-ribbon"><span class="herald-ribbon-kicker">' + kicker + '</span><h2 class="herald-ribbon-title">WAR!</h2></div>'
          + shieldSvg('w-r', FLAGS.ottoman, 'war', 'right')
          + '</div>'
          + '<div class="herald-body">'
          + '<div class="herald-stacked-headline"><p>My Basileus, the rotten swine in</p><p class="herald-war-aggressor">Ottomans declared war</p><p>upon Byzantium! Prepare for battle...</p>'
          + '<p class="herald-war-cb">They cite <span class="herald-cb-pill is-' + cb.tone + '"><span aria-hidden="true">' + cb.icon + '</span> <span>' + cb.label + '</span></span> as their Casus Belli!</p>'
          + '<p class="herald-cb-goal">War Goal: ' + cb.peaceGoal + '</p></div>'
          + '</div>'
          + '<div class="herald-footer">'
          + '<button type="button" class="herald-btn"><span>OK</span></button>'
          + '</div></div>';
      }
    }

    modeBtns.forEach((b) => {
      b.addEventListener('click', () => {
        const u = new URL(window.location.href);
        u.searchParams.set('mode', b.dataset.mode);
        window.history.replaceState({}, '', u.toString());
        renderMode(b.dataset.mode);
      });
    });

    function applyTheme(t) {
      themeLink.href = '/src/styles/theme-' + t + '.css';
      themeSelect.value = t;
      document.body.style.background = t === 'light-round' ? '#e7d7c1' : '#0a101d';
    }

    themeSelect.addEventListener('change', () => {
      const u = new URL(window.location.href);
      u.searchParams.set('theme', themeSelect.value);
      window.history.replaceState({}, '', u.toString());
      applyTheme(themeSelect.value);
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('cb')) selectedCbId = params.get('cb');
    renderCbGrid();
    applyTheme(params.get('theme') || 'pixelstates');
    renderMode(params.get('mode') || 'war');
  </script>
</body>
</html>`;

const announcementsPreviewHtml = `<!doctype html>
<html lang="en" data-season="newyear">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Announcements Preview — PixelStates</title>
  <link rel="stylesheet" href="/src/styles/default.css" />
  <link id="annThemeCss" rel="stylesheet" href="/src/styles/theme-pixelstates.css" />
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; min-height: 100vh; background: #0f172a; color: #f8fafc; }
    .ann-preview-bar { position: sticky; top: 0; z-index: 10080; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; background: rgba(15, 23, 42, 0.94); border-bottom: 1px solid rgba(148, 163, 184, 0.28); }
    .ann-preview-tabs { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .ann-preview-tabs a, .ann-preview-tabs button, .ann-preview-bar select { padding: 6px 12px; border-radius: 7px; border: 1px solid rgba(148, 163, 184, 0.35); background: rgba(30, 41, 59, 0.9); color: #f8fafc; font-size: 13px; font-weight: 600; text-decoration: none; cursor: pointer; }
    .ann-preview-tabs button.is-active { background: #2563eb; border-color: #3b82f6; }
    .ann-preview-wrap { padding: 20px 16px 40px; max-width: 960px; margin: 0 auto; }
    .ann-fake-window { max-width: 780px; margin: 0 auto; border-radius: 14px; border: 1px solid var(--border-seperator-color, rgba(148,163,184,.35)); background: var(--window-bg, #111827); color: var(--control-txt-color, #f8fafc); padding: 14px 16px; box-shadow: 0 20px 48px rgba(0,0,0,.42); }
    .announcements-entry-backdrop.is-preview-inline { position: relative; inset: auto; min-height: calc(100vh - 56px); min-height: calc(100dvh - 56px); }
  </style>
</head>
<body>
  <header class="ann-preview-bar">
    <div class="ann-preview-tabs">
      <a href="/">&larr; Themes</a>
      <button type="button" data-view="modal" class="is-active">Entry Modal</button>
      <button type="button" data-view="window">Announcements Window</button>
    </div>
    <select id="annThemeSelect" aria-label="Theme">
      <option value="pixelstates">PixelStates</option>
      <option value="oriental">Otağ / Oriental</option>
      <option value="light-round">Light Round</option>
      <option value="dark">Dark</option>
      <option value="dark-spooky">Dark Spooky</option>
    </select>
  </header>

  <main id="annStage"></main>

  <script>
    const wideBanner = 'data:image/svg+xml,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="500" viewBox="0 0 1200 500">'
      + '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e3a8a"/><stop offset="50%" stop-color="#0f766e"/><stop offset="100%" stop-color="#7c2d12"/></linearGradient></defs>'
      + '<rect width="1200" height="500" fill="url(#g)"/><rect x="18" y="18" width="1164" height="464" fill="none" stroke="#facc15" stroke-width="6" rx="18"/>'
      + '<text x="600" y="220" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="64" font-weight="800">WINTER FESTIVAL</text>'
      + '<text x="600" y="295" text-anchor="middle" fill="#fde68a" font-family="sans-serif" font-size="34" font-weight="600">1200 × 500 Wide Banner (Edges Must Stay Visible)</text>'
      + '<text x="48" y="72" fill="#facc15" font-family="sans-serif" font-size="28" font-weight="700">TL</text>'
      + '<text x="1152" y="72" text-anchor="end" fill="#facc15" font-family="sans-serif" font-size="28" font-weight="700">TR</text>'
      + '<text x="48" y="458" fill="#facc15" font-family="sans-serif" font-size="28" font-weight="700">BL</text>'
      + '<text x="1152" y="458" text-anchor="end" fill="#facc15" font-family="sans-serif" font-size="28" font-weight="700">BR</text>'
      + '</svg>'
    );
    const tallPortrait = 'data:image/svg+xml,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960" viewBox="0 0 540 960">'
      + '<defs><linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#581c87"/><stop offset="100%" stop-color="#0f172a"/></linearGradient></defs>'
      + '<rect width="540" height="960" fill="url(#g2)"/><rect x="16" y="16" width="508" height="928" fill="none" stroke="#38bdf8" stroke-width="6" rx="16"/>'
      + '<text x="270" y="70" text-anchor="middle" fill="#7dd3fc" font-family="sans-serif" font-size="28" font-weight="700">TOP EDGE</text>'
      + '<text x="270" y="470" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="44" font-weight="800">540 × 960</text>'
      + '<text x="270" y="528" text-anchor="middle" fill="#e2e8f0" font-family="sans-serif" font-size="28">Tall Portrait Poster</text>'
      + '<text x="270" y="908" text-anchor="middle" fill="#7dd3fc" font-family="sans-serif" font-size="28" font-weight="700">BOTTOM EDGE</text>'
      + '</svg>'
    );
    const squareArt = 'data:image/svg+xml,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="700" height="700" viewBox="0 0 700 700">'
      + '<rect width="700" height="700" fill="#14532d"/><rect x="16" y="16" width="668" height="668" fill="none" stroke="#86efac" stroke-width="6" rx="18"/>'
      + '<text x="350" y="340" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="52" font-weight="800">700 × 700</text>'
      + '<text x="350" y="405" text-anchor="middle" fill="#bbf7d0" font-family="sans-serif" font-size="30">Square Artwork</text>'
      + '</svg>'
    );

    const sampleCards = [
      '<article class="announcement-card is-cat-event is-role-admin is-pinned is-festive">'
        + '<div class="garland is-top" aria-hidden="true"></div>'
        + '<div class="garland is-bottom" aria-hidden="true"></div>'
        + '<header class="announcement-card-head">'
          + '<div class="announcement-card-badges"><span class="announcement-cat-badge is-cat-event">Event</span><span class="announcement-pin-badge">Pinned</span></div>'
          + '<div class="announcement-card-meta"><time class="announcement-card-date">Dec 26, 2026, 12:00</time></div>'
        + '</header>'
        + '<h3 class="announcement-card-title">New Year Diplomacy &amp; Winter Festival Update — Full Details</h3>'
        + '<div class="announcement-card-body">'
          + '<p>We have launched the Winter Festival across all canvases with updated diplomacy tools, refreshed Casus Belli options, and full heraldic war and peace declarations. Players can now review exact treasury coin costs before declaring war and enjoy seasonal bundles throughout the holiday week.</p>'
          + '<p>Make sure to check the updated NAP &amp; Territory Map tools on both desktop and mobile devices. Every active Non-Aggression Pact now cleanly prevents conflicting coalition wars and calls to arms against your pact partners.</p>'
        + '</div>'
        + '<div class="announcement-media-gallery is-single">'
          + '<figure class="announcement-media-item is-image">'
            + '<button type="button" class="announcement-media-photo-btn"><img class="announcement-media-img" src="' + wideBanner + '" alt="Winter Festival Banner" /></button>'
            + '<figcaption class="announcement-media-caption">Wide 1200×500 festival banner — all four corner markers (TL/TR/BL/BR) should be clearly visible.</figcaption>'
          + '</figure>'
        + '</div>'
        + '<footer class="announcement-card-signature"><span>By</span><strong class="announcement-card-author">PixelStates</strong><span class="announcement-role-tag">(Admin)</span></footer>'
      + '</article>',

      '<article class="announcement-card is-cat-update is-role-mod">'
        + '<header class="announcement-card-head">'
          + '<div class="announcement-card-badges"><span class="announcement-cat-badge is-cat-update">Update</span></div>'
          + '<div class="announcement-card-meta"><time class="announcement-card-date">Dec 25, 2026, 18:30</time></div>'
        + '</header>'
        + '<h3 class="announcement-card-title">Gallery Showcase: Mixed Portrait &amp; Square Posters</h3>'
        + '<div class="announcement-card-body">'
          + '<p>Here is a multi-media announcement combining a tall portrait poster alongside a square faction artwork. Neither image should be awkwardly cropped or mismatched in height.</p>'
        + '</div>'
        + '<div class="announcement-media-gallery is-grid">'
          + '<figure class="announcement-media-item is-image">'
            + '<button type="button" class="announcement-media-photo-btn"><img class="announcement-media-img" src="' + tallPortrait + '" alt="Portrait Poster" /></button>'
            + '<figcaption class="announcement-media-caption">Tall 540×960 poster — TOP EDGE &amp; BOTTOM EDGE must stay visible.</figcaption>'
          + '</figure>'
          + '<figure class="announcement-media-item is-image">'
            + '<button type="button" class="announcement-media-photo-btn"><img class="announcement-media-img" src="' + squareArt + '" alt="Square Art" /></button>'
            + '<figcaption class="announcement-media-caption">Square 700×700 artwork.</figcaption>'
          + '</figure>'
        + '</div>'
        + '<footer class="announcement-card-signature"><span>By</span><strong class="announcement-card-author">ModeratorOne</strong><span class="announcement-role-tag">(Moderator)</span></footer>'
      + '</article>',
    ].join('');

    const stage = document.getElementById('annStage');
    const themeSelect = document.getElementById('annThemeSelect');
    const themeLink = document.getElementById('annThemeCss');
    const viewButtons = Array.from(document.querySelectorAll('[data-view]'));

    function renderView(view) {
      viewButtons.forEach((b) => b.classList.toggle('is-active', b.dataset.view === view));
      if (view === 'window') {
        stage.innerHTML = '<div class="ann-preview-wrap"><div class="ann-fake-window"><div class="content announcements-window">'
          + '<div class="announcements-window-feed"><div class="announcements-window-feed-head"><h3>Announcements</h3>'
          + '<button type="button" class="announcements-btn-secondary">Refresh</button></div>'
          + '<div class="announcements-card-list">' + sampleCards + '</div></div></div></div></div>';
      } else {
        stage.innerHTML = '<div class="announcements-entry-backdrop is-preview-inline" role="presentation">'
          + '<div class="announcements-entry-modal" role="dialog" aria-modal="true">'
          + '<header class="announcements-entry-header"><div class="announcements-entry-heading">'
          + '<span class="announcements-entry-icon" aria-hidden="true">📣</span>'
          + '<div><h2 id="entry-announcements-title">Announcements</h2></div></div>'
          + '<button type="button" class="announcements-entry-close" aria-label="Close">✕</button></header>'
          + '<div class="announcements-entry-body">' + sampleCards + '</div>'
          + '<footer class="announcements-entry-footer">'
          + '<label class="announcements-dismiss-label"><input type="checkbox" checked /><span>Don\\x27t show again until next announcement</span></label>'
          + '<div class="announcements-entry-actions"><button type="button" class="announcements-btn-primary">Continue to Game</button></div>'
          + '</footer></div></div>';
      }
    }

    viewButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const u = new URL(window.location.href);
        u.searchParams.set('view', btn.dataset.view);
        window.history.replaceState({}, '', u.toString());
        renderView(btn.dataset.view);
      });
    });

    function applyTheme(name) {
      themeSelect.value = name;
      themeLink.href = '/src/styles/theme-' + name + '.css';
    }
    themeSelect.addEventListener('change', () => {
      const u = new URL(window.location.href);
      u.searchParams.set('theme', themeSelect.value);
      window.history.replaceState({}, '', u.toString());
      applyTheme(themeSelect.value);
    });

    const p = new URLSearchParams(window.location.search);
    applyTheme(p.get('theme') || 'pixelstates');
    renderView(p.get('view') || 'modal');
  </script>
</body>
</html>`;

http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

  if (urlPath === '/themes' || urlPath === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(themesShowcaseHtml);
    return;
  }

  if (urlPath === '/mobile-hud-frame') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(mobileHudFrameHtml);
    return;
  }

  if (urlPath === '/mobile-gui') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(previewShellHtml);
    return;
  }

  if (urlPath === '/bannerlord') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(bannerlordHtml);
    return;
  }

  if (urlPath === '/christmas-vip') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(christmasVipHtml);
    return;
  }

  if (urlPath === '/culture-reform') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(cultureReformHtml);
    return;
  }

  if (urlPath === '/diplomacy') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(diplomacyPreviewHtml);
    return;
  }

  if (urlPath === '/announcements') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(announcementsPreviewHtml);
    return;
  }

  if (
    urlPath === '/src/utils/hudVisibility.js'
    || urlPath === '/src/utils/factionGovernance.js'
    || urlPath === '/src/utils/casusBelli.js'
    || (urlPath.startsWith('/src/styles/') && urlPath.endsWith('.css'))
  ) {
    const filePath = path.resolve(srcDir, urlPath.slice('/src/'.length));
    if (filePath.startsWith(srcDir) && fs.existsSync(filePath)) {
      const ct = urlPath.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8';
      res.writeHead(200, { 'Content-Type': ct, 'Cache-Control': 'no-cache' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }
  }

  if (urlPath.startsWith('/assets/')) {
    const filePath = path.resolve(publicDir, urlPath.slice(1));
    if (filePath.startsWith(publicDir) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*',
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(themesShowcaseHtml);
}).listen(port, '0.0.0.0', () => {
  console.log('Preview server listening on', port);
});
