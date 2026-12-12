/*
 * state for open windows and its content
 */

import { clamp } from '../../core/utils.js';
import { dedupeRehydratedWindows } from '../../utils/windowLifecycle.js';

const SCREEN_MARGIN_S = 30;
const SCREEN_MARGIN_EW = 70;
const MIN_WIDTH = 70;
const MIN_HEIGHT = 50;
// if screen smaller than this, hide all windows and just
// allow Modals
const SCREEN_WIDTH_THRESHOLD = 604;
// how many windows can be open
const MAX_AMOUNT_WINS = 100;

function generateWindowId(state) {
  let windowId = Math.floor(Math.random() * 99999) + 1;
  while (state.args[windowId]) {
    windowId += 1;
  }
  return windowId;
}

/*
 * clamp size and position to screen borders and restrictions
 */
function clampSize(prefWidth, prefHeight, margin = false) {
  let maxWidth = window.innerWidth;
  let maxHeight = window.innerHeight;
  if (margin) {
    // same as modal in default.css
    maxWidth = Math.floor(maxWidth * 0.75);
    maxHeight = Math.floor(maxHeight * 0.90);
  }
  const width = prefWidth || maxWidth;
  const height = prefHeight || maxHeight;
  return [
    clamp(
      width,
      MIN_WIDTH,
      maxWidth,
    ),
    clamp(
      height,
      MIN_HEIGHT,
      maxHeight,
    ),
  ];
}

function clampPos(prefXPos, prefYPos, width, height) {
  const xPos = (prefXPos || prefXPos === 0) ? prefXPos
    : Math.floor((window.innerWidth - width) / 2);
  const yPos = (prefYPos || prefYPos === 0) ? prefYPos
    : Math.floor((window.innerHeight - height) / 2);
  return [
    clamp(
      xPos,
      SCREEN_MARGIN_EW - width,
      window.innerWidth - SCREEN_MARGIN_EW,
    ),
    clamp(
      yPos,
      0,
      window.innerHeight - SCREEN_MARGIN_S,
    ),
  ];
}

/*
 * correct window positions according to screen size
 * to make sure that none if off-screen
 */
function correctPositions(state) {
  const {
    innerWidth: width,
    innerHeight: height,
  } = window;

  const { windows: newWindows, positions } = state;
  const xMax = width - SCREEN_MARGIN_EW;
  const yMax = height - SCREEN_MARGIN_S;
  const yMin = 0;

  let modified = false;
  const newPositions = {};
  for (let i = 0; i < newWindows.length; i += 1) {
    const id = newWindows[i].windowId;
    const pos = positions[id];
    if (!pos) continue;
    const {
      xPos,
      yPos,
      width: winWidth,
      height: winHeight,
    } = pos;
    const xMin = SCREEN_MARGIN_EW - winWidth;
    if (xPos > xMax || yPos > yMax
      || xPos < xMin || yPos < yMin
      || width > winWidth || height > winHeight) {
      modified = true;
      newPositions[id] = {
        ...pos,
        xPos: clamp(xPos, xMin, xMax),
        yPos: clamp(yPos, yMin, yMax),
        width: Math.min(winWidth, width - SCREEN_MARGIN_S),
        height: Math.min(winHeight, height - SCREEN_MARGIN_S),
      };
    } else {
      newPositions[id] = pos;
    }
  }

  if (!modified) {
    return state;
  }
  return {
    ...state,
    positions: newPositions,
  };
}

/*
 * resort the zIndex, remove gaps
 */
function sortWindows(newState, force = false) {
  if (newState.zMax >= MAX_AMOUNT_WINS * 0.5 || force) {
    const positions = { ...newState.positions };
    const ids = Object.keys(positions);
    const orderedZ = ids
      .map((id) => positions[id].z)
      .sort((a, b) => a - b);
    for (let i = 0; i < ids.length; i += 1) {
      const id = ids[i];
      positions[id] = {
        ...positions[id],
        z: orderedZ.indexOf(positions[id].z),
      };
    }
    newState.zMax = orderedZ.length - 1;
    newState.positions = positions;
  }
  return newState;
}

const initialState = {
  /*
   * if windows can be floating, false on small screens, in which case windows
   * will always be fullscreen
   */
  showWindows: window.innerWidth > SCREEN_WIDTH_THRESHOLD,
  // highest zIndex of window
  zMax: 0,
  // [
  //   {
  //     windowId: number,
  //     open: boolean,
  //     hidden: boolean,
  //     fullscreen: boolean,
  //     windowType: string,
  //     title: string,
  //       title that is additionally shown to the window-type-title
  //     cloneable: boolean,
  //   },
  // ]
  windows: [],
  // {
  //    windowType: {
  //     width: number,
  //     height: number,
  //     xPos: percentage,
  //     yPos: percentage,
  //    }
  //  }
  lastPositions: {},
  // Fullscreen preference remembered per window type.
  lastFullscreen: {},
  // {
  //   windowId: {
  //     windowType,
  //     width: number,
  //     height: number,
  //     xPos: percentage,
  //     yPos: percentage,
  //     z: number,
  //   }
  // }
  positions: {},
  // {
  //   windowId: {
  //    ...
  //   }
  // }
  // args is a object with values defining a state of the window
  // and can be set by the window itself,
  // in order to remember stuff on cloning, maximizing, etc.
  // Mostly it is empty or null
  args: {},
};

export default function windows(
  state = initialState,
  action,
) {
  switch (action.type) {
    case 'OPEN_WIN': {
      /*
       * preferred xPos, yPos, height and width
       * can be given in action (but doesn't have to)
       */
      const { windowType, title, cloneable, args } = action;
      let {
        xPos: prefXPos,
        yPos: prefYPos,
        width: prefWidth,
        height: prefHeight,
      } = action;
      /*
       * use remembered position of last window of this type
       */
      if (!prefXPos && !prefYPos && !prefWidth && !prefHeight) {
        const rememberedPosition = state.lastPositions[windowType];
        if (rememberedPosition) {
          ({
            xPos: prefXPos,
            yPos: prefYPos,
            width: prefWidth,
            height: prefHeight,
          } = rememberedPosition);
          /*
           * if window of this type is already at this position, move it a bit
           */

          while (Object.values(state.positions).some((win) => (
            win.windowType === windowType
            && win.xPos === prefXPos && win.yPos === prefYPos
          ))) {
            prefXPos += 15;
            prefYPos += 15;
          }
        }
      }

      const [width, height] = clampSize(prefWidth, prefHeight, true);
      const [xPos, yPos] = clampPos(prefXPos, prefYPos, width, height);

      const fullscreen = !state.showWindows
        || action.fullscreen
        || state.lastFullscreen[windowType] === true;

      if (state.windows.length >= MAX_AMOUNT_WINS) {
        return state;
      }
      const windowId = generateWindowId(state);
      const newZMax = state.zMax + 1;

      return sortWindows({
        ...state,
        zMax: newZMax,
        windows: [
          ...state.windows,
          {
            windowId,
            windowType,
            open: true,
            hidden: false,
            fullscreen,
            title,
            cloneable,
          },
        ],
        args: {
          ...state.args,
          [windowId]: {
            ...args,
          },
        },
        positions: {
          ...state.positions,
          [windowId]: {
            windowType,
            width,
            height,
            xPos,
            yPos,
            z: newZMax,
          },
        },
        lastPositions: {
          ...state.lastPositions,
          [windowType]: {
            width,
            height,
            xPos,
            yPos,
          },
        },
      });
    }

    case 'REMOVE_WIN': {
      const {
        windowId,
      } = action;
      const args = { ...state.args };
      const positions = { ...state.positions };
      delete args[windowId];
      delete positions[windowId];

      return {
        ...state,
        windows: state.windows.filter((win) => win.windowId !== windowId),
        args,
        positions,
      };
    }

    case 'CLOSE_WIN': {
      const {
        windowId,
      } = action;

      const newWindows = state.windows.map((win) => {
        if (win.windowId !== windowId) return win;
        return {
          ...win,
          open: false,
        };
      });

      return {
        ...state,
        windows: newWindows,
      };
    }

    case 'CLOSE_ALL_WIN_TYPE': {
      const {
        windowType,
      } = action;
      const newWindows = state.windows.map((win) => {
        if (win.windowType !== windowType) return win;
        return {
          ...win,
          open: false,
        };
      });

      return {
        ...state,
        windows: newWindows,
      };
    }

    case 'HIDE_ALL_WIN_TYPE': {
      const {
        windowType,
        hide,
      } = action;
      const affectedWindowIds = [];
      const newWindows = state.windows.map((win) => {
        if (win.windowType !== windowType) {
          return win;
        }
        affectedWindowIds.push(win.windowId);
        return {
          ...win,
          hidden: hide,
        };
      });
      if (!affectedWindowIds.length) {
        return state;
      }
      let { zMax, positions: newPositions } = state;
      if (!hide) {
        /*
         * focus on unhide
         */
        newPositions = { ...newPositions };
        for (const windowId of affectedWindowIds) {
          newPositions[windowId] = {
            ...newPositions[windowId],
            z: ++zMax,
          };
        }
      }
      return sortWindows({
        ...state,
        zMax,
        windows: newWindows,
        positions: newPositions,
      });
    }

    case 'CLONE_WIN': {
      const {
        windowId,
      } = action;
      const win = state.windows.find((w) => w.windowId === windowId);
      const position = state.positions[windowId];
      const newWindowId = generateWindowId(state);
      const newZMax = state.zMax + 1;
      const {
        innerWidth: width,
        innerHeight: height,
      } = window;
      return sortWindows({
        ...state,
        zMax: newZMax,
        windows: [
          ...state.windows,
          {
            ...win,
            windowId: newWindowId,
          },
        ],
        args: {
          ...state.args,
          [newWindowId]: {
            ...state.args[windowId],
          },
        },
        positions: {
          ...state.positions,
          [newWindowId]: {
            ...position,
            xPos: Math.min(position.xPos + 15, width - SCREEN_MARGIN_EW),
            yPos: Math.min(position.yPos + 15, height - SCREEN_MARGIN_S),
            z: newZMax,
          },
        },
      });
    }

    case 'CHANGE_WIN_TYPE': {
      const {
        windowId,
        windowType,
        title,
      } = action;
      const args = {
        ...state.args,
        [windowId]: {
          ...action.args,
        },
      };
      const newWindows = state.windows.map((win) => {
        if (win.windowId !== windowId) return win;
        return {
          ...win,
          windowType,
          title,
        };
      });

      return {
        ...state,
        args,
        windows: newWindows,
      };
    }

    case 'FOCUS_WIN': {
      const { windowId } = action;
      const pos = state.positions[windowId];
      if (!pos) {
        return state;
      }
      const { zMax } = state;
      const { z } = pos;
      if (z === zMax) {
        return state;
      }
      return sortWindows({
        ...state,
        zMax: zMax + 1,
        positions: {
          ...state.positions,
          [windowId]: {
            ...pos,
            z: zMax + 1,
          },
        },
      });
    }

    /*
     * maximizing a window also gives it focus
     */
    case 'TGL_MAXIMIZE_WIN': {
      const { windowId, maximize } = action;
      const windowToMaximize = state.windows.find(
        (win) => win.windowId === windowId,
      );
      const pos = state.positions[windowId];
      if (!windowToMaximize || !pos) return state;
      const { zMax } = state;
      const { z } = pos;
      const fullscreen = (maximize === undefined)
        ? !windowToMaximize.fullscreen
        : maximize;

      let alreadyHasWantedState = false;
      const newWindows = state.windows.map((win) => {
        if (win.windowId !== windowId) return win;
        if (fullscreen === win.fullscreen) {
          alreadyHasWantedState = true;
          return win;
        }
        return {
          ...win,
          fullscreen,
          open: true,
          hidden: false,
        };
      });
      if (alreadyHasWantedState) {
        return state;
      }

      const lastFullscreen = {
        ...state.lastFullscreen,
        [windowToMaximize.windowType]: fullscreen,
      };
      if (z === zMax) {
        return {
          ...state,
          windows: newWindows,
          lastFullscreen,
        };
      }

      return sortWindows({
        ...state,
        windows: newWindows,
        lastFullscreen,
        zMax: zMax + 1,
        positions: {
          ...state.positions,
          [windowId]: {
            ...state.positions[windowId],
            z: zMax + 1,
          },
        },
      });
    }

    case 'MOVE_WIN': {
      const { windowId, xDiff, yDiff } = action;
      const pos = state.positions[windowId];
      if (!pos) return state;
      let { xPos, yPos } = pos;
      const { width, height, windowType } = pos;

      [xPos, yPos] = clampPos(xPos + xDiff, yPos + yDiff, width, height);
      return {
        ...state,
        positions: {
          ...state.positions,
          [windowId]: {
            ...pos,
            xPos,
            yPos,
          },
        },
        lastPositions: {
          ...state.lastPositions,
          [windowType]: {
            width,
            height,
            xPos,
            yPos,
          },
        },
      };
    }

    case 'RESIZE_WIN': {
      const { windowId, xDiff, yDiff } = action;
      const pos = state.positions[windowId];
      if (!pos) return state;
      let { width, height } = pos;
      const { windowType, xPos, yPos } = pos;

      [width, height] = clampSize(width + xDiff, height + yDiff, false);
      return {
        ...state,
        positions: {
          ...state.positions,
          [windowId]: {
            ...pos,
            width,
            height,
          },
        },
        lastPositions: {
          ...state.lastPositions,
          [windowType]: {
            width,
            height,
            xPos,
            yPos,
          },
        },
      };
    }

    case 'SET_WIN_POS': {
      const { windowId } = action;
      const pos = state.positions[windowId];
      if (!pos) return state;
      const { width, height } = pos;
      let { xPos, yPos } = action;

      [xPos, yPos] = clampPos(xPos, yPos, width, height);
      return {
        ...state,
        positions: {
          ...state.positions,
          [windowId]: {
            ...state.positions[windowId],
            xPos,
            yPos,
          },
        },
      };
    }

    case 'persist/REHYDRATE': {
      const { showWindows } = state;
      if (!showWindows || action.key !== 'wind') {
        // don't persist on small screens
        return state;
      }

      const loadedState = {
        ...state,
        ...action.payload,
      };
      if (!loadedState.lastFullscreen) {
        loadedState.lastFullscreen = {};
      }
      const args = { ...loadedState.args };
      const positions = { ...loadedState.positions };

      const {
        windows: newWindows,
        removedIds,
      } = dedupeRehydratedWindows(loadedState.windows, positions, showWindows);
      for (let i = 0; i < removedIds.length; i += 1) {
        const removedId = removedIds[i];
        console.log(
          `Cleaning up window from previous session: ${removedId}`,
        );
        delete args[removedId];
        delete positions[removedId];
      }

      return sortWindows(correctPositions({
        ...loadedState,
        windows: newWindows,
        args,
        positions,
      }));
    }

    case 'WIN_RESIZE': {
      const showWindows = window.innerWidth > SCREEN_WIDTH_THRESHOLD;
      if (!showWindows) {
        return {
          ...state,
          showWindows,
        };
      }
      const newState = (showWindows === state.showWindows)
        ? state
        : {
            ...state,
            showWindows,
          };
      return correctPositions(newState);
    }


    case 'SET_WIN_TITLE': {
      const {
        windowId,
        title,
      } = action;
      const newWindows = state.windows.map((win) => {
        if (win.windowId !== windowId) return win;
        return {
          ...win,
          title,
        };
      });
      return {
        ...state,
        windows: newWindows,
      };
    }

    case 'SET_WIN_ARGS': {
      const {
        windowId,
        args,
      } = action;
      return {
        ...state,
        args: {
          ...state.args,
          [windowId]: {
            ...state.args[windowId],
            ...args,
          },
        },
      };
    }

    default:
      return state;
  }
}
