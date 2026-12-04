/*
 * Floating HUD toolbar displayed during interactive cursor-based template
 * placement mode. Shows live top-left (X, Y) coordinates, Follow/Pin toggle,
 * Center/Top-Left anchor toggle, 1px nudge controls, opacity slider, and
 * Confirm / Cancel actions.
 */

import { useEffect, useState } from 'preact/hooks';
import { memo } from 'preact/compat';
import { t } from 'ttag';
import { useSelector } from '../store/react-redux/index.js';
import {
  getTemplatePlacementState,
  subscribeTemplatePlacement,
  toggleTemplatePlacementPin,
  nudgeTemplatePlacement,
  setPlacementAnchor,
  setPlacementOpacity,
  confirmTemplatePlacement,
  cancelTemplatePlacement,
} from '../ui/TemplatePlacementOverlay.js';
import {
  PLACEMENT_ANCHOR_CENTER,
  PLACEMENT_ANCHOR_TOP_LEFT,
} from '../utils/templatePlacement.js';

const TemplatePlacementBar = () => {
  const [placement, setPlacement] = useState(() => ({ ...getTemplatePlacementState() }));
  const canvasSize = useSelector((state) => state.canvas?.canvasSize || 65536);

  useEffect(() => {
    setPlacement({ ...getTemplatePlacementState() });
    return subscribeTemplatePlacement((next) => {
      setPlacement(next);
    });
  }, []);

  if (!placement.active) {
    return null;
  }

  const isCenter = placement.anchor === PLACEMENT_ANCHOR_CENTER;

  return (
    <div
      className="template-placement-bar"
      role="toolbar"
      aria-label={t`Template Placement Controls`}
      data-testid="template-placement-bar"
    >
      <div className="template-placement-row">
        <span
          className={`template-placement-status ${placement.pinned ? 'is-pinned' : 'is-following'}`}
          data-testid="placement-status"
        >
          <span className="template-placement-dot" aria-hidden="true" />
          {placement.pinned ? t`Pinned` : t`Following Cursor`}
        </span>

        <div className="template-placement-coords" data-testid="placement-coords">
          <strong>{`X: ${placement.x}, Y: ${placement.y}`}</strong>
          <span className="template-placement-dims">
            {`${placement.width}×${placement.height}`}
          </span>
        </div>

        <div className="template-placement-actions">
          <button
            type="button"
            className="template-placement-btn"
            onClick={() => toggleTemplatePlacementPin()}
            title={placement.pinned ? t`Attach back to cursor (Space)` : t`Pin position to fine-tune (Space)`}
          >
            {placement.pinned ? t`Follow Cursor` : t`Pin`}
          </button>
          <button
            type="button"
            className="template-placement-btn"
            onClick={() => setPlacementAnchor(
              isCenter ? PLACEMENT_ANCHOR_TOP_LEFT : PLACEMENT_ANCHOR_CENTER,
            )}
            title={t`Switch cursor alignment anchor`}
          >
            {isCenter ? t`Anchor: Center` : t`Anchor: Top-Left`}
          </button>
          <button
            type="button"
            className="template-placement-btn primary"
            onClick={() => confirmTemplatePlacement()}
          >
            {t`Place Here`}
          </button>
          <button
            type="button"
            className="template-placement-btn danger"
            onClick={() => cancelTemplatePlacement()}
          >
            {t`Cancel`}
          </button>
        </div>
      </div>

      <div className="template-placement-subrow">
        <div className="template-placement-nudge" role="group" aria-label={t`Fine-tune position`}>
          <button
            type="button"
            className="template-placement-nudge-btn"
            aria-label={t`Move left 1px`}
            onClick={() => nudgeTemplatePlacement(-1, 0, canvasSize)}
          >
            ←
          </button>
          <button
            type="button"
            className="template-placement-nudge-btn"
            aria-label={t`Move up 1px`}
            onClick={() => nudgeTemplatePlacement(0, -1, canvasSize)}
          >
            ↑
          </button>
          <button
            type="button"
            className="template-placement-nudge-btn"
            aria-label={t`Move down 1px`}
            onClick={() => nudgeTemplatePlacement(0, 1, canvasSize)}
          >
            ↓
          </button>
          <button
            type="button"
            className="template-placement-nudge-btn"
            aria-label={t`Move right 1px`}
            onClick={() => nudgeTemplatePlacement(1, 0, canvasSize)}
          >
            →
          </button>
        </div>

        <label className="template-placement-opacity">
          <span>{t`Opacity`}</span>
          <input
            type="range"
            min="15"
            max="100"
            step="5"
            aria-label={t`Preview Opacity`}
            value={placement.opacity}
            onInput={(e) => setPlacementOpacity(Number(e.currentTarget.value))}
          />
          <span>{`${placement.opacity}%`}</span>
        </label>

        <span className="template-placement-hint">
          {placement.pinned
            ? t`Drag template or use Arrow keys (1px) · Double-click or Enter to place`
            : t`Move cursor to aim · Click to pin · Drag or scroll to navigate · Esc to cancel`}
        </span>
      </div>
    </div>
  );
};

export default memo(TemplatePlacementBar);
