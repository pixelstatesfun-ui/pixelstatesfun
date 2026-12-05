import { memo } from 'preact/compat';
import { useDispatch, useSelector, shallowEqual } from '../../store/react-redux/index.js';
import { cycleBrushSize } from '../../store/actions/index.js';
import { CANVAS_TYPES } from '../../core/constants.js';
import { isBoostActive } from '../../utils/inventoryAndChests.js';
import { t } from 'ttag';

const BrushButton = () => {
  const [brushSize, rendererType, vipTier, brush13Expires] = useSelector((state) => [
    state.canvas.brushSize,
    state.canvas.rendererType,
    state.user.vipTier,
    state.user.brush13Expires,
  ], shallowEqual);
  const dispatch = useDispatch();

  if (rendererType !== CANVAS_TYPES.TWOD) {
    return null;
  }

  const hasBrush13Boost = isBoostActive(brush13Expires);

  return (
    <button
      id="brushbutton"
      className={`actionbuttons${brushSize === 13 ? ' brush-boost-active' : ''}`}
      type="button"
      onClick={() => dispatch(cycleBrushSize(vipTier, hasBrush13Boost))}
      title={t`Brush size: ${brushSize}x${brushSize}. Click to change`}
      aria-label={t`Brush size: ${brushSize}x${brushSize}. Click to change`}
    >
      <span className="brushbutton-icon">{brushSize}x{brushSize}</span>
    </button>
  );
};

export default memo(BrushButton);
