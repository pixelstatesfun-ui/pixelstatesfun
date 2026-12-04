/**
 * Item for list of Tamplates
 */

import { useRef, useState, useEffect, useMemo } from 'preact/hooks';
import { memo } from 'preact/compat';
import {
  useDispatch, useSelector, shallowEqual,
} from '../store/react-redux/index.js';
import { t } from 'ttag';

import templateLoader from '../ui/templateLoader.js';
import { coordsFromString } from '../core/utils.js';
import { selectCanvas, setViewCoordinates } from '../store/actions/index.js';
import { startTemplatePlacement } from '../ui/TemplatePlacementOverlay.js';
import { deriveDefaultTemplateTitle } from '../utils/templatePlacement.js';

const TemplateItemEdit = ({
  title: initTitle,
  canvasId: initCanvasId,
  x: initX, y: initY,
  imageId,
  stopEditing,
}) => {
  const [initCoords] = useMemo(() => [
    (Number.isNaN(parseInt(initX, 10))
      || Number.isNaN(parseInt(initY, 10))) ? null : [initX, initY],
  ], [initX, initY]);

  const [coords, setCoords] = useState(initCoords);
  const [coordsText, setCoordsText] = useState(
    () => (initCoords ? initCoords.join('_') : ''),
  );
  const [dimensions, setDimensions] = useState(null);
  const [title, setTitle] = useState(initTitle || '');
  const [file, setFile] = useState(null);
  const [titleUnique, setTitleUnique] = useState(true);
  const [placingBusy, setPlacingBusy] = useState(false);
  const imgRef = useRef();
  const fileRef = useRef();
  const dispatch = useDispatch();
  const [
    storeCanvasId,
    canvases,
    templateList,
    currentView,
  ] = useSelector((state) => [
    state.canvas.canvasId,
    state.canvas.canvases,
    state.templates.list,
    state.canvas.view,
  ], shallowEqual);
  const [canvasId, selectTargetCanvas] = useState(initCanvasId ?? storeCanvasId);

  useEffect(() => {
    (async () => {
      if (!imageId || !imgRef.current) {
        return;
      }
      const previewImg = await templateLoader.getTemplate(imageId);
      if (!previewImg) {
        return;
      }
      const bitmap = await createImageBitmap(previewImg);
      const canvas = imgRef.current;
      const { width, height } = bitmap;
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('bitmaprenderer').transferFromImageBitmap(bitmap);
      setDimensions([width, height]);
      bitmap.close();
    })();
  }, [imageId]);

  useEffect(() => {
    if (!file || !imgRef.current) {
      return;
    }
    (async () => {
      const bitmap = await createImageBitmap(file);
      const canvas = imgRef.current;
      const { width, height } = bitmap;
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('bitmaprenderer').transferFromImageBitmap(bitmap);
      setDimensions([width, height]);
      bitmap.close();
    })();
  }, [file]);

  const canPlaceOnCanvas = Boolean((file || imageId) && !placingBusy);
  const canSubmit = (file || imageId)
    && titleUnique && coords && title && dimensions;

  const handlePlaceOnCanvas = async () => {
    if (!canPlaceOnCanvas) return;
    setPlacingBusy(true);
    try {
      const imageSource = file || (imageId ? await templateLoader.getTemplate(imageId) : null);
      if (!imageSource) return;

      const targetCanvasId = String(canvasId ?? storeCanvasId ?? '0');
      const targetCanvasSize = Number(canvases?.[targetCanvasId]?.size) || 65536;
      if (String(storeCanvasId) !== targetCanvasId) {
        dispatch(selectCanvas(targetCanvasId));
      }

      const [w, h] = dimensions || [0, 0];
      let startX = Math.floor((currentView?.[0] || 0) - w / 2);
      let startY = Math.floor((currentView?.[1] || 0) - h / 2);
      if (coords && Number.isFinite(Number(coords[0])) && Number.isFinite(Number(coords[1]))) {
        startX = Number(coords[0]);
        startY = Number(coords[1]);
        dispatch(setViewCoordinates([startX + w / 2, startY + h / 2]));
      }

      await startTemplatePlacement({
        imageSource,
        canvasId: targetCanvasId,
        initialX: startX,
        initialY: startY,
        startPinned: false,
        title: title || t`New Template`,
        canvasSize: targetCanvasSize,
        onConfirm: ({ x, y }) => {
          setCoords([x, y]);
          setCoordsText(`${x}_${y}`);
        },
      });
    } finally {
      setPlacingBusy(false);
    }
  };

  return (
    <div className="tmpitm">
      <div className="tmpitm-preview">
        <canvas
          className="tmpitm-img"
          ref={imgRef}
          key="editimg"
          style={{ opacity: 0.4 }}
        />
        <button
          className="template-file-select"
          onClick={() => fileRef.current?.click()}
          type="button"
        >{t`Select File`}</button>
        <input
          type="file"
          key="hinpt"
          accept="image/*"
          ref={fileRef}
          style={{ display: 'none' }}
          onChange={(evt) => {
            const picked = evt.target.files?.[0];
            setDimensions(null);
            setFile(picked || null);
            if (picked && !initTitle && !title.trim()) {
              const suggested = deriveDefaultTemplateTitle(
                picked.name,
                templateList.map((z) => z.title),
              );
              setTitle(suggested);
              setTitleUnique(true);
            }
          }}
        />
      </div>
      <div className="tmpitm-desc">
        <h4><input
          value={title}
          style={{ width: '10em' }}
          type="text"
          onChange={(evt) => {
            const newTitle = evt.target.value;
            setTitleUnique(
              newTitle === initTitle
              || !templateList.some((z) => z.title === newTitle),
            );
            setTitle(newTitle);
          }}
          placeholder={t`Template Name`}
        /></h4>
        <p>{t`Canvas`}:&nbsp;
          <span><select
            value={canvasId}
            onChange={(e) => {
              const sel = e.target;
              selectTargetCanvas(sel.options[sel.selectedIndex].value);
            }}
          >
            {Object.keys(canvases)
              .filter((c) => !canvases[c].v && !canvases[c].ed)
              .map((canvas) => (
                <option key={canvas} value={canvas}>
                  {canvases[canvas].title}
                </option>
              ),
              )}
          </select></span>
        </p>
        <p className="tmpitm-coords-row">
          {t`Coordinates`}:&nbsp;
          <span className="tmpitm-coords-controls">
            <input
              type="text"
              value={coordsText}
              style={{
                display: 'inline-block',
                maxWidth: '8em',
              }}
              placeholder="X_Y or URL"
              onInput={(evt) => {
                const raw = evt.target.value;
                setCoordsText(raw);
                const co = coordsFromString(raw.trim());
                if (co) {
                  setCoords(co);
                } else {
                  setCoords(null);
                }
              }}
              onChange={(evt) => {
                const co = coordsFromString(evt.target.value.trim());
                if (co) {
                  setCoordsText(co.join('_'));
                }
                setCoords(co);
              }}
            />
            <button
              type="button"
              className="template-place-btn"
              disabled={!canPlaceOnCanvas}
              title={
                !file && !imageId
                  ? t`Select an image file first to place it with your cursor`
                  : t`Position this template directly on the map with your cursor`
              }
              onClick={handlePlaceOnCanvas}
            >
              {placingBusy ? t`Loading...` : t`Place on Canvas`}
            </button>
          </span>
        </p>
        <p>
          {t`Dimensions`}:&nbsp;<span>
            {(dimensions) ? dimensions.join(' x ') : 'N/A'}
          </span>
        </p>
      </div>
      <div className="tmpitm-actions">
        {(initTitle) && (
          <button
            onClick={() => {
              stopEditing(initTitle);
              templateLoader.deleteTemplate(initTitle);
            }}
            type="button"
          >
            {t`Delete`}
          </button>
        )}
        <button
          onClick={() => stopEditing(title)}
          type="button"
        >
          {t`Cancel`}
        </button>
        <button
          disabled={!canSubmit}
          onClick={async () => {
            if (!canSubmit || !imgRef.current) {
              return;
            }
            const [x, y] = coords;
            if (!initTitle) {
              await templateLoader.addFile(file, title, canvasId, x, y);
            } else {
              if (file && imageId) {
                await templateLoader.updateFile(imageId, file);
              }
              if (initTitle
                && (initTitle !== title || initX !== x
                  || initY !== y || initCanvasId !== canvasId
                )) {
                templateLoader.changeTemplate(initTitle, {
                  title, canvasId, x, y,
                });
              }
            }
            stopEditing(initTitle);
          }}
          type="button"
        >
          {t`Save`}
        </button>
      </div>
    </div>
  );
};

export default memo(TemplateItemEdit);
