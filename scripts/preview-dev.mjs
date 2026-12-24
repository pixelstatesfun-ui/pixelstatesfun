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
      <button type="button" class="btn active" data-w="390" data-h="844">Phone 390×844 (33px)</button>
      <button type="button" class="btn" data-w="360" data-h="640">Narrow 360×640 (30px)</button>
      <button type="button" class="btn" data-w="740" data-h="380">Landscape 740×380</button>
      <button type="button" class="btn" data-full="1">Full Pane</button>
    </div>
    <span class="toolbar-sep" aria-hidden="true"></span>
    <div class="toolbar-group" role="group" aria-label="Quick states">
      <button type="button" class="btn" id="btnToggleAll">Toggle All Panels</button>
      <a class="btn" href="/bannerlord">Bannerlord Map</a>
    </div>
    <span class="hint">Tap any HUD button inside the screen to test it live.</span>
  </header>
  <main class="viewport-stage">
    <div id="deviceFrame" class="device-frame" style="width: 390px; height: min(844px, calc(100vh - 86px));">
      <iframe id="hudFrame" src="/mobile-hud-frame" title="Interactive Mobile HUD Preview"></iframe>
    </div>
  </main>
  <script>
    const frameBox = document.getElementById('deviceFrame');
    const iframe = document.getElementById('hudFrame');
    const presetBtns = Array.from(document.querySelectorAll('[data-w],[data-full]'));
    const toggleAllBtn = document.getElementById('btnToggleAll');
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
        <p>Mobile window header buttons are sized at 30×30px to match the compact mobile HUD.</p>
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

    window.addEventListener('message', (event) => {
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

http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

  if (urlPath === '/mobile-hud-frame') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(mobileHudFrameHtml);
    return;
  }

  if (urlPath === '/bannerlord') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(bannerlordHtml);
    return;
  }

  if (urlPath === '/src/styles/default.css' || urlPath === '/src/utils/hudVisibility.js') {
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
  res.end(previewShellHtml);
}).listen(port, '0.0.0.0', () => {
  console.log('Preview server listening on', port);
});
