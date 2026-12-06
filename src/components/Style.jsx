/*
 *
 */

import { memo } from 'preact/compat';
import { useSelector } from '../store/react-redux/index.js';
import { cdn } from '../utils/utag.js';
import { normalizeStyleName } from '../utils/themeStyle.js';

function Style() {
  const rawStyle = useSelector((state) => state.gui.style);

  if (!window.ssv.availableStyles) {
    return null;
  }

  const style = normalizeStyleName(rawStyle, window.ssv.availableStyles);
  const cssUri = window.ssv.availableStyles[style];

  return (style === 'default' || !cssUri) ? null
    : (<link rel="stylesheet" type="text/css" href={cdn`${cssUri}`} />);
}

export default memo(Style);
