/*
 * The work area shared by all canvas tools. Corners are kept as "x_y"
 * strings (a pasted link is turned into coordinates) and survive a reload.
 */
import { useState } from 'preact/hooks';
import { shallowEqual, useSelector } from '../../store/react-redux/index.js';
import { coordsFromString } from '../../core/utils.js';

const KEY = 'modtools.area';

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

function save(value) {
  try {
    localStorage.setItem(KEY, JSON.stringify(value));
  } catch { /* private mode */ }
}

export default function useArea() {
  const [raw, setRaw] = useState(() => {
    const { tl = '', br = '' } = load();
    return { tl, br };
  });
  const [hover, view] = useSelector((state) => [
    state.canvas.hover,
    state.canvas.view,
  ], shallowEqual);

  const a = coordsFromString(raw.tl);
  const b = coordsFromString(raw.br);
  const valid = !!(a && b && a[0] <= b[0] && a[1] <= b[1]);

  const update = (next) => {
    setRaw(next);
    save(next);
  };

  /* any text: a coordinate, a link, or something half typed */
  const set = (corner, value) => {
    const parsed = coordsFromString(value.trim());
    update({ ...raw, [corner]: parsed ? parsed.join('_') : value });
  };

  /* take the pixel under the cursor, or the middle of the screen */
  const pick = (corner) => {
    const point = hover || view;
    if (!point) return;
    const [x, y] = point.map(Math.floor);
    update({ ...raw, [corner]: `${x}_${y}` });
  };

  /* two opposite corners in any order */
  const fit = ([x0, y0], [x1, y1]) => update({
    tl: `${Math.min(x0, x1)}_${Math.min(y0, y1)}`,
    br: `${Math.max(x0, x1)}_${Math.max(y0, y1)}`,
  });

  return {
    ...raw,
    set,
    pick,
    fit,
    clear: () => update({ tl: '', br: '' }),
    hasCorner: !!a,
    valid,
    width: valid ? b[0] - a[0] + 1 : 0,
    height: valid ? b[1] - a[1] + 1 : 0,
  };
}
