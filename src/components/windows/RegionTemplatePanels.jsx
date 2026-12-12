/**
 * Modular control panels for RegionTemplateGenerator:
 * - PaletteSwatches (30-color locked PixelStates palette)
 * - BorderStyleBox (ordered 1..N color bands, thickness, border pattern style)
 * - CityFontControls (font family, custom font upload, size, color & outline)
 * - CustomArtManager (multi-layer art uploader + manual placement controls)
 */

import { useState, useRef } from 'preact/hooks';
import { t } from 'ttag';

import {
  BORDER_STYLES,
  FILL_MODES,
  FLAG_FIT_MODES,
  FLAG_ORIENTATIONS,
  FONT_PRESETS,
  MAX_BORDER_BANDS,
  MAX_FLAG_STRIPES,
  REGION_GAME_PALETTE_HEX,
  filterSubRegionsByQuery,
  normalizeFlagStripes,
} from '../../utils/regionTemplateEngine.js';

const DEFAULT_NEXT_BAND_COLORS = [
  '#000000',
  '#ffffff',
  '#e50000',
  '#fff889',
  '#0083c7',
  '#02be01',
  '#cf6ee4',
  '#e59500',
];

export function PaletteSwatches({ selectedHex, onSelect, readOnly = false }) {
  return (
    <div className="rtg-swatch-grid">
      {REGION_GAME_PALETTE_HEX.map((hex) => {
        const isSelected = !readOnly
          && hex.toLowerCase() === String(selectedHex || '').toLowerCase();
        if (readOnly) {
          return (
            <span
              key={hex}
              className="rtg-swatch rtg-swatch-readonly"
              style={{ backgroundColor: hex }}
              title={hex}
            />
          );
        }
        return (
          <button
            key={hex}
            type="button"
            className={`rtg-swatch${isSelected ? ' selected' : ''}`}
            style={{ backgroundColor: hex }}
            title={hex}
            aria-label={hex}
            aria-pressed={isSelected}
            onClick={() => onSelect(hex)}
          />
        );
      })}
    </div>
  );
}

export function BorderStyleBox({
  bands,
  onChangeBands,
  borderStyle,
  onChangeBorderStyle,
}) {
  const [selectedBandIdx, setSelectedBandIdx] = useState(0);
  const safeIdx = Math.max(0, Math.min(selectedBandIdx, Math.max(0, bands.length - 1)));
  const activeBand = bands[safeIdx] || null;
  const totalPx = bands.reduce(
    (sum, b) => sum + Math.max(0, Math.round(Number(b.thickness) || 0)),
    0,
  );

  const addBand = () => {
    if (bands.length >= MAX_BORDER_BANDS) return;
    const nextColor = DEFAULT_NEXT_BAND_COLORS[bands.length % DEFAULT_NEXT_BAND_COLORS.length];
    const next = [
      ...bands,
      {
        id: `band-${Date.now()}-${bands.length}`,
        color: nextColor,
        thickness: 2,
      },
    ];
    onChangeBands(next);
    setSelectedBandIdx(next.length - 1);
  };

  const updateBand = (index, patch) => {
    const next = bands.map((b, i) => (i === index ? { ...b, ...patch } : b));
    onChangeBands(next);
  };

  const removeBand = (index) => {
    const next = bands.filter((_, i) => i !== index);
    onChangeBands(next);
    setSelectedBandIdx(Math.max(0, Math.min(safeIdx, next.length - 1)));
  };

  const moveBand = (index, dir) => {
    const target = index + dir;
    if (target < 0 || target >= bands.length) return;
    const next = bands.slice();
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    onChangeBands(next);
    setSelectedBandIdx(target);
  };

  const applyPreset = (presetBands, style = borderStyle) => {
    const stamped = presetBands.map((b, i) => ({
      id: `preset-${Date.now()}-${i}`,
      color: b.color,
      thickness: b.thickness,
    }));
    onChangeBands(stamped);
    onChangeBorderStyle(style);
    setSelectedBandIdx(0);
  };

  const activeNum = safeIdx + 1;

  return (
    <div className="rtg-border-box" data-testid="rtg-border-style-box">
      <div className="rtg-slider-head">
        <strong>{t`Outer Border Style & Color Layers`}</strong>
        <span className="rtg-mono">
          {t`Total`}: {totalPx} px
        </span>
      </div>

      {/* Border Pattern Style */}
      <div className="rtg-two-col">
        <select
          className="rtg-select"
          aria-label={t`Border Pattern Style`}
          value={borderStyle}
          onChange={(e) => onChangeBorderStyle(e.target.value)}
        >
          <option value={BORDER_STYLES.SOLID}>{t`Solid (Continuous)`}</option>
          <option value={BORDER_STYLES.DASHED}>{t`Dashed`}</option>
          <option value={BORDER_STYLES.DOTTED}>{t`Dotted`}</option>
          <option value={BORDER_STYLES.CHECKER}>{t`Checkerboard (2-Tone)`}</option>
        </select>

        <button
          type="button"
          className="rtg-btn rtg-btn-secondary"
          disabled={bands.length >= MAX_BORDER_BANDS}
          onClick={addBand}
        >
          + {t`Add Color Layer`}
        </button>
      </div>

      {/* Quick Presets */}
      <div className="rtg-quick-chips">
        <button
          type="button"
          className="rtg-chip-btn"
          onClick={() => applyPreset([{ color: '#000000', thickness: 3 }], BORDER_STYLES.SOLID)}
        >
          {t`Single (3px)`}
        </button>
        <button
          type="button"
          className="rtg-chip-btn"
          onClick={() => applyPreset([
            { color: '#000000', thickness: 2 },
            { color: '#ffffff', thickness: 2 },
          ], BORDER_STYLES.SOLID)}
        >
          {t`Double (B/W)`}
        </button>
        <button
          type="button"
          className="rtg-chip-btn"
          onClick={() => applyPreset([
            { color: '#000000', thickness: 2 },
            { color: '#ffffff', thickness: 1 },
            { color: '#e50000', thickness: 2 },
          ], BORDER_STYLES.SOLID)}
        >
          {t`Triple Stripe`}
        </button>
        <button
          type="button"
          className="rtg-chip-btn"
          onClick={() => applyPreset([
            { color: '#000000', thickness: 1 },
            { color: '#e50000', thickness: 1 },
            { color: '#fff889', thickness: 1 },
            { color: '#02be01', thickness: 1 },
            { color: '#0083c7', thickness: 1 },
          ], BORDER_STYLES.SOLID)}
        >
          {t`5-Color Stripe`}
        </button>
        <button
          type="button"
          className="rtg-chip-btn"
          onClick={() => applyPreset([], BORDER_STYLES.SOLID)}
        >
          {t`None (0px)`}
        </button>
      </div>

      {/* Live Visual Band Preview */}
      {bands.length > 0 && (
        <div className="rtg-band-preview" title={t`Outermost (1st) to Innermost`}>
          {bands.map((b, i) => {
            const bandNum = i + 1;
            const bandW = Math.max(1, Number(b.thickness) || 1);
            return (
              <div
                key={b.id}
                className="rtg-band-preview-seg"
                style={{
                  backgroundColor: b.color,
                  flexGrow: bandW,
                }}
                title={`${bandNum}. ${t`Color`}: ${b.color} (${bandW} px)`}
              />
            );
          })}
        </div>
      )}

      {/* Ordered Band List: 1st Color, 2nd Color, 3rd Color... */}
      {bands.length === 0 ? (
        <div className="rtg-field-hint">
          {t`No outer border. Click "+ Add Color Layer" to add 1st, 2nd, 3rd... border colors.`}
        </div>
      ) : (
        <div className="rtg-band-list">
          {bands.map((band, idx) => {
            const isSelected = idx === safeIdx;
            const orderNum = idx + 1;
            return (
              <div
                key={band.id}
                className={`rtg-band-row${isSelected ? ' active' : ''}`}
              >
                <button
                  type="button"
                  className="rtg-band-select-btn"
                  onClick={() => setSelectedBandIdx(idx)}
                  aria-pressed={isSelected}
                >
                  <span
                    className="rtg-band-swatch"
                    style={{ backgroundColor: band.color }}
                  />
                  <span className="rtg-band-label">
                    {t`${orderNum}. Color`}
                  </span>
                </button>

                <div className="rtg-band-thick-ctrl">
                  <input
                    type="range"
                    min="1"
                    max="12"
                    step="1"
                    aria-label={t`${orderNum}. Color Thickness`}
                    value={band.thickness}
                    onInput={(e) => updateBand(idx, { thickness: Number(e.target.value) })}
                  />
                  <span className="rtg-mono rtg-band-px">{band.thickness}px</span>
                </div>

                <div className="rtg-band-actions">
                  <button
                    type="button"
                    className="rtg-btn rtg-btn-xs"
                    disabled={idx === 0}
                    aria-label={t`Move ${orderNum}. color outward`}
                    title={t`Move Outward`}
                    onClick={() => moveBand(idx, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="rtg-btn rtg-btn-xs"
                    disabled={idx === bands.length - 1}
                    aria-label={t`Move ${orderNum}. color inward`}
                    title={t`Move Inward`}
                    onClick={() => moveBand(idx, 1)}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="rtg-btn rtg-btn-xs rtg-danger-btn"
                    aria-label={t`Remove ${orderNum}. color`}
                    title={t`Remove`}
                    onClick={() => removeBand(idx)}
                  >
                    ×
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 30-Color Picker for Selected Band */}
      {activeBand && (
        <div className="rtg-palette-block">
          <div className="rtg-slider-head">
            <span>{t`Pick color for Layer ${activeNum}`}</span>
            <span className="rtg-mono">{activeBand.color}</span>
          </div>
          <PaletteSwatches
            selectedHex={activeBand.color}
            onSelect={(hex) => updateBand(safeIdx, { color: hex })}
          />
        </div>
      )}
    </div>
  );
}

export function CityFontControls({
  fontId,
  onChangeFontId,
  fontSize,
  onChangeFontSize,
  textColor,
  onChangeTextColor,
  outlineEnabled,
  onChangeOutlineEnabled,
  customFonts,
  onUploadFontFile,
  onRemoveCustomFont,
}) {
  const fontInputRef = useRef(null);

  return (
    <div className="rtg-font-box">
      <div className="rtg-slider-head">
        <strong>{t`City / Region Label Font & Size`}</strong>
        <span className="rtg-mono">{fontSize} px</span>
      </div>

      <select
        className="rtg-select"
        aria-label={t`City / Region Font`}
        value={fontId}
        onChange={(e) => onChangeFontId(e.target.value)}
      >
        <optgroup label={t`Built-in Fonts`}>
          {FONT_PRESETS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </optgroup>
        {customFonts.length > 0 && (
          <optgroup label={t`Uploaded Custom Fonts`}>
            {customFonts.map((cf) => (
              <option key={cf.id} value={cf.id}>
                {cf.familyName}
              </option>
            ))}
          </optgroup>
        )}
      </select>

      <div className="rtg-slider-group">
        <div className="rtg-slider-head">
          <span>{t`City Name Size`}</span>
          <span className="rtg-mono">{fontSize} px</span>
        </div>
        <input
          type="range"
          min="7"
          max="72"
          step="1"
          aria-label={t`City Name Size`}
          value={fontSize}
          onInput={(e) => onChangeFontSize(Number(e.target.value))}
        />
      </div>

      <label className="rtg-check-label">
        <input
          type="checkbox"
          checked={outlineEnabled}
          onChange={(e) => onChangeOutlineEnabled(e.target.checked)}
        />
        <span>{t`Black Outline Behind City Names`}</span>
      </label>

      <div className="rtg-palette-block">
        <div className="rtg-slider-head">
          <span>{t`City Name Color`}</span>
          <span className="rtg-mono">{textColor}</span>
        </div>
        <PaletteSwatches
          selectedHex={textColor}
          onSelect={onChangeTextColor}
        />
      </div>

      <div className="rtg-dropzone">
        <label className="rtg-field-label">
          {t`Upload Custom Font (.ttf, .otf, .woff, .woff2)`}
        </label>
        <input
          ref={fontInputRef}
          type="file"
          className="rtg-file-input"
          accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onUploadFontFile(file);
              if (fontInputRef.current) fontInputRef.current.value = '';
            }
          }}
        />
      </div>

      {customFonts.length > 0 && (
        <div className="rtg-custom-font-list">
          {customFonts.map((cf) => (
            <span key={cf.id} className="rtg-font-chip">
              <span style={{ fontFamily: `"${cf.familyName}", sans-serif` }}>
                {cf.familyName}
              </span>
              <button
                type="button"
                className="rtg-font-chip-del"
                aria-label={t`Remove font`}
                onClick={() => onRemoveCustomFont(cf.id)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function CollapsibleCard({
  sectionId,
  step,
  title,
  meta = null,
  headerAction = null,
  isOpen,
  onToggle,
  testId = null,
  children,
}) {
  const panelId = `rtg-section-panel-${sectionId}`;
  return (
    <section
      className={`rtg-card rtg-collapsible-card${isOpen ? ' is-open' : ' is-collapsed'}`}
      data-testid={testId || `rtg-section-${sectionId}`}
    >
      <div className="rtg-card-head rtg-collapsible-head">
        <button
          type="button"
          className="rtg-accordion-trigger"
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
        >
          <span className="rtg-accordion-left">
            <span className="rtg-step-badge">{step}</span>
            <span className="rtg-accordion-title">{title}</span>
          </span>
          <span className="rtg-accordion-right">
            {meta && <span className="rtg-meta-tag rtg-accordion-meta">{meta}</span>}
            <span
              className={`rtg-accordion-chevron${isOpen ? ' is-open' : ''}`}
              aria-hidden="true"
            >
              ▸
            </span>
          </span>
        </button>
        {headerAction && (
          <div className="rtg-accordion-action">{headerAction}</div>
        )}
      </div>

      {isOpen && (
        <div id={panelId} className="rtg-collapsible-body">
          {children}
        </div>
      )}
    </section>
  );
}

export function CustomArtManager({
  artLayers,
  selectedArtId,
  onSelectArtId,
  onUploadArtFiles,
  onUpdateArtLayer,
  onRemoveArtLayer,
  onMoveArtLayer,
  onCenterArtLayer,
  showArtFrames,
  onToggleArtFrames,
  hasBounds,
  isOpen = true,
  onToggleOpen = null,
}) {
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef(null);
  const selectedLayer = artLayers.find((l) => l.id === selectedArtId) || null;
  const layerMeta = `${artLayers.length} ${t`layer`}`;

  return (
    <CollapsibleCard
      sectionId="art"
      step="4"
      title={t`Custom Art & Manual Placement`}
      meta={layerMeta}
      isOpen={isOpen}
      onToggle={onToggleOpen || (() => {})}
      testId="rtg-custom-art-card"
    >

      <div
        className={`rtg-dropzone${dragActive ? ' drag-active' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files?.length) {
            onUploadArtFiles(e.dataTransfer.files);
          }
        }}
      >
        <label className="rtg-field-label">
          {t`Upload Custom Art / Logo / Flag (PNG/JPG/WebP)`}
        </label>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="rtg-file-input"
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => {
            if (e.target.files?.length) {
              onUploadArtFiles(e.target.files);
              if (inputRef.current) inputRef.current.value = '';
            }
          }}
        />
      </div>

      <div className="rtg-field-hint">
        {t`Drag uploaded art directly on the preview canvas to position it, or resize from its bottom-right corner handle.`}
      </div>

      {artLayers.length > 0 && (
        <>
          <label className="rtg-check-label">
            <input
              type="checkbox"
              checked={showArtFrames}
              onChange={(e) => onToggleArtFrames(e.target.checked)}
            />
            <span>{t`Show Interactive Drag Handles on Preview`}</span>
          </label>

          <div className="rtg-art-list">
            {artLayers.map((layer, idx) => {
              const isSelected = layer.id === selectedArtId;
              return (
                <div
                  key={layer.id}
                  className={`rtg-art-row${isSelected ? ' active' : ''}`}
                >
                  <button
                    type="button"
                    className="rtg-art-row-main"
                    onClick={() => onSelectArtId(layer.id)}
                  >
                    <img
                      src={layer.previewUrl}
                      alt={layer.name}
                      className="rtg-art-thumb"
                    />
                    <span className="rtg-art-meta">
                      <span className="rtg-art-name">{layer.name}</span>
                      <span className="rtg-art-dims">
                        {Math.round(layer.width * layer.scale)}×{Math.round(layer.height * layer.scale)} px
                        {' • '}X:{Math.round(layer.x)} Y:{Math.round(layer.y)}
                      </span>
                    </span>
                  </button>

                  <div className="rtg-band-actions">
                    <button
                      type="button"
                      className="rtg-btn rtg-btn-xs"
                      title={layer.visible ? t`Hide Layer` : t`Show Layer`}
                      aria-label={layer.visible ? t`Hide Layer` : t`Show Layer`}
                      onClick={() => onUpdateArtLayer(
                        layer.id,
                        { visible: !layer.visible },
                        true,
                      )}
                    >
                      {layer.visible ? '👁' : '🚫'}
                    </button>
                    <button
                      type="button"
                      className="rtg-btn rtg-btn-xs"
                      disabled={idx === 0}
                      title={t`Move Up`}
                      aria-label={t`Move Up`}
                      onClick={() => onMoveArtLayer(idx, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="rtg-btn rtg-btn-xs"
                      disabled={idx === artLayers.length - 1}
                      title={t`Move Down`}
                      aria-label={t`Move Down`}
                      onClick={() => onMoveArtLayer(idx, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="rtg-btn rtg-btn-xs rtg-danger-btn"
                      title={t`Delete Art`}
                      aria-label={t`Delete Art`}
                      onClick={() => onRemoveArtLayer(layer.id)}
                    >
                      ×
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {selectedLayer && (
            <div className="rtg-divider-block">
              <div className="rtg-slider-head">
                <strong>{selectedLayer.name}</strong>
                <div className="rtg-subregion-actions">
                  <button
                    type="button"
                    className="rtg-btn rtg-btn-xs"
                    disabled={!hasBounds}
                    onClick={() => onCenterArtLayer(selectedLayer.id)}
                  >
                    {t`Center`}
                  </button>
                  <button
                    type="button"
                    className="rtg-btn rtg-btn-xs"
                    onClick={() => onUpdateArtLayer(selectedLayer.id, { scale: 1 }, true)}
                  >
                    1x
                  </button>
                </div>
              </div>

              <div className="rtg-two-col">
                <label className="rtg-num-field">
                  <span>X (px)</span>
                  <input
                    type="number"
                    className="rtg-input rtg-mono"
                    value={Math.round(selectedLayer.x)}
                    onInput={(e) => onUpdateArtLayer(
                      selectedLayer.id,
                      { x: Number(e.target.value) || 0 },
                      false,
                    )}
                    onChange={(e) => onUpdateArtLayer(
                      selectedLayer.id,
                      { x: Number(e.target.value) || 0 },
                      true,
                    )}
                  />
                </label>
                <label className="rtg-num-field">
                  <span>Y (px)</span>
                  <input
                    type="number"
                    className="rtg-input rtg-mono"
                    value={Math.round(selectedLayer.y)}
                    onInput={(e) => onUpdateArtLayer(
                      selectedLayer.id,
                      { y: Number(e.target.value) || 0 },
                      false,
                    )}
                    onChange={(e) => onUpdateArtLayer(
                      selectedLayer.id,
                      { y: Number(e.target.value) || 0 },
                      true,
                    )}
                  />
                </label>
              </div>

              <div className="rtg-slider-group">
                <div className="rtg-slider-head">
                  <span>{t`Art Scale`}</span>
                  <span className="rtg-mono">{selectedLayer.scale.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="6.0"
                  step="0.05"
                  aria-label={t`Art Scale`}
                  value={selectedLayer.scale}
                  onInput={(e) => onUpdateArtLayer(
                    selectedLayer.id,
                    { scale: parseFloat(e.target.value) || 1 },
                    false,
                  )}
                  onChange={(e) => onUpdateArtLayer(
                    selectedLayer.id,
                    { scale: parseFloat(e.target.value) || 1 },
                    true,
                  )}
                />
              </div>

              <div className="rtg-slider-group">
                <div className="rtg-slider-head">
                  <span>{t`Opacity`}</span>
                  <span className="rtg-mono">
                    {Math.round(selectedLayer.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  aria-label={t`Opacity`}
                  value={selectedLayer.opacity}
                  onInput={(e) => onUpdateArtLayer(
                    selectedLayer.id,
                    { opacity: parseFloat(e.target.value) || 1 },
                    false,
                  )}
                  onChange={(e) => onUpdateArtLayer(
                    selectedLayer.id,
                    { opacity: parseFloat(e.target.value) || 1 },
                    true,
                  )}
                />
              </div>

              <label className="rtg-check-label">
                <input
                  type="checkbox"
                  checked={selectedLayer.clipToBoundary}
                  onChange={(e) => onUpdateArtLayer(
                    selectedLayer.id,
                    { clipToBoundary: e.target.checked },
                    true,
                  )}
                />
                <span>{t`Clip Art Inside Country Boundary`}</span>
              </label>
            </div>
          )}
        </>
      )}
    </CollapsibleCard>
  );
}

export function SubRegionSelector({
  subRegions,
  selectedIds,
  highlightedSubRegionId,
  isIsolated,
  isolatedRegionIds,
  basketRegionIds = [],
  onToggleSelect,
  onSelectMany,
  onClearSelection,
  onIsolateSelected,
  onIsolateSingle,
  onAddSelectedToBasket = null,
  onAddSingleToBasket = null,
  onToggleHighlight,
  onClearHighlight,
  onBackToMain,
}) {
  const [filterQuery, setFilterQuery] = useState('');

  const selectedSet = new Set(selectedIds || []);
  const isolatedSet = new Set(isolatedRegionIds || []);
  const basketSet = new Set((basketRegionIds || []).map(String));
  const filteredRegions = filterSubRegionsByQuery(subRegions, filterQuery);
  const selectedRegions = subRegions.filter((r) => selectedSet.has(r.id));
  const selectedCount = selectedRegions.length;
  const visibleCount = filteredRegions.length;
  const totalCount = subRegions.length;

  return (
    <div className="rtg-divider-block rtg-subregion-box">
      <div className="rtg-slider-head">
        <strong>
          {t`Sub-regions`} ({totalCount})
        </strong>
        <div className="rtg-subregion-actions">
          {highlightedSubRegionId !== null && (
            <button
              type="button"
              className="rtg-link-btn"
              onClick={onClearHighlight}
            >
              {t`Clear Highlight`}
            </button>
          )}
          {selectedCount > 0 && (
            <button
              type="button"
              className="rtg-link-btn rtg-danger-link"
              onClick={onClearSelection}
            >
              {t`Clear Selection`}
            </button>
          )}
        </div>
      </div>

      {/* Multi-term Turkish-folded filter input */}
      <div className="rtg-subregion-filter-row">
        <input
          type="text"
          className="rtg-input"
          value={filterQuery}
          aria-label={t`Filter sub-regions`}
          placeholder={t`Search regions (e.g. Diyarbakır, Urfa, Mardin)`}
          onInput={(e) => setFilterQuery(e.target.value)}
        />
        {visibleCount > 0 && (
          <button
            type="button"
            className="rtg-btn rtg-btn-xs"
            title={t`Select all currently visible regions`}
            onClick={() => onSelectMany(filteredRegions.map((r) => r.id))}
          >
            {filterQuery.trim()
              ? t`Select Matching (${visibleCount})`
              : t`Select All`}
          </button>
        )}
      </div>

      {/* Selected regions chips + batch combine / isolate actions */}
      {selectedCount > 0 && (
        <div className="rtg-selected-subregions-bar">
          <div className="rtg-selected-chips">
            {selectedRegions.map((reg) => {
              const regName = reg.name;
              return (
                <span key={reg.id} className="rtg-font-chip rtg-region-chip">
                  <span>{regName}</span>
                  <button
                    type="button"
                    aria-label={t`Deselect ${regName}`}
                    onClick={() => onToggleSelect(reg.id)}
                  >
                    ×
                  </button>
                </span>
              );
            })}
          </div>
          <div className="rtg-selected-actions">
            {onAddSelectedToBasket && (
              <button
                type="button"
                className="rtg-btn rtg-btn-primary rtg-btn-full"
                title={t`Add selected regions to the persistent combined template (keeps regions from other countries)`}
                onClick={() => onAddSelectedToBasket(selectedRegions)}
              >
                {t`+ Add Selected to Combined (${selectedCount})`}
              </button>
            )}
            <button
              type="button"
              className={`rtg-btn ${onAddSelectedToBasket ? 'rtg-btn-secondary' : 'rtg-btn-primary'} rtg-btn-full`}
              onClick={() => onIsolateSelected(selectedRegions)}
            >
              {t`Isolate Selected Regions (${selectedCount})`}
            </button>
            {isIsolated && (
              <button
                type="button"
                className="rtg-btn rtg-btn-warn rtg-btn-xs"
                onClick={onBackToMain}
              >
                {t`Back to Main Country`}
              </button>
            )}
          </div>
        </div>
      )}

      {selectedCount === 0 && (
        <div className="rtg-field-hint">
          {t`Check multiple provinces or districts, or press + Add to combine regions across different countries onto one template.`}
        </div>
      )}

      <div className="rtg-subregion-list">
        {filteredRegions.length === 0 && (
          <div className="rtg-subregion-empty">
            {t`No matching sub-regions found.`}
          </div>
        )}
        {filteredRegions.map((reg) => {
          const isHighlighted = highlightedSubRegionId === reg.id;
          const isChecked = selectedSet.has(reg.id);
          const isActiveIsolated = isIsolated && isolatedSet.has(reg.id);
          const isInBasket = basketSet.has(String(reg.basketKey || reg.id));
          return (
            <div
              key={reg.id}
              className={
                `rtg-subregion-row${isHighlighted ? ' highlighted' : ''}`
                + `${isChecked ? ' selected' : ''}`
                + `${isActiveIsolated ? ' isolated-active' : ''}`
              }
            >
              <label className="rtg-subregion-check">
                <input
                  type="checkbox"
                  checked={isChecked}
                  onChange={() => onToggleSelect(reg.id)}
                />
                <span className="rtg-subregion-name" title={reg.name}>
                  {reg.name}
                </span>
              </label>
              <div className="rtg-subregion-actions">
                {onAddSingleToBasket && (
                  <button
                    type="button"
                    className={`rtg-inline-add-btn${isInBasket ? ' added' : ''}`}
                    title={t`Add this region to the combined template`}
                    onClick={() => onAddSingleToBasket(reg)}
                  >
                    {isInBasket ? t`✓ Added` : t`+ Add`}
                  </button>
                )}
                <button
                  type="button"
                  className={`rtg-btn rtg-btn-xs${isHighlighted ? ' rtg-btn-primary' : ''}`}
                  onClick={() => onToggleHighlight(reg.id)}
                >
                  {isHighlighted ? t`Highlighted` : t`Highlight`}
                </button>
                <button
                  type="button"
                  className="rtg-btn rtg-btn-xs rtg-btn-secondary"
                  onClick={() => onIsolateSingle(reg)}
                >
                  {t`Isolate`}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const DEFAULT_STRIPE_COLORS = [
  '#0083c7',
  '#e50000',
  '#02be01',
  '#ffffff',
  '#e5d900',
  '#000000',
  '#e59500',
  '#0000ea',
];

function buildFlagPreviewGradient(normalizedStripes, orientation) {
  let angle = '180deg';
  if (orientation === FLAG_ORIENTATIONS.VERTICAL) {
    angle = '90deg';
  } else if (orientation === FLAG_ORIENTATIONS.DIAGONAL_DOWN) {
    angle = '135deg';
  } else if (orientation === FLAG_ORIENTATIONS.DIAGONAL_UP) {
    angle = '45deg';
  }

  const stops = [];
  for (const s of normalizedStripes) {
    const startPct = (s.startT * 100).toFixed(2);
    const endPct = (s.endT * 100).toFixed(2);
    stops.push(`${s.color} ${startPct}%`, `${s.color} ${endPct}%`);
  }
  return `linear-gradient(${angle}, ${stops.join(', ')})`;
}

export function FlagImageControls({
  flagImage,
  flagImageName,
  flagImagePreviewUrl,
  fitMode,
  onChangeFitMode,
  zoom,
  onChangeZoom,
  offsetX,
  onChangeOffsetX,
  offsetY,
  onChangeOffsetY,
  clipToBoundary,
  onChangeClipToBoundary,
  onUploadFlagFile,
  onRemoveFlagImage,
  onApplyFlag,
  hasBounds,
}) {
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef(null);

  return (
    <div className="rtg-flag-box">
      <div className="rtg-slider-head">
        <strong>{t`Full-Country Flag Image`}</strong>
        {flagImage && (
          <button
            type="button"
            className="rtg-link-btn rtg-danger-link"
            onClick={() => {
              if (inputRef.current) inputRef.current.value = '';
              onRemoveFlagImage();
            }}
          >
            {t`Remove Flag`}
          </button>
        )}
      </div>

      <div
        className={`rtg-dropzone${dragActive ? ' drag-active' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (e.dataTransfer.files?.length) {
            onUploadFlagFile(e.dataTransfer.files[0]);
          }
        }}
      >
        <label className="rtg-field-label">
          {t`Upload or Drag Flag Image (PNG/JPG/WebP/SVG)`}
        </label>
        <input
          ref={inputRef}
          type="file"
          className="rtg-file-input"
          aria-label={t`Upload Flag Image`}
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          onChange={(e) => onUploadFlagFile(e.target.files?.[0])}
        />
      </div>

      {flagImage && (
        <div className="rtg-flag-loaded-row">
          {flagImagePreviewUrl && (
            <img
              src={flagImagePreviewUrl}
              alt=""
              className="rtg-flag-thumb"
            />
          )}
          <div className="rtg-art-meta">
            <span className="rtg-art-name">{flagImageName || t`Uploaded Flag`}</span>
            <span className="rtg-art-dims">
              {flagImage.width}×{flagImage.height} px
            </span>
          </div>
          <button
            type="button"
            className="rtg-btn rtg-btn-xs"
            onClick={() => {
              onChangeZoom(1);
              onChangeOffsetX(0);
              onChangeOffsetY(0);
            }}
          >
            {t`Reset`}
          </button>
        </div>
      )}

      <div className="rtg-slider-group">
        <div className="rtg-slider-head">
          <span>{t`Flag Fit Mode`}</span>
        </div>
        <select
          className="rtg-select"
          aria-label={t`Flag Fit Mode`}
          value={fitMode}
          onChange={(e) => onChangeFitMode(e.target.value)}
        >
          <option value={FLAG_FIT_MODES.COVER}>
            {t`Cover Entire Country (Keep Aspect)`}
          </option>
          <option value={FLAG_FIT_MODES.STRETCH}>
            {t`Stretch Edge-to-Edge`}
          </option>
          <option value={FLAG_FIT_MODES.CONTAIN}>
            {t`Fit Inside Country (Contain)`}
          </option>
        </select>
      </div>

      <div className="rtg-three-col">
        <div className="rtg-slider-group">
          <div className="rtg-slider-head">
            <span>{t`Zoom`}</span>
            <span className="rtg-mono">{Math.round(zoom * 100)}%</span>
          </div>
          <input
            type="range"
            min="0.5"
            max="2.5"
            step="0.05"
            aria-label={t`Flag Zoom`}
            value={zoom}
            onInput={(e) => onChangeZoom(parseFloat(e.target.value) || 1)}
          />
        </div>
        <div className="rtg-slider-group">
          <div className="rtg-slider-head">
            <span>X (%)</span>
            <span className="rtg-mono">{offsetX}%</span>
          </div>
          <input
            type="range"
            min="-50"
            max="50"
            step="1"
            aria-label={t`Flag Horizontal Offset`}
            value={offsetX}
            onInput={(e) => onChangeOffsetX(Number(e.target.value) || 0)}
          />
        </div>
        <div className="rtg-slider-group">
          <div className="rtg-slider-head">
            <span>Y (%)</span>
            <span className="rtg-mono">{offsetY}%</span>
          </div>
          <input
            type="range"
            min="-50"
            max="50"
            step="1"
            aria-label={t`Flag Vertical Offset`}
            value={offsetY}
            onInput={(e) => onChangeOffsetY(Number(e.target.value) || 0)}
          />
        </div>
      </div>

      <label className="rtg-check-label">
        <input
          type="checkbox"
          checked={clipToBoundary}
          onChange={(e) => onChangeClipToBoundary(e.target.checked)}
        />
        <span>{t`Clip Flag Outside Country Boundary`}</span>
      </label>
      <div className="rtg-field-hint">
        {clipToBoundary
          ? t`Cuts the flag cleanly along the country's borders and coastlines.`
          : t`Keeps the full rectangular flag behind the country outline without cropping outside edges.`}
      </div>

      {flagImage && hasBounds && (
        <button
          type="button"
          className="rtg-btn rtg-btn-secondary rtg-btn-full"
          onClick={onApplyFlag}
        >
          {t`Apply Flag to Country`}
        </button>
      )}
    </div>
  );
}

export function StripedFlagDesigner({
  stripes,
  onChangeStripes,
  orientation,
  onChangeOrientation,
  clipToBoundary,
  onChangeClipToBoundary,
  onApplyFlag,
  hasBounds,
}) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const safeStripes = Array.isArray(stripes) && stripes.length > 0
    ? stripes
    : [
        { id: 's-1', color: '#0083c7', ratio: 33 },
        { id: 's-2', color: '#e50000', ratio: 34 },
        { id: 's-3', color: '#02be01', ratio: 33 },
      ];
  const normalized = normalizeFlagStripes(safeStripes);
  const safeIdx = Math.min(selectedIdx, Math.max(0, safeStripes.length - 1));
  const activeStripe = safeStripes[safeIdx] || null;
  const activeNum = safeIdx + 1;

  const updateStripe = (idx, patch) => {
    const next = safeStripes.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChangeStripes(next);
  };

  const addStripe = () => {
    if (safeStripes.length >= MAX_FLAG_STRIPES) return;
    const nextColor = DEFAULT_STRIPE_COLORS[safeStripes.length % DEFAULT_STRIPE_COLORS.length];
    const next = [
      ...safeStripes,
      {
        id: `stripe-${Date.now()}-${safeStripes.length + 1}`,
        color: nextColor,
        ratio: 25,
      },
    ];
    onChangeStripes(next);
    setSelectedIdx(next.length - 1);
  };

  const removeStripe = (idx) => {
    if (safeStripes.length <= 1) return;
    const next = safeStripes.filter((_, i) => i !== idx);
    onChangeStripes(next);
    if (safeIdx >= next.length) {
      setSelectedIdx(Math.max(0, next.length - 1));
    }
  };

  const moveStripe = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= safeStripes.length) return;
    const next = safeStripes.slice();
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    onChangeStripes(next);
    setSelectedIdx(target);
  };

  const applyPreset = (presetKey) => {
    if (presetKey === 'equal3') {
      onChangeStripes([
        { id: 's-1', color: safeStripes[0]?.color || '#0083c7', ratio: 33 },
        { id: 's-2', color: safeStripes[1]?.color || '#e50000', ratio: 33 },
        { id: 's-3', color: safeStripes[2]?.color || '#02be01', ratio: 33 },
      ]);
      setSelectedIdx(0);
    } else if (presetKey === 'spain') {
      onChangeStripes([
        { id: 's-1', color: '#e50000', ratio: 25 },
        { id: 's-2', color: '#e5d900', ratio: 50 },
        { id: 's-3', color: '#e50000', ratio: 25 },
      ]);
      setSelectedIdx(1);
    } else if (presetKey === 'colombia') {
      onChangeStripes([
        { id: 's-1', color: '#e5d900', ratio: 50 },
        { id: 's-2', color: '#0000ea', ratio: 25 },
        { id: 's-3', color: '#e50000', ratio: 25 },
      ]);
      setSelectedIdx(0);
    } else if (presetKey === 'uzbek') {
      onChangeStripes([
        { id: 's-1', color: '#0083c7', ratio: 31 },
        { id: 's-2', color: '#e50000', ratio: 3 },
        { id: 's-3', color: '#ffffff', ratio: 32 },
        { id: 's-4', color: '#e50000', ratio: 3 },
        { id: 's-5', color: '#02be01', ratio: 31 },
      ]);
      setSelectedIdx(0);
    } else if (presetKey === 'equal2') {
      onChangeStripes([
        { id: 's-1', color: '#0083c7', ratio: 50 },
        { id: 's-2', color: '#e5d900', ratio: 50 },
      ]);
      setSelectedIdx(0);
    }
  };

  const stripeCount = safeStripes.length;

  return (
    <div className="rtg-flag-box">
      <div className="rtg-slider-head">
        <strong>{t`Striped Flag Designer`}</strong>
        <span className="rtg-mono">{t`${stripeCount} stripes`}</span>
      </div>

      {/* Orientation + Add Stripe */}
      <div className="rtg-two-col">
        <select
          className="rtg-select"
          aria-label={t`Flag Stripe Orientation`}
          value={orientation}
          onChange={(e) => onChangeOrientation(e.target.value)}
        >
          <option value={FLAG_ORIENTATIONS.HORIZONTAL}>
            {t`Horizontal Stripes`}
          </option>
          <option value={FLAG_ORIENTATIONS.VERTICAL}>
            {t`Vertical Stripes`}
          </option>
          <option value={FLAG_ORIENTATIONS.DIAGONAL_DOWN}>
            {t`Diagonal (Top-Left → Bottom-Right)`}
          </option>
          <option value={FLAG_ORIENTATIONS.DIAGONAL_UP}>
            {t`Diagonal (Bottom-Left → Top-Right)`}
          </option>
        </select>

        <button
          type="button"
          className="rtg-btn rtg-btn-secondary"
          disabled={safeStripes.length >= MAX_FLAG_STRIPES}
          onClick={addStripe}
        >
          {t`+ Add Stripe`}
        </button>
      </div>

      {/* Ratio Quick Presets */}
      <div className="rtg-quick-chips">
        <button
          type="button"
          className="rtg-chip-btn"
          onClick={() => applyPreset('equal3')}
        >
          {t`3 Equal (1:1:1)`}
        </button>
        <button
          type="button"
          className="rtg-chip-btn"
          onClick={() => applyPreset('spain')}
        >
          {t`Wide Center (1:2:1)`}
        </button>
        <button
          type="button"
          className="rtg-chip-btn"
          onClick={() => applyPreset('colombia')}
        >
          {t`Top Wide (2:1:1)`}
        </button>
        <button
          type="button"
          className="rtg-chip-btn"
          onClick={() => applyPreset('uzbek')}
        >
          {t`5-Stripe (Thin Dividers)`}
        </button>
        <button
          type="button"
          className="rtg-chip-btn"
          onClick={() => applyPreset('equal2')}
        >
          {t`2 Equal (1:1)`}
        </button>
      </div>

      {/* Live Proportional Flag Preview */}
      <div
        className="rtg-flag-live-preview"
        aria-label={t`Flag preview`}
        style={{ background: buildFlagPreviewGradient(normalized, orientation) }}
      />

      {/* Ordered Stripe Rows with Custom Ratios */}
      <div className="rtg-band-list">
        {safeStripes.map((stripe, idx) => {
          const isSelected = idx === safeIdx;
          const stripeNum = idx + 1;
          const pct = normalized[idx] ? normalized[idx].percent : 0;
          return (
            <div
              key={stripe.id}
              className={`rtg-band-row${isSelected ? ' active' : ''}`}
            >
              <button
                type="button"
                className="rtg-band-select-btn"
                onClick={() => setSelectedIdx(idx)}
              >
                <span
                  className="rtg-band-swatch"
                  style={{ backgroundColor: stripe.color }}
                />
                <span className="rtg-band-label">
                  {t`Stripe ${stripeNum}`}
                </span>
              </button>

              <div className="rtg-stripe-ratio-ctrl">
                <input
                  type="range"
                  min="1"
                  max="100"
                  step="1"
                  aria-label={t`Stripe ${stripeNum} Ratio`}
                  value={stripe.ratio}
                  onInput={(e) => updateStripe(idx, { ratio: Number(e.target.value) })}
                />
                <span className="rtg-mono rtg-stripe-pct">{pct}%</span>
              </div>

              <div className="rtg-band-actions">
                <button
                  type="button"
                  className="rtg-btn rtg-btn-xs"
                  disabled={idx === 0}
                  title={t`Move Up`}
                  aria-label={t`Move Up`}
                  onClick={() => moveStripe(idx, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="rtg-btn rtg-btn-xs"
                  disabled={idx === safeStripes.length - 1}
                  title={t`Move Down`}
                  aria-label={t`Move Down`}
                  onClick={() => moveStripe(idx, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="rtg-btn rtg-btn-xs rtg-danger-btn"
                  disabled={safeStripes.length <= 1}
                  title={t`Remove Stripe`}
                  aria-label={t`Remove Stripe`}
                  onClick={() => removeStripe(idx)}
                >
                  ×
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* 30-Color Palette Picker for Active Stripe */}
      {activeStripe && (
        <div className="rtg-palette-block">
          <div className="rtg-slider-head">
            <span>{t`Pick color for Stripe ${activeNum}`}</span>
            <span className="rtg-mono">{activeStripe.color}</span>
          </div>
          <PaletteSwatches
            selectedHex={activeStripe.color}
            onSelect={(hex) => updateStripe(safeIdx, { color: hex })}
          />
        </div>
      )}

      <label className="rtg-check-label">
        <input
          type="checkbox"
          checked={clipToBoundary}
          onChange={(e) => onChangeClipToBoundary(e.target.checked)}
        />
        <span>{t`Clip Flag Outside Country Boundary`}</span>
      </label>
      <div className="rtg-field-hint">
        {clipToBoundary
          ? t`Cuts the flag cleanly along the country's borders and coastlines.`
          : t`Keeps the full rectangular flag behind the country outline without cropping outside edges.`}
      </div>

      {hasBounds && (
        <button
          type="button"
          className="rtg-btn rtg-btn-primary rtg-btn-full"
          onClick={onApplyFlag}
        >
          {t`Apply Flag to Country`}
        </button>
      )}
    </div>
  );
}

export { FILL_MODES };


