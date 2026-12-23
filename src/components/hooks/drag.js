/*
 * mouse and touch dragging
 */

import { useEffect, useCallback, useState } from 'preact/hooks';

function getEventPoint(event) {
  if (!event) {
    return null;
  }
  if (event.touches) {
    return event.touches[0] || event.changedTouches?.[0] || null;
  }
  return event;
}

/**
 * Follow dragging and clicking of element
 * @param elRef element reference from useRef
 * @param startHandler function called on start of drag
 * @param diffHandler function that is called with dragged distance
 * @param doubleClickHandler function called when double clicked
 */
function useDrag(elRef, startHandler, diffHandler, doubleClickHandler) {
  const [lastPressTs, setLastPressTs] = useState(0);

  const startDrag = useCallback((event) => {
    const startPoint = getEventPoint(event);
    if (!startPoint) {
      return;
    }
    if (event.cancelable) {
      event.preventDefault();
    }
    event.stopPropagation();

    /* double click */
    const now = Date.now();
    if (now - lastPressTs < 300 && doubleClickHandler) {
      doubleClickHandler();
      return;
    }
    setLastPressTs(now);

    let {
      clientX: startX,
      clientY: startY,
    } = startPoint;

    if (startHandler) startHandler(startX, startY);

    const drag = (evt) => {
      const movePoint = getEventPoint(evt);
      if (!movePoint) {
        return;
      }
      if (evt.cancelable) {
        evt.preventDefault();
      }
      evt.stopPropagation();
      const {
        clientX: curX,
        clientY: curY,
      } = movePoint;
      const skipReset = diffHandler(
        curX - startX, curY - startY, startX, startY,
      );
      if (!skipReset) {
        startX = curX;
        startY = curY;
      }
    };
    document.addEventListener('mousemove', drag);
    document.addEventListener('touchmove', drag, { passive: false });
    let stopped = false;
    const stopDrag = (evt) => {
      if (stopped) {
        return;
      }
      stopped = true;
      if (evt && typeof evt.preventDefault === 'function' && evt.cancelable) {
        evt.preventDefault();
        evt.stopPropagation();
      }
      document.removeEventListener('mousemove', drag);
      document.removeEventListener('touchmove', drag, { passive: false });
      document.removeEventListener('mouseup', stopDrag);
      document.removeEventListener('touchcancel', stopDrag);
      document.removeEventListener('touchend', stopDrag);
      window.removeEventListener('blur', stopDrag);
      document.removeEventListener('visibilitychange', onVisibilityChange);

      for (const i of document.getElementsByTagName('iframe')) {
        i.style.removeProperty('pointer-events');
        i.style.removeProperty('touch-action');
      }
    };
    const onVisibilityChange = () => {
      if (document.hidden) {
        stopDrag();
      }
    };
    document.addEventListener('mouseup', stopDrag);
    document.addEventListener('touchcancel', stopDrag);
    document.addEventListener('touchend', stopDrag);
    window.addEventListener('blur', stopDrag);
    document.addEventListener('visibilitychange', onVisibilityChange);

    for (const i of document.getElementsByTagName('iframe')) {
      i.style['pointer-events'] = 'none';
      i.style['touch-action'] = 'none';
    }
  }, [startHandler, diffHandler, lastPressTs, doubleClickHandler]);

  useEffect(() => {
    const refElem = elRef.current;

    if (!refElem) {
      return undefined;
    }

    refElem.addEventListener('mousedown', startDrag, {
      passive: false,
    });
    refElem.addEventListener('touchstart', startDrag, {
      passive: false,
    });

    return () => {
      refElem.removeEventListener('mousedown', startDrag);
      refElem.removeEventListener('touchstart', startDrag);
    };
  }, [elRef, startDrag]);
}

export default useDrag;
