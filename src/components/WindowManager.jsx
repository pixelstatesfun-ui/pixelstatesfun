/*
 * draw windows
 */

import { useEffect, useState } from 'preact/hooks';
import { useSelector, shallowEqual } from '../store/react-redux/index.js';

import Window from './Window.jsx';
import { selectActiveWindowIds } from '../store/selectors/windows.js';
import {
  isTemplatePlacementActive,
  subscribeTemplatePlacement,
} from '../ui/TemplatePlacementOverlay.js';

const WindowManager = () => {
  const windowIds = useSelector(selectActiveWindowIds, shallowEqual);
  const [placementActive, setPlacementActive] = useState(
    () => isTemplatePlacementActive(),
  );

  useEffect(() => subscribeTemplatePlacement((snap) => {
    setPlacementActive(Boolean(snap.active));
  }), []);

  if (!windowIds.length) {
    return null;
  }

  return (
    <div id="wm" style={placementActive ? { display: 'none' } : undefined}>
      {windowIds.map((id) => <Window key={id} id={id} />)}
    </div>
  );
};

export default WindowManager;
