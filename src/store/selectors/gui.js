/*
 * selectors related to gui
 */
import { createSelector } from 'reselect';

import { CANVAS_TYPES } from '../../core/constants.js';
import { isDarkStyle } from '../../utils/themeStyle.js';

export const selectIsDarkMode = createSelector(
  (state) => state.gui.style,
  (style) => isDarkStyle(style),
);

export const selectMovementControlProps = (state) => [
  state.canvas.rendererType === CANVAS_TYPES.THREED,
  state.canvas.rendererType !== CANVAS_TYPES.DUMMY && (
    state.gui.showMvmCtrls || (
      state.user.isOnMobile && (
        state.canvas.rendererType === CANVAS_TYPES.THREED
        || (
          state.gui.holdPaint > 0 && !state.canvas.isHistoricalView
        )
      )
    )
  ),
];
