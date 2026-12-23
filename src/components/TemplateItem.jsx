/**
 * Item for list of Tamplates
 */

import { useRef, useEffect } from 'preact/hooks';
import { memo } from 'preact/compat';
import { useDispatch, useSelector } from '../store/react-redux/index.js';
import { t } from 'ttag';

import templateLoader from '../ui/templateLoader.js';
import { changeTemplate } from '../store/actions/templates.js';
import { selectCanvas, setViewCoordinates } from '../store/actions/index.js';
import { startTemplatePlacement } from '../ui/TemplatePlacementOverlay.js';
import { renderSourceToCanvas } from '../utils/browserCompat.js';

const TemplateItem = ({
  enabled, title, canvasId, x, y, width, height, imageId, startEditing,
}) => {
  const imgRef = useRef();
  const canvases = useSelector((state) => state.canvas.canvases);
  const dispatch = useDispatch();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!imageId || !imgRef.current) {
        return;
      }
      const previewImg = await templateLoader.getTemplate(imageId);
      if (cancelled || !previewImg || !imgRef.current) {
        return;
      }
      await renderSourceToCanvas(imgRef.current, previewImg);
    })();
    return () => {
      cancelled = true;
    };
  }, [imageId]);

  const handleMoveOnCanvas = async (evt) => {
    evt.stopPropagation();
    const previewImg = await templateLoader.getTemplate(imageId);
    if (!previewImg) return;
    const targetCanvasSize = Number(canvases?.[canvasId]?.size) || 65536;
    dispatch(selectCanvas(canvasId));
    dispatch(setViewCoordinates([x + width / 2, y + height / 2]));
    await startTemplatePlacement({
      imageSource: previewImg,
      canvasId,
      initialX: x,
      initialY: y,
      startPinned: false,
      title,
      canvasSize: targetCanvasSize,
      onConfirm: ({ x: nextX, y: nextY }) => {
        dispatch(changeTemplate(title, { x: nextX, y: nextY }));
      },
    });
  };

  return (
    <div
      className={(enabled) ? 'tmpitm' : 'tmpitm disabled'}
      style={{ cursor: 'pointer' }}
      onClick={() => dispatch(changeTemplate(title, { enabled: !enabled }))}
    >
      <div className="tmpitm-preview">
        <canvas
          className="tmpitm-img"
          ref={imgRef}
          key="showimg"
          width={width}
          height={height}
        />
      </div>
      <div className="tmpitm-desc">
        <h4>{title}</h4>
        <p>
          {t`Canvas`}:&nbsp;<span>{canvases[canvasId]?.title}</span>
        </p>
        <p>
          {t`Coordinates`}:&nbsp;<span>{`${x},${y}`}</span>
        </p>
        <p>
          {t`Dimensions`}:&nbsp;<span>{`${width} x ${height}`}</span>
        </p>
      </div>
      <div className="tmpitm-actions">
        <button
          onClick={(evt) => {
            evt.stopPropagation();
            startEditing(title);
          }}
          type="button"
        >
          {t`Edit`}
        </button>
        <button
          onClick={handleMoveOnCanvas}
          type="button"
          title={t`Reposition this template directly on the map with your cursor`}
        >
          {t`Move`}
        </button>
        <button
          onClick={(evt) => {
            evt.stopPropagation();
            dispatch(selectCanvas(canvasId));
            dispatch(setViewCoordinates([x + width / 2, y + height / 2]));
          }}
          type="button"
        >
          {t`Go to`}
        </button>
      </div>
    </div>
  );
};

export default memo(TemplateItem);
