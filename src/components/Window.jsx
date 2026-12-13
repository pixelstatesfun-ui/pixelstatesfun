/*
 * draw window
 */

import {
  useState, useCallback, useRef, useEffect, useMemo,
} from 'preact/hooks';
import { memo, Suspense } from 'preact/compat';
import { useSelector, useDispatch } from '../store/react-redux/index.js';
import BiChalkboard from '../icons/BiChalkboard.svg';
import { t } from 'ttag';
import { openWindowPopUp } from './hooks/link.js';
import {
  moveWindow,
  removeWindow,
  resizeWindow,
  closeWindow,
  toggleMaximizeWindow,
  cloneWindow,
  focusWindow,
  setWindowTitle,
  setWindowArgs,
  changeWindowType,
  setWindowPosition,
} from '../store/actions/windows.js';
import {
  makeSelectWindowById,
  makeSelectWindowPosById,
  makeSelectWindowArgs,
  selectShowWindows,
} from '../store/selectors/windows.js';
import useDrag from './hooks/drag.js';
import WindowContext from './context/window.js';
import COMPONENTS from './windows/index.js';
import popUpTypes from './windows/popUpAvailable.js';
import { getClosedWindowCleanupMode } from '../utils/windowLifecycle.js';
import ErrorBoundary from './ErrorBoundary.jsx';

/*
 * disabled for id and dispatch
 */
/* eslint-disable react-hooks/exhaustive-deps */

const Window = ({ id }) => {
  const [render, setRender] = useState(false);
  /* only for adding transitions when toggling fullscreen */
  const [resizing, setResizing] = useState(false);

  const titleBarRef = useRef();
  const resizeRef = useRef();

  const selectWindowById = useMemo(() => makeSelectWindowById(id), []);
  const selectWindowPosById = useMemo(() => makeSelectWindowPosById(id), []);
  const selectWindowArgs = useMemo(() => makeSelectWindowArgs(id), []);
  const win = useSelector(selectWindowById);
  const position = useSelector(selectWindowPosById);
  const showWindows = useSelector(selectShowWindows);
  const args = useSelector(selectWindowArgs);

  const dispatch = useDispatch();

  useEffect(() => {
    if (!resizing) return undefined;
    const timeout = window.setTimeout(() => setResizing(false), 350);
    return () => window.clearTimeout(timeout);
  }, [resizing]);

  const contextData = useMemo(() => ({
    args,
    params: {},
    setArgs: (newArgs) => dispatch(setWindowArgs(id, newArgs)),
    setTitle: (title) => dispatch(setWindowTitle(id, title)),
    // eslint-disable-next-line max-len
    changeType: (newType, newTitle, newArgs) => dispatch(changeWindowType(id, newType, newTitle, newArgs)),
    close: () => dispatch(closeWindow(id)),
  }), [id, args]);

  const open = win?.open ?? false;
  const hidden = win?.hidden ?? false;
  const cloneable = win?.cloneable ?? false;
  /* if no windows are supposed to be shown, go fullscreen */
  const fullscreen = !showWindows || Boolean(win?.fullscreen);

  const focus = useCallback(() => {
    dispatch(focusWindow(id));
  }, []);

  const clone = useCallback((evt) => {
    evt.stopPropagation();
    dispatch(cloneWindow(id));
  }, []);

  const toggleMaximize = useCallback(() => {
    setResizing(true);
    dispatch(toggleMaximizeWindow(id));
  }, []);

  const close = useCallback((evt) => {
    evt.stopPropagation();
    dispatch(closeWindow(id));
  }, []);

  const xPos = position?.xPos ?? 0;
  const yPos = position?.yPos ?? 0;
  const width = position?.width ?? 0;
  const height = position?.height ?? 0;

  const shown = !render && hidden;

  useDrag(
    titleBarRef,
    /* on click */
    focus,
    /* on drag */
    useCallback((xDiff, yDiff, x, y) => {
      if (!showWindows) {
        return true;
      }
      /*
       * if the titlebar is dragged on a fullscreen window, restore it after a
       * threshold
       */
      if (fullscreen && (xDiff ** 2 + yDiff ** 2 > 144)) {
        dispatch(toggleMaximizeWindow(id, false));
        dispatch(setWindowPosition(
          id,
          x - Math.floor(width / 2) + xDiff,
          y - 11 + yDiff,
        ));
        return true;
      }
      dispatch(moveWindow(id, xDiff, yDiff));
      return false;
    }, [shown, fullscreen, resizing, showWindows]),
    /* on double click */
    useCallback(() => {
      if (showWindows) {
        toggleMaximize();
      }
    }, [showWindows]),
  );

  useDrag(
    resizeRef,
    focus,
    useCallback((xDiff, yDiff) => {
      if (!fullscreen) {
        dispatch(resizeWindow(id, xDiff, yDiff));
      }
    }, [fullscreen, shown]),
  );

  const onTransitionEnd = useCallback((event) => {
    if (event.target !== event.currentTarget) return;
    if (hidden) {
      setRender(false);
    }
    if (!open) {
      dispatch(removeWindow(id));
    }
    if (resizing && ['left', 'top', 'width', 'height'].includes(
      event.propertyName,
    )) {
      setResizing(false);
    }
  }, [hidden, open, resizing]);

  useEffect(() => {
    if (open && !hidden && !render) {
      const timeout = window.setTimeout(() => {
        setRender(true);
      }, 10);
      return () => window.clearTimeout(timeout);
    }
    return undefined;
  }, [open, hidden, render]);

  useEffect(() => {
    if (!win) return undefined;
    const cleanupMode = getClosedWindowCleanupMode(open, render);
    if (cleanupMode === 'immediate') {
      dispatch(removeWindow(id));
      return undefined;
    }
    if (cleanupMode === 'fallback') {
      const timeout = window.setTimeout(() => {
        dispatch(removeWindow(id));
      }, 260);
      return () => window.clearTimeout(timeout);
    }
    return undefined;
  }, [win, open, render]);

  if (!win || !position) {
    return null;
  }

  if (!render && (hidden || !open)) {
    return null;
  }

  const { title, windowType } = win;
  const { z } = position;

  const typeObj = COMPONENTS[windowType];
  if (!typeObj) {
    return null;
  }
  const [Content, name] = typeObj;

  const windowTitle = (title) ? `${name} - ${title}` : name;

  let classes = `window ${windowType}`;
  if (open && !hidden && render) {
    classes += ' show';
  }
  if (resizing) {
    classes += ' resizing';
  }

  let style;
  if (fullscreen) {
    classes += ' fullscreen';
    style = {
      left: 0,
      top: 0,
      width: '100%',
      height: '100%',
      zIndex: z,
    };
  } else {
    style = {
      left: xPos,
      top: yPos,
      width,
      height,
      zIndex: z,
    };
  }

  return (
    <div
      className={classes}
      onTransitionEnd={onTransitionEnd}
      onClick={focus}
      style={style}
    >
      <div
        className="win-topbar"
        key="topbar"
      >
        <span
          className="win-title"
          key="title"
          ref={titleBarRef}
          title={t`Move`}
        >
          {windowTitle}
        </span>
        {(!fullscreen && cloneable) && (
          <span
            className="win-topbtn"
            key="clonebtn"
            role="button"
            tabIndex={0}
            aria-label={t`Clone`}
            onClick={clone}
            onKeyDown={(evt) => {
              if (evt.key === 'Enter' || evt.key === ' ') {
                evt.preventDefault();
                clone(evt);
              }
            }}
            title={t`Clone`}
          >
            +
          </span>
        )}
        {popUpTypes.includes(windowType) && (
          <span
            className="win-topbtn"
            key="pobtnm"
            role="button"
            tabIndex={0}
            aria-label={t`Open in new window`}
            title={t`Open in new window`}
            onClick={(evt) => {
              openWindowPopUp(
                windowType, args,
                xPos, yPos, width, height,
              );
              close(evt);
            }}
            onKeyDown={(evt) => {
              if (evt.key === 'Enter' || evt.key === ' ') {
                evt.preventDefault();
                openWindowPopUp(
                  windowType, args,
                  xPos, yPos, width, height,
                );
                close(evt);
              }
            }}
          >
            <BiChalkboard />
          </span>
        )}
        {(showWindows) && (
          <span
            className="win-topbtn"
            key="maxbtn"
            role="button"
            tabIndex={0}
            aria-label={(fullscreen) ? t`Restore` : t`Maximize`}
            onClick={toggleMaximize}
            onKeyDown={(evt) => {
              if (evt.key === 'Enter' || evt.key === ' ') {
                evt.preventDefault();
                toggleMaximize();
              }
            }}
            title={(fullscreen) ? t`Restore` : t`Maximize`}
          >
            {(fullscreen) ? '↓' : '↑'}
          </span>
        )}
        <span
          className="win-topbtn close"
          key="closebtn"
          role="button"
          tabIndex={0}
          aria-label={t`Close`}
          onClick={close}
          onKeyDown={(evt) => {
            if (evt.key === 'Enter' || evt.key === ' ') {
              evt.preventDefault();
              close(evt);
            }
          }}
          title={t`Close`}
        >
          ×
        </span>
      </div>
      {(!fullscreen) && (
        <div
          className="win-resize"
          key="winres"
          title={t`Resize`}
          ref={resizeRef}
        >
          ▨
        </div>
      )}
      <div
        className="win-content"
        key="content"
      >
        <WindowContext.Provider value={contextData}>
          <ErrorBoundary resetKey={`${id}:${windowType}`}>
            <Suspense fallback={<div className="content">{t`Loading...`}</div>}>
              <Content />
            </Suspense>
          </ErrorBoundary>
        </WindowContext.Provider>
      </div>
    </div>
  );
};

export default memo(Window);
